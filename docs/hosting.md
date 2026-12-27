# Hosting Spud Brawl for 100,000 players

**Keep Node.js and WebSockets for now. Separate the game server from the web API, make each match belong to one server, and reduce bytes per player before buying a large fleet.** FastAPI is a reasonable choice for an independent Python service if the team needs one. Replacing the current HTTP layer would leave the room routing, bandwidth, fairness and browser rendering problems in place.

This review describes the baseline at `3c75c2b`. The [implementation update and new benchmarks](multiplayer.md) cover subsequent work on snapshots, backpressure, reconnects and routing within one host. Multi-host placement and authoritative simulation remain planned. See the [actual measurements](relay-results.jsonl), [load test](../tools/relaybench.mjs), [client performance comparison](performance-and-shop.md) and [interactive traffic model](traffic-calculator.html). Download the HTML and open it locally. It needs no network connection.

## Size the audience first

| What “100k” means | Example calculation | Capacity implication |
| --- | --- | --- |
| Registered accounts | No play schedule given | No reliable number of simultaneous matches |
| 100,000 daily active players | 30 multiplayer minutes each per day ÷ 1,440 minutes | 2,083 online on average. At an assumed 4× peak, about 8,334 online and 695 full or nearly full rooms |
| 100,000 concurrent multiplayer players | 12 humans per room at most | At least 8,334 rooms, or about 16,667 at six per room |

These examples assume everyone is in multiplayer. Offline matches do not use the relay. People browsing rooms, signing in or buying coins still generate separate API and database load. Use the peak in each region, mode and party size for placement. Use actual player-hours for the budget.

## What will break first

1. **Two instances can create two copies of the same room.** [server.js](../server.js) stores rooms, host order, bans and reconnect seats in a process-local Map. [net.js](../public/net.js) connects to the page host. Any instance can accept the same code. A cookie keeping one browser on one server cannot ensure that friends on different devices meet. The default 300 rooms × 12 humans gives a 3,600-seat admission ceiling per process, with no performance guarantee.
2. **Traffic grows quickly inside a room.** [netsync.js](../public/netsync.js) sends a JSON presence approximately every 33 ms when frames permit, with additional forced sends. It resends up to 24 recent events with positions, cosmetics and scores. The browser hosting bots can send extra bot, storm or zombie state. The server parses and checks each presence, then forwards it to every other peer. A browser with 11 opponents can receive roughly 330 messages per second, parse them and update its scene. The client checks outbound buffering. The relay has no equivalent per-recipient backlog limit.
3. **A player's browser determines outcomes.** Clients apply damage and report deaths. The first peer runs bots. [hitcheck.js](../hitcheck.js) checks plausibility, including range and damage rate. It does not own the simulation. A slow or disconnected host can affect everyone. Keep the current mode casual until competitive outcomes are validated on the server.
4. **Other routes also keep local state.** [api.js](../api.js) keeps leaderboard run tokens and score cooldowns in Maps. With multiple workers, a score can land on a worker that never saw its run. [menu.js](../public/menu.js) refreshes a complete public room list every four seconds while open. A thousand viewers would cause roughly 250 full lists per second. Its four-character base-36 room suffix gives 1,679,616 possible codes. At 8,334 occupied random codes, another independent draw has about a 0.5% chance of colliding. Allocate codes atomically and retry collisions.
5. **Low FPS can happen offline.** Measure frame time, browser decode time, ping, server scheduling delay and remote state age separately. A faster API won't remove a slow GPU pass. A slow frame also delays ordinary presence sends in the current game loop.

## Local relay measurements

The test forked the real server and connected a separate Node load generator over loopback. Node 24.22.3, ws 8.23.0, Linux, Xeon Platinum 8573C host, four CPU equivalents by cgroup quota. Two seconds of warm-up and ten seconds of measurement per run. Only the child relay had a higher local IP connection cap. No hosted load test was performed.

| Humans | Room size | Events per presence | Scheduled sends achieved | Outbound payload, Mbps | p95 delivery, ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 60 | 12 | 24 | 100% twice | 156 | 1.2–1.6 |
| 120 | 6 | 24 | 100% | 142 | 3.2 |
| 120 | 12 | 0 | 97.9–100% | 83–85 | 1.3–6.1 |
| 120 | 12 | 24 | 98.5–100% | 308–313 | 4.7–8.9 |
| 240 | 12 | 24 | 61.9–75.4% | 387–472 | 109.5–139.1 |
| 360 | 12 | 24 | 60.6% | 568 | 133.0 |
| 480 | 12 | 24 | 50.1% | 627 | 164.0 |

