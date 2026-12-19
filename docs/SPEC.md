# EVE icon service: specification

Version of this document: matches the code on `main`. Chinese version: [SPEC.zh-CN.md](SPEC.zh-CN.md).
Short overview for readers: [../README.md](../README.md).

This document has two parts. Part A is for developers who **use** the service. Part B is for developers
who **maintain** it.

## 1. Purpose and scope

### Goals

- Serve EVE Online type icons over plain HTTPS, by `typeID`, at a fixed URL contract.
- Depend only on CCP's own data (resource server and static data export). The generator code is vendored
  at a pinned commit and run in this repository's CI. Third-party release downloads are not used as a source.
- Offer several looks: the Old Style tech-tier badges (default), the current badges, current badges plus
  module and clone badges, and a plain icon with no badges.
- Allow free badge combinations on the plain icon, any item drawn as a blueprint original or copy, and several sizes.
- Update itself after game patches.

### Non-goals

- No 512 px output. Source icons are 64 px; renders are not used.
- No redirect or fallback to CCP's image server. A missing icon is a `404`.
- No accounts, API keys, rate limiting or write endpoints.
- Not a commercial service. See section 12.

---

# Part A: using the service

Base URL of the reference deployment: `https://eve-icons.itworks.cc`; your own is the `workers.dev` address or the domain you set in `ICON_DOMAIN` (section 10). In this document it is written `{base}`.
All endpoints accept `GET` and `HEAD`; other methods return `405` with `Allow: GET, HEAD`.

## 2. Icon URLs

```
{base}/[{style}/]{typeID}_{size}[_{variant}].png[?overlays=…][&add=…][&badges=…]
```

| Part | Values | Default |
|---|---|---|
| `style` | `old`, `new`, `bonus`, `clean` | `old` (when the segment is left out) |
| `typeID` | positive integer, up to 9 digits | required |
| `size` | `32`, `64`, `128`, `256`, and `512`, `1024` if `MAX_SIZE` allows | required |
| `variant` | `bpo`, `bpc` | the type as it is |

Examples: `/34_64.png`, `/new/34_64.png`, `/clean/34_128.png`, `/648_64_bpc.png`.

### 2.1 Styles

| Style | What is drawn |
|---|---|
| `old` | Old glossy tech-tier badges, on the item's own tech tier. |
| `new` | Tech-tier badges as the game shows them today. |
| `bonus` | `new` plus module-slot badges and Alpha/Omega clone badges. |
| `clean` | No badges. This is the base for custom combinations. |

Presets (`old`, `new`, `bonus`, `clean` without parameters, size 64) are files produced by the generator
and returned as stored. Everything else is drawn by the Worker.

### 2.2 Sizes

Source icons are 64 px. Size `64` is the stored image. Other sizes are resampled, so `128` and above
are enlarged, not sharper.

The code supports every size CCP's image server offers: `32`, `64`, `128`, `256`, `512`, `1024`. The Worker
variable `MAX_SIZE` (in `wrangler.toml`, `[vars]`) sets the largest size it serves; larger sizes return `400`.
It must be one of those six values; anything else, or unset, means `256`. The same limit applies to icons and
badges, and `/openapi.json` lists the sizes of the running deployment. See section 11 for the CPU cost.

### 2.3 Variants: `_bpo` and `_bpc`

`_bpo` shows the item with the blueprint original look, `_bpc` with the blueprint copy look.

| Item | `_bpo` | `_bpc` |
|---|---|---|
| Blueprint | stored icon | stored copy icon, or `404` if it has none |
| Reaction formula | stored icon | `404` |
| Relic | `404` | `404` |
| Any other item | drawn | drawn |

A drawn blueprint look is: CCP's blueprint background, the item icon, CCP's blueprint overlay added on
top, then badges. Items that have a 3D render have icons that fill the whole square, so the background
shows little on them.

### 2.4 Custom badges (`clean` only)

`overlays` and `add` only work on the `clean` style; on another style they return `400`.
They can be combined. Both lists are comma separated, at most 16 entries, case-insensitive.

- `overlays=…`: draw badges **that belong to the item**. An entry is a family (`meta`, `module`, `clone`) or
  a single badge name. A badge the item does not have is skipped. `meta-t1` is drawn on items that have no
  other tech-tier badge. `none` or an empty value draws nothing.
- `add=…`: draw the named badges **whatever the item is**, in the order given, after the item's own.
  Later badges cover earlier ones in the same corner. Unknown names return `400`.
- `badges=old|new`: which badge artwork to use. Default `old`.

Position of a badge on the 64 px icon follows its family: `meta` top left (0,0), `clone` top right (48,0),
`module` bottom right (48,48). Badges are 16×16 and are drawn before resizing.

