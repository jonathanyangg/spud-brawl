# Battle royale: everyone starts equal

**The rule.** Nothing unlocked, bought or levelled up outside a match changes any number inside it. Everyone lands with
the same knife; every gun is decided by the chest it came from. Uniforms and camos still show, because they only change
looks.

**What was wrong.** Guns you picked up got your own unlocked attachments. Your three perks worked (faster reload, less
blast damage, tighter hip fire, faster sprint). One callsign hits 1.5x as hard, an easter egg that stays on purpose. Bots and new players got none of it.

## How other games do it

| Game | How guns get good | For | Against |
|---|---|---|---|
| Warzone, loadout drops | You buy or claim a crate with the build you made at home | You play your favourite gun | Whoever unlocked more has more. Players [argue about how early it comes][cx1], and it can [push everyone to one best build][vg]; levelling guns first "is a chore" that keeps new players away |
| Warzone, Black Ops Royale (2026) | No loadouts. Each gun has set parts and its rarity says [how many are on: one at Common, two, three and so on up to five][wc]. Kits found in the match raise the rarity | "Without loadouts, everyone is on equal footing", [says its director][xb]. No sorting through a bag | You don't choose the parts |
| Blackout (2018) | Every part is separate loot; it [goes on the gun if the slot is free, else into your bag][bo] | Lots of choice | Lots of bag work |
| Apex Legends | Loose parts, plus ready-built guns; the best are [gold or from care packages, with everything on][ea] | Strong guns are worth a fight | Many small things to learn and pick up |
| PUBG | Loose parts, very strong things in care packages | Tense crate fights | Fitting parts took so long that it [added automatic fitting][pg] |
| Fortnite | Rarity, then (2023) [parts by rarity][fn1] | Colour tells you how good it is | Once two guns of a kind could differ, players said they [no longer knew what they were looting][fn2], with no time to compare in a fight |

The lessons: leave home builds out, let rarity decide, keep the bag empty, and make a gun easy to read at a glance.

## What we chose

- **Set builds.** A chest gun is one of four builds: **Rush** (quick to aim and move), **Marksman** (range), **Quiet**
  (suppressed) or **Heavy** (low recoil, big magazine). Each build always has the same parts in the same order, so
  "Rare Quiet SMG" means one exact gun and you can learn them. The list is in `public/brguns.js`.
- **Rarity is the number of parts:** Common one, Uncommon two, Rare three, Epic four, Legendary five. The RPG takes no
  parts, so rarity only changes its numbers.
- **Seen before you take it.** The tag on a gun lists its parts, and they show on the gun where the model has them.
- **Parts kits.** About three chests in ten also hold a kit. Hold a gun, press E: it goes up one rarity and gets the
  next part of its build. One press and nothing to carry, so a Common gun you like can still become a great one.
- **The supply drop** is the contested prize: an Epic or Legendary gun, and now a kit too. The map shows it to everyone.
- **No perks, for anyone.** Finding perks was the other option. In matches this short they'd be one more thing to
  explain and pick up, so we left them out.

**Keeping Legendary in check.** Rarity used to add up to 35% damage and 20% faster reloads. With five parts on top, luck
would decide fights: a Legendary sniper already killed with one body shot. Damage now tops out at +12% and reload at 12%
faster. At every rarity an AR needs five body shots and a sniper two; an SMG needs eight, or seven at Legendary. Most
parts also cost something, so a better gun is easier to use rather than twice as deadly.

**Left as a room setting:** Heal on kill is the same for everyone in the match, so it stays.

**Not copied:** loadout crates and buy stations. With about 12 players and short rounds, one early crate would settle the match.

Sources, checked December 2026. The two callofduty.com pages and the GameSpot page would not load in full, so those
points come from search excerpts of them.

[cx1]: https://www.charlieintel.com/call-of-duty-warzone/warzone-players-slam-latest-loadout-drop-change-ahead-of-season-3-173242/
[vg]: https://www.videogamer.com/news/warzone-remove-feature-stale-meta-prevention
[wc]: https://callofduty.com/guides/warzone/avalon
[xb]: https://news.xbox.com/en-us/2026/03/13/how-black-ops-royale-reviving-fan-favorite-call-of-duty-experience/
[bo]: https://www.callofduty.com/blog/2018-09/loot-logic-a-scavengers-field-guide-to-blackout
[ea]: https://www.ea.com/games/apex-legends/news/showdown-patch-notes
[pg]: https://www.gamespot.com/articles/new-pubg-ps4-and-xbox-one-update-adds-an-apex-lege/1100-6468132/
[fn1]: https://dexerto.com/fortnite/how-fortnite-weapon-mods-work-attachments-explained-2412527
[fn2]: https://charlieintel.com/fortnite/fortnite-players-slam-complicated-weapon-mods-in-chapter-5-290538

## Contested pickups

An updated Battle Royale room orders pickups at the relay. Each item has one
identity across clients. Opening the same chest twice still produces one set
of items. When two players want the gun, the relay accepts the first valid
request it sees. The winner waits one round trip before equipping it. This
avoids rolling back shots, reloads or swaps after a disputed pickup.

