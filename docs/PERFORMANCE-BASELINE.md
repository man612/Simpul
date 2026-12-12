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

## 2026-12-10 — P0 wave 2 baseline (five repetitions, built main 8bf4fba5)

Synthetic fixture 6,170 records (1,448,928 bytes, SHA256 0e9f53627edf98ec71f22d74370cba5f24d9eabf167169c866ef84e5007ccfff). One discarded warmup + five samples, 19 scenarios; Windows 10.0.26100, i5-4590, four CPUs, 12.79 GB RAM, Node 24.21.0, Chromium 159.0.8154.6, SwiftShader software WebGL2, headless 390x844, DPR1, memory fixture and service workers blocked. Maintenance tasks ran concurrently, so this is exploratory evidence, not a controlled A/B comparison. The JSON is in ignored test-results/ on the isolated runner. No user data. Nearest rank p95 for five action samples equals max; do not generalize to field INP, physical FPS, total RAM or GPU memory.

| Scenario | Ready ms p50/p95/max | rAF gap ms p50/p95/max | Long tasks (total 5 samples) | JS heap after p50 bytes |
|---|---:|---:|---:|---:|
| Cold home | 859.89 / 1054.15 / 1054.15 | 16.7 / 133.3 / 3083.2 | 23 | 7179012 |
| Warm home | 359.38 / 733.30 / 733.30 | 16.7 / 83.3 / 250 | 12 | 13774800 |
| Editor open | 392.75 / 1352.14 / 1352.14 | 16.7 / 116.7 / 883.3 | 10 | 15674032 |
| List search | 181.58 / 435.39 / 435.39 | 16.7 / 33.4 / 316.7 | 3 | 17249180 |
| Plan open | 534.07 / 2263.58 / 2263.58 | 16.7 / 33.3 / 183.3 | 6 | 23491132 |
| Plan pan | 180.19 / 448.36 / 448.36 | 16.7 / 16.8 / 50 | 0 | 23808876 |
| Scene open | 2841.70 / 4701.23 / 4701.23 | 16.7 / 50.1 / 1383.3 | 31 | 20257460 |
| Scene orbit | 724.36 / 1252.84 / 1252.84 | 33.3 / 116.6 / 183.2 | 6 | 23196916 |
| Scene select | 825.84 / 1237.19 / 1237.19 | 16.7 / 133.3 / 200 | 20 | 26094784 |
| Workspace save/sync | 2356.98 / 3370.26 / 3370.26 | 16.7 / 66.6 / 500 | 37 | 31676544 |

Ready is scenario completion including Playwright and relevant waits, not rendering latency. rAF gaps sampled through the settling window; isolated large gaps can reflect host scheduling. Heap is Chromium JS heap after the scenario, not process footprint. No React commit instrumentation or physical measurements yet. Prioritize scene creation/selection and legacy full workspace save; profile controlled equal-fixture conditions before attributing a cause or claiming improvement. Keep historical baseline intact.

## 2026-12-10 — P0 wave 3 isolated merge function A/B

Exact pre-change main ff176cce implementation loaded from git show and compared against review branch on Windows Node 24.21.0, same process, 6,170 synthetic records, one local and one remote edit, full result deep equality asserted; 5 warmups each, 15 alternating-order timed calls per implementation (mergeRecords + dirty equality). Previous median 94.48 ms (min 83.51, max 173.45), review median 10.93 ms (min 8.86, max 16.45): 88.4% lower median for this computation only. No persistent cache. This local microbenchmark excludes disk, network, React and rendering; host activity not strictly controlled. Additional local write-fence reads not included. Do not compare directly with previous 19-scenario browser profile or claim whole-app/device speedup. Repeat end-to-end workload under controlled conditions.

## 2026-12-12 — wave 20 exact-head hosted profile

PR #49 head eeae8bfb3f8a116aee72985a4a0b3a76919ae5d8, CI 48919337534 Linux job 150454291418, integrated at 9f806ae16e6429fab42475c284ae152be1a148bd. AMD EPYC 9V45, four available CPUs, Linux 7.0.0-1020-azure, 16,759,431,168 memory bytes, Node 24.22.3, Chromium 159.0.8154.6, SwiftShader Vulkan WebGL2, memory fixture, 390x844 DPR1, normal motion, service workers blocked. 6,170 records, 1,448,928 bytes, SHA256 0e9f53627edf98ec71f22d74370cba5f24d9eabf167169c866ef84e5007ccfff. Five measured iterations and one discarded warmup, all 19 scenarios. [Synthetic report artifact](https://github.com/man612/Simpul/actions/runs/48919337534/artifacts/16593037808) retained 7 days (15,668-byte archive). Table below transcribed from exact job log; no raw artifact read or recomputation claimed. p95 of five ready samples equals max.

| Scenario | Ready ms p50/p95/max | rAF ms p50/p95/max | Long tasks (5 samples) | JS heap after p50 bytes |
|---|---:|---:|---:|---:|
| home-cold | 214.38/215.51/215.51 | 16.7/16.8/33.4 | 0 | 7306056 |
| home-warm-reload | 115.4/129.59/129.59 | 16.7/16.7/16.8 | 0 | 13918744 |
| editor-open | 73.43/94.04/94.04 | 16.7/16.7/16.8 | 0 | 15693680 |
| nested-select-open | 65.2/70.4/70.4 | 16.7/16.7/16.8 | 0 | 17323144 |
| nested-select-escape | 13.48/21.81/21.81 | 16.7/16.7/16.8 | 0 | 17865220 |
| large-list-open | 431.79/443.12/443.12 | 16.7/16.7/16.8 | 0 | 17386260 |
| large-list-next-page | 47.29/48.07/48.07 | 16.7/16.7/16.8 | 0 | 18577640 |
| large-list-search | 43.5/45.12/45.12 | 16.7/16.8/16.8 | 0 | 19178676 |
| sheet-drag-short | 523.95/527.92/527.92 | 16.7/16.8/16.8 | 0 | 21187624 |
| projects-navigation | 401.79/434.01/434.01 | 16.7/16.7/16.8 | 0 | 22205112 |
| project-open | 61.54/62.73/62.73 | 16.7/16.7/16.8 | 0 | 23448204 |
| plan-open | 829.26/831.76/831.76 | 16.7/16.7/16.8 | 0 | 13776160 |
| plan-pan | 152.75/157.53/157.53 | 16.7/16.7/16.8 | 0 | 14109772 |
| plan-zoom | 55.48/66.49/66.49 | 16.7/16.8/16.8 | 0 | 14193088 |
| scene-open | 856.32/865.7/865.7 | 16.7/16.8/133.4 | 10 | 27728884 |
| scene-orbit | 173.03/174.86/174.86 | 16.7/16.8/16.8 | 0 | 20815704 |
| scene-zoom | 60.43/62.4/62.4 | 16.7/16.8/16.8 | 0 | 22661544 |
| scene-select | 459.78/464.5/464.5 | 16.7/16.7/16.8 | 0 | 15922436 |
| workspace-save-sync | 1097.23/1121.99/1121.99 | 16.7/16.8/33.4 | 0 | 22999172 |

All assertions passed, including scene orbit/zoom not sorting pins again or rebuilding geometry. Scene open still had 10 observed long tasks and a 133.4 ms maximum frame gap; investigate initialization separately. Legacy save remains highest median ready and includes debounce/API/driver waits. Sheet short-drag includes intentional hold. Heap excludes GPU/process memory; no React commit count, physical Android or 120 Hz measured. Different CPU, OS, database and sample count from prior baselines preclude controlled speedup claims. Historical baselines unchanged.
