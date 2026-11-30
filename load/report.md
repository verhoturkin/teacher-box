# Load test report (479.3)

The scenarios and targets are in [`README.md`](README.md) (§4 targets, §5 scenarios). All numbers
are milliseconds unless marked otherwise. "Before" = the image of `12c2c9d9` (479.2); "after" = the
same with the three fixes of §5. The raw k6 summaries and `docker stats` logs stayed in the ignored
`load/results/`.

## 1. Environment

- Host: AMD Ryzen 7 5700X (8 cores / 16 threads), 31.9 GB RAM, NVMe SSD, Windows 11 Pro.
- Docker Desktop 29.8.0, WSL2 kernel 6.18.33.2 (VM: 16 CPU, 16.7 GB), Compose v5.5.1; k6 1.8.0
  and `lk` 2.16.0 in containers outside the caps.
- Default limits: backend 1g / 2 CPU, nginx 128m / 0.5 CPU, LiveKit 512m / 2 CPU.
  Minimum candidate: backend 768m / 1 CPU, LiveKit 1 CPU.
- Load overlay only: auth rate limit off, LiveKit `max_participants` 40 (S6).

## 2. Seed

Full profile of README §3, 94,861 API calls in 3 min 40 s, 0 server errors, 15.8 GB uploaded.

| Rows | Count | Rows | Count |
|---|---|---|---|
| students | 200 | homework assignments | 41,600 |
| groups | 5 | homework tasks | 20,800 |
| lessons | 18,900 | submissions | 14,800 |
| lesson participants | 21,600 | submission files | 14,800 |
| lesson charges | 20,840 | boards / board files | 205 / 410 |
| payments | 5,000 | inbox notices / deliveries | 98,044 / 11,849 |
| channel links / push subscriptions | 200 / 200 | | |

Data dir 16 GB: `db/` 336–398 MB, files 15 GB. The saved volume is 15.9 GB (tar 14 min,
restore 5.5 min).

## 3. Scenarios on the default limits

### S1 — evening peak (50 student VUs for 12 min + teacher, then 200 VUs stress for 5 min)

| | before | after |
|---|---|---|
| requests / 5xx | 47,450 / 0 | 47,572 / 0 |
| student reads p50 / p95 / p99 | 1.6 / 15.5 / — | 1.6 / 3.7 / 9.8 |
| stress (200 VUs) reads p95 / p99 | not captured¹ | 5.8 / 13 |
| teacher reads p95 (all) | 574 **FAIL** | 133 |
| teacher/homework/summary p50 / p95 | 590 / 840 **FAIL** | 105 / 399 |
| teacher/homework/journal p95 | 657 **FAIL** | 187 |
| teacher/billing/summary p95 | 336 | 101 |
| teacher/schedule/summary p95 | 158 | 51 |
| me/meetings/calls (LiveKit poll) p95 | 9.6 | 5.1 |
| backend CPU avg / max % | 33 / 190 | 17 / 151 |
| backend memory avg / max MiB | 947 / 985 | 742 / 759 |

¹ The stress step had no threshold, so k6 left its per-tag numbers out; `peak.js` now has one.

Pass after: reads p95 < 500 (every group), 0 5xx. The LiveKit calls poll is no bottleneck.

### S1-soak — 50 VUs for 60 min (after)

86,971 requests, 0 5xx, student reads p95 2.7, teacher reads p95 209 (worst group: homework/summary
p95 384). Backend memory (`docker stats`): minute 10 — 736 MiB, minute 30 — 717 MiB, minute 60 —
672 MiB (−9 %); anonymous memory 734 → 675 MB, `memory.events max` 0, restarts 0. **Pass**: flat
within 10 %, no restart.

### S2 — homework submissions (30 uploaders, 1 MB files, with S1 at 50 VUs)

| | before | after² |
|---|---|---|
| uploaded | 6.25 GB in 12.5 min (8.3 MB/s) | 6.47 GB |
| submit p50 / p95 / max | 56 / 853 / 28,000 | 53 / 101 / 3,260 |
| S1 reads p95 / max | 18 / 27,000 | 7.0 / 521 |
| uploads-phase reads p95 | 515 **FAIL** | 20 |
| teacher billing/summary p95 | 846 **FAIL** | < 500 |
| teacher homework/summary p95 | 660 **FAIL** | 474 |
| backend memory MiB | 953–998, stall of 19 s at ~0 % CPU | 764–824 |
| 5xx | 0 | 0 |

² Run on the before image with the after settings (heap 50 %, H2 cache 64 MB) passed as environment
overrides; the rebuilt image differs from it only in these defaults.

