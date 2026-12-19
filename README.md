# eve-icons

[简体中文](README.zh-CN.md)

A small service that serves EVE Online item icons. Icons are generated from CCP's own data,
stored in a Cloudflare R2 bucket, and served by a Cloudflare Worker that can also draw badge
combinations and resize on request.

Full specification: [docs/SPEC.md](docs/SPEC.md)

## URLs

| URL | Result |
|---|---|
| `/{typeID}_{size}.png` | Icon in the default style (Old Style) |
| `/{style}/{typeID}_{size}.png` | Icon in a given style |
| `/{style}/{typeID}_{size}_bpo.png` | The type with the blueprint original look |
| `/{style}/{typeID}_{size}_bpc.png` | The type with the blueprint copy look |
| `/clean/{typeID}_{size}.png?overlays=…&add=…&badges=…` | Clean icon with the badges you choose |
| `/` or `/openapi.json` | The whole API as an OpenAPI 3 document, for tools and scripts |
| `/badges/{name}_{size}.png` | One badge alone, transparent, in its corner of the canvas |
| `/badges.json` | All badge names you can use |
| `/types/{typeID}.json` | Which badges a type has, and whether it is a blueprint |
| `/build.json` | Game build the files were generated for |

**Styles**

| Style | Content |
|---|---|
| `old` (default) | Old glossy tech-tier badges |
| `new` | Tech-tier badges as the game shows them today |
| `bonus` | `new` plus module-slot and Alpha/Omega badges |
| `clean` | No badges |

**Sizes** are `32`, `64`, `128` and `256`, plus `512` and `1024` when the deployment allows them (the setting
`MAX_SIZE`, see below). The source icons are 64 px, so 32 is a reduction and larger sizes are enlargements.
Other sizes return `400`.

**Largest size.** The code can produce every size CCP's image server offers (32 to 1024). `MAX_SIZE` in
`wrangler.toml` (`[vars]`) sets the largest one served. It is `256` by default, which fits the free Workers
plan (10 ms CPU per request). Raise it to `512` or `1024` only on a paid plan: resizing takes about 18 ms
at 512 and 83 ms at 1024.

**Blueprint looks.** For a blueprint, `_bpo` is the original (the same as the plain URL) and `_bpc`
the copy. For any other item they draw the blueprint look around its icon: the blueprint background, the
icon, then the blueprint overlay, plus the style's own badges. Reaction formulas have no copy, and relics
have neither look. Icons that fill the whole square (ships and other items that have a 3D render) hide
most of the background, so the look is faint on them.

**Custom badges** work on the `clean` style only, in two ways that can be combined:

- `overlays` draws the badges **that belong to the item**. It is a comma-separated list of badge
  families (`meta`, `module`, `clone`) or single badges such as `meta-t2`. A badge the item does not
  have is skipped. `meta-t1` is drawn on items that have no other tech-tier badge. `none` draws nothing.
- `add` draws the badges you name **whatever the item is**, in the order given, on top of the item's own.
  Later badges cover earlier ones in the same corner. Example: `add=meta-t2,module-high,clone-omega`.
- `badges` chooses the badge artwork: `old` (default) or `new`.

Badge names are `meta-*`, `module-*` and `clone-*`; the corner follows the prefix (`meta` top left,
`clone` top right, `module` bottom right). The list is also served at `/badges.json`.

| Name | Meaning |
|---|---|
| `meta-t1`, `meta-t2`, `meta-t3` | Tech I, II, III |
| `meta-faction`, `meta-deadspace`, `meta-officer`, `meta-storyline` | Faction, Deadspace, Officer, Storyline |
| `meta-abyssal`, `meta-aberrant`, `meta-academy`, `meta-nes`, `meta-timelimited` | Abyssal, Aberrant, Academy, New Eden Store, time-limited |
| `meta-structure-t1`, `meta-structure-t2`, `meta-structure-faction` | Structure tech tiers |
| `module-high`, `module-medium`, `module-low`, `module-rig`, `module-subsystem` | Module slot |
| `clone-alpha`, `clone-omega` | Alpha and Omega clone |

Examples:

- `/clean/2048_128.png?overlays=meta,module&badges=new`: the item's own badges, new artwork
- `/clean/648_64.png?add=meta-faction,clone-omega`: badges chosen freely
- `/clean/648_64_bpc.png?add=meta-t2`: any item as a blueprint copy with a chosen badge

An icon that does not exist returns `404`. Responses allow cross-origin use and may be cached by browsers for a
day.

## How it works

