# OpenSeadragon tile-loading research

Independent experimental repository; not an upstream submission or a production-ready patch.

This investigation examines whether retiring in-flight, finer-resolution tile requests after a settled zoom-out can make the newly selected resolution available earlier without sacrificing visible image coverage.

- Upstream: [openseadragon/openseadragon](https://github.com/openseadragon/openseadragon)
- Exact baseline: [07f5034a6d6846bf6d1847e9850c9410aafee98d](https://github.com/openseadragon/openseadragon/commit/07f5034a6d6846bf6d1847e9850c9410aafee98d)
- Candidate: `changes.patch`, 2 source files, +57/-6; no new dependency
- Related: [#1747](https://github.com/openseadragon/openseadragon/issues/1747) and the open [data-loading scheduler PR #3013](https://github.com/openseadragon/openseadragon/pull/3013). Scheduler integration/overlap is unresolved.

## Current decision: revise, research only

The controlled replay preserves full visible coverage in all 12 cases tested. In the viewer-order variant, a warm coarse / half-warm fine cache improves time to full target resolution on zoom-out (900 → 500 ms), but a rapid reversal worsens it (350 → 850 ms; 8 → 16 started requests). With no fine tiles cached, the benefit disappears under the more realistic update-before-clear order. These are **simulated times**, not browser latency, actual pixels, or net resource savings.

See [research findings](research/FINDINGS.md) for the conditions, limitations, and next validation gate.

## Reproduce

Checkout the exact upstream revision in a separate directory, then make a separate candidate copy:

```sh
git clone https://github.com/openseadragon/openseadragon.git baseline
git -C baseline checkout --detach 07f5034a6d6846bf6d1847e9850c9410aafee98d
git -C baseline worktree add --detach ../candidate 07f5034a6d6846bf6d1847e9850c9410aafee98d
git -C candidate apply --check "$PWD/changes.patch"
git -C candidate apply "$PWD/changes.patch"
node research/coverage.cjs "$PWD/baseline"
node research/coverage.cjs "$PWD/candidate"
node research/viewer-order.cjs "$PWD/baseline"
node research/viewer-order.cjs "$PWD/candidate"
```

The controlled replay does not require npm dependencies. The manual **Research validation** workflow reconstructs the exact sources, checks patch provenance, reruns both replays, and separately runs upstream-native checks on both baseline and candidate. The checked-in JSON files preserve the original handoff results, not new CI results. OpenSeadragon source portions retain the upstream BSD-3-Clause license (see LICENSE.txt).
