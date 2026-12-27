# Spud Brawl

Arena shooter in the browser (three.js). Play vs bots offline, or online: browse public games or create a room
(public, or private and joined by code or invite link). Online rooms can have bots too.
Creating or joining a room opens its lobby: everyone in the room stands in a line-up with their uniform, camo and
level, grouped by squad or team, and everyone presses Ready: the match starts by itself three seconds after the last player is ready. To play
again with the same group you don't have to go back: once you're out (down for good in battle royale, spectating or
not, or on the match-over card) press Ready up (or Enter) right there, or Back to lobby and Ready there. The next
match starts once everyone in the room is ready, wherever they are, and drops everyone straight into play (no Play click).
The room's leader can hand the lead on or kick a player out (a kicked player can't rejoin that room). Anyone who joins while a match is on goes
straight in.

**Games:**
- **Free-for-all:** first to 20.
- **Team Deathmatch:** Blue against Red, 1v1 up to 5v5, first team to 15, 25 or 50. Bots fill the empty seats.
  Online, the room's creator picks whether players go on one team against bots, or get split evenly.
- **Domination:** Blue against Red over three flags, A, B and C. Stand in a flag's ring to take it (twice as long if
  the other team holds it; it pauses while both teams are in it). Every 2 seconds each flag your team holds scores a
  point; first to 150 wins. Team size and how players split work like Team Deathmatch, and bots play the flags.
- **Battle Royale:** one life. Everyone starts on a blimp that crosses the map: jump out over land, fall, open
  your glider and steer down. You land with only a knife, and everyone starts equal: your attachments and perks stay out
  (`docs/battle-royale-fairness.md`). A chest gun comes in one of four builds (Rush, Marksman, Quiet, Heavy) with one part
  at Common up to five at Legendary, and a parts kit (E, on the gun in your hands) takes it up a rarity. Chests (E) hold a gun, ammo for it and sometimes a bandage
  or medkit (B or N; it takes a few seconds standing still; moving cancels it), and sometimes frags (G to throw). X drops
  the gun in your hands. Pick Solo, Duos, Trios or Squads, and for team play how many squads are in the match. Alcatraz fits up to 25 duos, 17 trios or 12 four-person squads. Other maps fit up to 12 soldiers. Online, players in the same room fill squads in the order they
  join and bots fill the rest (or, with No fill, you play your squad short); a party of 2 to 4 always shares one squad,
  so a room of two can play Duos, Trios or Squads but not Solo. Squadmates can't hurt each other. While a squadmate is
  still standing, what would kill you knocks you down instead: you crawl, can't shoot or heal, and bleed out unless a
  squadmate holds E over you for 5 seconds (you get up with 30 HP); whoever finishes you gets the kill. The last squad
  standing wins, and once you're out you spectate your squad (Space for the next one), with their heals and revives
  shown on the bar under the crosshair. The inventory (Tab) has Drop buttons to leave a pack of ammo, a heal or a frag
  at your feet for a squadmate. Heal on kill (+25 or +50 HP per elimination) is an option. Reloads use the ammo you carry, you can hold the
  knife and three guns, and whoever goes down drops what they had. Bots play by the same rules: they pick up the ammo,
  heals and frags they're short of, run guns dry, and throw frags. About 75 seconds after the drop the blimp comes back
  for a second pass and drops a supply crate on a parachute. The map shows its route, a ring where it will land and a countdown, and a marker
  in view shows how far away it is. Inside: one Epic or
  Legendary gun with extra ammo, a parts kit, a medkit, bandages and frags. The storm closes in over five phases, sized to the
  map, and starts after the drop. A minimap shows the circle, the blimp's route and chests near you. Last one
  standing wins.
- **Zombies** (co-op waves), **Gun Game**, **Moon Knives** (knives only, low gravity), **Snipers Only** (one body shot
  kills), and a solo **Aim Trainer**. With accounts on, Aim Trainer (hits, then accuracy) and Zombies (wave, then kills)
  have leaderboards: anyone can open them from the menu, and signed-in players' runs go up, keeping each player's best.
- **Frost Fest** (limited-time event, through January 10, 2027): free-for-all on Frostbite in falling snow, with slick
  ground everywhere, against 7 bots on hard (fixed, offline and online). Only a win unlocks the Frost Fest uniform for good; it stays after the event ends and
  syncs with a cloud save. The dates live in `EVENT` in `public/config.js`; outside them the menu hides the mode.

