const test = require("node:test");
const assert = require("node:assert/strict");
const { createApp, createHelper, logs } = require("./support/magicmirror.js");
const { API_KEY, createFakeImmich, makeAssets, uuid } = require("./support/fake-immich.js");
const { ImmichClient, localDate } = require("../immichApi.js");

const ALBUM = uuid(1, 0xa1b);

/** Start a fake Immich and a helper, and clean both up after the test. */
async function setup(t, options = {}) {
  const immich = await createFakeImmich({
    albums: [{ id: ALBUM, albumName: "Family", assets: makeAssets(options.count || 30, { videoEvery: 5 }) }],
    ...options
  }).listen();
  const app = await createApp().listen();
  const helper = createHelper(app);
  helper.retryDelaysMs = [20];
  t.after(async () => {
    helper.stop();
    await app.close();
    await immich.close();
    delete global.config;
  });
  const register = (overrides = {}, extra = {}) => {
    const config = { ...overrides, immich: { url: immich.url, apiKey: API_KEY, source: "album", album: "Family", ...overrides.immich } };
    global.config = { modules: [{ module: "clock" }, { module: helper.name, config }] };
    return helper.socketNotificationReceived("IMMICH_TILES_REGISTER", { clientId: "display-1", instance: 0, ...extra });
  };
  return { immich, app, helper, register };
}