### S3 — group board

| | 1 room × 15 | 3 rooms × 15 |
|---|---|---|
| fan-out p50 / p95 / max | 1 / 2 / 117 | — / 77 / 357 (p99 89) |
| scene save p95 | 17 | 96 |
| scene GET p95 | 300 | 165 |
| live ticket p95 | 266 | 973 |
| WebSocket errors / 5xx | 0 / 0 | 0 / 0 |
| backend CPU avg % / memory max MiB | 28 / 749 | 65 / 798 |
| nginx CPU % | 11 | 49–52 (its 0.5 cap) |

Pass: fan-out p95 < 200 in both. With three rooms, nginx sits at its CPU cap (§6).

### S4 — reminder burst

All 400 reminders were delivered in 42.5 s, 0 missing (target 2 min: **pass**). S1 reads p95 9.7
during the burst. Backend memory 969–994 MiB (before image).

### S5a — backup with S1 at 50 VUs, then 14 more

| | before | after |
|---|---|---|
| first backup | ≈ 2 min (k6 gave up at 60 s¹) | 105 s |
| next backups p50 / p95 | not reached | 38 s / 60 s |
| archive (dump) size | 24.3 MB | 24.3 MB |
| trial restore | — | 15 of 15 good (`backups_broken` 0) |
| 15 kept copies | — | 364 MB of archives + 15 GB of blobs (one store) |
| student reads p95 / max | 9.8 / — | 9.9 / 2,243 |
| teacher homework/summary p95 | 777 **FAIL** | 729 **FAIL** |
| teacher homework/journal p95 | — | 734 **FAIL** |
| backend CPU avg / max %, memory max MiB | — | 61 / 187, 963 |
| 5xx | 1 (the k6 timeout) | 0 |

¹ k6's default request timeout. `lib/api.js` now takes a `timeout`, and `backup.js` gives the backup
and the restore 5 min (nginx allows 180 s).

Fail: the teacher's heaviest summaries miss 500 while a backup runs (§6, open item 1).

### S5b — restore of the newest copy with S1 running (after)

The request first makes a BEFORE_RESTORE copy (≈ 41 s), then the backend restarts, restores the
files (67 s on the before image) and starts. Downtime (first failed to first good portal GET):
**77 s**; 3,723 5xx all inside it; students and lessons equal before and after
(`restore_count_mismatch` 0); restarts 0 → 1. After the restart the reads were back on target (S1
teacher p95 156, student p95 3.0 over the run); the "within 1 min" point was not measured apart.
Right after it the disk holds files 15 GB + blobs 15 GB + `restore/previous-*` 16 GB ≈ 46 GB.

### S6 — LiveKit call (`lk load-test`, 2 min per step)

| Participants | LiveKit CPU avg / max % | memory MiB | tracks subscribed | loss |
|---|---|---|---|---|
| 2 | 2.6 / 4.2 | 31–34 | 4 / 4 | 0 |
| 5 | 9.2 / 14 | 55–58 | 25 / 25 | 0 |
| 10 | 29 / 32 | 92–103 | 100 / 100 | 0 |
| 15 | 44 / 54 | 97–124 | 147 / 225 (repeat 145) | 0 |

≈ 3 % of one CPU and ≈ 8 MiB per participant; 15 participants take a quarter of the 2-CPU cap.
`lk` uses two connections per participant (a publisher and a subscriber), so 15 need
`max_participants` ≥ 30: the overlay sets 40 (compose.yaml keeps 20, enough for 20 browsers). With
15, only 2/3 of the tracks were subscribed, with no loss and no LiveKit warning. The cause is not
known (§6, open item 3).

## 4. Minimum candidate (768m / 1 CPU), after

| | S1 | S5a | S5b |
|---|---|---|---|
| requests / 5xx | 47,339 / 0 | 10,575 / 51 **FAIL** | 24,068 / 4,144 (in the downtime) |
| student reads p95 | 3.6 (stress 6.4) | 26,301 **FAIL** | 4.6 |
| teacher reads p95 (all) | 145 | 33,085 **FAIL** | 227 |
| worst teacher group p95 | homework/summary 868 **FAIL** | homework/summary 38,188 | homework/summary 481 |
| backups p50 / max, broken | — | 46 s / 119 s, 0 | — |
| downtime | — | — | 88 s, counts equal |
| backend CPU avg / max %, memory max MiB | 14 / 100, 641 | 57 / 104, 749 | 20 / 99, 731 |