**The military-shooter layer** (`public/modes/cod.js`, all names our own):
- **Killstreaks**, in modes where you respawn (not Gun Game or Battle Royale): kills in a row without dying earn
  **Spud Scan** (3: every enemy on your minimap, and your team's, for 25 s), **Tater Strike** (5: six shells rain down
  where you aim) and **Peel Plating** (7: 150 armour until you go down). Use one with the killstreak key (V). An earned
  one keeps until you use it, even if you die.
- **Minimap in every mode** with opponents: teammates in green, and enemies as red dots for a moment after they fire an
  unsuppressed gun (or all of them under a Spud Scan).
- **Medals** with bonus XP: First Blood, Double / Triple / Fury Kill, Revenge, Longshot, Headshot, On Fire (5 in a
  row), Unstoppable (10), and Captured A/B/C in Domination.
- **Killcam:** after you die in a mode where you come back, the camera watches from behind whoever got you, and the
  card says how much health they had left.
- **Perks** (Armory, Loadout tab; not in Battle Royale): one from each of three slots. Quick Peel (reload 30% faster) or Thick Skin (40%
  less explosive damage); Root Ghost (never a red dot or on an enemy scan) or Starch Rush (killstreaks need one kill
  fewer); Steady Spud (tighter hip fire) or Long Legs (sprint 10% faster).

**Maps:** each one has its own file in `public/maps/`. All have several levels, tunnels or covered passages, and jump
pads (step on the glowing pad and it throws you up onto a ledge or roof).
- **Depot:** a rail yard with container stacks and catwalks, a station platform with a tunnel inside, a train you can
  run through and across, a gantry crane, a signal box, a three-storey office and a warehouse.
- **Old Town:** a fountain square between two tall houses, a bell tower, a town wall with gatehouses, a garden terrace
  over a vaulted tunnel, row houses, an inn, and a covered market.
- **Dunes:** desert canyons split by rock ridges, with ruins, tunnels through the ridges and a walkable ridge top.
- **Frostbite:** a slippery frozen lake (you slide on ice), a snow hill with tunnels and an ice cave, a research station,
  log cabins with lofts, a frozen waterfall and a ski lift.
- **Stackyard:** a small container yard: stacks two and three high, containers you run through, catwalks, a crane.
- **Highrise:** a city block: a parking garage, walk-ups with fire escapes, a plaza over an underpass, an elevated
  train line and an office tower.
- **Drydock** is a ship repair yard with a split hull, gantry walks and an open cargo hold.
- **Alcatraz** is a 189 m long Battle Royale island. Climb the switchback from the ferry quay, take the tunnels through the ridge or cross the recreation yard. Open **M** for seven named landmarks.
- **Spud Island:** a 240 m island for battle royale (and only battle royale), ringed by sea cliffs: Spudville (houses, a chapel, a bell tower),
  Radio Hill, Mash Farm (a barn with a loft and a silo, and a red tractor anyone can drive:
  walk up and press use to get in, steer with the movement keys, press use again to get out), Peel Fort on a plateau, Fry Port (stacked containers, a crane,
  a lighthouse) and Tater Camp, with woods, fields and lone huts between them.

### Bot recommendations

Choose **Play → Map → Alcatraz** to switch to Battle Royale, or open `/?map=alcatraz` on the test host and press **Play** for a solo match. Both islands are available from the standard map picker. Event playlists with fixed maps keep their own rules.

In the map picker the number beside a map is its suggested bot count. The **Bots** row shows the actual setting.
Solo Alcatraz supports **50 bots** in addition to human players. The room still accepts at most 12 humans.
The Play menu remembers manual bot picks per map. When a room leader changes maps, the new map starts at its
suggestion unless bots are off. Squad games size whole squads and let humans take seats. Other team modes use team size.

| Maps | Suggested bots |
| --- | ---: |
| Stackyard | 3 |
| Depot, Old Town, Drydock | 5 |
| Dunes, Frostbite, Highrise | 7 |
| Spud Island | 11 |
| Alcatraz | 19 |

Bots and zombies find their way round walls on a ground grid (`public/nav.js`), change floors by the stairs and
jump pads, and zombies climb walls to reach anyone above them.

**Online netcode:** the server only relays. Each player owns their own health. The room's host (whoever has been
in it longest) runs the bots and the battle royale storm, and puts them in its updates; if the host leaves, the next
player takes the bots over where they were.

