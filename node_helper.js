/* MMM-ImmichTileSlideShow :: node_helper.js
 *
 * Runs inside MagicMirror². Loads the photo list from Immich when a display
 * registers, and sends it to that display.
 *
 * Messages from the browser:
 *   IMMICH_TILES_REGISTER  { clientId, instance, refresh }
 * Messages to the browser (all carry the clientId they are meant for, because
 * MagicMirror broadcasts to every open display and every module instance):
 *   IMMICH_TILES_DATA      { images, error }     replaces what is shown
 *   IMMICH_TILES_APPEND    { images, shuffle }   a further page of the same load
 *   IMMICH_TILES_REFRESH   { images, shuffle }   the full, current list
 */

const NodeHelper = require("node_helper");
const Log = require("logger");
const { normalize } = require("./configSchema.js");
const { ImmichClient, registerMediaRoutes } = require("./immichApi.js");

const LOG_PREFIX = "MMM-ImmichTileSlideShow :: helper :: ";
// Strict, because it is sent back; see socketNotificationReceived().
const CLIENT_ID_RE = /^display-[a-z0-9]{1,8}$/;

/**
 * @typedef {Object} TileImage
 * @property {"image"|"video"} kind
 * @property {string} src
 * @property {string} [posterSrc] still frame, videos only
 * @property {string} title
 * @property {string|null} takenAt local time where the photo was taken, written as UTC
 * @property {string|null} albumName
 * @property {number|null} w
 * @property {number|null} h
 */

module.exports = NodeHelper.create({
  requiresVersion: "2.1.0",
  retryDelaysMs: [15000, 30000, 60000, 120000, 300000],

  start() {
    /** @type {Map<string, ImmichClient>} */
    this.clients = new Map();
    /** Current load per display, so a newer one replaces it. */
    this.jobs = new Map();
    registerMediaRoutes(this.expressApp, this.clients);
    Log.info(`${LOG_PREFIX}started`);
  },

  stop() {
    for (const job of this.jobs.values()) clearTimeout(job.timer);
    this.jobs.clear();
  },

  socketNotificationReceived(notification, payload) {
    if (notification !== "IMMICH_TILES_REGISTER" || !payload) return;
    // Any device that can open the mirror can send this, and MagicMirror fills
    // in **SECRET_...** placeholders before it gets here. So take no settings
    // from it, and send nothing back that could turn out to be a secret.
    const { clientId, instance, refresh } = payload;
    if (typeof clientId !== "string" || !CLIENT_ID_RE.test(clientId) || !Number.isInteger(instance)) return;
    const config = configuredInstance(this.name, instance);
    if (!config) return;

    const previous = this.jobs.get(clientId);
    if (previous) clearTimeout(previous.timer);
    const server = activeImmich(config);
    if (!server) {
      this.jobs.delete(clientId);
      this.sendSocketNotification("IMMICH_TILES_DATA", { clientId, images: [], error: "Add `immich: { url, apiKey }` to the module config." });
      return;
    }
    const job = { clientId, config, server, refresh: refresh === true, attempt: 0, timer: null };
    this.jobs.set(clientId, job);
    return this.runJob(job);
  },

  /** Load, and keep trying: after a power cut the mirror is often up before Immich. */
  async runJob(job) {
    const isCurrent = () => this.jobs.get(job.clientId) === job;
    const send = (notification, payload) => {
      if (isCurrent()) this.sendSocketNotification(notification, { clientId: job.clientId, ...payload });
    };
    try {
      await loadAssets(this.clients, job, send);
      if (isCurrent()) this.jobs.delete(job.clientId);
    } catch (e) {
      if (!isCurrent()) return;
      const delay = this.retryDelaysMs[Math.min(job.attempt, this.retryDelaysMs.length - 1)];
      job.attempt++;
      Log.error(`${LOG_PREFIX}${e.message}. Trying again in ${Math.round(delay / 1000)} s.`);
      // A display that already shows photos keeps them.
      if (!job.refresh && !job.delivered) send("IMMICH_TILES_DATA", { images: [], error: e.message });
      // Pages already delivered must not be replaced by a fresh first page.
      if (job.delivered) job.refresh = true;
      job.timer = setTimeout(() => this.runJob(job), delay);
    }
  }
});

/** The selected Immich server from a normalized config, or null when unusable. */
function activeImmich(config) {
  const entry = config.immich[config.activeImmich];
  return entry && entry.url && entry.apiKey ? entry : null;
}

/**
 * The settings config.js has for the nth copy of this module, normalized.
 * Null when there is no such copy, or its config is one the frontend rejects.
 */
function configuredInstance(moduleName, instance) {
  const modules = (global.config && global.config.modules) || [];
  const isOurs = (m) => m.module && m.module.split("/").pop() === moduleName && m.disabled !== true;
  const entry = modules.filter(isOurs)[instance];
  if (!entry) return null;
  try {
    return normalize(entry.config);
  } catch {
    return null;
  }
}

