const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { normalize } = require("../configSchema.js");

test("defaults", () => {
  const cfg = normalize({});
  assert.equal(cfg.mode, "mosaic");
  assert.equal(cfg.refreshHours, 6);
  assert.equal(cfg.imageExtensions, null);
  assert.equal(cfg.videos.maxConcurrent, 1);
});

test("refreshHours can be turned off and is capped", () => {
  assert.equal(normalize({ refreshHours: 0 }).refreshHours, 0);
  assert.equal(normalize({ refreshHours: 9999 }).refreshHours, 168);
});

test("albums can be names, IDs or a mix", () => {
  const id = "3acc2f44-cfe6-4ace-8267-4c440d124f7c";
  const [server] = normalize({ immich: { url: "u", apiKey: "k", album: ["Family", id] } }).immich;
  assert.deepEqual([server.albumNames, server.albumIds], [["Family"], [id]]);
});

test("a v1 config is refused with directions", () => {
  assert.throws(() => normalize({ tileCols: 4 }), /tileCols\s+->\s+use `cols`/);
  assert.throws(() => normalize({ immich: { mode: "album" } }), /immich\.mode/);
});

test("options retired in v2.3 are still accepted", () => {
  assert.deepEqual(normalize({ performance: { sizeCacheMax: 1, sizeCacheTtlMinutes: 1 } }).performance, { lightweight: false, maxTiles: 160 });
});

test("every example config is valid", () => {
  const source = fs.readFileSync(path.join(__dirname, "../examples/config.example.js"), "utf8");
  const examples = Function(`return [${source}]`)();
  assert.equal(examples.length, 5);
  for (const example of examples) assert.ok(normalize(example.config).immich.length);
});
