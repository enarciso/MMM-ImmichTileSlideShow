<h1 align="center">MMM-ImmichTileSlideShow</h1>

<p align="center">
  Your <a href="https://immich.app/">Immich</a> photos and videos as a wall of tiles on
  <a href="https://github.com/MagicMirrorOrg/MagicMirror">MagicMirror²</a>.<br>
  One photo at a time, an even grid, or a mosaic that fits the screen exactly.
</p>

<p align="center">
  <a href="https://github.com/enarciso/MMM-ImmichTileSlideShow/actions/workflows/ci.yml"><img src="https://github.com/enarciso/MMM-ImmichTileSlideShow/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/badge/Immich-v1.106%20to%20v4-4250af" alt="Immich v1.106 to v4">
  <img src="https://img.shields.io/badge/npm%20dependencies-none-555" alt="No npm dependencies">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<p align="center">
  <img src="docs/screenshot-mosaic.png" width="800" alt="Mosaic mode filling a screen edge to edge: one large landscape near the centre, a tall photo on the right, a wide one along the bottom, smaller tiles around them, and a clock on top">
</p>
<p align="center">
  <img src="docs/screenshot-grid.png" width="396" alt="Grid mode: twelve equal tiles in four columns and three rows, each captioned with its date and album">
  &nbsp;
  <img src="docs/screenshot-frame.png" width="396" alt="Frame mode: a single photo filling the screen, with its date and album in the corner and a clock on top">
</p>
<p align="center"><sub>Mosaic, grid and frame modes, showing made-up photos.</sub></p>

- **Shows everything.** Albums of thousands of photos start after the first page loads, and every
  photo is shown once before any repeats.
- **Stays current.** New photos join and deleted ones leave without a reload, and "on this day"
  memories move on with the calendar.
- **Built for a Raspberry Pi.** Photos are decoded before they are swapped in, only one video plays
  at a time, and nothing is fetched faster than the screen can show it.
- **Works with any Immich from v1.106 to v4.** The version is detected for you.

## Requirements