const images = (helper) => helper.sent.flatMap((m) => m.payload.images);
const until = async (condition) => {
  for (let i = 0; i < 200 && !condition(); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(condition(), "timed out waiting");
};

for (const version of [[1, 106, 1], [1, 132, 0], [1, 133, 0], [2, 7, 0], [3, 0, 0], [3, 1, 0], [3, 2, 0], [4, 0, 1]]) {
  const name = `v${version.join(".")}`;

  test(`${name}: loads a whole album across pages, once each`, async (t) => {
    const { helper, register } = await setup(t, { version, count: 2300 });
    await register();
    const ids = images(helper).map((i) => i.src);
    assert.equal(ids.length, 2300);
    assert.equal(new Set(ids).size, 2300);
    assert.equal(images(helper).filter((i) => i.kind === "video").length, 460);
    assert.equal(images(helper)[0].albumName, "Family");
    assert.deepEqual(helper.sent.map((m) => m.notification).slice(0, 1), ["IMMICH_TILES_DATA"]);
    assert.ok(helper.sent.slice(1).every((m) => m.notification === "IMMICH_TILES_APPEND"));
  });

  test(`${name}: loads memories`, async (t) => {
    const { helper, register } = await setup(t, { version, memories: [makeAssets(4, { group: 7 }), makeAssets(3, { group: 8 })] });
    await register({ immich: { source: "memory", days: 2 } });
    assert.equal(images(helper).length, 7);
  });

  test(`${name}: serves images and videos`, async (t) => {
    const { app, helper, register } = await setup(t, { version });
    await register();
    const photo = await fetch(app.url + images(helper).find((i) => i.kind === "image").src);
    assert.equal(photo.status, 200);
    assert.match(photo.headers.get("content-type"), /^image\//);
    assert.ok((await photo.arrayBuffer()).byteLength > 0);
  });
}

test("the media route refuses anything but an asset ID", async (t) => {
  const { app, helper, immich, register } = await setup(t);
  await register();
  const key = new URL(images(helper)[0].src, app.url).searchParams.get("s");
  const before = immich.requests.length;
  for (const id of ["..%2Falbums%3F", "..%2F..%2Fserver%2Fversion", `${uuid(0)}%2F..%2F..%2Falbums`, "x", "%2e%2e%2falbums"]) {
    for (const route of ["immichtilesslideshow", "immichtilesslideshow-video"]) {
      const res = await fetch(`${app.url}/${route}/${id}?s=${key}`);
      assert.equal(res.status, 400, id);
    }
  }
  assert.equal(immich.requests.length, before, "nothing reached Immich");
});

test("the media route passes on only harmless headers, and supports caching", async (t) => {
  const { app, helper, register } = await setup(t);
  await register();
  const url = app.url + images(helper)[0].src;
  const res = await fetch(url);
  await res.arrayBuffer();
  assert.equal(res.headers.get("set-cookie"), null);
  assert.match(res.headers.get("cache-control"), /max-age/);
  const again = await fetch(url, { headers: { "If-None-Match": res.headers.get("etag") } });
  assert.equal(again.status, 304);
});

test("the media route answers 404 for a missing asset and 503 before any display registered", async (t) => {
  const { app, helper, register } = await setup(t);
  assert.equal((await fetch(`${app.url}/immichtilesslideshow/${uuid(0)}?s=nope`)).status, 503);
  await register();
  const key = new URL(images(helper)[0].src, app.url).searchParams.get("s");
  assert.equal((await fetch(`${app.url}/immichtilesslideshow/${uuid(99999)}?s=${key}`)).status, 404);
});

test("the API key is never sent to the browser", async (t) => {
  const { helper, register } = await setup(t);
  await register();
  assert.ok(!JSON.stringify(helper.sent).includes(API_KEY));
});

test("settings sent by a browser are ignored", async (t) => {
  const { helper, immich, register } = await setup(t);
  await register({}, {
    config: { immich: [{ url: "http://somewhere.else", apiKey: API_KEY, source: "album", albumNames: [API_KEY], albumIds: [] }], activeImmich: 0 }
  });
  assert.equal(images(helper).length, 30, "loaded what config.js asks for");
  assert.ok(immich.requests.length > 0);
  assert.ok(!JSON.stringify(helper.sent).includes(API_KEY));
});

test("a secret can't be read back through the message fields", async (t) => {
  // MagicMirror has replaced **SECRET_IMMICH_KEY** with the key by this point.
  const { helper, immich, register } = await setup(t);
  for (const extra of [{ clientId: API_KEY }, { clientId: `display-${"k".repeat(43)}` }, { clientId: { a: API_KEY } }, { clientId: ["display-1"] }, { instance: API_KEY }, { instance: 7 }, { instance: "length" }]) {
    await register({}, extra);
  }
  assert.equal(helper.sent.length, 0);
  assert.equal(immich.requests.length, 0);
});

test("a malformed key or address isn't quoted in the error", async (t) => {
  const { helper, register } = await setup(t);
  for (const immich of [{ apiKey: "top\nsecret" }, { url: "http://me:topsecret@localhost" }, { url: "topsecret" }]) {
    helper.sent.length = 0;
    await register({ immich });
    assert.match(helper.sent[0].payload.error, /malformed|ERR_INVALID_URL/);
    assert.ok(!/top\s?secret/.test(JSON.stringify(helper.sent) + JSON.stringify(logs)));
  }
});

test("each copy of the module gets its own settings", async (t) => {
  const { helper, immich } = await setup(t);
  const base = { url: immich.url, apiKey: API_KEY, source: "random" };
  const entry = (size, more) => ({ module: helper.name, config: { immich: { ...base, size } }, ...more });
  global.config = { modules: [entry(3), entry(9, { disabled: true }), { module: "clock" }, entry(5)] };
  for (const [instance, count] of [[0, 3], [1, 5]]) {
    helper.sent.length = 0;
    await helper.socketNotificationReceived("IMMICH_TILES_REGISTER", { clientId: "display-1", instance });
    assert.equal(images(helper).length, count);
  }
});

test("keeps trying when Immich is down, and says why", async (t) => {
  const { helper, immich, register } = await setup(t);
  immich.failWith = 503;
  await register();
  assert.match(helper.sent[0].payload.error, /503/);
  assert.equal(helper.sent[0].payload.images.length, 0);
  immich.failWith = 0;
  await until(() => images(helper).length === 30);
});

test("a wrong API key is reported", async (t) => {
  const { helper, register } = await setup(t);
  await register({ immich: { apiKey: "wrong" } });
  assert.match(helper.sent[0].payload.error, /401.*Invalid API key/);
});

test("one failed page doesn't lose the rest of the album", async (t) => {
  const { immich } = await setup(t, { count: 2300 });
  const client = await new ImmichClient({ url: immich.url, apiKey: API_KEY }).connect();
  client.retryDelayMs = 1;
  immich.failSearches = 2;
  let total = 0;
  await client.eachAlbumPage(ALBUM, (page) => { total += page.length; });
  assert.equal(total, 2300);
});

test("a refresh arrives in one piece, without a first page", async (t) => {
  const { helper, register } = await setup(t, { count: 2300 });
  await register({ immich: { sort: "random" } }, { refresh: true });
  assert.deepEqual(helper.sent.map((m) => [m.notification, m.payload.images.length, m.payload.shuffle]), [["IMMICH_TILES_REFRESH", 2300, true]]);
});

test("a photo in two albums is shown once", async (t) => {
  const assets = makeAssets(10);
  const { helper, register } = await setup(t, {
    albums: [{ id: ALBUM, albumName: "A", assets }, { id: uuid(2, 0xa1b), albumName: "B", assets: assets.slice(5) }]
  });
  await register({ immich: { album: ["A", "B"] } });
  assert.equal(images(helper).length, 10);
});

test("albums shared with you are found by name on servers before v3", async (t) => {
  const { helper, register } = await setup(t, {
    version: [2, 7, 0],
    albums: [{ id: ALBUM, albumName: "Shared", shared: true, assets: makeAssets(3) }]
  });
  await register({ immich: { album: "Shared" } });
  assert.equal(images(helper).length, 3);
});

test("an unknown album lists the ones that exist", async (t) => {
  const { helper, register } = await setup(t);
  await register({ immich: { album: "family" } });
  assert.match(helper.sent[0].payload.error, /No Immich album named "family"/);
  assert.ok(logs.some((l) => l.level === "error" && l.text.includes('Available: "Family"')));
});

test("videos and extensions can be filtered out", async (t) => {
  const { helper, register } = await setup(t);
  await register({ videos: false });
  assert.equal(images(helper).length, 24);
  helper.sent.length = 0;
  await register({ imageExtensions: "png", videoExtensions: ".mov" });
  assert.deepEqual([...new Set(images(helper).map((i) => i.kind))], ["video"]);
});

test("search uses metadata search when there is no text to look for", async (t) => {
  const { helper, immich, register } = await setup(t);
  await register({ immich: { source: "search", query: { isFavorite: true }, size: 5000 } });
  assert.equal(immich.requests.at(-1).path, "/search/metadata");
  assert.equal(immich.requests.at(-1).body.size, 1000);
  await register({ immich: { source: "search", query: { query: "beach" } } });
  assert.equal(immich.requests.at(-1).path, "/search/smart");
  assert.ok(images(helper).length > 0);
});

test("anniversary searches span New Year and use the server's filter style", async (t) => {
  const { immich } = await setup(t);
  const range = { back: 3, forward: 3, startYear: 2025, endYear: 2025 };
  const newYear = new Date(2026, 0, 2);
  const client = await new ImmichClient({ url: immich.url, apiKey: API_KEY }).connect();
  await client.anniversary(range, null, 10, newYear);
  assert.deepEqual(immich.requests.at(-1).body.filter.takenAt, { gte: "2024-12-30T00:00:00.000Z", lte: "2025-01-05T23:59:59.999Z" });
  // Someone's existing query with older field names must keep working.
  await client.anniversary(range, { isFavorite: true }, 10, newYear);
  assert.equal(immich.requests.at(-1).body.takenAfter, "2024-12-30T00:00:00.000Z");
  assert.equal(immich.requests.at(-1).body.filter, undefined);
});

test("dates follow the local calendar", () => {
  assert.equal(localDate(new Date(2026, 0, 5, 0, 30)), "2026-01-05");
  assert.equal(localDate(new Date(2026, 0, 5, 23, 30)), "2026-01-05");
});

test("the Immich URL may end in a slash or /api", () => {
  for (const url of ["http://x:2283", "http://x:2283/", "http://x:2283/api", "http://x:2283/api/"]) {
    assert.equal(new ImmichClient({ url, apiKey: "k" }).baseUrl, "http://x:2283/api");
  }
});
