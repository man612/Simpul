# Deep product audit — historical evidence, 2026-12-03

Baseline: main 5468fd5e9b81fd2654440d418b3e282edccd736c. Findings from actual source inspection and primary product documentation; recommendations are design/engineering judgments, not independent user research or certification. No fresh profiling/device test in audit. Preserve this snapshot; update STATUS for new facts.

## Reference products and takeaways
- Fieldwire: plan-centric field tasks, location pins, photos/forms, calibrated sheets, revisions, reports. Adopt work from plan, not record-first navigation. https://help.fieldwire.com/
- NetBox: device type vs installed device, components/ports, racks, physical cables and trace, IPAM. Adopt domain model, not dense desktop UI. https://netbox.readthedocs.io/ ; https://github.com/netbox-community/devicetype-library (check licenses and data accuracy).
- MaintainX: work orders, procedures, asset history, QR, offline field work. https://help.getmaintainx.com/
- QField: mobile spatial editing, snapping, forms, offline workflows. https://docs.qfield.org/
- PlanRadar: floor-plan tickets, photos/annotations, offline and PDF documentation. https://help.planradar.com/
- Autodesk Build: sheets/revisions, issues, models and mobile project data. https://help.autodesk.com/
- ODK: structured field data, repeat groups, draft and conditional forms. https://docs.getodk.org/
- GOV.UK forms/radios: https://design-system.service.gov.uk/components/radios/ ; https://www.gov.uk/service-manual/design/form-structure
- Android adaptive navigation, offline-first, performance: https://developer.android.com/develop/ui/compose/layouts/adaptive ; https://developer.android.com/topic/architecture/data-layer/offline-first ; https://developer.android.com/topic/performance/vitals/render
- Material, Atlassian, Apple: semantic surfaces, action hierarchy, color/accessibility. https://m3.material.io/ ; https://atlassian.design/foundations/color/ ; https://developer.apple.com/design/human-interface-guidelines/
- WCAG 2.2: https://www.w3.org/TR/WCAG22/ ; Android touch targets: https://developer.android.com/guide/topics/ui/accessibility/apps
- React and browser performance: https://react.dev/reference/react/Profiler ; https://react.dev/reference/react/useDeferredValue ; https://web.dev/articles/animations-guide ; https://web.dev/articles/rendering-performance ; https://web.dev/articles/inp ; https://developer.chrome.com/docs/devtools/performance/
- Three.js resources/rendering: https://threejs.org/manual/ ; IFC standard: https://www.buildingsmart.org/standards/bsi-standards/industry-foundation-classes/
- AXIS Site Designer: model-based camera planning and storage/bandwidth. https://sitedesigner.axis.com/
- Schneider Electric/APC UPS runtime: vendor model/load curves, not fixed generic efficiency. https://www.apc.com/
- Fluke Networks: wire map vs qualification/certification, permanent link vs channel. https://www.flukenetworks.com/
- PostgreSQL JSONB row-lock note: https://www.postgresql.org/docs/current/datatype-json.html
- Security: https://mas.owasp.org/MASVS/ ; https://owasp.org/www-project-application-security-verification-standard/
- Langkah upstream and licensing: https://github.com/man612/Langkah (private), https://github.com/liketrek/TREK ; existing LICENSE/NOTICE are authoritative.

These are entry points for further research, not a claim every feature/tier/version was independently tested. Reopen specific product docs/manuals when implementing; record version/date and applicable scope, primary source vs community report. Do not copy proprietary UI/models.