Memory fits 768m (no OOM, no restart), but one CPU does not hold. In S1 the teacher's homework
summary misses 500 under the 200-VU stress (17 samples). During backups the portal stalls for tens
of seconds and gives 5xx. **The 1 vCPU candidate is not a minimum.** 2 CPU with 768m was not run.

## 5. Bottlenecks and fixes

1. **H2 page cache 16 MB → 64 MB** (`application.yaml`, `CACHE_SIZE=65536`; test
   `H2CacheSizeTest`). On the large instance, the students' reads evicted the pages of the teacher's
   summaries, which then scanned `homework.tasks` / `assignments` cold. A warm query took 10–20 ms;
   the cold open-deadlines query took 1.19 s. S1 teacher homework/summary p95 went 840 → 222 with
   this fix alone (run `s1-cache64`), and to 399 / 187 with both fixes plus the stress.
2. **JVM heap 75 % → 50 % of the limit** (`docker/Dockerfile` `MaxRAMPercentage`, CI and docs).
   Heap 768 MB plus ≈ 270 MB of the JVM's own memory exceeded the 1 GiB limit. `memory.events max`
   509 and anon 1,001 MB caused reclaim thrash, the S2 stalls (up to 28 s, ~0 % CPU) and no page
   cache for the database file. The live set after a full GC (Serial GC) is 66–99 MB, so 512 MB of
   heap has ample room. Results: S2 submit p95 853 → 101 and max 28 s → 3.3 s, uploads-phase reads
   p95 515 → 20, backend memory ≈ 990 → 760–820 MiB, `max` events 0 on S1. The same share gives a
   384 MB heap at 768m. The load runs are the check; no unit test can see a JVM flag.
3. **Two sign-ins of one user at the same moment → 409 `concurrent.modification`** (found in 479.2).
   `User.recordSuccessfulLogin` now reports whether anything changed, and `AuthService.login`
   writes the row only then. A plain sign-in no longer updates the row or its version. Tests:
   `UserTest`, `AuthFlowIntegrationTests.signInWithoutFailuresLeavesTheUserRowAlone`.

Looked at and left: the LiveKit calls poll (p95 ≤ 10); missing indexes (the slow queries were cold
reads, not missing indexes); N+1 in the review queue's best attempts (`bestAttempts` per
submission). That last one is not hit here, because the queue was empty after the seed. Hikari 10
was never saturated.

## 6. Open items (not fixed: each needs a decision)

1. **A backup re-reads every file.** ADR-0075 §3: after each copy, the hash of every blob (15 GB)
   is checked, then the dump runs `RUNSCRIPT`. On 2 CPU this takes 38 s per copy, and the teacher's
   summaries miss 500 meanwhile. On 1 CPU the portal stalls for tens of seconds and gives 5xx. The
   nightly copy runs when nobody works, so the real impact is the manual "Create now" and the
   BEFORE_RESTORE copy. Options:
   - check only the blobs this copy added (the old ones were checked when stored), or check the
     old ones on a schedule;
   - run the check on one low-priority thread.

   Either option changes ADR-0075, so it needs a new ADR. Not built here.
2. **nginx at its 0.5 CPU cap** with three board rooms of 15 (live ticket p95 973). A busier
   instance would want 1 CPU for nginx.
3. **S6 at 15 participants subscribed 2/3 of the tracks**, with no loss. Unknown whether this is
   `lk`'s tester or LiveKit. Worth one browser call of 10–15 people before calling 15 supported.
4. **The first backup of a large instance takes 105–120 s** against nginx's 180 s. A slower disk
   would cut it off at the proxy (the backup still finishes on the server).
5. **Right after a restore the disk holds about 3× the files** (§3 S5b) until RestoreLeftovers
   deletes `restore/previous-*`.

## 7. Numbers for 479.4

- **Recommended:** 2 vCPU / 2 GB with the default limits. S1, S1-soak, S2, S3, S4 and S6 (up to 10
  participants fully) pass, and S5 passes except the teacher's summaries during a backup (§6.1).
- **Minimum:** not established. 1 vCPU / 1.5 GB fails S1 (teacher) and S5a. Memory 768m is enough
  (max 749 MiB, no OOM). 2 vCPU with 768m was not run. Until §6.1 is solved, the minimum is the
  recommended server.
- **Disk** for the large instance (two years of one teacher):
  - data dir 16 GB;
  - backups: 15 GB of blobs + 15 × 24 MB of dumps ≈ 15.4 GB;
  - after a restore, up to 16 GB more for some days, so ≈ 47 GB at the peak.

  Recommend **≥ 60 GB** free for the data volume. For a smaller teacher it scales with the
  homework files: ≈ 3.2× the files, plus 1 GB.