- MagicMirror² 2.1.0 or later, running on Node.js 18 or later.
- An Immich server that the MagicMirror machine can reach, and an [API key](#api-key-permissions).

## Installation

```bash
cd ~/MagicMirror/modules
git clone https://github.com/enarciso/MMM-ImmichTileSlideShow
```

There is nothing to `npm install`. Add the module to `config/config.js` as shown below, then restart
MagicMirror².

## Update

```bash
cd ~/MagicMirror/modules/MMM-ImmichTileSlideShow
git pull
```

Restart MagicMirror² and reload the display afterwards. [CHANGELOG.md](CHANGELOG.md) lists what
changed.

## Configuration

Add this to the `modules` array in `config/config.js`:

```js
{
  module: "MMM-ImmichTileSlideShow",
  config: {
    mode: "mosaic",
    immich: {
      url: "http://your-immich-host:2283",
      apiKey: "${SECRET_IMMICH_KEY}",
      source: "album",
      album: "Family",
      sort: "random"
    }
  }
},
```

The module fills the background, so it needs no `position`. Without an `immich` block it shows
placeholder tiles, which is a quick way to check the layout. More complete setups are in
[examples/config.example.js](examples/config.example.js).

### Keep the API key out of the browser

By default, MagicMirror² sends what is in `config.js` to every browser that opens it. An API key written
there directly can be read by any device allowed to load the mirror. MagicMirror² 2.35 and later can
[hold it back](https://docs.magicmirror.builders/configuration/secrets.html):

1. Put the key in `config/config.env`:

   ```text
   SECRET_IMMICH_KEY=your-immich-api-key
   ```

2. Add this line of its own to the top level of `config.js`:

   ```text
   hideConfigSecrets: true,
   ```

3. Refer to it as `apiKey: "${SECRET_IMMICH_KEY}"`, as in the example above.

This has no effect with `cors: "allowAll"`. On an older MagicMirror², write the key in place of
`${SECRET_IMMICH_KEY}` and keep `ipWhitelist` tight.

### API key permissions

In Immich, open **Account Settings → API Keys** and create a key with only these permissions:

| Permission | Used for |
|---|---|
| `album.read` | Finding albums and reading their details |
| `asset.read` | Listing, searching and picking photos |
| `asset.view` | Thumbnails and videos |
| `asset.download` | The original file, when Immich has no thumbnail for it |
| `memory.read` | `source: "memory"` |

## Modes

| `mode` | What you get |
|---|---|
| `"mosaic"` (default) | Tiles of different sizes, matched to the shape of each photo, with a few large ones near the centre |
| `"grid"` | Exactly `cols` × `rows` equal tiles |
| `"frame"` | One photo at a time, full screen |

**Mosaic** works out its own columns, so it ignores `cols` and `rows`. Use `tileSize` to make tiles
bigger. When the browser fills the screen (`--kiosk` or F11), mosaic solves an exact layout for it: no
gaps, nothing cut off at the edge. Each photo goes to a slot close to its own shape, which may move it
a few places in the order but never skips it. If the detection gets your setup wrong, set
`fitToScreen` to `true` or `false`.

**Grid** on a 16:9 screen: `cols: 2, rows: 1` puts two photos side by side, `cols: 3, rows: 2` shows
six large tiles, and `cols: 4, rows: 3` shows twelve medium ones.

## Options

`featured`, `videos`, `captions` and `scroll` each take `true`, `false`, or an object with the settings
listed under them.

### Layout

| Option | Default | Description |
|---|---|---|
| `mode` | `"mosaic"` | `"mosaic"`, `"grid"` or `"frame"` |
| `cols`, `rows` | `3`, `2` | Size of the grid. `grid` only. |
| `tileSize` | `null` | Smallest tile width: `"small"` (240 px), `"medium"` (340), `"large"` (480) or a number. `null` adapts to the screen. `mosaic` only. |
| `fitToScreen` | `"auto"` | Fit the mosaic exactly to the screen. `"auto"` does so when the browser is full screen; `true` and `false` force it. |
| `fit` | `"cover"` | `"cover"` crops a photo to fill its tile, `"contain"` shows all of it |
| `dim` | `0.25` | How much to darken the photos so other modules stay readable, `0` to `1` |
| `fullscreen` | `true` | `false` shows the module inside a region; give it a `position` too |
| `heightPx` | `360` | Height when `fullscreen` is `false`. `0` leaves it to CSS. |

### Slideshow

| Option | Default | Description |
|---|---|---|
| `interval` | `10000` | Time between swaps, in ms. One tile changes at a time. |
| `transition` | `"fade"` | `"fade"` or `"slide"` |
| `transitionMs` | `600` | Length of the transition. `0` turns it off, which is the lightest setting. |
| `randomize` | `true` | Change a random tile each time; `false` goes through them in order |
| `staggerMs` | `250` | Delay between tiles when the wall first fills |
| `refreshHours` | `6` | How often to check Immich for new and deleted photos. `0` never checks. |

### Featured tiles, `mosaic` only

| Option | Default | Description |
|---|---|---|
| `featured` | `true` | Show a few double-size tiles near the centre |
| `featured.min`, `featured.max` | `2`, `3` | How many |
| `featured.shuffleMinutes` | `10` | Move them this often. `0` keeps them in place. |
| `featured.band` | `0.5` | How much of the screen, around the centre, they may use |

### Captions

| Option | Default | Description |
|---|---|---|
| `captions` | `false` | Show a caption on each tile |
| `captions.fields` | `["date"]` | Any of `"title"`, `"date"` and `"album"` |

### Videos

| Option | Default | Description |
|---|---|---|
| `videos` | `true` | `false` leaves videos out |
| `videos.maxConcurrent` | `1` | How many may play at once. The rest show a still frame and aren't downloaded. `0` shows stills only. |
| `videos.ratio` | `"4:1"` | Photos to videos |
| `videos.placement` | `"center"` | `"center"`, `"featured"` or `"any"` |
| `videos.preferFeatured` | `true` | Use a featured tile when there is one |
| `videos.centerBand` | `null` | Like `featured.band`, for videos |
| `videos.autoplay`, `videos.muted`, `videos.loop` | `true` | As in HTML. Browsers usually refuse to autoplay with sound. |
| `videos.preload` | `"metadata"` | `"none"`, `"metadata"` or `"auto"` |

### Scrolling

| Option | Default | Description |
|---|---|---|
| `scroll` | `false` | Move the wall slowly upwards, like film credits |
| `scroll.speed` | `18` | Pixels per second |

### Performance and filters

| Option | Default | Description |
|---|---|---|
| `performance.lightweight` | `false` | Load Immich's small thumbnails instead of previews |
| `performance.maxTiles` | `160` | Most tiles a mosaic may create |
| `imageExtensions` | `null` | Only show these image types, for example `"jpg,png"` |
| `videoExtensions` | `null` | Only show these video types, for example `"mp4"` |
| `debug` | `false` | Log more, and show layout details on screen |

### Immich

These go inside `immich`. To list several servers, make `immich` an array and choose one with the
top-level option `activeImmich` (default `0`).

| Option | Default | Description |
|---|---|---|
| `url` | required | Address of your Immich server |
| `apiKey` | required | See [API key permissions](#api-key-permissions) |
| `source` | `"memory"` | Where photos come from; see the next table |
| `sort` | `"none"` | `"none"`, `"random"`, `"taken"`, `"created"`, `"modified"` or `"name"` |
| `sortDesc` | `false` | Reverse the order. Ignored for albums sorted `"none"` or `"random"`, which start before the whole album is known. |
| `timeout` | `10000` | How long to wait for an answer, in ms |

| `source` | Shows | Its options |
|---|---|---|
| `"memory"` | Immich's "on this day" memories | `days` (default `7`): today and the days before it |
| `"album"` | One or more albums | `album`: a name, an ID, or an array of either. Names are case-sensitive. |
| `"search"` | Results of a search | `query`, `size` (default `100`, at most `1000`) |
| `"random"` | A random selection | `query`, `size` |
| `"anniversary"` | Random photos from around today's date in past years | `anniversary: { back, forward, startYear, endYear }` (default 3 days each way, last 5 years), `query`, `size` per year |

`query` is passed to [Immich's search API](https://api.immich.app/) as it is. With a `query` or
`queryAssetId` field inside it, `"search"` uses smart search, for example
`query: { query: "beach at sunset" }`.

## Raspberry Pi

```js
config: {
  mode: "grid",
  cols: 4,
  rows: 3,
  interval: 15000,
  performance: { lightweight: true },
  videos: { maxConcurrent: 1 },
  // ...and your immich block
}
```

If it still struggles, set `transitionMs: 0` and `videos: false`. MagicMirror² can also run on another
machine, leaving the Pi with only the browser.

**How it stays light**

- A photo is downloaded and decoded while the old one is still showing, so a swap is a single fade.
- A tile whose photo is still loading is left alone. A slow network slows the show; it doesn't pile up
  requests.
- Video elements are removed as soon as their tile changes, which frees the decoder and stops the
  download.
- Tiles don't get their own GPU layers unless the wall is scrolling.
- Everything stops while the module or the page is hidden.
- Thumbnails are cached by the browser, using Immich's own cache headers.

## Security

This module is meant for a home network. Don't put MagicMirror² on the internet.

- The browser never talks to Immich. It asks MagicMirror² for one photo or video by its ID, and nothing
  else can be requested that way. Cookies and other headers from Immich are not passed on.
- The API key reaches the browser only through `config.js`, and
  [can be kept out of it](#keep-the-api-key-out-of-the-browser). Give the key only the permissions above.
- Anyone who can open the mirror can see the photos it shows. `ipWhitelist` in `config.js` decides who
  that is.

Please report a vulnerability
[privately](https://github.com/enarciso/MMM-ImmichTileSlideShow/security/advisories/new), not in an issue.

## Troubleshooting

Problems are shown in the bottom left corner of the screen and in MagicMirror²'s log.

| What you see | What to do |
|---|---|
| "No Immich album named…" | Names are case-sensitive. The log lists the albums your key can see. |
| "Immich answered 401" or "403" | The key is wrong, or lacks one of the [permissions](#api-key-permissions). |
| "Can't reach Immich" | Check `url` from the MagicMirror² machine. The module keeps trying, so it recovers by itself. |
| A list of old option names | The configuration is from v1. See [Migrating from v1](#migrating-from-v1). |
| Videos show only a still frame | Either `maxConcurrent` videos are already playing, or the browser can't play the format. Immich can transcode it. |
| Tiles run off the screen in mosaic | The browser isn't full screen. Start Chromium with `--kiosk`, or set `fitToScreen: true`. |
| Tiles are too small | Set `tileSize: "large"`, or use `grid`. |

## Migrating from v1

v2 renamed most options. A v1 configuration isn't read; the screen lists each old option and its
replacement. [docs/migrating-from-v1.md](docs/migrating-from-v1.md) has the full tables.

## Development

```bash
npm install
npm test
npm run lint
npm run demo
```

`npm run demo` runs the real module against a made-up Immich, with no MagicMirror² or Immich needed.
Options go in the address as JSON, for example
`http://localhost:8099/?config={"mode":"grid","cols":4,"rows":3}`. The screenshots above come from it.

[AGENTS.md](AGENTS.md) explains how the code is laid out, for people and coding agents alike.

## Contributing

Bug reports and pull requests are welcome. Please include your Immich and MagicMirror² versions with a
bug, and run the tests and the linter before opening a pull request.

## License

[MIT](LICENSE)