## Code findings (confirmed by reading)
| Evidence | Finding / impact | Work IDs |
|---|---|---|
| src/context-ui.jsx progress() | Done tasks / all non-archived tasks, not installed/tested completion; home attention mostly faults/open tasks, not due/blocked/priority scheduling. | P1-01, P1-02 |
| src/context-model.js, src/app/App.jsx scope | Project-owned records grouped by location; shared device refs limited, workspace still project scope; stable asset/point separation missing. | P0-02, P1-03 |
| src/app/App.jsx go/back | useState navigation resets query/filter/detail, no full persisted work context/deep link. | P1-01 |
| src/features/records/RecordEditor.jsx | Conditional sections and draft protection, but draft is React state, not durable; attachments base64; field options recalculate with draft changes. | P0-04, P1-04 |
| src/features/records/RecordBrowser.jsx | 24 initial results, Load More grows DOM; weakmap text cache; deferred query. | P0-01, P0-06 |
| src/visual-workspace.jsx Plan | fixed 1000x700, background preserveAspectRatio=none; distortion possible with physical width/height differing. | P0-05 |
| src/visual-workspace.jsx Topology | selected-floor root + immediate neighbors; not complete cross-floor topology. | P2-03 |
| src/visual-3d.jsx | on-demand rendering and DPR cap already; paint sorts anchors and checks occupied.some for each, potentially quadratic; rebuild clears geometry; GLB scale-to-fit/offset not physically registered. | P0-06, P2-02 |
| src/scene-scale.js / scene-mount.js / scene-support.js | estimated largest dimension, default mount height, illustrative support; no guarantee of surveyed physical mount. | P2-02, P2-04 |
| src/design-controls.jsx | DXF subset, IFC converted to GLB geometry, 2 MiB input cap, GLB external URI rejection; not full BIM. | P2-01/02 |
| src/features/tools/Tools.jsx | cable total divided by roll ignores indivisible runs; result stored text; subnet parser accepts empty octet via Number(''); other calculators simplistic. | P2-05 |
| src/engineering.jsx | 3D route length function, horizontal FOV estimate with wall intersections, rack elevation and wiring; limitations should remain visible. | P2-01/03/04 |
| src/model.js | 17 kinds/10 systems, simple test/service records; no structured result protocols or persistent unit lifecycle. | P1-03, P3-01/02 |
| visual-workspace.jsx report() | CSV five columns, not handover report. | P3-03 |
| server/index.mjs, src/store.js, src/workspace.js, src/sync-merge.js | one JSONB row, full GET/PUT, snapshot IDB + base64, canonical comparisons and retries, 25 MiB body limit. Data integrity/scalability risk, actual lag contribution needs profiling. | P0-02/03 |
| Start-Simpul.ps1, capacitor.config.json | loopback Windows binding, native relative API path; no verified physical Android endpoint or authentication. | P0-07, P0-08 |
| styles + modules | duplicate override layers and large mixed-responsibility files. | P0-06, P1-05 |

## Historical measured evidence
UI-REFINEMENT.md: main JS 585.08 -> 518.59 KB uncompressed; median editor 83.6 -> 16.8ms; 390px p95 editor 117ms/project 150.5ms, pan 16.8ms, close detail 50.2ms; project max 217.4ms vs 434.8ms. Headless Chromium software rendering, noisy small samples, not real phone FPS, not INP. Need repeatable profiles before declaring root cause. Earlier tests passed UI 320/390/1280, icon fallback, conditional CCTV, PostgreSQL save and QA cleanup, nested drag/reduced motion. See historical docs.

## Product conclusions
Priority is reliable and understandable work, not adding more arbitrary features. Location stable, projects change it, device point persists after unit replacement. 2D plan primary, 3D helpful context. Quick capture/guided/advanced input, catalog + auto-ports, structured calculations/tests and reports, offline/recovery, real Android. Industrial Soft with Langkah assets and animation preserved. No full photorealistic BIM, Rust rewrite or AI chatbot priority.

Heuristic maturity (not benchmark): feature coverage 8/10, visual identity 7, engineering interaction 6, consistency 6, forms 5, workflow 5, engineering accuracy 5, architecture 5, mobile perf 4, handover 3, data scale 3, Android readiness 3. Do not use these scores as acceptance criteria. No independent technician user study, complete WCAG/SNI review or physical 60/120Hz validation yet.