- All players opt in at join. The leader's match lock activates ordering if
  every peer supports it. Mixed rooms at lock and offline games retain the
  original immediate pickup behavior.
- Chest contents use the same seeded roll on the relay and clients. A dropped
  weapon keeps its actual magazine count, including zero. The relay records
  observed sources and validates the match, item slot, type of request and
  remaining quantity. Clients still determine proximity, capacity and the
  location of drops.
- Requests include the amount already collected. Grants return the new
  cumulative amount, or -1 for a whole gun or kit. Repeated replies have no
  additional effect. A partial pickup leaves the balance on the ground.
  If the player's chosen slot changes in transit, the item drops back into play.
- The room keeps up to 512 sources and 2,048 grant records until unlock.
  The relay stops accepting additions at those limits. The record survives
  a leader change and lets a returning socket replay events missed during
  the interruption. An early supply grant also applies when the crate lands.
  Restarting the server or losing the entire room discards this history.

Run `node --test tools/lootrelaycheck.mjs` for ordering and compatibility.
With Playwright available, run `node tools/vehiclematch.cjs --loot` and
`node tools/vehiclematch.cjs --inventory` sequentially for multiplayer checks.

## Returning to an Island squad

- A locked BR room includes the count of cached peer updates in its join
  reply. The relay sends those updates in order. Until they arrive, the
  returning client holds off on declaring a winner, ending a knock for lack
  of teammates, and starting a rematch. Ordinary bleeding continues.
  Older relays omit the count and retain their previous timing.
- An eliminated player can watch teammates, switch views, check the map,
  ready up or leave. A downed teammate remains watchable until eliminated.
  A new round clears old bot targets and ignores late match updates.
- The new host resumes surviving bots from the last received snapshot.
  An optional inventory at bot row index 23 carries the equipped slot,
  ammunition, supplies, landing age, knock credit and packed guns.
  A transfer interrupts healing and revival without spending supplies.
  An older host provides no complete inventory, so promotion keeps the
  starting knife without awarding extra ammunition.

Run `node --test tools/botkitcheck.mjs` for inventory compatibility and
`node tools/vehiclematch.cjs --spectate` for the three-client test. Run the
vehicle scenarios one at a time because they share a local relay port.

## Final circles and placement

- Storm updates keep their nine-field prefix. New hosts append phase, time
  until the next damage pulse and a pulse counter. On promotion, interpolate
  the remaining shrink from the last received position. Older hosts supply
  enough information to infer the phase from the target radius.
- The half-second damage schedule continues while the online pause menu is
  open. A fully suspended browser can miss simulation time. On receiving a
  fresh update it can catch up one missed pulse, avoiding a burst of old
  damage. At zero radius even the center is exposed.
- Offline matches resolve the entire storm pulse together. Solos and
  rooms missing the required client support recheck surviving sides locally after
  180 ms. Longer delays can still split those results.
- In supported squad matches the relay announces a common
  result. It uses the locked seats and each player's own elimination
  status. A player cannot send a winner, squad assignment, or XP amount.
  The relay still relies on clients to simulate health. It waits 600 ms
  after only one side remains to include late mutual eliminations.
- A disconnected finalist has five seconds to return before the relay
  can decide without them. A silent connected player keeps their last
  reported status. No leader vote is required. If the initial roster
  never completes, the relay falls back to the local rules after 15 s.
  The result can be replayed while the room is locked. Unlocking, losing
  the entire room or restarting the server discards it.
- With bots, all players must support the bot roster protocol. The relay
  and browsers use the same squad fill rules. Lock the first complete
  live set of bot IDs against the expected team counts. Only the current
  simulator can report deaths, using the complete roster. A missing
  row cannot eliminate a bot and a subsequent live row cannot revive it
  in the standings. This does not independently verify damage.
- If the simulator returns to the lobby or stops sending updates for
  five seconds, an active teammate or opponent with the matching bot IDs
  can take over bots and the storm. Room controls stay with the leader.
  The substitute runs until another handoff or the next round. A sleeping
  human retains their last status. A fully suspended room cannot advance.
  When all humans leave for the lobby with multiple bot teams left,
  release the unfinished round without declaring a winner.
- When no side survives, the result is a draw. Everyone receives the usual
  match XP and nobody earns the win bonus. Squadmates share placement even
  when eliminated earlier. Placement uses the surviving sides observed at
  elimination. The scoreboard's Sq column identifies squad membership.

Run `node --test tools/stormcheck.mjs` for timing and compatibility and
`node tools/vehiclematch.cjs --endgame` for five local clients, a draw,
a 380 ms delayed elimination, reconnect, host migration, a lobby leader,
storm credit, XP and an offline center tie. Run
`node --test tools/finalscheck.mjs` for seat and relay rules and
`node tools/islandbandwidth.cjs` to measure an eleven-bot host's outgoing
JSON at a simulated 30 Hz. This excludes TLS and relay fanout.

Run `node --test tools/botfinalcheck.mjs` for roster and handoff rules.
Run `node tools/vehiclematch.cjs --botround` for a duo against two bots,
including an idle owner, a shrinking circle and a leader returning to lobby.
