# Realistic soldiers: where it ended up (compare docs/phase0-baseline.md)

| | Baseline | Now |
|---|---|---|
| Draw calls, fixed view of each map without soldiers | 449-1,310 | 116-317 (Old Town, then upgraded, is about 260 with three soldiers) |
| Triangles, Old Town in a match | about 14,000 for the map | 90,000-130,000 high, about 47,000 low |
| Soldier | 24 box meshes | 10,221 / 4,463 / 1,599 triangles by distance, 2 materials |
| Posing 12 soldiers | - | 0.19 ms a frame (measured in the test container) |
| Download, first visit | - | about 5.9 MB uncompressed: three.js 2.1, soldier and arms 3.05, game 0.7 |
| Surfaces and sky, the first time a map is played (medium/high, low) | - | Depot 4.0, 1.8 MB; Old Town 5.6, 2.4; Dunes 3.7, 1.5; Frostbite 5.1, 2.2; Stackyard 3.0, 1.4; Highrise 3.7, 1.7; Spud Island 6.9, 2.9 (many files are shared between maps, so later maps cost less) |
| Draw calls and triangles, high, three soldiers in view | - | 195-397 calls, 100,000-185,000 triangles on every map |

Quality (Settings, Graphics): Auto, Low, Medium, High; see public/quality.js.

**Not measured:** frame rates on real hardware (60 on a mid-range laptop, 30 on phones). The test container draws in
software at 1-6 FPS, which says nothing about a real graphics chip.

**Animation:** the soldier model came with no clips, so there is no AnimationMixer; every pose is worked out in code.
Clips that would be needed to replace it: idle, walk, run and sprint in 8 directions, crouch idle/walk, slide, jump, land,
reload per weapon, knocked-down crawl, revive, death front/back, seated.
