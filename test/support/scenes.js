/*
 * Draws made-up "photos" as SVG so the demo, the tests and the README
 * screenshots never need anyone's real pictures. The same seed always gives
 * the same scene.
 */

/** Small deterministic random generator (mulberry32). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// [sky top, sky bottom, sun, far hills, near hills]
const PALETTES = [
  ["#1d3b6f", "#f4a259", "#ffe8b0", "#5b4a72", "#241f3a"],
  ["#4a90c2", "#d8ecf5", "#fffbe6", "#6f9a8d", "#2f5d50"],
  ["#0b1030", "#3a3f7a", "#f3f0dc", "#232a55", "#0a0d22"],
  ["#e07a5f", "#f6d6ad", "#fff4d6", "#a4505a", "#4a2338"],
  ["#2a6f97", "#a9d6e5", "#ffffff", "#468faf", "#013a63"],
  ["#7b8f5a", "#f0ead2", "#fffdf0", "#a3b18a", "#3a5a40"],
  ["#5c4d7d", "#f2b5d4", "#fff0f3", "#8d6a9f", "#2f2440"],
  ["#8fb8c9", "#f7f3e9", "#ffffff", "#c2cdd1", "#6b7f86"]
];

/** One jagged or rolling ridge line across the full width, closed at the bottom. */
function ridge(rand, w, h, base, amp, steps, smooth) {
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    pts.push([(w * i) / steps, h * base - rand() * h * amp]);
  }
  let d = `M0 ${h} L${pts[0][0]} ${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x, y] = pts[i];
    const [px, py] = pts[i - 1];
    if (smooth) {
      const mx = (px + x) / 2;
      d += ` C${mx.toFixed(1)} ${py.toFixed(1)} ${mx.toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
    } else {
      d += ` L${x.toFixed(1)} ${y.toFixed(1)}`;
    }
  }
  return `${d} L${w} ${h} Z`;
}

/**
 * @param {number} seed scene number
 * @param {number} w width in px
 * @param {number} h height in px
 * @returns {string} SVG document
 */
function drawScene(seed, w, h) {
  const rand = rng(seed * 7919 + 17);
  const [top, bottom, sun, far, near] = PALETTES[seed % PALETTES.length];
  const kind = Math.floor(rand() * 3); // 0 mountains, 1 hills, 2 sea
  const sunX = w * (0.2 + rand() * 0.6);
  const sunY = h * (0.18 + rand() * 0.3);
  const sunR = Math.min(w, h) * (0.05 + rand() * 0.06);
  const parts = [];

  if (top === "#0b1030") {
    for (let i = 0; i < 90; i++) {
      parts.push(`<circle cx="${(rand() * w).toFixed(1)}" cy="${(rand() * h * 0.6).toFixed(1)}" r="${(0.6 + rand() * 1.8).toFixed(1)}" fill="#fff" opacity="${(0.3 + rand() * 0.7).toFixed(2)}"/>`);
    }
  }
  parts.push(`<circle cx="${sunX}" cy="${sunY}" r="${sunR * 3}" fill="${sun}" opacity=".14"/>`);
  parts.push(`<circle cx="${sunX}" cy="${sunY}" r="${sunR}" fill="${sun}"/>`);

  if (kind === 2) {
    parts.push(`<path d="${ridge(rand, w, h, 0.6, 0.12, 5, true)}" fill="${far}" opacity=".8"/>`);
    parts.push(`<rect x="0" y="${h * 0.6}" width="${w}" height="${h * 0.4}" fill="${far}"/>`);
    for (let i = 0; i < 26; i++) {
      const y = h * (0.62 + rand() * 0.36);
      const len = w * (0.04 + rand() * 0.14);
      parts.push(`<rect x="${(sunX - len / 2 + (rand() - 0.5) * w * 0.35).toFixed(1)}" y="${y.toFixed(1)}" width="${len.toFixed(1)}" height="${Math.max(2, h * 0.004).toFixed(1)}" rx="2" fill="${sun}" opacity=".35"/>`);
    }
  } else {
    const smooth = kind === 1;
    parts.push(`<path d="${ridge(rand, w, h, 0.62, smooth ? 0.14 : 0.3, smooth ? 5 : 9, smooth)}" fill="${far}" opacity=".65"/>`);
    parts.push(`<path d="${ridge(rand, w, h, 0.76, smooth ? 0.14 : 0.24, smooth ? 4 : 8, smooth)}" fill="${far}"/>`);
    parts.push(`<path d="${ridge(rand, w, h, 0.92, 0.14, 5, true)}" fill="${near}"/>`);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">`
    + `<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${top}"/><stop offset=".72" stop-color="${bottom}"/></linearGradient></defs>`
    + `<rect width="${w}" height="${h}" fill="url(#s)"/>${parts.join("")}</svg>`;
}

module.exports = { drawScene, rng };
