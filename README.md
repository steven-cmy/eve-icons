# eve-icons

[简体中文](README.zh-CN.md)

A small service that serves EVE Online item icons. Icons are generated from CCP's own data,
stored in a Cloudflare R2 bucket, and served by a Cloudflare Worker that can also draw badge
combinations and resize on request.

## URLs

| URL | Result |
|---|---|
| `/{typeID}_{size}.png` | Icon in the default style (Old Style) |
| `/{style}/{typeID}_{size}.png` | Icon in a given style |
| `/{style}/{typeID}_{size}_bpc.png` | Blueprint copy icon |
| `/clean/{typeID}_{size}.png?overlays=…&badges=…` | Clean icon with the badges you choose |
| `/types/{typeID}.json` | Which badges a type has, and whether it is a blueprint |
| `/build.json` | Game build the files were generated for |

**Styles**

| Style | Content |
|---|---|
| `old` (default) | Old glossy tech-tier badges |
| `new` | Tech-tier badges as the game shows them today |
| `bonus` | `new` plus module-slot and Alpha/Omega badges |
| `clean` | No badges |

**Sizes** are `32`, `64`, `128` and `256`. The source icons are 64 px, so 32 is a reduction and
128 and 256 are enlargements. Other sizes return `400`.

**Custom badges** work on the `clean` style only:

- `overlays` is a comma-separated list of badge families (`meta`, `module`, `clone`) or single
  badges such as `meta-t2` or `clone-omega`. `none` draws nothing.
- `badges` chooses the badge artwork: `old` (default) or `new`.
- A badge is only drawn if the type has it. `meta-t1` is drawn on types that have no other
  tech-tier badge.

Example: `/clean/2048_128.png?overlays=meta,module&badges=new`

An icon that does not exist returns `404`. Responses allow cross-origin use and are cached for an
hour.

## How it works

```
CCP servers ──► icon generator (vendor/) ──► scripts/sync.ts ──► R2 bucket ──► Worker (src/)
                 runs in GitHub Actions
```

- `.github/workflows/sync.yml` checks CCP's client build every hour. When it changed, it
  generates the four styles and uploads only the files the bucket does not have yet.
- The generator is [TurtleTools' `eveicongenerator`](https://github.com/SentientTurtle/EVE-TurtleTools),
  copied into `vendor/turtletools/` at a fixed commit (see `vendor/turtletools/VENDOR.md`). It
  reads CCP's resource server and the static data export directly.
- The Worker reads the files from R2. Presets are returned as stored. Custom badges and other
  sizes are drawn with a WebAssembly image library and cached.

## Setup

Requirements: Node.js 24 (22.6 or newer works with `--experimental-strip-types`), `unzip`.

```sh
npm ci
npm test
npm run dev     # local Worker; needs an R2 bucket binding, see wrangler.toml
```

To run the sync workflow, create an R2 bucket and an API token with edit rights on it, then add
to the repository:

- secrets `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`
- variable `USER_AGENT`: a string that names this project and a way to contact you. It is sent
  to CCP's servers.

Set `bucket_name` in `wrangler.toml` and deploy with `npx wrangler deploy`.

To try the sync without R2, point it at a directory:
`npm run sync -- --bundles <dir with old.zip new.zip bonus.zip clean.zip> --target dir:./store --build 1`

## Legal

EVE Online and the EVE logo are the registered trademarks of CCP hf. All rights are reserved
worldwide. All other trademarks are the property of their respective owners. The icons are
CCP's assets, used under the
[EVE Online Developer License Agreement](https://developers.eveonline.com/license-agreement).
The generator is by SentientTurtle; its license terms are in `vendor/turtletools/LICENSE.md`.
