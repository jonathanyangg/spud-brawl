# Performance and shop decisions

## What changed on the test machine

I compared the original `next` client at `cfb29f2` with the revised client on the same four-core Linux cloud computer using headless Chromium 156 and software WebGL. Both runs used Auto, a 960 × 540 viewport at device scale 1, five bots, Depot free-for-all, 12 warm-up frames and 24 measured frames. The test alternates strafe keys and records wall-clock intervals between browser animation callbacks. All 24 samples showed movement in each run.

| Measurement | Original next | Revised next |
| --- | ---: | ---: |
| FPS | 0.273 | 4.608 |
| Median frame interval (ms) | 3,639 | 191 |
| 95th percentile frame interval (ms) | 4,881 | 374 |
| Median synthetic key to next moving frame (ms) | 3,639 | 191 |
| Last frame draw calls | 306 | 151 |
| Last frame triangles | 98,320 | 50,292 |
| 3D buffer | 960 × 540 | 576 × 324 |

The revised client delivered 16.9× the frame rate in this short test. The original Auto controller discarded intervals above one second and stayed on High. The revised controller reached Performance. It shades fewer pixels, simplifies surfaces, lowers soldier detail at distance and disables dynamic shadows. This comparison includes those visual tradeoffs.

### Release retest

After the cloud environment restarted I reran the original client and then the updated game on that machine. Each row uses 24 measured frames. Every row recorded movement on all 24. The original ran on High and the revised client reached Performance under Auto. Empty-page callbacks were near 60 Hz. Only the first two rows are a before-and-after comparison against the original branch.

| Map and mode | Bots | FPS | Median frame (ms) | p95 frame (ms) | Last draw calls | Last triangles |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original Depot FFA | 5 | 0.469 | 1,882.3 | 3,250.9 | 298 | 103,890 |
| Revised Depot FFA | 5 | 8.46 | 106.5 | 208.5 | 160 | 52,347 |
| Drydock FFA | 5 | 6.57 | 151.6 | 185.3 | 129 | 39,664 |
| Alcatraz before loot simplification | 5 | 3.94 | 238.2 | 312.7 | 405 | 389,357 |
| Alcatraz | 5 | 5.24 | 177.4 | 245.0 | 299 | 114,853 |
| Alcatraz | 19 | 4.73 | 201.2 | 277.4 | 384 | 155,563 |
| Alcatraz | 50 | 4.11 | 221.2 | 285.8 | 451 | 189,887 |
| Alcatraz after collision and coastline changes | 50 | 3.31 | 301.9 | 454.3 | 448 | 184,650 |

Depot delivered about 18 times as many frames per second on this software renderer. Hardware, a short sample and changes in rendering detail all matter. These absolute results are still below smooth play. Alcatraz starts this test on the Cellhouse terrace with bots spread across loot and spawn sites. The blimp ride would otherwise hide most competitors. A crowded firefight in the open can be more demanding. The last 50-bot retest was slower even though it submitted slightly fewer triangles. Short runs on this shared machine cannot isolate the cause. There is no demonstrated full-frame speedup for that map from the collision changes.

The original Alcatraz navigation cache cleared all routes after 41 different destinations. With 50 agents this could trigger a fresh search on nearly every turn. On one repeated 50-route Node test with 46 destinations, the earlier implementation took 52–107 ms per pass. The new cache took 36.9 ms cold and 0.17–0.45 ms warm. This measures route lookup alone. Selecting opponents by distance before checking cover reduced visibility rays from 6,793 to 3,111 in 1,000 simulated scans with the same target choices.

### Can it sustain 60 FPS?

At 60 Hz each frame has 16.67 ms. For 120 Hz the budget falls to 8.33 ms. The cloud machine reported **ANGLE SwiftShader**, a software renderer. It has no exposed GPU. Its browser results establish a software baseline only. They do not establish a sustainable frame rate on integrated graphics or Apple Silicon.

I timed the simulation separately after indexing map geometry for movement and sight lines. Run `node tools/simbench.mjs` with Playwright. Each match advances through the first 40 seconds in fixed 60 Hz steps. The table covers seconds 15–40 and includes gameplay, HUD and bot logic. Drawing is off. Bot counts are at the start of the match and decrease during combat.

| Starting bots | Median update | 95th percentile | 99th percentile | Updates over 16.67 ms |
| ---: | ---: | ---: | ---: | ---: |
| 5 | 0.9 ms | 2.7 ms | 5.2 ms | 3 / 1,500 |
| 19 | 1.8 ms | 4.4 ms | 7.3 ms | 0 / 1,500 |
| 50 | 2.2 ms | 5.0 ms | 7.6 ms | 0 / 1,500 |

