# Rendered-pixel results: conditional visual benefit and reversal cost

Decision: **REVISE / HOLD for upstream submission.** Primary objective is visible user experience, not request cancellation count or resource savings.

The unchanged candidate patch was reconstructed from exact upstream `07f5034a6d6846bf6d1847e9850c9410aafee98d` and tested in a real Chrome CanvasDrawer with 500 ms tile response, eight loader slots, two ABBA trials per variant per scenario, opaque diagnostic pyramid and 480×480 central pixel ROI. See [method](VISUAL_METHOD.md). The red channel indicates pyramid resolution. These are measured browser-rendered pixels and recovery timing under the declared fixture, not a perceptual user study or natural-image result.

## Initial batch — 24 trials

[Run 52687965634](https://github.com/Johnny-Kao/openseadragon-research/actions/runs/52687965634), exact research HEAD `42a8e1c93ff8b78d944066a40d6b8f750ccf6922`, SUCCESS. All 24 trials recovered, no tile-load-failed events. Median of two runs per variant, times in ms; sharp completion requires settled zoom and three consecutive samples ≥99.9% target-resolution coverage. Visible deficit integrates fraction of missing opaque pixels over time (area-normalized ms).

| Trace | Baseline sharp | Candidate sharp | Delta (C−B) | Visible deficit B/C |
|---|---:|---:|---:|---:|
| warm-early-out | 1938.3 | 1943.8 | 5.5 | 0.0 / 0.0 |
| warm-partial-out | 1873.3 | 1897.6 | 24.3 | 0.0 / 0.0 |
| warm-partial-reverse | 716.8 | 716.6 | -0.1 | 0.0 / 0.0 |
| cold-early-out | 1940.6 | 1937.5 | -3.0 | 1471.8 / 1471.9 |
| warm-complete-out | 1912.1 | 1906.7 | -5.4 | 0.0 / 0.0 |
| animated-out | 1910.0 | 1706.8 | -203.2 | 0.0 / 0.0 |

Only animated zoom-out showed repeatable improvement. The first batch's "warm-complete-out" means the fine viewport was already sharp, not idle: the loader still had 8 active and 26 queued jobs. Candidate did not cancel in any nonanimated trace; their near-equality does not validate reversal after cancellation. Cold coverage deficit was nearly equal, while warm traces retained full sampled opaque coverage.

## Targeted animation batch — 20 trials

[Run 52688703906](https://github.com/Johnny-Kao/openseadragon-research/actions/runs/52688703906), exact research HEAD `52d4566cd816c243c5d2ed690b84e7fd565cc3ed`, SUCCESS. All 20 trials recovered with zero tile-load-failed events; minimum sampled opaque coverage remained 100% in every trial.

| Trace | Baseline sharp | Candidate sharp | Delta (C−B) | Visible deficit B/C |
|---|---:|---:|---:|---:|
| animated-out | 1894.3 | 1701.7 | -192.6 | 0.0 / 0.0 |
| animated-reverse-early | 716.8 | 716.7 | -0.0 | 0.0 / 0.0 |
| animated-reverse-settled | 1017.1 | 1350.2 | 333.1 | 0.0 / 0.0 |
| animated-reverse-late | 767.0 | 1100.2 | 333.2 | 0.0 / 0.0 |
| animated-idle-out | 135.4 | 142.8 | 7.4 | 0.0 / 0.0 |

Animated zoom-out replicated the benefit: initial batch 203.2 ms earlier, follow-up 192.6 ms earlier. The initial and follow-up candidate ranges do not overlap the baseline ranges. However, reversal 350 ms or 600 ms after zoom-out began delayed full target-resolution recovery by 333.1 and 333.2 ms. The 150 ms reversal did not trigger cancellation and did not materially change recovery. The verified idle control had zero active/queued jobs before switching and no meaningful difference. All targeted traces had full visible coverage throughout the measured ROI; clarity still degraded during the two later reversals.

The user-facing trade-off is real in this fixture: roughly 0.2 s earlier clarity when remaining zoomed out, versus roughly 0.33 s later clarity when reversing after cancellation. No unconditional UX win; the candidate must be revised or the explicit trade-off accepted before promotion. Prior native suite remains 542/542 baseline and candidate, not proof of visual quality.

## Evidence

- [Initial raw frames and offline A/B player](https://github.com/Johnny-Kao/openseadragon-research/actions/runs/52687965634/artifacts/18214233074).
- [Follow-up raw frames and offline A/B player](https://github.com/Johnny-Kao/openseadragon-research/actions/runs/52688703906/artifacts/18214154761).
- [Follow-up compact numerical summary](https://github.com/Johnny-Kao/openseadragon-research/actions/runs/52688703906/artifacts/18215496972) (the hosted preview archive contains summary.json only, no MP4; raw frame archive above is authoritative).
- [Per-trial metrics from CI logs](visual-trials.json).

Artifacts have GitHub Actions retention limits; the checked-in per-trial metrics and harness remain reproducible. The generated test image makes resolution visible but exaggerates colour changes; no user study, natural-image quality score, other drawer/browser, production resource claim or upstream scheduler integration has been validated.
