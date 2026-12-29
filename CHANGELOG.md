# Changelog

Versions follow [Semantic Versioning](https://semver.org/).

## 2.3.0 - 2026-12-28

### Security

- The image and video routes accept only asset IDs. Before, a crafted address let any device that could
  open the mirror read from Immich's API with the module's key, for example the list of albums.
  **Please update.**
- The helper takes its settings from `config.js` on the server, not from the browser. A device on the
  network could otherwise point it at another server, or make it reveal a key kept in `config.env`.
- Cookies and other headers from Immich are no longer passed on to the browser.
- Removed `axios` and `http-proxy-middleware`, along with the known vulnerabilities in their
  dependencies. The module now has no npm dependencies.
- The README explains how to keep the API key out of the browser. It used to say that this was always
  the case, which was wrong.

### Added

- Support for Immich v3.1 to v4: the date format of memories, and the new search filters and paging.
- `refreshHours`: new and deleted photos are picked up every 6 hours without a reload.
- Problems with Immich are shown on screen, and the module keeps retrying until Immich answers.
- Displays recover by themselves after MagicMirror² restarts.
- Hiding the module pauses it.
- Tests, a linter, continuous integration, and a demo that needs neither MagicMirror² nor Immich.

### Changed

- Photos are decoded before they are shown and fade in over the previous one, instead of over an empty
  tile. A photo that fails to load leaves the old one in place.
- Tiles no longer have a GPU layer each. In a full-screen mosaic this cut the composited area from about
  four screens to one.
- `imageExtensions` and `videoExtensions` apply only when you set them.
- Node.js 18 or later is required.

### Fixed

- `source: "memory"`, the default, failed on Immich v3.1 and later.
- Every photo of a large album is now shown before any repeats in a full-screen mosaic.
- `videos.maxConcurrent` could be exceeded, which used more and more memory on a Raspberry Pi. `0` now
  means that no video plays.
- `sort` treated `"taken"`, `"created"` and `"modified"` as the same thing.
- Photo dates could be a day off, depending on the display's time zone.
- Anniversary searches near New Year covered the wrong days.
- A photo that is in several albums is shown once.
- Several displays, or several copies of the module, no longer receive each other's photos.
- A scrolling wall left a black band at the bottom of the screen.

### Removed

- `performance.sizeCacheMax` and `performance.sizeCacheTtlMinutes` no longer do anything, and can stay
  in your configuration.

## 2.2.0 and earlier

See the [releases](https://github.com/enarciso/MMM-ImmichTileSlideShow/tags).