A preliminary run before the collision index saw 6.2 ms median and 16.9 ms p95 with 50 bots. Another browser test was active for part of that earlier run and the matches diverged, so the difference cannot be attributed to the index alone. Direct comparisons against a full collision scan passed 2,500 randomized cases, including parallel rays and points on box faces.

For release testing, use a hardware-accelerated browser. Measure a cold drop, the approach to the prison and a crowded indoor fight on a mainstream integrated GPU, the M5 and a phone. Check render resolution alongside p95 frame times and short stalls. A 60 Hz refresh cap can hide spare GPU capacity. On the current cloud machine, no full-render test reached 60 FPS.

The input measurement overlaps with frame time. It excludes device and display delay and cannot establish network round-trip latency. Empty pages measured 58–60 callbacks per second. A browser limited to 60 Hz can only show 10× as many distinct frames if the starting rate is at most 6 FPS. The M5's actual refresh rate and GPU performance still need a local measurement.

To reproduce, see [the benchmark commands](../README.md#checking-frame-rate). On a Mac, keep the window size, power mode, browser zoom, game mode and bot count fixed. Compare F3 during play, after assets load. Use the same Chrome graphics acceleration setting for each measurement.

## Decisions and alternatives

| Decision | Why | Other options considered |
| --- | --- | --- |
| Base the changes on `next` | Preserve the Cold Front season, challenges, player cards, multiplayer cosmetics and branch-specific inventory behavior. | Add the pass to main or combine both branches' unrelated gameplay changes. |
| Keep all 50 tiers free | Existing saves track earned rewards separately from server-owned purchases. No player loses progress or pays for a previously free tier. | Add a paid track or sell tier skips. |
| Paint pass patterns in one worker | Prioritize selected 3D previews. Use a temporary palette while the original 96 px swatch or 256 px pattern loads. Keep a main-thread fallback for restricted browsers. | Generate all patterns synchronously when opening the pass or ship pre-rendered images. |
| Limit the camo panel to two scrollable rows | Leave the price and unlock text visible when free and purchased skins fill the panel. | Shrink every tile or allow the grid to cover the description. |
| Start desktop Auto at Medium and aim for 60 FPS | Limit the initial Retina workload while keeping texture detail. Use several frames to avoid switching on one long stall. | Start at High, or always force the lowest detail. |
| Keep the lower material tier until a settings change or reload | Avoid repeated shader rebuilds and visible resolution changes during combat. | Increase detail again after sustained fast frames. |
| Cap 3D pixel counts and leave the HTML HUD sharp | Keep controls and text legible at a low GPU cost. | Lower the entire browser resolution or shrink the field of view. |
| Keep high-end antialiasing and logarithmic depth for High at startup | Other modes can reject hidden fragments early. Distant markings can flicker more in these modes. | Use the more expensive depth and antialiasing settings for everyone. |
| Disable dynamic shadows and simplify filtering on Low and Performance | Save lighting passes while retaining textured surfaces, the same maps, hitboxes and bots. | Use flat colours or reduce bot count. |
| Limit idle menu rendering and keep drag updates responsive | Leave more time for UI input. | Render every refresh or replace 3D previews with still pictures. |
| Use a 32 ms half-life for remote position smoothing | Follow the 30 Hz relay more closely. Poor connections may show more jitter. | Keep the previous 75 ms half-life or predict future positions. |
| Keep the existing coin amounts and USD test prices | Avoid silently changing real-money pricing. Review before launch. | Direct cash sales per skin or different pack sizes. |
| Add a teal digital uniform and warm nebula camo at 500 coins each | The smallest pack buys either one. Both are cosmetic and use existing texture tools. | Premium-only bundles or higher individual prices. |
| Show previews and offer Get coins in the purchase dialog | Let players see the exact skin and shortfall. Buying coins never automatically spends them. | Separate storefront or automatic purchase after checkout. |
| Use Stripe Checkout, signed webhooks and account-specific receipts | Keep card data off the game server and only report verified credit. | Embedded payment forms or inferring success from a balance change. |
| Keep real payments off until the service origin and credentials are configured | Prevent an unconfigured site from taking payments. | Use request headers to choose the payment return address. |

See [the launch checklist](../SETUP.md) for account setup, webhook events, pricing, refunds, terms and test steps.

## Island, movement and multiplayer decisions

| Choice | Reason | Alternatives considered |
| --- | --- | --- |
| Add Alcatraz to Battle Royale, keeping Spud Island | Preserve existing matches and give players a choice of pace. | Replace Spud Island or allow both islands in arena modes. |
| Replace the square coast with a 189 m long island and a nine-metre ridge | Give the prison a silhouette from the ferry, cover against long shots and a walkable route from the docks. | Retain the flat arena, or build a full-scale geographic replica with much longer rotations. |
| Use one height profile for terrain, drops, sight lines and movement | Keep a bullet and a player's feet on the same side of a hill. | Render-only cliffs, stepped boxes or a separate physics engine. |
| Keep players on the shore and constrain the storm and supply drops | Preserve the existing Battle Royale rules while opening up both headlands. | Swimming, falling damage at the shore or a continuous perimeter wall. |
| Wind a service road between sandstone exposures and scrub | The first ridge still looked like a grass ramp. The road gives the approach a visible route. | A straight staircase or an uninterrupted cliff. |
| Give the ferry quay a concrete edge, timber fenders, mooring posts and a pilot boat | Separate man-made waterfront from exposed shore. | A natural rocky ledge or an enclosed container terminal. |
| Keep the background hills low with a thin layer of sea haze | Keep the landmarks legible from the air and hide the underside of the sky panorama. | A close mountain ring or a flat open horizon. |
| Shade waves with filtered ripples and a simplified bridge reflection | Stay within a single water pass. | Flat blue water or an extra reflected scene every frame. |
| Bake sun visibility and ambient occlusion onto static surfaces and draw soft contacts under players | Retain depth on Performance without updating a full shadow map. Higher tiers also have moving shadows. | Per-frame dynamic shadows everywhere or no shadows on Performance. |
| Set Drydock around a split ship, with an overhead crane and connected walkways | Give short matches contrasting protected and exposed routes on a smaller map. | Another island or a warehouse with a flat centre lane. |
| Let bots select any visible enemy from touchdown | Remove a 25-second bot truce and a 15% distance discount for humans. Squad protection and lower priority for downed targets remain. | Preserve a looting grace period for all, or keep the old human preference. |
| Make the Cellhouse the center, with four climbs, two crossing tunnels, galleries and a roof opening | Players can contest height or rotate through ground-level cover. | One defended high perch or a single open prison hall. |
| Use weathered plaster, teal steel, rust red, cool haze and warm sunlight | Distinguish landmarks in silhouette and by material. | Tropical colors or dark night lighting. |
| Use fixed ferry, bridge and headlands, with a walkable perimeter | Keep boat simulation, swimming and extra physics out of the match. | Drivable boats, a swimmable coast or an invisible wall. |
| Make the full-map drawing buffer match the square display | Keep markers and clicks aligned even if a browser initially reports a rectangular viewport. | Resize a rectangular canvas in CSS. |
| Use a real Arctic soldier for the posed detail view and require loaded rigs for the aerial | Verify the same geometry used in play and make the scale clear. | Use a fixed capture delay or force every distant character to maximum detail. |
| Keep weapon motion running under a scope | Avoid replaying the draw or recoil when lowering the scope. | Freeze movement while hidden or restart it on exit. |
| Show seven callouts on the full map and a single location on the minimap | Let squads name a landing spot while leaving room for loot and player markers. | Constant world markers or unlabeled terrain. |
| Let bots aim initial drops at uncovered loot | Avoid landing on a roof when the chest is several floors down. Indoor loot stays in play. | Pick by horizontal distance only or remove indoor chests.
| Show the weapon model alone in narrow Gunsmith headers | Leave room for the profile. The coin counter remains available on other screens. | Shorten the model name or shrink the text.
| Use a real in-engine view on the selection card | Players can recognize the same routes from the air. | Painted key art or an overhead schematic. |
| Shorten the run of the upper Radio Hill stairs on Spud Island by 40 cm | Clear the landing at the lower rail while keeping both decks connected. | Move the rail or leave the approach obstructed. |
| Give weapons maritime model names, including Skiff 9, Breaker 12 and Farallon | Give the armory its own identity. Class names stay in the inventory and Battle Royale loot. | Generic class names throughout or numeric identifiers. |
| Buffer one tap during the existing 100 ms sprint exit | Respect a short click and preserve weapon timing. Pause and switching weapons cancel it. | Discard taps or allow immediate sprint fire. |
| Drive footfalls, camera rise and weapon motion from distance | Keep them synchronized across frame rates. | Independent time-based bob or a fixed camera. |
| Give each weapon a damped recoil return that pivots at the sight | Keep the sight aligned with the shot ray. | Linear recoil decay or a moving reticle. |
| Carry guns across the chest during sprint, with less tilt for the launcher | Show the transition into firing at a glance. | Vertical carry or fully lowered muzzle. |
| Blend landing compression, shoulder recoil and lateral weight into the existing rig | Keep model downloads and level-of-detail budgets unchanged. | Additional animation clips or a new character model. |
| Reduce visual kick by 70% and suppress incidental movement in reduced motion | Preserve firing feedback and avoid sprint zoom. | Remove all feedback or leave full motion on. |
| Keep ordered WebSockets with negotiated compact snapshots | Reuse the hit checks, support existing clients and cut repeated event traffic. | Continue full JSON or switch to WebTransport immediately. |
| Batch movement for up to 8 ms on busier workers while sending events immediately | Reduce message processing under load. Moderate loads can see higher movement latency. | Send every pose immediately or use a fixed tick for all events. |
| Disconnect slow consumers and jitter reconnects | Bound queued data and spread out retry bursts. | Let old poses queue indefinitely or synchronize retries. |
| Assign whole rooms to optional workers on one host | Test process isolation without buying a fleet. Keep one process on the free service. | Thread every match, add FastAPI or start with a regional orchestration service. |
| Keep link measurements in F3 | Show the difference between graphics cost and network delay without permanent HUD clutter. | Always show a ping badge or use server-only telemetry. |
| Recommend 3 bots on Stackyard, 5 on Depot, Old Town and Drydock, 7 on Dunes, Frostbite and Highrise, and 11 on Spud Island | Short lanes need fewer enemies. Open terrain and tall buildings benefit from more encounters. | One default everywhere or a calculation based only on square metres. |
| Start solo Alcatraz with 19 bots and offer up to 50 | Twenty total participants offline keeps the 45 chests contestable and leaves the full crowd optional. This is a tuning choice, with no measured optimum on M5. | Start at the maximum, use 11 everywhere or automatically lower counts based on FPS. |
| Save manual choices per map and show each recommendation in the map list | A preference for a crowded prison should stay there. Preserve online rooms with bots switched off. | One shared preference or reset to the recommendation on every visit. |
| Fill whole squads within 51 seats on Alcatraz | A full team remains the unit of selection for duos, trios and squads. The human room limit stays at 12. | Partial final squads or a fixed 50 extra team bots regardless of size. |
| Spread crowded drops across unclaimed exterior loot and use open spawns after it runs out | Reduce piles of bots racing for the same ten boxes. | Keep the original ten candidates or put chests on every landing spot. |
| Start the board on your own row and keep result buttons outside the list | All 51 solo competitors fit a scrolling list. | Shrink type or display only leaders. |
| Stagger sight scans and cache 64 pathfinding destinations | Spread CPU work and retain routes for a full roster. | Run all scans on one frame, evict all fields at once, or reduce simulation frequency. |
| Reduce distant loot detail while preserving beams, glows and moving lids | Remove screws and inner padding when smaller than a few pixels. Scopes bring back full detail. | Hide distant loot or use full geometry across the island. |
| Try 90% and 80% drawing-buffer dimensions before dropping a tier for moderate slowdowns | Keep the visible materials, lights and HUD. Recover one step after five seconds at 59 FPS or better, and wait 30 seconds after a failed recovery. | Fixed resolution, tier changes on every missed frame or temporal upscaling. |
| Index static colliders by neighbourhood for moves and a bounding volume tree for rays | Most walls are irrelevant to a particular step or shot. Moving vehicles stay in the live collision list. | Scan every collider, replace the physics engine or lower bot thinking frequency. |
| Show update time, p95 frame interval and renderer class on F3 | Help separate CPU-bound gameplay, software rendering and network problems. The readout is local. The 95th percentile uses the latest 20–300 foreground gameplay frame intervals with F3 open. Hiding the tab, pausing or closing F3 resets this sample. | Collect detailed hardware identifiers remotely or display only average FPS. |
| Frame the island from behind the airship and break up the far coast | Start with the landing zones in view. Keep the storm boundary distinct from distant peninsulas. | Random initial facing, a scripted flyover or a continuous ring of hills. |

See [multiplayer results and limits](multiplayer.md) and [the regional hosting plan](hosting.md).