Every sent message reached the expected number of recipients within the drain window. The generator skipped scheduled sends when more than a frame late. At 240 players it missed about 25–38% of intended sends. Timing includes the local sender, server, socket queues and receiving generator through JSON parsing. Sender and receiver share one event loop on the same host. Delivery latency excludes missed slots. CPU, scheduling, client parsing or the relay can each constrain this setup. **This experiment does not establish a production instance limit.** A single WebSocket connection count or a benchmark with idle sockets would be particularly misleading.

The fixtures use 30 updates/s, ten-character names and peer IDs, no bots, no TLS, no actual combat simulation, and either zero or 24 previously recorded synthetic single-shot events. The generator varies a timestamp in the name. New hit events, burst traffic, bot state, packet loss and mobile networks can produce very different results. Repeat with independent generator machines, production TLS, actual anonymized size distributions, and a CPU profile on the target host before selecting instance counts.

```sh
# From the repo after npm ci. Arguments are rooms, players per room, events, seconds.
node tools/relaybench.mjs 5 12 24 10
node tools/relaybench.mjs 10 12 0 10
node tools/relaybench.mjs 10 12 24 10
node tools/relaybench.mjs 20 6 24 10
node tools/relaybench.mjs 20 12 24 10
```

The tool exits nonzero on missed sends, delivery shortfall or disconnects. It accepts only locally spawned servers. Compare coverage alongside latency.

## Bandwidth and budget

For equal-size rooms, outgoing payload bytes/s ≈ online humans × (humans per room − 1) × sends/s × forwarded bytes. For mixed populations, sum this across rooms. At 100k online with nearly full rooms, the model gives about 3 million incoming updates/s and 33 million outgoing deliveries/s. These are fleet totals. The 12-player cap keeps total work roughly linear as additional rooms are added.

| Model | Payload per player per second | Peak at 100k online | 30 days at 20k average | Transfer at hypothetical $0.01/GB |
| --- | ---: | ---: | ---: | ---: |
| 12 humans, 268 B, empty history | 88.44 kB | 70.75 Gbps | 4.58 PB | $45,847 |
| 12 humans, 987 B, 24 events | 325.71 kB | 260.57 Gbps | 16.88 PB | $168,848 |
| Proposed 320 B snapshot × 20/s + 1,600 B/s events | 8 kB | 6.40 Gbps | 0.415 PB | $4,147 |

The first two rows extrapolate measured message sizes at the target send rate. Actual payloads can fall outside this range. The final row is an **unproven design budget** for a combined snapshot per recipient. It still needs a prototype, especially for zombies, vehicles and bots. At 100k daily players averaging 30 minutes each, the same 8 kB/s target would consume 43.2 TB per 30 days, about $432 at the illustrative rate. These decimal figures exclude headers, retransmits, static assets, ingress, intra-region charges, included transfer, computation, database, monitoring and taxes. No provider quote is implied. Compare vendors on total cost per 1,000 player-hours after measuring the wire load.

## Proposed design

```text
Browser ─── HTTPS ───── CDN and versioned assets
        ├── HTTPS ───── Account, store and matchmaking API ─── Supabase Auth + Postgres
        │                          │                         Stripe Checkout + webhooks
        │                          └── Regional room directory and capacity leases
        └── WSS ─────── Regional gateway ── assigned match worker ── in-memory rooms
                                                   └── durable match results
```

**Assets and APIs.** Keep one repo and split deployment entry points as needed. Cache content-hashed models, textures, sounds, fonts and versioned JS at a CDN. Revalidate HTML and keep authenticated APIs private. Preserve the current import-map version substitution, same-origin API routes, sign-in redirects and WebSocket upgrades. Move run tokens and rate limits into shared storage with expirations and atomic consumption before adding API replicas. Paginate the room browser by region and mode and cache brief summaries. Avoid scanning every worker on each poll.

**Matchmaking and routing.** Measure RTT to regional endpoints from the actual browser. Choose a region using party latency, queue time and spare capacity. Reserve seats together. Atomically claim a room code and assign an owner with a lease, generation number and protocol version. Return a short-lived, single-use join ticket. A regional gateway validates the ticket and proxies each WebSocket to the assigned host over the private network. That host then hands the socket to its local worker. Socket transfer between local processes alone cannot cross hosts. Load test the gateway fleet separately for concurrent connections, TLS handshakes, bidirectional traffic and reconnect bursts. A direct host-specific WSS endpoint is another option if the fleet can support per-host TLS, routing and traffic protection. Reject stale owners after a reassignment. Reconnect to the same live match with a fresh ticket and a full snapshot. Remove reusable credentials from URLs and redact access logs. Limit joins per account and connection, with allowances for schools and shared home networks. Drain servers by closing admission and finishing existing matches before replacement. If a worker crashes without replicated state, explicitly end that match and requeue players. A lease cannot restore lost simulation state.

