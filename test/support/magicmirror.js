/*
 * Just enough of MagicMirror²'s server side to load node_helper.js outside of
 * MagicMirror: the `node_helper` and `logger` modules it injects, and the few
 * Express features the media routes use.
 */
const Module = require("node:module");
const http = require("node:http");

const logs = [];
const record = (level) => (...args) => logs.push({ level, text: args.map((a) => (typeof a === "string" ? a : JSON.stringify(a))).join(" ") });
const Log = { log: record("log"), info: record("info"), warn: record("warn"), error: record("error"), debug: record("debug") };

const injected = {
  logger: Log,
  node_helper: { create: (definition) => definition }
};
const originalLoad = Module._load;
Module._load = function (request, ...rest) {
  return Object.hasOwn(injected, request) ? injected[request] : originalLoad.call(this, request, ...rest);
};

/** Minimal Express-like app: `get("/path/:id", handler)` and `listen()`. */
function createApp() {
  const routes = [];
  const app = {
    fallback: (req, res) => { res.statusCode = 404; res.end(); },
    get: (pattern, handler) => {
      routes.push({ re: new RegExp(`^${pattern.replace(/:id$/, "([^/]+)")}$`), handler });
    }
  };
  app.server = http.createServer((req, res) => {
    const [pathname, search] = req.url.split("?");
    res.status = (code) => { res.statusCode = code; return res; };
    for (const { re, handler } of routes) {
      const m = re.exec(pathname);
      if (m) {
        // Express decodes route parameters, so "..%2F" reaches handlers as "../".
        req.params = { id: decodeURIComponent(m[1]) };
        req.query = Object.fromEntries(new URLSearchParams(search));
        handler(req, res);
        return;
      }
    }
    app.fallback(req, res);
  });
  app.listen = (port = 0) => new Promise((resolve) => app.server.listen(port, "127.0.0.1", () => {
    app.url = `http://127.0.0.1:${app.server.address().port}`;
    resolve(app);
  }));
  app.close = () => new Promise((resolve) => { app.server.closeAllConnections(); app.server.close(resolve); });
  return app;
}

/** Create a started helper whose outgoing notifications land in `sent`. */
function createHelper(app) {
  const helper = Object.create(require("../../node_helper.js"));
  helper.name = "MMM-ImmichTileSlideShow";
  helper.expressApp = app;
  helper.sent = [];
  helper.sendSocketNotification = (notification, payload) => {
    helper.sent.push({ notification, payload });
    if (helper.onSend) helper.onSend(notification, payload);
  };
  helper.start();
  return helper;
}

module.exports = { Log, createApp, createHelper, logs };