Examples:

- `/clean/2048_128.png?overlays=meta,module&badges=new`
- `/clean/648_64.png?add=meta-faction,clone-omega`
- `/clean/648_64_bpc.png?add=meta-t2`

### 2.4.1 Standalone badges

```
{base}/badges/{badge}_{size}[?badges=old|new][&crop]
```

Returns one badge alone as a transparent PNG (`{base}/badges/meta-t2_64.png`, `{base}/badges/clone-omega_128.png?badges=new`).
The canvas is the same square as an icon and the badge sits where it sits on an icon (`meta` top left,
`clone` top right, `module` bottom right), so the image can be laid over an icon of the same size
without any offset. Sizes are those of section 2.2; the badge artwork is 16×16 on a 64 px canvas, so
other sizes are a resampled copy. Names are those in `/badges.json`; an unknown name returns `404`, an
unsupported size, badge set or `crop` value `400`.

Add `crop` (or `crop=1`) to get only the artwork, without the empty canvas: the badge is 16×16 at size `64`, 8×8 at
`32`, 32×32 at `128` and 64×64 at `256`, i.e. scaled exactly as it would be on an icon of that size.

### 2.5 Badge names

Names are `meta-*`, `module-*` or `clone-*`. The live list is at `{base}/badges.json`.

| Name | Meaning |
|---|---|
| `meta-t1`, `meta-t2`, `meta-t3` | Tech I, II, III |
| `meta-faction`, `meta-deadspace`, `meta-officer`, `meta-storyline` | Faction, Deadspace, Officer, Storyline |
| `meta-abyssal`, `meta-aberrant`, `meta-academy`, `meta-nes`, `meta-timelimited` | Abyssal, Aberrant, Academy, New Eden Store, time-limited |
| `meta-structure-t1`, `meta-structure-t2`, `meta-structure-faction` | Structure tech tiers |
| `module-high`, `module-medium`, `module-low`, `module-rig`, `module-subsystem` | Module slot |
| `clone-alpha`, `clone-omega` | Alpha and Omega clone |

## 3. Other endpoints

| Path | Response |
|---|---|
| `/`, `/openapi.json` | The whole API as one OpenAPI 3 JSON document (paths, parameters, enums for styles, sizes and badges, error responses, links to this spec and the licence note). Built from the same constants the Worker uses, so it cannot drift from the code. Start here if you are a tool or an agent. `Cache-Control: public, max-age=3600`. |
| `/build.json` | `{ "build": number, "generatedAt": ISO time, "types": { "<style>": count } }`: the game build the data was made from. |
| `/badges.json` | `{ "badges": { "<name>": "<meaning>" } }` |
| `/types/{typeID}.json` | `{ "typeId": number, "kind": "bp"\|"re"\|"rl"\|null, "blueprintCopy": boolean, "badges": string[] }`. `kind`: `bp` blueprint, `re` reaction formula, `rl` relic. `badges` are the item's own badges. `404` if the type is unknown. |

## 4. Errors

Errors are plain text (`text/plain; charset=utf-8`), one line, with the status code below. They carry no cache headers.

| Status | When |
|---|---|
| `400` | Size not in the list (the message lists them); `overlays`/`add` on a style other than `clean`; unknown or malformed badge name (the message lists valid names); more than 16 entries; `badges` not `old` or `new`. |
| `404` | Unknown path; the type has no icon; the variant does not exist for this type (see 2.3); unknown type on `/types/`. |
| `405` | Method other than `GET` or `HEAD`. |
| `503` | The blueprint artwork is missing from storage (data not yet synced). |

## 5. Caching and headers

- Images and `/badges.json`: `Cache-Control: public, max-age=604800, stale-while-revalidate=86400`.
  Icons almost never change, so a week keeps most requests off the Worker. Trade-off: URLs carry no version,
  so after a new build a browser or edge cache may show the old image for up to 7 days (plus up to a day while
  it revalidates). There is deliberately no purge procedure, so nothing needs a token. A client that needs a
  fresh image sooner can add a throwaway query parameter it controls, or revalidate (`Cache-Control: no-cache`).
- `/types/…`: `Cache-Control: public, max-age=86400, stale-while-revalidate=604800`.
- `404` responses: `Cache-Control: public, max-age=300`, so a missing icon is not asked for again at once.
  Other errors carry no cache header.
- `/build.json`: `Cache-Control: public, max-age=300`.
- Every response: `Access-Control-Allow-Origin: *`.
- Every image carries an `ETag`: for a stored 64 px preset the file name in storage, otherwise a hash of the drawn
  bytes. `If-None-Match` with a matching tag returns `304` with no body.
