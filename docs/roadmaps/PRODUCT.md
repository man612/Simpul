# Product Development Roadmap

Status: planning track; feature delivery paused by owner on 2026-12-07 while software engineering foundations are improved. This is not a second status register. [Master roadmap](../ROADMAP.md) owns original work package IDs, acceptance and status. [Product specification](../PRODUCT-SPEC.md) and [field engineering specification](../ENGINEERING.md) own detailed domain rules. PRD IDs are stable planning epics, not new implementation claims. Cross-track prerequisites are mandatory.

| Epic | User outcome | Original packages | Engineering prerequisites |
|---|---|---|---|
| PRD-01 Home/navigation | Resume real work, preserve context and back behavior; five destinations, no fabricated activity | P1-01 | ENG-05, ENG-15 |
| PRD-02 Locations | Permanent site/building/floor/room hierarchy across projects | P0-02, P1-03 | ENG-03, ENG-07, ENG-12 |
| PRD-03 Projects/work | Optional work stages and accurate progress, tasks and work orders | P1-02 | ENG-04, ENG-07 |
| PRD-04 Physical asset lifecycle | Separate point, product type and installed unit; replace without losing history | P1-03, P2-04, P3-02 | ENG-03, ENG-07, ENG-12 |
| PRD-05 Plans | Calibrated 2D plans, correct scale, measurement, editing, revisions | P0-05, P2-01, P4-01 | ENG-04, ENG-16 |
| PRD-06 Physical 3D | Coordinate agreement, sourced dimensions, accurate mounts, transparent estimates | P0-05, P2-02 | ENG-04, ENG-15, ENG-16 |
| PRD-07 Connectivity | Shared physical/logical graph and trace across floors with explicit gaps | P2-03 | ENG-03, ENG-04, ENG-07 |
| PRD-08 Rack/terminals/wiring | Accurate port occupancy, passive patch paths, rack and pin mapping | P2-03 | ENG-03, ENG-04 |
| PRD-09 Calculators | Reproducible inputs/results, formulas, units, invalid cases and estimates | P2-05 | ENG-04, ENG-16 |
| PRD-10 Material/cost | Structured calculation to material/RAB, actual vs planned quantities | P2-05 | ENG-04, ENG-07 |
| PRD-11 Tests/inspection | Method, instrument, limits, evidence, correction and retest; no unsupported certification | P3-01 | ENG-03, ENG-04, ENG-16 |
| PRD-12 Maintenance/QR | Stable offline QR, asset history, recurring service and replacement | P3-02 | ENG-07, ENG-12, ENG-13 |
| PRD-13 Library/catalog | Sourced device models, reviewed port templates, manuals and references | P2-04, P4-02 | ENG-03, ENG-20 |
| PRD-14 Evidence/reports | Original photos, non-destructive annotation, as-built report, portable export | P3-03, P3-04, P4-01 | ENG-08, ENG-11, ENG-12, ENG-19 |
| PRD-15 Fast input/offline drafts | Repeated entry and bulk tools; durable unsaved drafts, saved vs synced vs conflict | P0-04, P1-04, P0-07 | ENG-05, ENG-12, ENG-13 |
| PRD-16 Accounts/collaboration | Safe identity, membership, roles and shared work | P4-03 | ENG-09, ENG-10, ENG-17 |
| PRD-17 Design/interaction | Langkah and Industrial Soft, 64 original assets, consistent accessible controls, smooth motion | P0-06, P0-07, P1-05 | ENG-05, ENG-13, ENG-15, ENG-16 |
| PRD-18 Interoperability/automation | Verified import/export and instrument integration; workflow-driven automation | P4-01, P4-02, P4-05 | ENG-08, ENG-11, ENG-17, ENG-20 |

## Cross-product usability research
P4-04 is explicit and mandatory: observe real technician journeys with novices and experienced users. Define tasks and consent/privacy before study; report success, errors, time, confidence, accessibility and evidence, without inventing observations. Apply findings to relevant PRD epics. No AI-first or photorealism-first expansion.

## Resume gate
Owner authorizes resuming product work; latest main has a reproducible build/test baseline, relevant boundaries, failure/rollback coverage and task-specific dependencies. P0-04 and P0-05 explicitly resumed by owner 2026-12-10 as P0 foundation work; P1–P4 feature delivery remains deferred. See ../P0-CLOSURE.md. Existing capability and all release scenarios in the master remain protected. Choose one end-to-end journey at a time, not 18 parallel feature rewrites.
