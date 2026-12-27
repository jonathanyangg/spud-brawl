# Where the sounds come from

Every recording here is CC0 (public domain): free to use, no credit needed. The licence was read on each source page.

## Guns

Files are `public/snd/gun-<name>-<take>.v1.mp3`: mono, 44.1 kHz, 128 kbps (tails and far shots 96). The list the game loads is `TAKES` in `public/samples.js`; how they are mixed is `sfxShot` and `sfxReload` in `public/audio.js`.

Sources:

| Key | Source | Author |
| --- | --- | --- |
| FFSL | [The Free Firearm Sound Library](https://opengameart.org/content/the-free-firearm-sound-library) | Ben Jaszczak, Brian Nelson, Kevin Heras, Matthew Nanney |
| JO | [Gun reload sounds](https://opengameart.org/content/gun-reload-sounds) (made with airsoft guns) | Joaken |
| HR | [Handgun reload sound effect](https://opengameart.org/content/handgun-reload-sound-effect) | zer0_sol |
| SR | [Shotgun reload sound effects](https://opengameart.org/content/shotgun-reload-sound-effects) | zer0_sol |
| BSB | [BigSoundBank](https://bigsoundbank.com) | Joseph Sardin |
| FNX | [FN FNX .45 Tactical, SilencerCo Osprey](https://freesound.org/s/693855/) | areniporgen |
| 1911 | [Springfield Armory 1911 Operator, suppressed](https://freesound.org/s/827945/) | areniporgen |
| 1911b | [1911 suppressed pistol shot](https://freesound.org/s/627087/) | Clutvh |
| TAC | [MacMillan Tac-50A1-R2, suppressed](https://freesound.org/s/737570/) | areniporgen |
| RPG | [RPG launcher, three shots](https://freesound.org/s/249298/) | klangfabrik |
| ROC | [Hobby rocket blastoff](https://freesound.org/s/730041/) | reg7783 |
| TUBE | [Inserting a rocket into an RPG-7](https://freesound.org/s/725401/) (foley, made with airsoft parts) | serøutōnin--deprivəd |
| MOS | [Mosin Nagant bolt action cycle](https://freesound.org/s/370345/) | Zott820 |

The freesound files are its 128 kbps mp3 previews.

| Files | From | What was done |
| --- | --- | --- |
| `gun-ar` 1-4 | FFSL AR-15: D_32P (near) and D_24P (mid) | close shot |
| `gun-smg` 1-4 | FFSL Carl Gustav M45: G_31P, G_20P | close shot |
| `gun-shotgun` 1-4 | FFSL Benelli Nova O_21P, O_17P; Winchester Model 12 K_22P, K_17P | close shot |
| `gun-sniper` 1-3 | FFSL Tikka W_29P, W_24P; Mosin Nagant M_21P, M_26P | close shot |
| `gun-<gun>-tail` 1-2 | the same guns' mid-distance recordings | the open-air echo only, from 30 ms after the shot, evened out and faded |
| `gun-<gun>-far` 1-2 | the same guns' mid-distance recordings | cut above 1.5 kHz, evened out: a shot from a long way off |
| `gun-smg-sup`, `gun-ar-sup` 1-3 | FNX, 1911, 1911b; the action is BSB 1988, 1989, 1991; the AR has a dulled AR-15 report under it | suppressed shot |
| `gun-shotgun-sup` 1-3 | TAC, 1911, 1911b, with a dulled Nova report under it | suppressed shot |
| `gun-sniper-sup` 1-3 | TAC, with a little of 1911 and 1911b in takes 2 and 3 | suppressed shot |
| `gun-sup-tail` 1-2 | TAC; 1911b | echo of a suppressed shot |
| `gun-rpg` 1-3, `gun-rpg-far` | RPG shots 1 to 3, with ROC's burn over the near ones | launch and whoosh |
| `gun-knife` 1-4 | BSB [0573](https://bigsoundbank.com/whoosh-2-s0573.html) (three swings), [0128](https://bigsoundbank.com/sword-through-the-air-s0128.html) | cut to the swing |
| `gun-mag-out` 1-3 | JO rifle, JO pistol, HR | cut out |
| `gun-mag-in` 1-4 | JO rifle, HR, BSB [1989](https://bigsoundbank.com/gun-loading-2-s1989.html), [1990](https://bigsoundbank.com/gun-loading-3-s1990.html) | cut out, some slowed 10 to 15% |
| `gun-bolt-catch` 1-2 | JO rifle, JO pistol | cut out |
| `gun-rack` 1-3 | HR, BSB [1985](https://bigsoundbank.com/pistol-cocking-2-s1985.html), [1986](https://bigsoundbank.com/pistol-cocking-3-s1986.html) | cut out |
| `gun-shell` 1-4 | SR First Shell, Subsequent Shells (two parts), Shell in Chamber | cut out |
| `gun-pump-back`, `gun-pump-fwd` 1-2 | SR Rack, JO shotgun | the two halves of a pump, apart, to match the hands |
| `gun-bolt-up`, `-back`, `-fwd`, `-down` 1-2 | MOS | one move of the bolt each |
| `gun-tube`, `gun-latch` 1-2 | TUBE | cut out |
| `gun-dry` 1-2 | BSB [1992](https://bigsoundbank.com/pistol-cocking-hammer-1-s1992.html), [1994](https://bigsoundbank.com/pistol-disarming-hammer-1-s1994.html) | the click of an empty gun |

BSB 1988 and 1991 are [gun-loading-1](https://bigsoundbank.com/gun-loading-1-s1988.html) and [gun-loading-4](https://bigsoundbank.com/gun-loading-4-s1991.html).

Close shots: the near microphone (the crack) and the mid one (the thump) lined up on the shot and added, lows raised, the part after the crack brought up, faded out within 0.2 to 0.45 s, and every take set to the same loudness. Reload sounds: low cut at 90 Hz, a little more body, set to the same loudness by their loudest 30 ms.
