/* MMM-ImmichTileSlideShow :: immichApi.js
 *
 * Talks to Immich: works out which server version it is, lists assets, and
 * streams thumbnails and videos to the browser through MagicMirror so the API
 * key stays on the server. Uses Node's built-in fetch; no npm dependencies.
 *
 * Version differences handled here (from Immich's published OpenAPI specs):
 *   < v1.106   singular paths (/album, /asset)
 *   < v1.133   memories come from /assets/memory-lane
 *   < v3.0     album assets are inlined in /albums/{id}
 *   >= v3.1    /memories takes a plain date and rejects a timestamp
 *   >= v3.2    searches take `filter` and `cursor`; albumIds/page are deprecated
 */

const crypto = require("node:crypto");
const { Readable, pipeline } = require("node:stream");
const Log = require("logger");

const LOG_PREFIX = "MMM-ImmichTileSlideShow :: immichApi :: ";
const IMAGE_ROUTE = "/immichtilesslideshow/";
const VIDEO_ROUTE = "/immichtilesslideshow-video/";
const MAX_PAGE_SIZE = 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Only these reach the browser. Anything else Immich (or a proxy in front of
// it) sends, such as cookies or hop-by-hop headers, stays here.
const FORWARDED_HEADERS = ["content-type", "content-length", "content-range", "accept-ranges", "etag", "last-modified", "cache-control"];

// Originals a browser can draw. Falling back to a HEIC or RAW original would
// send tens of megabytes to a Raspberry Pi only for it to show nothing.
const DISPLAYABLE_ORIGINALS = /^image\/(jpeg|png|webp|gif|avif)\b/i;

// Search options that sit beside `filter`; every other one is a legacy field,
// and Immich refuses to combine those with `filter`.
const NON_LEGACY_SEARCH_KEYS = new Set(["filter", "size", "withExif", "withPeople", "withStacked"]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Local calendar date as YYYY-MM-DD. toISOString() would shift it to UTC. */
function localDate(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

class ImmichClient {
  /**
   * @param {object} config
   * @param {string} config.url Immich base URL, with or without a trailing slash or /api
   * @param {string} config.apiKey
   * @param {number} [config.timeout] ms
   * @param {boolean} [config.preferThumbnail] try the small thumbnail before the preview
   */
  constructor({ url, apiKey, timeout, preferThumbnail }) {
    this.baseUrl = `${String(url).trim().replace(/\/+$/, "").replace(/\/api$/, "")}/api`;
    this.apiKey = apiKey;
    this.timeout = timeout || 10000;
    this.preferThumbnail = Boolean(preferThumbnail);
    this.version = null;
    this.retryDelayMs = 2000;
    // Names this client in media URLs. Also changes with the thumbnail
    // preference, so switching it isn't masked by the browser's cache.
    this.key = crypto.createHash("sha256").update([this.baseUrl, apiKey, this.preferThumbnail].join("|")).digest("hex").slice(0, 8);
  }

  /** True when the server is at least version `major.minor`. */
  atLeast(major, minor) {
    const v = this.version;
    return v.major > major || (v.major === major && v.minor >= minor);
  }

  /**
   * Send one API request and return the parsed JSON body.
   * Throws an Error with a readable message, and `status` when Immich answered.
   */
  async request(method, path, { params, body } = {}) {
    const query = params ? `?${new URLSearchParams(params)}` : "";
    const headers = { "x-api-key": this.apiKey, Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    let res;
    try {
      res = await fetch(this.baseUrl + path + query, {
        method,
        headers,
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(this.timeout)
      });
      if (res.ok) return await res.json();
    } catch (e) {
      // Not e.message: for a malformed key or address, Node quotes it there,
      // and this text ends up on the screen.
      let reason = "`url` or `apiKey` is malformed";
      if (e.name === "TimeoutError") reason = `no answer within ${this.timeout} ms`;
      else if (e instanceof SyntaxError) reason = "the answer isn't JSON; is `url` an Immich server?";
      else if (e.cause) reason = e.cause.code || "connection failed";
      throw new Error(`Can't reach Immich (${method} ${path}): ${reason}`, { cause: e });
    }
    let detail = "";
    try { detail = (await res.json()).message || ""; } catch { /* not JSON */ }
    const error = new Error(`Immich answered ${res.status} to ${method} ${path}${detail ? `: ${String(detail).slice(0, 200)}` : ""}`);
    error.status = res.status;
    throw error;
  }

  /** Detect the server version. The endpoint moved during v1. */
  async connect() {
    let version;
    try {
      version = await this.request("GET", "/server/version");
    } catch (e) {
      if (e.status !== 404) throw e;
      version = await this.request("GET", "/server-info/version");
    }
    if (!Number.isInteger(version.major)) throw new Error("Unexpected answer to the version check. Is `url` an Immich server?");
    this.version = version;
    Log.info(`${LOG_PREFIX}connected to Immich v${version.major}.${version.minor}.${version.patch}`);
    return this;
  }

  /** Every album the key can see, as { id, name }. */
  async listAlbums() {
    const path = this.atLeast(1, 106) ? "/albums" : "/album";
    let list = await this.request("GET", path);
    if (!this.atLeast(3, 0)) {
      // Older servers leave albums shared with you out of the plain list.
      const shared = await this.request("GET", path, { params: { shared: "true" } }).catch(() => []);
      list = [...list, ...shared];
    }
    const albums = new Map(list.map((a) => [a.id, { id: a.id, name: a.albumName }]));
    return [...albums.values()];
  }

  /**
   * Fetch an album's assets, calling `onPage` with each page as it arrives.
   * @param {string} albumId
   * @param {(items: object[]) => void} onPage
   */
  async eachAlbumPage(albumId, onPage) {
    const album = await this.request("GET", `${this.atLeast(1, 106) ? "/albums" : "/album"}/${encodeURIComponent(albumId)}`);
    const emit = (items) => {
      for (const item of items) item.albumName = album.albumName;
      if (items.length) onPage(items);
    };
    if (!this.atLeast(3, 0)) {
      emit(album.assets || []);
      return;
    }

    const useCursor = this.atLeast(3, 2);
    const body = useCursor
      ? { filter: { albumIds: { any: [albumId] } }, size: MAX_PAGE_SIZE }
      : { albumIds: [albumId], size: MAX_PAGE_SIZE, page: 1 };
    let next = null;
    do {
      const { assets } = await this._searchWithRetry(body);
      emit(assets.items);
      const previous = next;
      next = (useCursor ? assets.nextCursor : Number(assets.nextPage)) || null;
      if (!assets.items.length || next === previous) break;
      body[useCursor ? "cursor" : "page"] = next;
    } while (next);
  }

  /** One slow or failed page shouldn't cost the rest of a large album. */
  async _searchWithRetry(body) {
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.request("POST", "/search/metadata", { body });
      } catch (e) {
        const permanent = e.status >= 400 && e.status < 500;
        if (permanent || attempt === 3) throw e;
        await sleep(this.retryDelayMs * attempt);
      }
    }
  }

  /** "On this day" memories for today and the `days - 1` days before it. */
  async memories(days, now = new Date()) {
    const assets = [];
    let failures = 0;
    for (let back = 0; back < days; back++) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
      try {
        const found = this.atLeast(1, 133)
          ? await this.request("GET", "/memories", {
            params: { for: this.atLeast(3, 1) ? localDate(day) : `${localDate(day)}T00:00:00.000Z`, type: "on_this_day" }
          })
          : await this.request("GET", this.atLeast(1, 106) ? "/assets/memory-lane" : "/asset/memory-lane", {
            params: { day: day.getDate(), month: day.getMonth() + 1 }
          });
        for (const memory of found) assets.push(...memory.assets);
      } catch (e) {
        if (++failures === days || e.status === 401 || e.status === 403) throw e;
        Log.warn(`${LOG_PREFIX}memories for ${localDate(day)} failed: ${e.message}`);
      }
    }
    return assets;
  }

  /** Smart search when there's something to search for, otherwise a metadata search. */
  async search(query, size) {
    const body = { ...query, size: clampSize(size) };
    const smart = body.query || body.queryAssetId;
    const data = await this.request("POST", smart ? "/search/smart" : "/search/metadata", { body });
    return data.assets.items;
  }

  async random(query, size) {
    return this.request("POST", "/search/random", { body: { ...query, size: clampSize(size) } });
  }

  /** Random assets taken within a few days of today's date, for each year in a range. */
  async anniversary({ back, forward, startYear, endYear }, query, size, now = new Date()) {
    const legacyQuery = Object.keys(query || {}).some((key) => !NON_LEGACY_SEARCH_KEYS.has(key));
    const assets = [];
    let failures = 0;
    for (let year = startYear; year <= endYear; year++) {
      const from = `${localDate(new Date(year, now.getMonth(), now.getDate() - back))}T00:00:00.000Z`;
      const to = `${localDate(new Date(year, now.getMonth(), now.getDate() + forward))}T23:59:59.999Z`;
      const dated = this.atLeast(3, 2) && !legacyQuery
        ? { ...query, filter: { ...(query && query.filter), takenAt: { gte: from, lte: to } } }
        : { ...query, takenAfter: from, takenBefore: to };
      try {
        assets.push(...await this.random(dated, size));
      } catch (e) {
        if (++failures > endYear - startYear || e.status === 401 || e.status === 403) throw e;
        Log.warn(`${LOG_PREFIX}anniversary search for ${year} failed: ${e.message}`);
      }
    }
    return assets;
  }

  imageLink(id) {
    return `${IMAGE_ROUTE}${id}?s=${this.key}`;
  }

  videoLink(id) {
    return `${VIDEO_ROUTE}${id}?s=${this.key}`;
  }

  /** Upstream paths to try for an asset, best first. */
  mediaPaths(kind, id) {
    if (!this.atLeast(1, 106)) {
      return [`/asset/file/${id}?isWeb=true`, `/asset/file/${id}`];
    }
    if (kind === "video") return [`/assets/${id}/video/playback`];
    const sized = [`/assets/${id}/thumbnail?size=preview`, `/assets/${id}/thumbnail?size=thumbnail`];
    if (this.preferThumbnail) sized.reverse();
    return [...sized, `/assets/${id}/original`];
  }

  /**
   * Stream one asset to the browser, trying smaller renditions first and
   * moving on to the next when Immich doesn't have it.
   */
  async sendMedia(kind, id, req, res) {
    const abort = new AbortController();
    // Stop downloading from Immich as soon as the browser goes away, which it
    // does every time a video tile is replaced.
    res.on("close", () => abort.abort());

    const headers = {
      "x-api-key": this.apiKey,
      "Accept-Encoding": "identity",
      // Without this, fetch adds "no-cache" to conditional requests, and Immich
      // then sends the whole photo again instead of a 304.
      "Cache-Control": "max-age=0"
    };
    for (const name of ["range", "if-none-match", "if-modified-since"]) {
      if (req.headers[name]) headers[name] = req.headers[name];
    }

    let status = 404;
    for (const path of this.mediaPaths(kind, id)) {
      // The timeout covers the wait for an answer, not the whole transfer.
      const timer = setTimeout(() => abort.abort(), this.timeout);
      let upstream;
      try {
        upstream = await fetch(this.baseUrl + path, { headers, signal: abort.signal });
      } finally {
        clearTimeout(timer);
      }
      status = upstream.status;
      const type = upstream.headers.get("content-type") || "";
      const usable = upstream.ok && type.startsWith(`${kind}/`) && (!path.endsWith("/original") || DISPLAYABLE_ORIGINALS.test(type));
      if (!usable && status !== 304) {
        if (upstream.body) await upstream.body.cancel();
        if (upstream.ok) status = 404;
        if (status === 404) continue;
        break;
      }
      for (const name of FORWARDED_HEADERS) {
        const value = upstream.headers.get(name);
        if (value) res.setHeader(name, value);
      }
      res.status(status);
      if (!upstream.body) { res.end(); return; }
      pipeline(Readable.fromWeb(upstream.body), res, () => { /* either side hung up; nothing left to send */ });
      return;
    }
    res.status(status).end();
  }
}

/** Immich rejects a search for more than 1000 assets. */
function clampSize(size) {
  return Math.min(MAX_PAGE_SIZE, Math.max(1, Math.round(size) || 100));
}

/**
 * Serve images and videos to the browser.
 * @param {object} expressApp
 * @param {Map<string, ImmichClient>} clients connected clients by key
 */
function registerMediaRoutes(expressApp, clients) {
  const serve = (kind) => async (req, res) => {
    // The ID becomes part of a URL that carries the API key. Accept nothing
    // but a UUID, or "../albums" would hand Immich's API to the whole network.
    if (!UUID_RE.test(req.params.id)) { res.status(400).end(); return; }
    const client = clients.get(req.query.s);
    if (!client) { res.status(503).end(); return; }
    try {
      await client.sendMedia(kind, req.params.id, req, res);
    } catch (e) {
      if (res.destroyed) return; // the browser left first
      Log.warn(`${LOG_PREFIX}${kind} ${req.params.id} failed: ${(e.cause && e.cause.code) || e.message}`);
      if (res.headersSent) res.destroy();
      else res.status(502).end();
    }
  };
  expressApp.get(`${IMAGE_ROUTE}:id`, serve("image"));
  expressApp.get(`${VIDEO_ROUTE}:id`, serve("video"));
}

module.exports = { ImmichClient, registerMediaRoutes, localDate };
