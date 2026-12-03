# Current status — update at the end of every implementation session

As of 2026-12-03, audited application source on main: `5468fd5e9b81fd2654440d418b3e282edccd736c`. This SHA is the parent/baseline for the continuity documentation; subsequent HEAD includes this documentation. Last verified runtime described in UI-REFINEMENT was `8aa3eea`; formatting/docs/test changes followed. No new runtime build or device test was performed when adding this pack.

## Observed working baseline
React/Vite PWA, Capacitor Android scaffold, Fastify/Drizzle/PostgreSQL 17 local via Podman; IndexedDB snapshot and three-way conflict merge. 17 record kinds, 10 systems, 64 local WebP illustrations, 2D plan, 3D viewer, rack, cable routes, wiring, topology, camera coverage estimates, 8 toolbox entries, CSV/JSON, QR labels, conditional forms, project/location context, Langkah/Industrial Soft light/dark. DXF line/polyline, GLB and partial IFC geometry import exist with limitations. Main bootstrap modularized, separate app pages/overlays, record editor/detail/browser, tools, wiring. These are not exhaustive feature certifications.

Last recorded regression: viewports 320x568, 390x844, 1280x900, asset fallback, CCTV IP/analog, validation, save to PostgreSQL and QA cleanup, modal/drag/reduced motion. Historical local record count 1,174 (1,170 demo), not a guaranteed present count. No production data in repo. No APK/physical Android validation. Historical screenshots local only.

## Open / verified limitations
- One server JSONB workspace row; whole-array GET/PUT; local snapshot; embedded base64 attachments; body limit 25 MiB; no per-record sync, no persistent editor draft. No auth; local-only deployment.
- Location aggregation is not yet canonical site-owned assets; point vs unit identity not separated.
- Fixed SVG 1000x700, stretched background; geometry estimates and GLB fit not surveyed registration. Topology local neighbors on selected floor.
- Tools store result text rather than reproducible structured calculation. Basic test/maintenance records, no full handover PDF or evidence pipeline.
- UI frame stalls: prior 390px headless software rendering p95 pan 16.8 ms, close detail 50.2 ms, editor 117 ms, project 150.5 ms; max project gap 217.4 ms; median editor 16.8 ms. Small/noisy samples; no physical 120 Hz claim.
- No verified native API path to Windows localhost, no native local SQLite yet. No end-to-end real device proof.
- CSS override layers, large context/geometry modules, repeatable tests depend on local Windows paths; cloud test harness incomplete.

## Next actionable work
Start P0-01 (portable baseline/profiling and regression harness) and P0-02 (data contract/migration design + tests), coordinate before changing sync. P0-03 and P0-04 address storage and drafts, P0-05 geometry correctness. Do not treat all P0 tasks as complete. See ROADMAP.

## Session status template
Date / task ID / base SHA / branch or PR / delivered / migration and rollback / commands + actual results / metrics + environment / skipped tests / open defects / next action / documentation updated.
