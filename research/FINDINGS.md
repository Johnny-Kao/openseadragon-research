# Research findings and decision

## Scope and provenance
Baseline: `07f5034a6d6846bf6d1847e9850c9410aafee98d`; confirmed as upstream master on 2026-12-30. Candidate: `changes.patch` (SHA-256 `8b0aa0476cd48afd9af7ec6163b04b8677f55f1f5e3f847b6d8379dcfc272387`). The candidate modifies only `src/imageloader.js` (+43/-6) and `src/tiledimage.js` (+14/-0). The supplied candidate source hashes are in `candidate.sha256` for reconstruction verification.

Hypothesis: finer in-flight requests no longer needed at a settled coarser zoom can occupy scarce download slots; cancelling a limited subset only when opaque fallback coverage exists could advance target-resolution coverage. Competing explanation: the apparent gain is a replay ordering artifact; aborted requests may be needed shortly afterward. No gain under actual ordering, unexplained lifecycle or coverage failures, or unfavorable net latency/resource balance would weaken or falsify the candidate.

## Controlled replay
Both original and viewer-order harnesses load actual OpenSeadragon modules with stubbed transport, geometry, tile positioning and drawer preparation. Eight download slots, 500 ms simulated response, 16 fine/4 intermediate/1 coarse tiles; warm/cold coarse cache, 0/8/16 cached fine tiles, forward/reverse; sampled at 10 ms intervals. Full visible coverage is opaque coverage of the synthetic grid, not measured rendered pixels. Started/completed requests are counted to full visible + full sharp coverage, not session quiescence.

The viewer updates the world before clearing its old queue during drawing. The original replay cleared the queue before each update; the viewer-order replay approximates the actual order and includes intervening frames. The candidate may skip cancellation while the prior queue is nonempty, then update its settled level marker and fail to retry. This explains a potential integration/benefit gap, not a proven pixel regression.

| Coarse cache | Fine cache | Reverse | Full visible (base/guard), ms | Full sharp (base/guard), ms | Started (base/guard) | Cancelled (guard) |
|---|---:|---|---:|---:|---:|---:|
| Warm | 0/16 | No | 0/0 | 900/900 | 12/12 | 0 |
| Warm | 0/16 | Yes | 0/0 | 850/850 | 16/16 | 0 |
| Warm | 8/16 | No | 0/0 | 900/500 | 12/12 | 4 |
| Warm | 8/16 | Yes | 0/0 | 350/850 | 8/16 | 4 |
| Warm | 16/16 | No | 0/0 | 500/500 | 4/4 | 0 |
| Warm | 16/16 | Yes | 0/0 | 0/0 | 4/4 | 0 |
| Cold | 0/16 | No | 900/900 | 900/900 | 13/13 | 0 |
| Cold | 0/16 | Yes | 850/850 | 850/850 | 16/16 | 0 |
| Cold | 8/16 | No | 900/900 | 900/900 | 13/13 | 0 |
| Cold | 8/16 | Yes | 350/350 | 350/350 | 8/8 | 0 |
| Cold | 16/16 | No | 500/500 | 500/500 | 5/5 | 0 |
| Cold | 16/16 | Yes | 0/0 | 0/0 | 5/5 | 0 |

These are original saved replay results. Original native test attempt did not execute (`grunt: not found`); see `native-test.log`.

## Remaining validation
- Actual Viewer lifecycle: update/clear ordering, synchronous abort and delayed callback, queue and retry timers, exactly-once job accounting, subsequent reload, reset/reopen/remove/destroy, custom and batch downloads, multiple images and navigation.
- Actual pixels and coverage: cold/partial/full cache, eviction, transparency, clipping, wrapping, rotation, blending, rapid reversal, and supported drawers.
- Resource/UX: identical traces through quiescence under limited/unlimited loaders and realistic latency; measure target-resolution latency, coverage, frame time, browser and server CPU/RSS, transmitted bytes, and started/completed/aborted requests. Replay counters are not evidence of backend savings.
- Native test suite, lint/build, bundle limits, and new narrowly scoped integration regressions on the exact upstream base. Assess overlap with open upstream scheduler PR #3013 before any proposal.

Decision: **REVISE / HOLD**. No production-readiness claim or net resource savings claim. Next action: reproduce baseline/candidate on the pinned upstream base and use native checks to distinguish environment failures from product failures, then design a real-viewer differential test. Do not advance based solely on module replay success.
