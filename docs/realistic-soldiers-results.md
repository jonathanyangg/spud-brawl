# Realistic soldiers: where it ended up (compare docs/phase0-baseline.md)

| | Baseline | Now |
|---|---|---|
| Draw calls, fixed view of each map without soldiers | 449-1,310 | 116-317 (Old Town, then upgraded, is about 260 with three soldiers) |
| Triangles, Old Town in a match | about 14,000 for the map | 90,000-130,000 high, about 47,000 low |
| Soldier | 24 box meshes | 10,221 / 4,463 / 1,599 triangles by distance, 2 materials |
| Posing 12 soldiers | - | 0.19 ms a frame (measured in the test container) |
| Download, first visit | - | about 5.9 MB uncompressed: three.js 2.1, soldier and arms 3.05, game 0.7 |
| Old Town surfaces and sky | - | 5.4 MB on medium/high, 2.3 MB on low |

Quality (Settings, Graphics): Auto, Low, Medium, High; see public/quality.js.

**Not measured:** frame rates on real hardware (60 on a mid-range laptop, 30 on phones). The test container draws in
software at 1-6 FPS, which says nothing about a real graphics chip.

**Animation:** the soldier model came with no clips, so there is no AnimationMixer; every pose is worked out in code.
Clips that would be needed to replace it: idle, walk, run and sprint in 8 directions, crouch idle/walk, slide, jump, land,
reload per weapon, knocked-down crawl, revive, death front/back, seated.
