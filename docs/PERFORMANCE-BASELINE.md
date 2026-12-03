# P0-01 performance baseline

Measured 2026-12-03T20:34:32.677Z from clean commit `e36f260bb8ec3d9f02c1e0bec1d2ff7711d519f5` on Codex Cloud. This is the comparison run for P0-06. [Profiling method and commands](DEVELOPMENT.md#performance-method)

```sh
npm run test:perf -- --engine=docker --samples=20 --trace
```

- Linux x64, Debian 13, kernel 6.18.64, AMD EPYC 9V74, 2 vCPUs and an 8 GiB cgroup memory limit. Node v24.22.3, npm 11.19.1, Playwright 1.65.2, headless Chromium 159.0.8154.6, SwiftShader WebGL2.
- 390×844 CSS px, DPR 1, default motion, service workers blocked, PostgreSQL 17.12 on loopback. The synthetic fixture contains 6,170 records (1,448,928 JSON bytes), with 38 plotted devices on the selected floor. Fixture SHA-256 `0e9f53627edf98ec71f22d74370cba5f24d9eabf167169c866ef84e5007ccfff`.
- 20 measured actions per scenario after one discarded warmup. Each iteration starts in a fresh context and follows the same sequence. Latency uses nearest-rank percentiles, and rAF metrics pool frame gaps during the action and its 400 ms settle window. Long tasks total the observed tasks of at least 50 ms. Event Timing reports the longest entry for each nonzero interaction ID above the observer threshold. A dash marks an empty sample.
- Local artifacts are `test-results/perf-2026-12-03T20-34-32.677Z.json` and `test-results/perf-2026-12-03T20-34-32.677Z.trace.json`. The trace covers the discarded warmup. The JSON also contains per-sample measurements, CDP script and layout timing and counts, post-action JS heap and DOM nodes, and scene build/draw statistics.

| Scenario | Actions | Ready ms p50/p95/max | rAF intervals | rAF ms p50/p95/max | Worst gap per action p95 ms | Long tasks | Event Timing p95 ms (IDs) |
|---|---:|---:|---:|---:|---:|---:|---:|
| `home-cold` | 20 | 329.69/489.89/559.01 | 659 | 16.7/33.4/166.7 | 150 | 5 | — (0) |
| `home-warm-reload` | 20 | 267.65/529.98/531.87 | 376 | 16.7/100.1/416.6 | 366.6 | 11 | — (0) |
| `editor-open` | 20 | 96.86/149.95/240.99 | 391 | 16.7/33.4/333.3 | 166.6 | 1 | 104 (20) |
| `nested-select-open` | 20 | 88.39/112.54/112.97 | 528 | 16.7/33.3/66.7 | 50 | 0 | 40 (19) |
| `nested-select-escape` | 20 | 15.14/57/61.63 | 437 | 16.7/33.4/50.1 | 50.1 | 0 | 56 (20) |
| `large-list-open` | 20 | 409.7/514.55/555.65 | 847 | 16.7/33.4/99.9 | 66.7 | 10 | 96 (20) |
| `large-list-next-page` | 20 | 109.04/174.04/262.22 | 531 | 16.7/33.4/50.1 | 50 | 1 | 64 (20) |
| `large-list-search` | 20 | 138.51/244.99/264.82 | 520 | 16.7/33.4/99.9 | 66.7 | 5 | — (0) |
| `sheet-drag-short` | 20 | 590.08/609.36/669.41 | 1,046 | 16.7/33.4/50.1 | 50 | 0 | 64 (20) |
| `projects-navigation` | 20 | 435.98/515.25/581.72 | 864 | 16.7/33.4/66.8 | 50.1 | 4 | 88 (20) |
| `project-open` | 20 | 124.97/172.98/247 | 564 | 16.7/33.4/66.7 | 66.7 | 9 | 96 (20) |
| `plan-open` | 20 | 433.38/532.44/882.53 | 920 | 16.7/33.3/83.3 | 66.7 | 7 | 72 (20) |
| `plan-pan` | 20 | 156.97/223.4/225.84 | 669 | 16.7/16.8/50 | 33.4 | 0 | 24 (20) |
| `plan-zoom` | 20 | 58.45/60.75/67.58 | 541 | 16.7/16.8/33.4 | 33.4 | 0 | 16 (20) |
| `scene-open` | 20 | 997.41/1,122.2/1,156.21 | 1,173 | 16.7/33.4/400 | 383.3 | 55 | 64 (20) |
| `scene-orbit` | 20 | 238.7/328.08/515.2 | 611 | 16.7/33.4/283.4 | 100 | 1 | 64 (20) |
| `scene-zoom` | 20 | 158.01/251.89/364.69 | 409 | 16.7/66.6/116.6 | 83.4 | 2 | 200 (20) |
| `scene-select` | 20 | 478.67/535.49/696.83 | 806 | 16.7/33.4/100 | 99.9 | 14 | 152 (20) |
| `workspace-save-sync` | 20 | 1,752.55/2,009.22/2,851.95 | 1,928 | 16.7/33.4/366.7 | 233.4 | 68 | 72 (20) |

## What to inspect in P0-06

- Scene initialization took 997.41 ms median and 1,122.20 ms p95 to the first rendered scene. Across its 20 actions the browser recorded 55 long tasks and 460.29 ms p95 of CDP script work per action. The first observed render had 142 draw calls and 14,490 triangles. Use the trace to investigate initialization, chunk evaluation, scene construction and rendering separately.
- Saving one point sent all 6,171 records in a PUT of about 1.45 MB. Save-to-response readiness reached 2,009.22 ms p95 and included the app's intentional 600 ms sync debounce. Inspect serialization, IndexedDB work, merge and API round trips before assigning that time to PostgreSQL. The p95 JS heap snapshot after the save was 37.58 MB.
- Warm Beranda reload had the largest observed rAF gap (416.6 ms), despite a lower median readiness time than cold Beranda. Opening the editor also produced an isolated 333.3 ms gap. The largest gaps occurred in individual trials, so compare worst-gap-per-action alongside pooled rAF p95.
- Opening the 6,170-record browser took 514.55 ms p95 through the first 24 rows. Adding the next 24 took 174.04 ms p95, and searching for one match took 244.99 ms p95. Plan pan and zoom both had 16.8 ms pooled rAF p95, with worst gaps of 50.0 ms and 33.4 ms respectively.

The 20 samples characterize this synthetic workload on one Cloud machine. Driver waits and the scripted drag hold are included in ready times. Browser scheduling, shared CPU and software rendering affect frame gaps. The 16 ms Event Timing threshold and histogram are separate from field INP. React commit counts, GPU/VRAM timings, physical refresh rate and Android measurements were skipped. Use the same method and fixture when comparing a future change.
