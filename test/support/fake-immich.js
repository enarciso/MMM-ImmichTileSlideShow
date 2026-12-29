/*
 * A small stand-in for an Immich server. It enforces the request rules that
 * changed between Immich versions (checked against the published OpenAPI specs),
 * so the tests catch a request that one version accepts and another refuses.
 */
const http = require("node:http");
const { drawScene, rng } = require("./scenes.js");

const API_KEY = "test-key";
const SHAPES = [[1440, 1080], [1440, 1080], [1440, 960], [1080, 1440], [1080, 1440], [1440, 810], [1200, 1200]];

/** Deterministic UUIDv4 for asset or album number `n`. */
function uuid(n, group = 0) {
  return `${group.toString(16).padStart(8, "0")}-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;
}

/**
 * @param {number} count
 * @param {{videoEvery?: number, group?: number}} [opts]
 */
function makeAssets(count, { videoEvery = 0, group = 0 } = {}) {
  const rand = rng(group + 5);
  const assets = [];
  for (let i = 0; i < count; i++) {
    const [width, height] = SHAPES[Math.floor(rand() * SHAPES.length)];
    const video = videoEvery > 0 && i % videoEvery === videoEvery - 1;
    const taken = new Date(Date.UTC(2025, 11, 31, 12) - i * 9 * 3600 * 1000).toISOString();
    assets.push({
      id: uuid(i, group),
      type: video ? "VIDEO" : "IMAGE",
      originalFileName: `IMG_${String(i).padStart(4, "0")}.${video ? "MOV" : "JPG"}`,
      fileCreatedAt: taken,
      fileModifiedAt: taken,
      localDateTime: taken,
      width,
      height
    });
  }
  return assets;
}

/**
 * @param {{version?: number[], albums?: {id: string, albumName: string, assets: object[], shared?: boolean}[], memories?: object[][]}} [opts]
 */
function createFakeImmich({ version = [4, 0, 1], albums = [], memories = [] } = {}) {
  const at = (major, minor) => version[0] > major || (version[0] === major && version[1] >= minor);
  const server = {
    /** Every request as { method, path, query, body, headers }. */
    requests: [],
    /** Set to a status code to make every API call fail. */
    failWith: 0,
    /** Set to make the next `n` search/metadata calls fail with 500. */
    failSearches: 0,
    albums,
    memories
  };
  const allAssets = () => [...server.albums.flatMap((a) => a.assets), ...server.memories.flat()];

  const handle = (req, res, body) => {
    const url = new URL(req.url, "http://immich.test");
    const path = url.pathname.replace(/^\/api/, "");
    const query = Object.fromEntries(url.searchParams);
    server.requests.push({ method: req.method, path, query, body, headers: req.headers });

    const json = (status, data) => {
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    const bad = (message) => json(400, { message, statusCode: 400 });
    if (server.failWith) return json(server.failWith, { message: "Forced failure" });

    const versionPath = at(1, 107) ? "/server/version" : "/server-info/version";
    if (path === versionPath) return json(200, { major: version[0], minor: version[1], patch: version[2] });
    if (req.headers["x-api-key"] !== API_KEY) return json(401, { message: "Invalid API key" });

    if (path === "/albums" && req.method === "GET") {
      let list = server.albums;
      // Before v3 the plain list held only the user's own albums.
      if (!at(3, 0)) list = list.filter((a) => (query.shared === "true" ? a.shared : !a.shared));
      return json(200, list.map((a) => ({ id: a.id, albumName: a.albumName, assetCount: a.assets.length })));
    }
    let m = /^\/albums\/([^/]+)$/.exec(path);
    if (m) {
      const album = server.albums.find((a) => a.id === m[1]);
      if (!album) return bad("Not found or no album.read access");
      const out = { id: album.id, albumName: album.albumName, assetCount: album.assets.length };
      if (!at(3, 0)) out.assets = album.assets;
      return json(200, out);
    }

    if (path === "/search/metadata") {
      if (server.failSearches > 0) { server.failSearches--; return json(500, { message: "Internal server error" }); }
      if (body.size > 1000) return bad("size must not be greater than 1000");
      if ((body.filter || body.cursor) && !at(3, 2)) return bad("property filter should not exist");
      if (body.filter && body.albumIds) return bad("Deprecated field albumIds cannot be combined with filter");
      const ids = body.filter ? body.filter.albumIds?.any : body.albumIds;
      const pool = ids ? server.albums.filter((a) => ids.includes(a.id)).flatMap((a) => a.assets) : allAssets();
      const start = body.cursor ? Number(body.cursor.slice(1)) : ((body.page || 1) - 1) * body.size;
      const items = pool.slice(start, start + body.size);
      const more = start + body.size < pool.length;
      const assets = { count: items.length, items, nextPage: null };
      if (body.filter) assets.nextCursor = more ? `c${start + body.size}` : null;
      else assets.nextPage = more ? String((body.page || 1) + 1) : null;
      return json(200, { assets });
    }
    if (path === "/search/smart") {
      if (!body.query && !body.queryAssetId) return bad("Either `query` or `queryAssetId` must be set");
      return json(200, { assets: { items: allAssets().slice(0, body.size) } });
    }
    if (path === "/search/random") {
      if (body.size > 1000) return bad("size must not be greater than 1000");
      if (body.filter && Object.keys(body).some((k) => !["filter", "size", "withExif", "withPeople", "withStacked"].includes(k))) return bad("Deprecated field cannot be combined with filter");
      return json(200, allAssets().slice(0, body.size));
    }

    if (path === "/memories" && at(1, 127)) {
      const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(query.for);
      const dateTime = /^\d{4}-\d{2}-\d{2}T.*Z$/.test(query.for);
      if (at(3, 1) ? !dateOnly : !dateTime) return bad("Validation failed: for");
      return json(200, server.memories.map((assets) => ({ type: "on_this_day", assets })));
    }
    if (path === "/assets/memory-lane" && !at(1, 133)) {
      return json(200, server.memories.map((assets) => ({ yearsAgo: 1, assets })));
    }

    m = /^\/assets\/([^/]+)\/(thumbnail|original|video\/playback)$/.exec(path);
    if (m) {
      const index = allAssets().findIndex((a) => a.id === m[1]);
      if (index < 0) return json(404, { message: "Not found" });
      const asset = allAssets()[index];
      const etag = `"${m[1]}-${query.size || m[2]}"`;
      // Like Immich, answer in full when the client says no-cache.
      if (req.headers["if-none-match"] === etag && !/no-cache/.test(req.headers["cache-control"] || "")) { res.writeHead(304, { ETag: etag }); return res.end(); }
      const svg = Buffer.from(drawScene(parseInt(m[1].slice(-12), 16), asset.width, asset.height));
      res.writeHead(200, {
        "Content-Type": "image/svg+xml",
        "Content-Length": svg.length,
        "Cache-Control": "private, max-age=86400",
        "Set-Cookie": "immich_test=1",
        ETag: etag
      });
      return res.end(svg);
    }
    return json(404, { message: `Cannot ${req.method} /api${path}` });
  };

  const srv = http.createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const text = Buffer.concat(chunks).toString();
      handle(req, res, text ? JSON.parse(text) : undefined);
    });
  });
  server.listen = (port = 0) => new Promise((resolve) => srv.listen(port, "127.0.0.1", () => {
    server.url = `http://127.0.0.1:${srv.address().port}`;
    resolve(server);
  }));
  server.close = () => new Promise((resolve) => { srv.closeAllConnections(); srv.close(resolve); });
  return server;
}

module.exports = { API_KEY, createFakeImmich, makeAssets, uuid };
