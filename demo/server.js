/*
 * Runs the real module, frontend and node_helper, against a fake Immich with
 * made-up photos. No MagicMirror and no Immich needed:
 *
 *   npm run demo            then open the printed address
 *
 * Any module option can go in the address as JSON:
 *   http://localhost:8099/?config={"mode":"grid","cols":4,"rows":3}
 */
const fs = require("node:fs");
const path = require("node:path");
const { Log, createApp, createHelper } = require("../test/support/magicmirror.js");
const { API_KEY, createFakeImmich, makeAssets, uuid } = require("../test/support/fake-immich.js");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".html": "text/html; charset=utf-8" };
for (const level of ["info", "warn", "error"]) Log[level] = (...args) => console[level](...args);

const PORT = Number(process.env.PORT) || 8099;

async function main() {
  const immich = await createFakeImmich({
    albums: [{ id: uuid(1, 0xa1b), albumName: "Demo", assets: makeAssets(300) }]
  }).listen(PORT + 1); // a fixed port, so an open page survives a restart
  const app = createApp();
  const helper = createHelper(app);

  // Server-sent events stand in for MagicMirror's socket.
  const displays = new Set();
  helper.onSend = (notification, payload) => {
    for (const res of displays) res.write(`data: ${JSON.stringify({ notification, payload })}\n\n`);
  };

  app.fallback = (req, res) => {
    const { pathname } = new URL(req.url, "http://demo");
    if (pathname === "/events") {
      res.writeHead(200, { "Content-Type": "text/event-stream" });
      res.write("\n");
      displays.add(res);
      res.on("close", () => displays.delete(res));
      return;
    }
    if (pathname === "/send") {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        const { notification, payload, config } = JSON.parse(body);
        res.end();
        // The helper reads config.js on the server. Here the address bar is it.
        global.config = { modules: [{ module: helper.name, config }] };
        helper.socketNotificationReceived(notification, payload);
      });
      return;
    }
    if (pathname === "/immich.json") {
      res.setHeader("Content-Type", TYPES[".json"]);
      res.end(JSON.stringify({ url: immich.url, apiKey: API_KEY, source: "album", album: "Demo" }));
      return;
    }
    const file = path.join(ROOT, pathname === "/" ? "demo/index.html" : pathname.replace(/^\/MMM-ImmichTileSlideShow\//, "/public/"));
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.statusCode = 404;
      res.end();
      return;
    }
    res.setHeader("Content-Type", TYPES[path.extname(file)] || "application/octet-stream");
    fs.createReadStream(file).pipe(res);
  };
  await app.listen(PORT);
  console.log(`Demo running at ${app.url}`);
}

main();