/** Fetch what the config asks for and hand it to `send`. */
async function loadAssets(clients, job, send) {
  const { config, server } = job;
  const client = new ImmichClient({ ...server, preferThumbnail: config.performance.lightweight });
  await client.connect();
  clients.set(client.key, client);

  const seen = new Set();
  /** Drop repeats (one photo in two albums) and unwanted files, then convert. */
  const toTiles = (assets) => assets
    .filter((asset) => !seen.has(asset.id) && seen.add(asset.id) && isWanted(asset, config))
    .map((asset) => toTile(asset, client));

  const shuffled = server.sort === "random";
  let assets;
  if (server.source === "album") {
    const albumIds = await resolveAlbums(client, server);
    // Without a sort that needs the whole album, show the first page right
    // away and let the rest follow. A refresh is sent in one piece instead.
    if (!job.refresh && (shuffled || server.sort === "none")) {
      let total = 0;
      for (const id of albumIds) {
        await client.eachAlbumPage(id, (page) => {
          const images = toTiles(page);
          if (!images.length) return;
          if (shuffled) shuffle(images);
          send(job.delivered ? "IMMICH_TILES_APPEND" : "IMMICH_TILES_DATA", { images, shuffle: shuffled });
          job.delivered = true;
          total += images.length;
        });
      }
      if (!job.delivered) send("IMMICH_TILES_DATA", { images: [], error: "The album has no photos to show." });
      Log.info(`${LOG_PREFIX}loaded ${total} item(s) from ${albumIds.length} album(s)`);
      return;
    }
    assets = [];
    for (const id of albumIds) await client.eachAlbumPage(id, (page) => assets.push(...page));
  } else if (server.source === "search") {
    assets = await client.search(server.query, server.size);
  } else if (server.source === "random") {
    assets = await client.random(server.query, server.size);
  } else if (server.source === "anniversary") {
    assets = await client.anniversary(server.anniversary, server.query, server.size);
  } else {
    assets = await client.memories(server.days);
  }

  const images = toTiles(sortAssets(assets, server));
  Log.info(`${LOG_PREFIX}${job.refresh ? "refreshed" : "loaded"} ${images.length} item(s) from ${server.source}`);
  if (job.refresh) send("IMMICH_TILES_REFRESH", { images, shuffle: shuffled });
  else send("IMMICH_TILES_DATA", { images, error: images.length ? undefined : `Immich returned nothing for source "${server.source}".` });
}

/** Turn the configured album names and IDs into IDs. */
async function resolveAlbums(client, server) {
  const ids = [...server.albumIds];
  if (server.albumNames.length) {
    const albums = await client.listAlbums();
    for (const name of server.albumNames) {
      const matches = albums.filter((a) => a.name === name);
      if (matches.length) ids.push(...matches.map((a) => a.id));
      else Log.error(`${LOG_PREFIX}no album named "${name}" (names are case-sensitive). Available: ${albums.map((a) => `"${a.name}"`).join(", ") || "none"}`);
    }
  }
  if (!ids.length) throw new Error(server.albumNames.length ? `No Immich album named ${server.albumNames.map((n) => `"${n}"`).join(" or ")}` : "Set `album` to use source \"album\"");
  return [...new Set(ids)];
}

function isVideo(asset) {
  return asset.type === "VIDEO";
}

/** Apply `videos` and the optional extension filters. */
function isWanted(asset, config) {
  const video = isVideo(asset);
  if (video ? !config.videos.enabled : asset.type !== "IMAGE") return false;
  const allowed = video ? config.videoExtensions : config.imageExtensions;
  if (!allowed) return true;
  const name = asset.originalFileName || asset.originalPath || "";
  return allowed.includes(name.slice(name.lastIndexOf(".") + 1).toLowerCase());
}

/** Displayed size, or nulls. The browser measures the photo when it's unknown. */
function dimensions(asset) {
  // v3+ reports the size as displayed. EXIF gives the sensor's, so a photo
  // taken with the camera on its side needs its sides swapped.
  if (asset.width > 0 && asset.height > 0) return { w: asset.width, h: asset.height };
  const exif = asset.exifInfo || {};
  const w = Number(exif.exifImageWidth) || null;
  const h = Number(exif.exifImageHeight) || null;
  if (!w || !h) return { w: null, h: null };
  return Number(exif.orientation) >= 5 ? { w: h, h: w } : { w, h };
}

/** @returns {TileImage} */
function toTile(asset, client) {
  const video = isVideo(asset);
  return {
    kind: video ? "video" : "image",
    src: video ? client.videoLink(asset.id) : client.imageLink(asset.id),
    ...(video && { posterSrc: client.imageLink(asset.id) }),
    title: (asset.originalFileName || "").replace(/\.[^.]+$/, ""),
    takenAt: asset.localDateTime || asset.fileCreatedAt || null,
    albumName: asset.albumName || null,
    ...dimensions(asset)
  };
}

function sortAssets(assets, { sort, sortDesc }) {
  const keys = {
    name: (a) => a.originalFileName,
    created: (a) => a.fileCreatedAt,
    modified: (a) => a.fileModifiedAt,
    taken: (a) => a.localDateTime || a.fileCreatedAt
  };
  if (sort === "random") return shuffle(assets);
  const key = keys[sort];
  if (key) {
    assets.sort((a, b) => {
      const x = key(a) || "";
      const y = key(b) || "";
      return x < y ? -1 : Number(x > y);
    });
  }
  return sortDesc ? assets.reverse() : assets;
}

function shuffle(list) {
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}
