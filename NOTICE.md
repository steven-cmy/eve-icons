# Notices

This file lists what in this repository is **not** covered by the MIT license in `LICENSE`, and what
you must keep and respect when you use or redistribute it.

## EVE Online

EVE Online, the EVE logo, EVE and all associated logos and designs are the intellectual property of
CCP hf. All artwork, screenshots, characters, vehicles, storylines, world facts or other recognizable
features of the intellectual property relating to these trademarks are likewise the intellectual
property of CCP hf. EVE Online and the EVE logo are the registered trademarks of CCP hf. All rights are
reserved worldwide. All other trademarks are the property of their respective owners. This project is
not endorsed by, and is not affiliated with, CCP hf.

The icons this project generates and serves, and the data they are generated from, are CCP's materials.
They are used under the [EVE Online Developer License Agreement](https://developers.eveonline.com/license-agreement).
Its conditions apply to anyone who runs or reuses this project. In particular (summary, read the
agreement for the exact terms):

- use is limited to non-commercial and non-profit purposes; do not charge for access to the service
  and do not sell what is built from these materials;
- keep CCP's notices intact, and do not present the project as CCP's or combine CCP's marks with others;
- CCP may change what is licensed and may set limits on usage;
- the materials come without warranty.

## TurtleTools (`vendor/turtletools/`)

An unmodified copy of [EVE-TurtleTools](https://github.com/SentientTurtle/EVE-TurtleTools) by
SentientTurtle, at the commit named in `vendor/turtletools/VENDOR.md`. Its own license, in
`vendor/turtletools/LICENSE.md`, applies there and must stay with the copy:

- MIT license, copyright (c) 2026 SentientTurtle, for most files;
- the EVE Online Developer License Agreement for `evestaticdata/src/sde/sqlite/invFlags.sql`,
  `evestaticdata/src/sde/sqlite/ramActivities.sql`, the data in `evestaticdata/src/hardcoded.rs` and most
  of `eveicongenerator/src/rsc/` (the badge and patch images), and for the materials the tool accesses.

The MIT license of this repository does not extend to the files that carry the EVE license.

## Libraries

Installed from npm, under their own licenses (see each package): `@cf-wasm/photon` and the
`photon-rs` image library it wraps, `@aws-sdk/client-s3`, and the development tools `wrangler`,
`vitest`, `typescript` and their dependencies.