**Simulation and networking.** Start with one map and free-for-all. Extract movement, collision and weapon logic from rendering. Clients submit sequenced inputs. A server clock advances the world at a fixed step, verifies movement and ammo, handles bots, resolves damage and owns deaths, scores and outcomes. Try 30 Hz simulation and 20 Hz outgoing snapshots first. Compare higher tick rates using measured hit accuracy, CPU and latency. Predict local movement and reconcile acknowledged inputs. Interpolate remote players with a short jitter buffer and cap server rewind for lag compensation. Keep cosmetic selection separate from gameplay. Check entitlements at join, outside the tick.

Send one combined snapshot per player per update. Separate static identity and skin data from changing pose data. Quantize positions and angles with map-specific error tests. Sequence snapshots, baseline deltas against acknowledged state, and keep a full refresh path. Coalesce unsent superseded positions when queues grow. Preserve kills, inventory changes and match transitions through reliable sequenced events with replay or resync. Avoid dropping whole packets with the current shared event ring. Disconnect chronically stalled peers after a bounded backlog. Test binary WebSockets first. Trial WebTransport datagrams for disposable snapshots if loss tests show TCP delays and target browsers, proxies and hosting support HTTP/3. Retain a WebSocket fallback.

**Durable data.** Keep the match tick independent from Postgres, Stripe and Redis. Use a regional directory such as Redis for short-lived reservation and routing state, with reconciliation after failure. Keep Supabase Postgres authoritative for receipts, balances and owned looks. Make match rewards idempotent by match and account. Persist results through a durable queue or transactional outbox with retry and deduplication. Never rely on fire-and-forget Pub/Sub for purchases. Cloud progress currently reads then patches. Use versioned conditional updates or a transactional merge to prevent concurrent saves overwriting each other. Evaluate local JWT verification with the project's supported asymmetric keys, issuer, audience, expiry and rotation checks. Preserve revocation checks where required.

**Payments.** The free test service and its database are for simulated purchases. The public game still runs separately. Built-in Supabase SMTP restricts sign-in emails to authorized team addresses. Set up custom SMTP, verify allowed send rates and delivery, and keep test balances separate from a live project. Before real sales, verify end-to-end delivery, refund and dispute handling, age and privacy requirements, pricing and tax treatment. Track payment-to-credit time and alert on missing credits. See [the checklist](../SETUP.md).

## Hosting choices and alternatives considered

| Choice | When I would use it | Tradeoff |
| --- | --- | --- |
| Existing Node + ws, one Render test instance | Today, for testing accounts and gameplay | Cheapest change. One restart ends active matches. Keep the public game separate. |
| Always-on regional Node workers on VMs or containers, plus CDN and managed Postgres | First production multiplayer release after load testing | Best starting fit for the existing JS code. You own placement, routing, monitoring, draining and network costs. Use a managed load balancer supporting long WSS sessions. |
| FastAPI + Uvicorn | A Python-heavy account, analytics or moderation service with a clear owner | Async sockets work. Multiple workers still have separate memory. A rewrite adds another runtime and duplicates game rules without changing fan-out. No claim that one language is faster here. |
| Colyseus | Prototype a single authoritative mode if writing room lifecycle, matchmaking and state synchronization is slowing the team | Useful Node framework, requires porting the wire protocol and game rules. Measure actual update sizes and reconnection behavior before committing. |
| Cloudflare Durable Objects | Prototype room coordination or a small room per object | Natural room identity. Test placement, CPU and continuous message billing. Busy matches have little idle time to benefit from hibernation. |
| Amazon GameLift Servers | Multi-region managed placement, especially for a small operations team | Queue policies support latency, location and cost. Validate WSS termination, SDK lifecycle, room packing, session quotas and the cost of spare capacity. |
| Agones on Kubernetes | Teams already operating Kubernetes with a need for allocation and prewarmed fleets | Atomic game server allocation and ready buffers. Adds cluster, routing and regional operations. A process hosting multiple rooms needs explicit capacity tracking. |
| Go or Rust match workers | Only when profiling shows CPU or memory remains limiting after protocol changes | May improve density. Requires simulation parity tests, maintainers and benchmarking. It cannot change the bandwidth of an unchanged protocol. |

**My order of investment** is bandwidth first, then room ownership and authority, then fleet automation. Use one always-on region for an initial audience concentrated near it. Benchmark a second region with players far from the first. The test service is in Virginia alongside the database region. The existing public game is in Oregon. Future match placement should prioritize player proximity because normal ticks need no database call. Set a spend ceiling and obtain transfer quotes before paid infrastructure.

## Rollout and evidence required