- The Worker keeps drawn images in the Cloudflare Cache API. The key is the normalized URL: `overlays` entries
  sorted, `add` entries in order (order matters), `badges` set. Equivalent requests share one entry.
- After a game patch, URLs stay the same and browsers may serve the old image for up to a week. Use `/build.json`
  if a client needs to bust its own cache.

## 6. Integrating a frontend

Build the URL from the type ID and the size you need. Use the nearest size the deployment serves (`32` to `256`
by default; see `MAX_SIZE`); asking for more than 64 does not add detail.

```ts
const BASE = import.meta.env.VITE_ICON_SERVICE_BASE ?? 'https://eve-icons.itworks.cc';

export function iconUrl(typeId: number, size: 32 | 64 | 128 | 256 | 512 | 1024 = 64, opts: { style?: string; bpc?: boolean } = {}) {
  const style = opts.style && opts.style !== 'old' ? `${opts.style}/` : '';
  return `${BASE}/${style}${typeId}_${size}${opts.bpc ? '_bpc' : ''}.png`;
}
```

EVE-Multitool: set `VITE_ICON_SERVICE_BASE=https://eve-icons.itworks.cc` (no trailing slash). The hook that builds
URLs is `src/api/eis/eis.ts`; it uses `{base}/{typeID}_{size}.png` and the `_bpc` suffix. If the page sets a
Content Security Policy, add the host to `img-src`:

```
img-src 'self' data: https://eve-icons.itworks.cc
```

If you read `/build.json` or `/types/…` from the browser, also add the host to `connect-src`. CORS is open.
Respect the service's cache headers and do not request every type at startup; request what is on screen.

---

# Part B: maintaining the service

## 7. Architecture

```
CCP servers ──► icon generator (vendor/) ──► scripts/sync.ts ──► R2 bucket ──► Worker (src/)
                 runs in GitHub Actions
```

| Path | Role |
|---|---|
| `src/layout.ts` | Storage layout and URL contract, shared by the Worker and the scripts. |
| `src/route.ts` | URL parsing and validation; builds the cache key. |
| `src/compose.ts` | Drawing with `@cf-wasm/photon`: badges, blueprint look, resizing. |
| `src/worker.ts` | Request handling, storage reads, caching. |
| `src/openapi.ts` | Builds the OpenAPI document served on `/` from `layout.ts` constants. Update it when you add paths or parameters. |
| `scripts/` | `check-build.ts`, `sync.ts`, `index-builder.ts`, `store.ts`, `user-agent.ts`, `redact-logs.py`, `check-upstream.sh`. |
| `vendor/turtletools/` | Unmodified copy of the upstream generator at a pinned commit (`VENDOR.md`). |
| `assets/utility-list.txt` | CCP resources exported with the `clean` run (blueprint background and overlay). |
| `wrangler.toml` | Worker name `eve-icons`, no route (the domain comes from the `ICON_DOMAIN` variable, see README), R2 binding `BUCKET` to bucket `eve-icons`. |

Drawing arithmetic (`over`, `addWeighted` in `compose.ts`) reproduces the Rust `image` and `image-blend` crates
(single precision, truncation); blueprint looks were identical to a reference built from the vendored crates in 300 of 300 samples.
Keep it that way.

## 8. Storage layout (R2)

```
blobs/{file}.png                 icons named by content hash, shared by all styles, immutable
index/{style}/{n}.json           shard n = floor(typeID / 512): { "<typeID>": entry }
badges/{old|new}/{name}.png      16x16 badge artwork
assets/{bpo,bpo_overlay,bpc,bpc_overlay}.png   layers for the drawn blueprint look
meta/build.json                  { build, generatedAt, types: { style: count } }, written last
```

