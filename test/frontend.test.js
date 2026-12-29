/* The parts of the frontend that don't need a browser. */
const test = require("node:test");
const assert = require("node:assert/strict");
const { normalize } = require("../configSchema.js");

let definition;
global.Module = { register: (name, def) => { definition = def; } };
global.Log = console;
require("../MMM-ImmichTileSlideShow.js");

function createModule(count) {
  const module = Object.create(definition);
  Object.assign(module, {
    cfg: normalize({}),
    images: photos(count),
    _nextImageIndex: 0,
    _nextVideoIndex: 0,
    _cadenceIndex: 0,
    _fitPlan: null
  });
  module._splitMedia();
  return module;
}
const photos = (count, from = 0) => Array.from({ length: count }, (_, i) => ({
  kind: "image", src: `/p/${from + i}`, w: i % 3 ? 1440 : 1080, h: i % 3 ? 1080 : 1440
}));

test("matching photos to slots still shows every photo once per pass", () => {
  const module = createModule(500);
  module._fitPlan = { slots: [] };
  const slots = ["1.33", "0.6", "2.7"];
  const shown = Array.from({ length: 500 }, (_, i) => module._nextImageForTile({ dataset: { slotAspect: slots[i % 3] } }).src);
  assert.equal(new Set(shown).size, 500);
});

test("a refresh keeps the place in the pass, drops deleted photos and adds new ones", () => {
  for (const shuffle of [true, false]) {
    const module = createModule(100);
    const shown = new Set();
    for (let i = 0; i < 40; i++) shown.add(module._nextImage().src);
    // 0-9 deleted (already shown), 90-99 deleted (not shown yet), 20 new.
    module._mergeMedia([...photos(80, 10), ...photos(20, 1000)], shuffle);
    assert.equal(module._imagePool.length, 100);
    assert.equal(module._nextImageIndex, 30);
    const rest = [];
    while (module._nextImageIndex !== 0) rest.push(module._nextImage().src);
    assert.equal(rest.length, 70);
    assert.ok(rest.every((src) => !shown.has(src)), "nothing repeats");
    assert.equal(rest.filter((src) => Number(src.slice(3)) >= 1000).length, 20);
    assert.ok(!rest.some((src) => Number(src.slice(3)) >= 90 && Number(src.slice(3)) < 1000));
  }
});

test("messages for another display are ignored", () => {
  const module = createModule(5);
  module._clientId = "mine";
  module.socketNotificationReceived("IMMICH_TILES_DATA", { clientId: "other", images: photos(50) });
  assert.equal(module.images.length, 5);
});

test("a fitted plan covers every cell exactly once", () => {
  const module = createModule(5);
  for (let i = 0; i < 200; i++) {
    const cells = new Map();
    for (const s of module._planFitSlots(6, 4)) {
      for (let y = s.r; y < s.r + s.rs; y++) for (let x = s.c; x < s.c + s.cs; x++) cells.set(`${x},${y}`, (cells.get(`${x},${y}`) || 0) + 1);
    }
    assert.equal(cells.size, 24);
    assert.ok([...cells.values()].every((n) => n === 1));
  }
});

test("photo dates don't shift with the display's time zone", () => {
  const module = createModule(1);
  assert.match(module._formatDate("2025-03-01T00:30:00.000Z"), /2025/);
  assert.match(module._formatDate("2025-03-01T00:30:00.000Z"), /\b0?1\b/);
  assert.match(module._formatDate("2025-03-01T23:30:00.000Z"), /\b0?1\b/);
  assert.equal(module._formatDate("nonsense"), "");
});