```
npm install
npm start        # http://localhost:3000
npm test         # progression + economy logic, pathfinding, relay, /api, headless browser
node tools/mapcheck.mjs   # every map: spawns, stairs, jump pads, connected ground
```

`npm test` runs the game in headless Chromium if Playwright is installed (skipped otherwise). three.js is an npm
dependency (pinned in `package.json`): the server serves it from `node_modules` at `/vendor/three@<version>/` and fills
that version into the import map in `index.html`, so no CDN is needed. Run `npm install` after changing its version.

See the [visual study](docs/realism.md) for the character pipeline and rendering references. With Playwright installed, `node tools/rockcard.mjs` renders Alcatraz and the full soldier model to `tools/out/`. Pass `drydock` to capture the shipyard.
After changing either map’s geometry or sun direction, run `node tools/bake.mjs rock` or
`node tools/bake.mjs drydock` and include the updated PNG. The dimension test catches changes
to atlas size. A moved wall can change shadows without changing dimensions.

## Checking frame rate

Use **Settings → Graphics → Auto** for adaptive detail or **Performance** for the lowest GPU load.
The HUD stays at display resolution. High restores full detail. Reload after switching into or out of High
to also change multisampling and depth-buffer mode, which WebGL fixes when it creates the canvas.
Press **F3** (Fn + F3 on some Macs) during a match for FPS, active tier and internal resolution. The frame p95 line shows the 95th percentile of the last 300 visible gameplay frame intervals, starting at 20 samples. At a steady 60 Hz, expect about 16.7 ms. The renderer label identifies known software or GPU implementations and reports unknown if the browser hides it. Update time covers gameplay and HUD work before rendering. It also shows the soldier load state and rig count, plus WebSocket round-trip time, protocol, download rate and messages per second when online.

With the server running locally and Playwright Chromium available, run these separately from the checkout root.

```sh
BASE_REF=cfb29f2 FRAMES=24 node tools/framebench.mjs
FRAMES=24 node tools/framebench.mjs
MAP=rock BOTS=19 FRAMES=24 node tools/framebench.mjs
BASE_REF=5cc580e MAP=rock BOTS=50 FRAMES=48 node tools/framebench.mjs
MAP=rock BOTS=50 FRAMES=48 node tools/framebench.mjs
FRAMES=32 node tools/renderbench.mjs  # fixed camera, no simulation, six image comparisons
node tools/simbench.mjs   # fixed 60 Hz updates with rendering off, starts its own local server
MAP=drydock FRAMES=24 node tools/framebench.mjs
```

The render-only benchmark freezes the same match at the Cellhouse. It times an idle callback, the world, first-person arms and weapon, and both passes with and without visibility culling. It reads pixels outside the timed loop. This isolates rendering costs on the machine running the tool. It cannot establish an absolute FPS limit for another browser or GPU.

The frame benchmark runs a seeded 960×540 Depot match with five bots, warms up for 12 frames and then
alternates A and D. It measures browser frame intervals and time from a synthetic key event to
the next animation callback with movement. That timing excludes physical input, display scanout and
network delay. Set `DPR=2` for a Retina-sized buffer or `QUALITY=high` to pin a tier. For longer runs
compare similar gameplay states. The Alcatraz benchmark skips the ride and places the player on the Cellhouse terrace with bots on foot at chest and spawn sites. Drydock uses a free-for-all spawn. Combat, asset loading and browser scheduling can change results.

## Layout