```
CCP servers ──► icon generator (vendor/) ──► scripts/sync.ts ──► R2 bucket ──► Worker (src/)
                 runs in GitHub Actions
```

- `.github/workflows/sync.yml` runs after the daily downtime (11:30 UTC, with retries at 13:00 and 16:00
  in case the new build is not published yet). It checks CCP's client build and, when it changed,
  generates the four styles and uploads only the files the bucket does not have yet. You can also run
  it by hand, with `force` to regenerate although the build number did not change.
- The generator is [TurtleTools' `eveicongenerator`](https://github.com/SentientTurtle/EVE-TurtleTools),
  copied into `vendor/turtletools/` at a fixed commit (see `vendor/turtletools/VENDOR.md`). It
  reads CCP's resource server and the static data export directly.
- The Worker reads the files from R2. Presets are returned as stored. Custom badges and other
  sizes are drawn with a WebAssembly image library and cached.

## Deploy your own

Fork or clone the repository to your own GitHub account, then follow these steps in order. You need a
Cloudflare account and, only if you want your own domain, a domain on Cloudflare.

1. **Create an R2 bucket** in Cloudflare and an R2 API token with read and write rights on it. The bucket name
   must match `bucket_name` in `wrangler.toml` (`eve-icons`); change one or the other.
2. **Add repository secrets** (Settings, Secrets and variables, Actions, Secrets):
   - `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`: the bucket and its token.
   - `CONTACT_EMAIL`: your address, only the address. The sync workflow builds the User-Agent it sends to CCP's
     servers from it, in the form the
     [ESI guidelines](https://developers.eveonline.com/docs/services/esi/best-practices/#user-agents) ask for:
     `eve-icons/<version> (<address>; +https://github.com/<owner>/eve-icons)`. The version is the one in
     `package.json`, so change it there when you release. The address is a secret: the workflow hides it in
     the logs and removes it from the kept log files. See `scripts/user-agent.ts`.
   - `CLOUDFLARE_API_TOKEN` (edit rights for Workers scripts, and for Workers routes and DNS on the zone if you
     use a domain) and `CLOUDFLARE_ACCOUNT_ID`: used by the deploy workflow.
3. **Fill the bucket first.** In the Actions tab run the `sync` workflow by hand with `force`. The first run
   generates all four styles and takes a while. Afterwards it runs by itself every day after CCP's downtime.
   GitHub does not run scheduled workflows on a fork until you enable workflows in its Actions tab.
4. **Deploy the Worker.** Run the `deploy` workflow by hand, or push a change to `src/` or `wrangler.toml` on
   `main`. It checks types and tests, then runs `wrangler deploy`. By hand: `npx wrangler deploy`.
5. **Optional: your own domain.** Without it the Worker is served on its `workers.dev` address,
   `https://eve-icons.<your subdomain>.workers.dev`. To use a domain, add the repository **variable** (Variables
   tab, not Secrets) `ICON_DOMAIN` with a hostname such as `icons.example.com`, then run `deploy` again. The
   hostname must be in a zone on your Cloudflare account and must not already have a DNS record: Cloudflare
   creates it, and the deploy fails with "already has externally managed DNS records" if one exists. Delete the
   old record and run `deploy` again. By hand: `npx wrangler deploy --domain icons.example.com`. With a domain
   set, `workers.dev` is turned off.
6. **Optional: larger sizes.** `MAX_SIZE` in `wrangler.toml` is `256`, which fits the free Workers plan.
   Set `512` or `1024` only on a paid plan (see "Largest size" above), then deploy again.

Check it: open `https://<your address>/648_64.png`, and `https://<your address>/build.json` for the build that is
stored. If the bucket is still empty the icon request returns `404`.

For local work:

```sh
npm ci
npm test
npm run dev     # local Worker; needs an R2 bucket binding, see wrangler.toml
```

Requirements: Node.js 24 (22.6 or newer works with `--experimental-strip-types`), `unzip`.

To try the sync without R2, point it at a directory:
`npm run sync -- --bundles <dir with old.zip new.zip bonus.zip clean.zip> --target dir:./store --build 1`

## Legal

Code in this repository is MIT licensed (`LICENSE`), except `vendor/`, which keeps its own license.
EVE Online and the EVE logo are the registered trademarks of CCP hf. All rights are reserved
worldwide. The icons are CCP's assets, used under the
[EVE Online Developer License Agreement](https://developers.eveonline.com/license-agreement), which
allows non-commercial use only: do not charge for access to a service built from this project.
See `NOTICE.md` for the full notices.
