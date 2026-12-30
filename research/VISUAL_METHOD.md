# Actual Viewer visual differential

## Question

Does the existing cancellation candidate improve what the user sees after zooming out, without creating blank regions or noticeably delaying recovery when the user immediately zooms back in? Resource consumption is a secondary diagnostic, not the decision criterion.

## Test design

- Exact pinned upstream baseline and unchanged candidate patch; build both with the same upstream dependencies.
- Real headless Chromium and actual OpenSeadragon CanvasDrawer; no replacement Viewer, tile selection, draw calls, or image-loader lifecycle.
- Local HTTP server delivers generated opaque RGB pyramid tiles with 500 ms response delay. 512×512 CSS/device-pixel viewport, eight image-loader slots, AJAX GET, blendTime 0, minPixelRatio 0.5, 128-pixel tiles. The world is fixed, one image, centered, no pan. A level-specific red channel makes displayed resolution identifiable; other channels show spatial test patterns.
- Six traces: warm coarse / early zoom-out; warm coarse / partly loaded fine tiles; immediately reverse after 150 ms; cold early zoom-out; fully loaded fine control; animated zoom-out.
- Two trials per variant, ABBA ordering in each scenario (fresh browser context and separate HTTP URLs, no HTTP cache). Actual warm state, queue and request diagnostics are recorded, not assumed from target delays.
- Every sampled pixel in the central 480×480 ROI is read from the actual CanvasDrawer output roughly every 30–50 ms. Primary observations: opaque visible coverage, coverage deficit integrated over time, actual displayed target-resolution coverage and time until three consecutive recovered samples after the final zoom command. Timing and quality metrics must be interpreted with realized warm state and runner variability. Censored recoveries are reported as not reached, not dropped.
- Actual CanvasDrawer frames are captured in the first paired trials at nominal 100 ms intervals, with actual timestamps, and preserved as PNGs. The artifact contains an offline side-by-side playback/slider (index.html), per-trial traces and summaries. These are diagnostic false-colour frames, not natural-photo perceptual scores; the image pattern is intended to make level changes visible.
- HTTP requests/aborts are auxiliary diagnostics. No backend savings, user preference, real-world universal latency, other drawer/browser, real natural imagery, or production-readiness claim.

## Decision rule

A candidate must show a repeatable visual improvement in relevant zoom-out traces and no unexplained visible-coverage regression. A significant reverse recovery penalty is a user-facing trade-off, not automatically acceptable. If no visible improvement repeats, hold/revise rather than promote. Existing upstream native suite remains separate; this is research validation only, not staging.

Run the manually dispatched **Real Viewer visual differential** workflow. The initial 24-trial batch is for decision-quality mechanism evidence, not statistical generalization.

## Targeted animated follow-up

The initial batch showed a consistent benefit only in the animated zoom-out trace. The follow-up keeps that same trace as a positive replication, tests animated reversal at 150, 350 and 600 ms from zoom-out start (including reversals after the zoom-out animation settles), and uses a stricter idle control that waits for both the active and queued job counts to reach zero. The original fully sharp trace is not assumed to have an idle loader. Run the workflow with `batch=animated`. Compact paired videos, when FFmpeg is available, show baseline left and candidate right, replaying actual captured frames on a nominal 100 ms interval.
