# Working on MMM-ImmichTileSlideShow

A MagicMirror² module that shows Immich photos and videos as tiles. It has two halves: a frontend in the
browser and a helper in MagicMirror²'s Node.js process. There is no build step.

## Commands

```bash
npm test        # node:test, no network needed
npm run lint
npm run demo    # the real module with a fake Immich, on http://localhost:8099
```

## Files

| File | Runs in | Does |
|---|---|---|
| `MMM-ImmichTileSlideShow.js` | browser | Layout, rotation, videos, scrolling |
| `configSchema.js` | both | Turns the user's config into one fixed shape, and rejects v1 configs |
| `node_helper.js` | server | Loads the photo list, retries, sends it to the display that asked |
| `immichApi.js` | server | Immich client, version differences, image and video proxy |
| `css/` | browser | Styles; also the transitions |
| `test/support/` | tests, demo | A fake Immich that is as strict as the real one, and a stand-in for MagicMirror² |

## Rules

- **No runtime npm dependencies.** Installing is a `git clone`. Dev dependencies are fine.
- **MagicMirror² broadcasts socket messages** to every open display and every instance of the module.
  Every message carries a `clientId`, and the frontend ignores the ones that aren't its own.
- **The media routes are open to the whole network and use the API key.** Accept only a UUID, and
  forward only the headers on the list. Never let anything from a request become part of an Immich URL
  unchecked.
- **Nothing a browser sends can be trusted, and it may contain secrets.** MagicMirror² fills in
  `**SECRET_...**` placeholders in messages to the helper. The helper takes only the display's ID and
  the number of the module copy from them, checks both, and reads the settings from `config.js` itself.
- **Never log or send the API key.** `config.js` holds it, so don't log whole configs either. Node quotes malformed keys and addresses in its own error messages, so don't pass those on.
- **Config changes must not break existing setups.** Keep accepting retired options. New ones need a
  default in `configSchema.js`, a row in the README and a line in `CHANGELOG.md`.
- **Immich's API changes between versions.** Put version checks in `immichApi.js` only, based on
  Immich's published OpenAPI spec for that version, and teach `test/support/fake-immich.js` the same
  rule so that the tests cover it.
- **Think of a Raspberry Pi showing this for months.** Clear every timer and listener in `stop()`, tear
  videos down with `_teardownVideo()`, animate only `opacity` and `transform`, and don't measure layout
  every frame.
- Photos keep their place in the pass: each is shown once before any repeats. `test/frontend.test.js`
  guards this.
- The module also runs without a `position`. Then `getDom()` is never called, and the frontend adds its
  own root to the page.

## Style

Two-space indentation and double quotes or single quotes as in the file at hand. Comments say why, not
what. The README has to pass the checks of the
[MagicMirror² module list](https://github.com/MagicMirrorOrg/MagicMirror-3rd-Party-Modules): keep the
`Installation`, `Update` and `Configuration` headings and their code blocks as they are.

Use made-up data in tests, screenshots and issues. No real photos, album names, addresses or keys.
