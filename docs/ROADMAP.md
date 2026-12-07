# Delivery roadmap — approved direction, not completed work

Status vocabulary: OPEN / IN PROGRESS / BLOCKED / VERIFIED (with actual tests/commit). Items without an explicit status are OPEN. Keep IDs stable, update status and evidence per session. Work in coherent end-to-end slices, not feature placeholders; plan full product but don't attempt a risky big-bang rewrite. P0 first unless owner explicitly prioritizes a task; note dependencies. Every item includes light/dark mobile/desktop states, accessibility, data migration/recovery where relevant, and regression checks per AGENTS.

Three of 27 work packages have verified deliverables integrated into main via PR #5 (2026-12-07). The owner has prioritized repository structure and software maintainability before new features. P0-06 architecture cleanup is the current engineering focus; product scope and all existing task IDs remain unchanged. P0 has eight packages. P0-01 covers the test baseline and P0-02 covers the data contract and recovery rehearsal. P0-03 covers record sync, offline persistence, separate files and a reversible workspace switch verified on an isolated cluster. See [current status](STATUS.md).

## P0 — reliability, performance, correct geometry, Android
| ID | Scope / dependency | Acceptance |
|---|---|---|
| P0-01 | Portable test harness + baseline profiling | VERIFIED in PR [#1](https://github.com/man612/Simpul/pull/1). Linux/Windows build and browser suite, isolated PostgreSQL 17 integration on Linux, repeated production-build profiles with synthetic fixtures. [Commands](DEVELOPMENT.md) and [measured baseline](PERFORMANCE-BASELINE.md) document the metrics, environment and skips. Field INP, React commits, physical Android and GPU timings remain separate measurements. |
| P0-02 | Data contract and migration ADR; before P0-03/P1-03 | VERIFIED in PR [#2](https://github.com/man612/Simpul/pull/2). [ADR and rehearsal](decisions/P0-02-workspace-data-contract.md) inventory 17 kinds, preserve IDs, unknown fields and bytes, and report unresolved relationships. A synthetic round-trip verifies deterministic recovery. The additive SQL migration and live cutover remain P0-03 work. |
| P0-03 | Incremental server/local storage and sync (P0-02) | VERIFIED in [PR #5](https://github.com/man612/Simpul/pull/5). [Storage, offline client, and cutover](decisions/P0-03-record-sync-storage.md) verify per-record edits, file transfer and thumbnails, conflict and retry, browser restart, legacy-state reconciliation, single-writer enforcement, backup restore and rollback. Live deployment awaits the owner gate. |
| P0-04 | Durable drafts and explicit sync state (coordinate P0-03) | reopen draft after forced close/offline; saved locally vs synced vs conflict clearly visible; preserve inactive spec values, recover quota/network errors; no silent data loss. |
| P0-05 | Correct scale and shared coordinate math | 30x10 / 10x30 floor physical ratio, background not distorted, known-distance calibration, legacy point preservation, route lengths test; uncalibrated data clearly flagged. |
| P0-06 | Performance and architecture cleanup (P0-01 baseline) | IN PROGRESS — initial test layout cleanup proposed; CI verification pending. Profile actual bottlenecks; incremental 3D, label spatial index, virtual lists, memo/worker only justified, CSS and modules split by domain; repeat same traces, compare metrics incl tail stalls, no regression in motion/drag/asset fallback. |
| P0-07 | Android offline-capable deployment (P0-03/08) | configurable secure endpoint + local SQLite adapter, APK build, offline restart/sync tested; physical 60/120Hz test with device details, not software-render claim. |
| P0-08 | Security/recovery baseline (before any remote access) | threat model, secure auth/authorization if remote, TLS, schema/file validation, no secrets or data leaks, restore drill on isolated DB, no public localhost service. |

## P1 — context and work
| ID | Scope | Acceptance |
|---|---|---|
| P1-01 | Navigation/home activity | preserve global five destinations; resume actual project/floor/view, back/scroll/filter state, due/blocked/faults, global quick capture; no fabricated data; desktop/touch tested. |
| P1-02 | Flexible work stages + progress | survey/planning/prep/install/test/handover/maintenance optional; distinct counts for surveyed, cable, installed, verified, docs; zero/NA/unknown correct; service-only flow. |
| P1-03 | Location-owned points/asset unit history (P0-02/03) | shared physical assets across projects, replacement retains serial/history, location with multiple projects/floors; no duplicate record or wrong automatic merge. |
| P1-04 | Quick capture/guided/advanced input | prefill context, add 20 devices without repeating specs, sequential codes, bulk edit, Save & add next, draft, field validation, undo, no forced wizard. |
| P1-05 | Design system consolidation | reuse Langkah components, semantic tokens, Industrial Soft, 64 assets; consistent fields, icons, hit targets, modal focus/keyboard/drag, responsive dark/light, visual audit all major states. |

## P2 — engineering workspace
| ID | Scope | Acceptance |
|---|---|---|
| P2-01 | Plan workspace (P0-05) | full-screen mode toolbar, calibrated import and revision, snap/measure, undo/redo, selection, touch/mouse, layered plan and link to tasks/photos; scale confidence. |
| P2-02 | Physical 3D (P0-05/06) | measured/vendor/estimated distinction, real mount anchors, warnings for unsupported locations, registered GLB, cross-view coordinate agreement, no fake geometry as measured, incremental render and resource cleanup. |
| P2-03 | Connectivity/rack (P1-03) | terminal-based graph, passive patch trace across floors, port compatibility/occupancy, logical VLAN/subnet separate, rack U/side/depth rules, wiring provenance, cycles/unknown gaps. |
| P2-04 | Device type catalog | generic + sourced models, dimensions/mount/ports/manual/license, instantiate reviewed port templates, preserve existing 64 art assets, no invented vendor specs. |
| P2-05 | Structured calculators | pure tested formulas, cable cut allocation 7x80m => 3x305m, vertical routes/slack, CCTV groups, PoE port+budget, UPS/voltage drop/Ohm/subnet edge cases, structured inputs/outputs and apply to RAB, limitations clear. |

## P3 — evidence and lifecycle
| ID | Scope | Acceptance |
|---|---|---|
| P3-01 | Inspections/tests | method/instrument/units/limits/source/result, measured evidence and retest history, fail -> corrective work, distinction wire map vs certification; no unsupported safety claim. |
| P3-02 | Maintenance and QR | stable QR resolves offline, work orders, warranty/recurring service, symptoms/cause/action/retest, replacement history and schedule. |
| P3-03 | Handover reporting | PDF report + data export, as-built revision, assets/serials, port/cable/rack, tests/evidence, material/cost, warranty/exceptions/signoff; source revision and export privacy. |
| P3-04 | Photo evidence and documents (P0-03) | originals + thumbnails + non-destructive annotations, before/after, timestamps/object refs, queued upload and offline recovery, access limits. |

## P4 — expansion after foundations
P4-01 richer PDF/DXF/IFC reference support and interoperable export; P4-02 verified vendor catalogs and instrument import; P4-03 collaboration with permissions/audit and secure sync; P4-04 technician usability study and iterative refinement; P4-05 optional automation from real workflow needs. Acceptance defined in ADR/task before implementation. No AI/photorealism-first feature bloat.

## Release acceptance scenarios (all pending full integrated verification)
- New site and project without ambiguity; multiple projects at same site; replace a unit without losing history.
- Add 20 CCTV points efficiently; calibrated plan, cross-floor cable/patch trace, actual vs estimate and BOM.
- Test device, fail/correct/retest; maintenance history and full handover report.
- Offline capture, app restart, reconnect/conflict, interrupted file upload and backup restore with no lost data.
- Touch/mouse/wheel/keyboard, safe area/soft keyboard, 320/390/1280, dark/light, rapid modal reversals, reduced motion.
- Physical Android 60/120Hz tests, frame pacing and performance metrics. No blanket 120FPS claim.
- Secure deployment, no raw secrets/customer data in git; verified migration with counts, IDs, links, attachments and rollback.