Index entry: `{ "i": "<icon file>", "k"?: "bp"|"re"|"rl", "c"?: "<copy icon file>", "o"?: ["<badge>", …] }`.
`k` marks types whose icon already has a special background (reaction formulas are checked before blueprints,
because the generator lists a blueprint icon for them as well). `o` (the item's own badges) is only in the
`clean` index. Shards are cached in a Worker instance for 5 minutes.

The sync writes blobs first, then badges and assets, then changed shards, then `meta/build.json`, so a reader never
sees an index that points at missing files. It refuses to publish a style with fewer than 20,000 types. Old blobs are never deleted.

## 9. Automation

| Workflow | Trigger | What it does |
|---|---|---|
| `ci.yml` | push, pull request | Type check and tests (no network, no credentials). |
| `sync.yml` | daily 11:30, 13:00 and 16:00 UTC; manual (`force`) | `check` job: read CCP's client build (`eveclient_TQ.json`), compare with `meta/build.json`. If changed (or `force`), `generate` job: build the generator, run it for `new`, `old` (`--old_overlays`), `bonus` (`--module_overlays --clone_overlays`) and `clean` (`--external_overlays`, plus the blueprint export), then run `scripts/sync.ts`. A full run takes about 25 minutes; downloads of CCP data are cached between runs. |
| `deploy.yml` | push to `main` touching `src/**`, `wrangler.toml`, `package*.json`; manual | Type check, tests, `wrangler deploy`. |
| `upstream-check.yml` | weekly (Monday 06:17 UTC); manual | Compares the pinned upstream commit in `vendor/turtletools/VENDOR.md` with upstream. If the vendored directories changed, opens one issue labelled `upstream-update`, or edits that issue in place if it is still open; closes it when the pin is current. Never changes vendor files. |

The 11:30 UTC run is shortly after the daily downtime. The later runs cover a new build that was not published yet.
Requests to CCP use a User-Agent in the form `eve-icons/<version> (<contact>; +https://github.com/<owner>/eve-icons)`
as the [ESI guidelines](https://developers.eveonline.com/docs/services/esi/best-practices/#user-agents) ask. The version comes from `package.json`.

Updating the vendored generator: see `vendor/turtletools/VENDOR.md`; afterwards run `sync` once with `force`.

Checkout in workflows uses `git init --object-format=sha256` and `git fetch` instead of `actions/checkout`, because
this repository uses the SHA-256 object format. To push, work in a clone created with `git init --object-format=sha256`.

## 10. Secrets and settings

Repository **secrets** (no repository variables are needed):

| Secret | Used by | Purpose |
|---|---|---|
| `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` | `sync.yml` | S3-compatible access to the bucket. |
| `CONTACT_EMAIL` | `sync.yml` | Contact address placed in the User-Agent. The repository is public: never write it in code, docs, tests or commits. The workflow masks it and `scripts/redact-logs.py` removes it from the kept log files. |
| `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` | `deploy.yml` | Deploy the Worker (edit rights for Workers scripts and routes, and DNS on the zone). |
| variable `ICON_DOMAIN` (optional) | `deploy.yml` | Hostname to serve the Worker on. Unset means the `workers.dev` address. The hostname must have no DNS record yet. |

Each secret is given only to the steps that need it. Because `R2_BUCKET` equals the repository name, GitHub may show
the repository name as `***` in logs; this is harmless.

`upstream-check.yml` uses the built-in token with `issues: write`.

## 11. Limits and known issues

- **Source size:** 64 px. 128 and 256 are enlarged. CCP's image server offers 32, 64, 128, 256, 512 and 1024 (PNG); the code supports all of them, but the default `MAX_SIZE` is 256. Resizing takes about 18 ms at 512 and 83 ms at 1024 (measured in Node), far above the 10 ms CPU of the free Workers plan, so those need the paid plan (30 s CPU): set `MAX_SIZE = "512"` or `"1024"` in `wrangler.toml` and deploy. Not measured on a real paid deployment.
- **CPU:** the free Workers plan allows 10 ms CPU per request. Measured in Node: drawing at 64 px about 0.2 ms,
  128 px about 1.6 ms, 256 px about 5.6 ms. Production requests for sizes 128 and 256, `_bpc`, and `add` were
  checked by hand after deployment and worked; the Cloudflare dashboard (Workers, `eve-icons`, Metrics) shows the real CPU time.
  If requests fail with error 1102, upgrade the plan or prebuild the common sizes.
- **Request quota:** the Worker is on a custom domain, so it runs for every request, including cached ones.
  The free plan allows 100,000 requests a day. The Cache API saves compute, not request count.
- **Faint blueprint look:** items with a 3D render have icons that fill the square, so the drawn blueprint background is faint on them.
- **`clean` base differs slightly:** for about 14,000 renderable types the `clean` icon is the 512 px render scaled down, not the
  game's 64 px icon. Presets therefore come from their own bundles; only custom combinations use `clean`.
  `clean` blueprint icons have the original badge painted out.
- **Missing source icons:** the generator reports a few types without an icon (at build 3778828: 82346, 82438, 95458).
- **Not verified in production:** behaviour under real traffic and the CPU margin at peak.

## 12. Licence and legal

Code in this repository is MIT (`LICENSE`). `vendor/turtletools/` keeps its own `LICENSE.md` (MIT, with the EVE Online
Developer License applying to some files). EVE Online and the EVE logo are registered trademarks of CCP hf.
The icons are CCP's assets used under the
[EVE Online Developer License Agreement](https://developers.eveonline.com/license-agreement): **non-commercial use only,
no fees for access**, keep CCP's notices, and do not imply CCP's endorsement. CCP can limit usage. Do not turn this service
into a paid product. See `NOTICE.md`.