- `server.js` serves `public/`, the API and the room directory. `match-gateway.js` routes WebSockets at `/ws` to a room owner. `relay.js` and `snapshots.js` validate and forward updates. See [worker configuration, protocol and measurements](docs/multiplayer.md).
- `hitcheck.js`: the relay's light check on reported hits (see Netcode below)
- `api.js`: accounts, coins, daily spin, shop, Stripe Checkout and webhook, cloud save (`/api/...`; off until configured, see [SETUP.md](SETUP.md))
- `supabase/schema.sql`: the database (profiles, purchases, leaderboard scores, row level security, atomic spin/buy/credit/score functions)
- `public/game.js`: the game (rendering, physics, combat, loot, game types, starting and ending matches, the main loop)
- `public/player.js`: your input (mouse, keys, pointer lock) and each frame's movement, sliding, crawling and camera
- `public/menu.js`: the menus: main menu and server browser, the online lobby and ready-up, settings, controls, invite links
- `public/modes/`: one mode's own rules per file (`br.js`: storm, drop, chests, supply drop; `zombies.js`; `aim.js`), plus `runs.js`, the leaderboard run token and the over card's leaderboard line
- `public/bots.js`: bot brains, the roster, and the host's bots on everyone else's screen
- `public/netsync.js`: online play (the presence each game streams, other players' events, who hosts the room)
- `public/brguns.js`: battle royale guns: builds, parts by rarity, and their number on the network
- `public/hud.js`: the HUD, kill feed and scoreboard, XP banners, the battle royale minimap
- `public/ping.js`: pings (Z marks a spot or enemy for your squad or team; click the full map to ping there, dead or alive)
- `public/util.js`: small shared helpers
- `public/net.js`: WebSocket client, auto-reconnects
- `public/world.js`: the list of maps and loading one
- `public/kit.js`: the map-building kit: boxes, walls, floors, stairs, jump pads, textures
- `public/maps/*.js`: one file per map
- `public/nav.js`: the ground grid bots and zombies path on
- `tools/mapcheck.mjs`: builds maps in Node and checks spawns, stairs, pads and that the ground is all connected (`node tools/mapcheck.mjs [map] --png` also draws a top-down picture)
- `public/config.js`: weapons, movement speeds, bot skill, default key bindings
- `public/audio.js`: sound effects: which recording plays when, and generated ones until they've loaded
- `public/footing.js`: what's underfoot, for footsteps
- `public/music.js`: generated soundtrack (Web Audio, no files). Only the menu theme plays; matches have no music
- `public/progress.js`: XP, levels, unlock rules and attachment stats (pure logic, tested by `npm test`)
- `public/skins.js`: camo patterns drawn on a canvas, used on soldiers, guns and Armory swatches
- `public/front.js`: the Operator and Gunsmith screens (and the coin shop's looks when signed in)
- `public/armorypreview.js`: the Armory's 3D preview: the soldier, the gun, or the soldier holding it, depending on the tab
- `public/economy.js`: spin table, cooldown, coin packs, buy rules (pure logic, shared by server and client, tested)
- `public/boards.js`: the leaderboards and the scores they accept (shared by server and client)
- `public/account.js`: sign-in panel, coin balance, spin wheel, coin packs, cloud sync

## Controls

**Phones and tablets:** on-screen controls: a thumbstick on the left (push it all the way up to sprint), drag on the right
to look, hold Fire (drag it to aim while shooting), plus Aim, Jump, Crouch, Reload, Swap, Use, Throw, and in battle
royale Bandage, Medkit, Bag and Map. `public/touch.js`.

WASD move, Shift sprint, C crouch, Space jump, right-click aim down sights, 1/2/3 or wheel to switch weapon, G throw equipment, R reload. All rebindable under Controls.

Each gun has its own reload sound (mag out, mag in, charging handle; shells and a pump for the shotgun; the bolt for the sniper), and you hear other players' and bots' reloads where they stand. In modes scored by kills, taking yourself out (your own rocket or frag, a fall, the storm) still gives the kill to whoever hurt you in the last 10 seconds, or to your only opponent left.

**Settings** (sensitivity, aiming sensitivity, field of view, volume, music) and your **Loadout** open from the pause screen too, so you never have to leave a match. Weapon changes made mid-match apply when you next respawn.

## Weapons

Six weapons; you carry three: SMG, Shotgun, Sniper, AR, RPG (unlocks at level 6, splash damage, rocket-jumps hurt) and Knife (faster movement; the SMG also moves you 8% faster). One throwable: Frag, Stun (slows movement and aim; level 3) or Flashbang (whites out anyone looking at it; level 5).

**Slide:** press crouch while sprinting. **Slide cancel:** press crouch again (or jump) mid-slide to pop straight back into a sprint with the slide's speed. Chain them to move faster than a plain sprint.

## Progression

Every kill earns XP (more for headshots, frags and streaks), and every finished match adds a bonus, bigger for a win. There are 55 levels.

- **Uniforms** unlock as you level up and dress your soldier's legs and arms (other players see them online).
- **Camos** unlock per weapon from kills and headshots with it: Woodland, Desert, Urban, Tiger, Crimson, Gold (the RPG skips the headshot goals). Get Gold on any three weapons for Nebula.
- **Attachments** unlock by level; equip up to two per gun: Extended mag (+50% mag, slower reload), Laser sight (tighter hip fire), Suppressor (quiet shots, no muzzle flash, less range), Fast mag (30% faster reload).

Pick them in the **Armory** from the main menu. A preview beside the list shows what the open tab changes and updates as you change it (drag it to turn it): your soldier alone on the Soldier tab, the gun alone with its camo and attachments on a weapon tab, and on the Loadout tab your soldier holding your first weapon. The menu shows your level, XP bar and how many unlocks you haven't looked at yet.

Progress is saved in this browser's localStorage (key `spudbrawl-progress`). Without an account, a different browser or device starts from level 1, and clearing site data resets it.

## Battle pass

`public/pass.js` holds the whole season in one object: its name, dates, 50 tiers, 10 weeks of challenges and every reward. It touches no page, so `npm test` checks it. The screen is `public/passview.js`, the emblems and player cards are drawn in `public/emblems.js`, and the camo patterns in `public/patterns.js`. A worker paints pass swatches and prioritizes the selected 3D preview while the menu stays interactive.

- XP earned in matches counts toward the pass, and each week adds 7 challenges worth 20,000 XP. A week stays open until the season ends.
- Rewards only change looks: uniforms, gun camos, titles, emblems and player cards. They stay yours when the season ends, and anything you reached but did not claim is handed over at the start of the next one.
- There is no paid track. `PASS.premium` is off, and while it is off nothing about buying shows. Coins are not rewards either, because only the server may give coins.
- For a new season, move the old object into `PAST`, write a new one with a new `id`, and add its rewards to `ITEMS`.

## Accounts, coins and the shop

Off by default; [SETUP.md](SETUP.md) lists the steps and env vars that switch them on. Once on:

- **Sign in → Create account** uses your email and a password of at least 10 characters. Confirm the address in your inbox. Your callsign stays independent of your sign-in. The save with more XP wins when the game syncs.
- **Forgot password?** sends a reset link. Open it in the same browser. **Email me a link** still works for passwordless access. **Continue with Google** appears when configured. Public email delivery needs a mail provider. See [account setup](SETUP.md#1-supabase).
- **Coins** buy named, coin-only looks in Operator and Gunsmith. Uniforms include Rip Tide, Hazard and Toxic. Weapon camos include Solar Flare, Cherry, Carbon and Glacier (a bought camo fits every weapon). Friends see them online.
- **Daily spin**: one free spin every 24 hours for coins or a spin-only look (Golden Spud uniform, Lucky camo). Spins are never sold, and the odds are shown on the wheel.
- **Get coins**: three coin packs through Stripe Checkout.

The server decides everything that touches coins: it checks your Supabase token on every call, picks spin prizes and prices, and writes through atomic Postgres functions. Coin packs are credited only by Stripe's signed webhook, once per payment.

Music can be turned off in the menu; **K** mutes everything (rebind it in Controls).

## Online play

Pick **Online with friends**, type a room code, press **Join room**. **Copy invite link** gives a URL that drops friends into the same room. Up to 12 players per room. Whoever opens a room picks its game and map; everyone who joins plays those.

Each client owns its own health: shooters report hits, and the player who was hit applies the damage and announces their own death. That's fine for friends, but it trusts the clients, so the server browser labels public rooms casual. The relay checks a secret key on reconnects (nobody can take your seat with your public id) and rate-limits each socket. It also drops hit reports no real game could make: hits from a player who is down or in the lobby, from beyond the gun's range, for more than one shot of that gun can do, or for more damage over two seconds than its fire rate allows. That stops a lazily modified client, not a careful one.

In Zombies, one player runs the zombies for the room (the lowest player id still in the match) and streams them with their presence; everyone else sends their hits on zombies to that player. If they leave, the next player picks the zombies up where they are.

## Deploy

Any host that runs a long-lived Node process with WebSockets works (Render, Railway, Fly). Build: `npm install`, start: `npm start`. It listens on `$PORT`. Accounts and payments read `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and a required `SITE_URL` for checkout (see [SETUP.md](SETUP.md)). `TRUST_PROXY=1` makes the per-address connection cap use the proxy's `x-forwarded-for`; it's on by default on Render and off elsewhere, so set it on any other host that runs behind a proxy (Railway, Fly), and leave it off with no proxy in front.
