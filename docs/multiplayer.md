# What the match server now does

One Node gateway owns admission for a host. The first socket reserves the room code synchronously. Subsequent players go to that owner, including reconnects. This works across multiple **processes on one host**. A second independent host could still create a second copy of a room.

```text
Browser ── HTTPS ──► server.js ──► assets, account and payment API, cached room list
        └─ WSS /ws ► match-gateway.js ─┬─► relay A    rooms 1, 3
                                       └─► relay B    rooms 2, 4
```

- The test service runs the relay in the gateway by default. On a larger single Linux host, try `MATCH_WORKERS=2 npm start`. Terminate TLS upstream. The gateway passes the upgraded TCP socket to one child, so movement traffic bypasses gateway IPC. Child environments exclude application credentials. A worker crash loses that worker's rooms. The gateway releases those seats and starts a replacement. Reconnects can form a new room but cannot restore a lost match.
- The gateway enforces the configured connection and room limits across workers. Public room summaries are cached until membership or settings change. The JSON room list remains a full list.
- Both protocols use the same inbound validation. Clients negotiate compact frames using `snap=1`. The server sends a baseline on join and reconnect, then 18-byte poses, changed fields and new events via ordered WebSockets. Old and new clients can share rooms. Set `DISABLE_SNAPSHOTS=1` and restart for JSON fallback.
- With over 36 connections on a relay and over three seats in a room, the relay can replace an unsent pose during an 8 ms window. New events, including bot shot pulses, bypass the timer. Late timers are possible under load. A recipient with over 256 KiB already queued is disconnected to bound stale traffic.
- Open **F3** online to see FPS, graphics setting, buffer size, protocol, approximate inbound payload rate, WebSocket messages per second and round-trip time. RTT includes the browser and server event loops. It does not measure input to photon latency.

## Local comparison

The [nine recorded runs](snapshot-results.jsonl) compare the JSON and compact paths in the same relay implementation. Each run used Node 24 on one Linux host with four CPU equivalents, one relay process and a separate loopback load generator. Each player targets 30 updates per second. The table uses full rooms of 12, 24 recent events and a target of four synthetic shots per second per player. The two 60-player control runs in the file use no events. Warm-up was two seconds, followed by ten seconds of measurements per run.

| Players | Format | Outgoing Mbps | Delivery p95 ms | Shot p95 ms | Missed send slots | Received / expected poses |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 12 | JSON | 31.23 | 0.77 | 1.03 | 0 | 39,600 / 39,600 |
| 12 | Compact | 0.71 | 0.94 | 1.03 | 0 | 39,600 / 39,600 |
| 120 | JSON | 312.33 | 2.91 | 3.79 | 0 | 396,000 / 396,000 |
| 120 | Compact | 6.88 | 9.23 | 2.14 | 374 | 383,383 / 391,886 |
| 240 | JSON | 514.88 | 144.90 | 157.57 | 12,653 | 652,817 / 652,817 |
| 240 | Compact | 14.19 | 10.11 | 6.36 | 0 | 792,000 / 792,000 |
| 480 | Compact | 27.17 | 23.34 | 44.29 | 578 | 1,509,277 / 1,577,642 |

At 240 players the generator missed 17.6% of scheduled sends with JSON. With compact frames it sent all 72,000 and observed all 105,600 expected shot deliveries. Aggregate payload rate was 36.3× lower and p95 delivery time was 14.3× lower in that overloaded comparison. At 120 players, batching **increased** p95 pose delay by 6.32 ms. The test recorded 2.2% fewer pose deliveries than expected. Every generated shot reached all intended peers in these runs. A single run at each load is noisy. These figures establish neither a capacity guarantee nor a 10× improvement in interactive latency.

To reproduce the 240-player pair from the repository root, run each separately on an idle machine.

```sh
SNAP=0 SHOTS_PER_SEC=4 node tools/relaybench.mjs 20 12 24 10
SNAP=1 SHOTS_PER_SEC=4 node tools/relaybench.mjs 20 12 24 10
```

The tool exits nonzero on missed slots, coalesced or missing updates, lost shots or disconnects. Expected poses count actual sends times eleven. Delivery measures from client submission through peer decode, excluding missed and superseded updates. The synthetic workload keeps metadata stable, encodes a timestamp index in the X coordinate and omits host bots, storm, TLS, browser rendering and internet delay. Moving bots serialize more metadata. The numbers measure application payload only. The generator and server compete for CPU.

## Next scaling boundary

Keep the free test service at one instance. Before adding independent hosts, implement a shared room directory with atomic leases and short-lived join tickets, an external run-token store, and server-owned simulation for competitive play. Then load test separate generators against a staging region with real browser traffic, mixed bot counts, churn and worker loss. See [hosting and capacity planning](hosting.md) for the rollout and sources.

After deploying changes to maps, refresh all open tabs before playing together. WebSocket compatibility cannot add a missing map to an older browser tab.
