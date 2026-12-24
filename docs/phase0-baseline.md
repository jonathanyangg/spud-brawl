# Phase 0 baseline (soldiers branch, from dev 3b3e805)

Measured 2026-12-24 in the cloud dev container: headless Chromium with **software WebGL (SwiftShader), no GPU**,
960x540, offline bot match (free-for-all with 7 bots; Spud Island as a battle royale with 11 bots), after 4 s of play.
Draw calls and triangles are counted for the whole frame (world pass + first-person pass; `renderer.info.autoReset`
is now off and reset once per tick). Read the FPS only as relative numbers: SwiftShader is many times slower than
any real GPU. Phase 7 needs a real-laptop and phone measurement to compare against.

| Map | Mode | FPS (software GL) | Draw calls | Triangles | Geometries | Textures | Programs | Soldiers in view | Console errors |
|---|---|---|---|---|---|---|---|---|---|
| Depot | FFA | 6.3 | 903 | 11,858 | 25 | 24 | 8 | 7 | 0 |
| Old Town | FFA | 4.7 | 1,114 | 16,978 | 41 | 28 | 8 | 7 | 0 |
| Dunes | FFA | 4.0 | 1,504 | 19,608 | 120 | 33 | 9 | 7 | 0 |
| Frostbite | FFA | 2.7 | 1,273 | 18,177 | 35 | 31 | 8 | 7 | 0 |
| Stackyard | FFA | 4.3 | 724 | 9,542 | 50 | 33 | 8 | 7 | 0 |
| Highrise | FFA | 3.7 | 1,138 | 14,522 | 54 | 33 | 8 | 7 | 0 |
| Spud Island | BR | 0.3 | 1,874 | 39,180 | 61 | 35 | 8 | 5 | 0 |

Takeaways for later phases:
- **Draw calls are the bottleneck, not triangles.** Every map box is its own mesh (700 to 1,900 draw calls a frame at
  only 10k to 40k triangles). Each box soldier adds about 26 meshes, so 12 soldiers cost about 300 draw calls. A skinned
  soldier is one to three draw calls however detailed it is, so Phase 4 should *lower* the draw-call count. Merging map
  boxes per material (Phase 6/7) is the biggest performance win available.
- `npm test`: all ok. No console errors on any map.

Screenshots: one per map (kept outside the repo, shared in the session).

## The notes, checked against the code

Correct:
- three.js r128 is a global script from cdnjs (public/index.html); package.json has `three ^0.128.0` (0.128.0 installed)
  for tests; test.js swaps the cdnjs script for a local file when `THREE_JS` is set.
- Soldiers face -z with feet at y = 0. Hits use three fixed spheres, `HITS` (head y 1.67 r 0.22, body 1.25 r 0.34,
  legs 0.55 r 0.30, heights scaled by crouch/slide via `poseK`), tested in `hitscan()`, not against the mesh.
- `corpse()` uses `clone()` (stripping userData first); that won't carry a skeleton correctly.
- First-person guns and heal items are boxes in a separate `vmScene` with its own camera.
- Materials are mostly MeshLambertMaterial; maps are boxes with canvas-drawn textures.
- server.js sends `no-cache` for every file and knows only .html/.js/.css types; .glb (and .ktx2, .wasm, images) go out
  as application/octet-stream. There's also no gzip/brotli.

Wrong or incomplete:
- **24 boxes per soldier, not ~22.** The Armory preview adds 4 more to its own soldier (arms-at-sides and gloves).
- **userData has more fields than listed:** `tag` (name sprite, added by `setTag`) and `canopy` (battle-royale glider,
  added by `setCanopy` in modes/br.js) are attached later.
- **Some code depends on the box layout itself, not just userData**, so keeping the userData keys won't be enough:
  - zombies.js hides the gun with `u.aim.children.slice(4, 7)` (child *indices*);
  - armorypreview.js splits `u.aim.children` into gun vs arms by `material === u.gunM` and finds the glove by colour,
    then builds its own rest arms on `u.upper`;
  - the hit flash tints `u.vestM.emissive`; br.js's canopy is parented to the soldier group.
- **More users of soldierMesh than listed:** also netsync.js (online players), bots.js line 272 (the host's bots on
  other screens), the corpse source (`t.corpseSrc`) for remote/absent meshes, and `selfMesh` (your own body, seen in
  third person during the battle-royale drop).
- **Vehicle seating doesn't touch the soldier mesh** (vehicles.js only moves the entity; `e.seated` just stops
  footstep sounds), so it's lower risk than the notes suggest.
- **The dev base already has the stage-1 realistic look:** ACES filmic tone mapping (exposure 1.15), new
  hemisphere/sun light values, and desaturated map materials with a grime texture. Phase 1's colour-management work
  starts from that, not from the original look.
- tools/mapcheck.mjs loads three with `require('three')` (CommonJS) and fakes `document` for canvas textures; it'll need
  to move to an ES import with the upgrade.
