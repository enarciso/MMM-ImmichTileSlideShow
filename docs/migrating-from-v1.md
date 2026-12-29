# Migrating from v1

v2 replaces the flat option list with a mode-driven config. **v1 configs are not read** — the module logs an error naming each legacy option and shows it on screen, so nothing fails silently.

Layout options collapse into `mode`:

| v1 | v2 |
|---|---|
| `autoLayout: true` | `mode: "mosaic"` |
| `autoLayout: false, tileCols: 4, tileRows: 3` | `mode: "grid", cols: 4, rows: 3` |
| `autoLayout: false, tileCols: 1, tileRows: 1` | `mode: "frame"` |
| `tileSpans` | implied by `mode` — remove it |

Renamed options:

| v1 | v2 |
|---|---|
| `updateInterval` | `interval` |
| `transitionDurationMs` | `transitionMs` |
| `randomizeTiles` | `randomize` |
| `initialStaggerMs` | `staggerMs` |
| `imageFit` | `fit` |
| `overlayOpacity` | `dim` |
| `useFullscreenBelow` | `fullscreen` |
| `containerHeightPx` | `heightPx` |
| `validImageFileExtensions` | `imageExtensions` |
| `validVideoFileExtensions` | `videoExtensions` |

Flat groups become objects (or plain booleans):

| v1 | v2 |
|---|---|
| `showCaptions: true, tileInfo: ["date"]` | `captions: { fields: ["date"] }` |
| `featuredAuto` | `featured: true` / `featured: false` |
| `featuredTilesMin`, `featuredTilesMax` | `featured: { min, max }` |
| `featuredShuffleMinutes`, `featuredCenterBand` | `featured: { shuffleMinutes, band }` |
| `enableVideos` | `videos: true` / `videos: false` |
| `imageVideoRatio`, `videoPlacement`, `videoPreferFeatured`, `videoCenterBand` | `videos: { ratio, placement, preferFeatured, centerBand }` |
| `videoMaxConcurrent`, `videoAutoplay`, `videoMuted`, `videoLoop`, `videoPreload` | `videos: { maxConcurrent, autoplay, muted, loop, preload }` |
| `enableScrolling`, `scrollSpeedPxPerSec` | `scroll: { speed }` |
| `lightweightMode`, `maxTiles` | `performance: { lightweight, maxTiles }` |
| `sizeCacheMax`, `sizeCacheTtlMinutes` | removed — no longer needed |
| `tileGapPx`, `backgroundColor` | removed — gap and tile backdrop are handled by CSS |

Immich config is now a single object:

| v1 | v2 |
|---|---|
| `immichConfigs: [{ … }]` | `immich: { … }` (array still allowed for multiple servers) |
| `activeImmichConfigIndex` | `activeImmich` |
| `mode: "album"` (inside the entry) | `source: "album"` |
| `albumId: ["<id>"]` / `albumName: "Name"` | `album: "<id or name>"` — auto-detected |
| `numDaysToInclude` | `days` |
| `querySize` | `size` |
| `anniversaryDatesBack`, `anniversaryDatesForward`, `anniversaryStartYear`, `anniversaryEndYear` | `anniversary: { back, forward, startYear, endYear }` |
| `sortImagesBy` | `sort` |
| `sortImagesDescending` | `sortDesc` |

## Before and after

```js
// v1
config: {
  autoLayout: false, tileCols: 4, tileRows: 3,
  updateInterval: 10000, imageFit: "cover", overlayOpacity: 0.15,
  lightweightMode: true, enableVideos: true, videoMaxConcurrent: 1,
  immichConfigs: [{
    url: "http://immich:2283", apiKey: "KEY", mode: "album",
    albumName: "MagicMirror", sortImagesBy: "random"
  }]
}

// v2
config: {
  mode: "grid", cols: 4, rows: 3,
  interval: 10000, fit: "cover", dim: 0.15,
  performance: { lightweight: true },
  videos: { maxConcurrent: 1 },
  immich: {
    url: "http://immich:2283", apiKey: "KEY", source: "album",
    album: "MagicMirror", sort: "random"
  }
}
```
