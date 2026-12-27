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

A later release check on the revised client, after the island and movement changes, measured 8.52 FPS, 113.5 ms median and 132 ms p95 with all 24 movement samples, the same scene and resolution, and 59.0 idle callbacks/s. This was a separate run after the cloud environment restarted. The variation is one reason to avoid treating a short software-renderer test as a prediction for a Mac.

The input measurement overlaps with frame time. It excludes device and display delay and cannot establish network round-trip latency. Empty pages measured 58–60 callbacks per second. A browser limited to 60 Hz can only show 10× as many distinct frames if the starting rate is at most 6 FPS. The M5's actual refresh rate and GPU performance still need a local measurement.

To reproduce, see [the benchmark commands](../README.md#checking-frame-rate). On a Mac, keep the window size, power mode, browser zoom, game mode and bot count fixed. Compare F3 during play, after assets load. Use the same Chrome graphics acceleration setting for each measurement.

## Decisions and alternatives

| Decision | Why | Other options considered |
| --- | --- | --- |
| Base the changes on `next` | Preserve the Cold Front season, challenges, player cards, multiplayer cosmetics and branch-specific inventory behavior. | Add the pass to main or combine both branches' unrelated gameplay changes. |
| Keep all 50 tiers free | Existing saves track earned rewards separately from server-owned purchases. No player loses progress or pays for a previously free tier. | Add a paid track or sell tier skips. |
| Paint pass patterns in one worker | Prioritize selected 3D previews. Use a temporary palette while the original 96 px swatch or 256 px pattern loads. Keep a main-thread fallback for restricted browsers. | Generate all patterns synchronously when opening the pass or ship pre-rendered images. |
| Limit the camo panel to two scrollable rows | Leave the price and unlock text visible when free and purchased skins fill the panel. | Shrink every tile or allow the grid to cover the description. |
| Start desktop Auto at Medium and step down below 50 FPS | Limit the initial Retina workload while keeping texture detail. Use several frames to avoid switching on one long stall. | Start at High, or always force the lowest detail. |
| Keep the lower tier until a settings change or reload | Avoid repeated shader rebuilds and visible resolution changes during combat. | Increase detail again after sustained fast frames. |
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
| Add Alcatraz to Battle Royale, keeping Spud Island | Preserve existing matches and give 12 players a choice of pace. | Replace Spud Island or allow both islands in arena modes. |
| Compress landmarks into a 148 m playable square | Keep drop windows, travel and storm circles compatible with existing rules. This is an original layout inspired by the real island. | Follow the real coastline to scale or reuse the 240 m footprint. |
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

See [multiplayer results and limits](multiplayer.md) and [the regional hosting plan](hosting.md).