1. **Instrument the current build.** Record client p50/p95 frame time, receive/parse time, bytes by message type, ping and jitter by region, room size, mode, bot count and reconnect rate. On workers collect event loop delay, queue depth, heap, GC pauses, egress and tick overruns. Sample aggregates without raw user payloads, tokens or player names. Compare solo and multiplayer on the M5 at fixed settings.
2. **Prototype an authoritative room.** Keep offline play local. Compare old and new clients using scripted movement, hits, pickups and reconnects, including 50–150 ms RTT, jitter and 1–3% packet loss. Test behavior when the host disappears. Run a two-worker test with independent clients, simultaneous creation, deliberate restarts, stale tickets, and score submission across API replicas.
3. **Prove regional capacity.** Use separate generators and actual target instances. Measure the maximum rooms per worker at the worst supported mode while meeting the service objectives. Proposed initial gates include p99 simulation work below 25 ms at 30 Hz, p95 join below 2 s on warm capacity, p95 in-region RTT below 80 ms for the targeted population, at least 99.9% of scheduled generator sends delivered under steady load, bounded queues and no growing memory in a two-hour soak. Measure input-to-display separately. Adjust targets from playtesting. A 30 Hz step allows 33.3 ms for all rooms in that step on a worker.
4. **Exercise failure and peaks.** Increase staging load through 1k, 10k, 50k and 100k concurrent players only after the previous stage passes and costs are approved. Rehearse a 2× join burst, reconnect storm, region outage, slow readers, worker loss and a rolling deploy. Reserve capacity for the busiest region and failover. Scale on room slots, bytes/s, tick delay and queue time. Warm slots should cover peak new-room arrivals per second × measured worker startup seconds plus a safety margin. Add jitter to the existing synchronized reconnect schedule.
5. **Budget from real measurements.** For each region take the largest worker count required by usable room slots, sustainable egress and CPU under the target tick budget. Example only, 8,334 rooms at 25 measured safe rooms per worker and 70% planned occupancy would require 477 workers before additional failure reserves. The current local test does not validate 25 rooms per worker. Record provider limits, negotiate transfer and run a smaller paid canary before a broad release.

## Sources and verification

I reviewed the game source, ran the measurements above and consulted these primary documents in their upstream repositories. The cloud network blocked direct access to Render's documentation site. Render service configuration and deployment status came from its authenticated API. No vendor pricing, quota or capacity promise is assumed.

- [FastAPI WebSockets and its single-process example](https://github.com/fastapi/fastapi/blob/master/docs/en/docs/advanced/websockets.md), [FastAPI deployment memory](https://github.com/fastapi/fastapi/blob/master/docs/en/docs/deployment/concepts.md) and [Node cluster](https://github.com/nodejs/node/blob/v24.x/doc/api/cluster.md) explain why more workers require deliberate state placement.
- [MDN WebSocket](https://github.com/mdn/content/blob/main/files/en-us/web/api/websocket/index.md), [ws API](https://github.com/websockets/ws/blob/master/doc/ws.md), [MDN WebTransport](https://github.com/mdn/content/blob/main/files/en-us/web/api/webtransport_api/index.md) and [Cache-Control](https://github.com/mdn/content/blob/main/files/en-us/web/http/reference/headers/cache-control/index.md) cover flow control, datagrams and asset caching.
- [Valve's lag compensation implementation](https://github.com/ValveSoftware/source-sdk-2013/blob/master/src/game/server/player_lagcompensation.cpp) illustrates bounding rewind and accounting for interpolation. [Colyseus](https://github.com/colyseus/colyseus) describes its room and synchronization model.
- [AWS GameLift placement queues](https://github.com/aws/aws-sdk-js-v3/blob/main/clients/client-gamelift/src/commands/CreateGameSessionQueueCommand.ts), [Agones allocation](https://github.com/googleforgames/agones/blob/main/site/content/en/docs/Reference/gameserverallocation.md), [ready capacity](https://github.com/googleforgames/agones/blob/main/site/content/en/docs/Reference/fleetautoscaler.md) and [Kubernetes autoscaling](https://github.com/kubernetes/website/blob/main/content/en/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale.md) describe placement and scaling options.
- [Cloudflare object placement](https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/durable-objects/reference/data-location.mdx) and [billing examples](https://github.com/cloudflare/cloudflare-docs/blob/production/src/content/docs/durable-objects/platform/pricing.mdx) detail placement hints, active sessions and hibernation.
- [Redis delivery semantics](https://github.com/redis/docs/blob/main/content/develop/pubsub/_index.md), [Supabase JWT verification](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/jwts.mdx), [SMTP](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/auth-smtp.mdx) and [rate limits](https://github.com/supabase/supabase/blob/master/apps/docs/content/guides/auth/rate-limits.mdx) inform the account and result-handling plan.
