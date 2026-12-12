# Start here — Simpul continuity pack

Updated 2026-12-07. Approved direction from the product owner following the deep product audit. This pack is a specification and operating contract, not a claim of implementation.

## First 10 minutes
Read root AGENTS.md, STATUS, ROADMAP, then the domain spec relevant to your task. Read HANDOFF for history. Inspect actual HEAD and code. Choose a task by ID, reproduce current behavior, state acceptance, implement/test, and update handoff. Never reconstruct the app from chat alone.

| Document | Role |
|---|---|
| [STATUS](STATUS.md) | Current verified baseline, open risks and next action |
| [PRODUCT-SPEC](PRODUCT-SPEC.md) | Product intent, journeys, navigation and outcomes |
| [DESIGN-SYSTEM](DESIGN-SYSTEM.md) | Langkah + Industrial Soft UI contracts |
| [ARCHITECTURE](ARCHITECTURE.md) | Storage, domain identity, sync, migration, Android, security |
| [ENGINEERING](ENGINEERING.md) | Spatial model, topology, catalog, calculation and test semantics |
| [RESEARCH-AUDIT](RESEARCH-AUDIT.md) | Historical code findings, references, confidence |
| [ROADMAP](ROADMAP.md) | Master work register, stable IDs, shared acceptance and evidence |
| [P0 closure](P0-CLOSURE.md) | P0 foundation wave and unresolved release gates |
| [P0 release evidence](P0-RELEASE-EVIDENCE.md) | Current acceptance ledger, activation audit and owner/device verification sequence |
| [Product roadmap](roadmaps/PRODUCT.md) | Product feature/workflow track; deferred during code maintenance |
| [Software engineering roadmap](roadmaps/SOFTWARE-ENGINEERING.md) | Engineering epics and dependency-ordered maintenance tasks |
| [SOFTWARE-ENGINEERING](SOFTWARE-ENGINEERING.md) | Code, architecture, portability and quality standards |
| [SOFTWARE-AUDIT](SOFTWARE-AUDIT.md) | Current source observations, research and remaining uncertainty |
| [DEVELOPMENT](DEVELOPMENT.md) | Cloud/local build and test instructions |
| [HANDOFF](HANDOFF.md) | Append session evidence and next steps |
| [PROJECT-HUB](PROJECT-HUB.md) | Project instructions, new chat and Codex prompts |
| [INDUSTRIAL-MOTION](INDUSTRIAL-MOTION.md), [UI-REFINEMENT](UI-REFINEMENT.md) | Historical implementation evidence |

Main is the integration branch. New agents should work from the latest main, not a hardcoded historical SHA. A historical baseline is preserved in STATUS for reproducibility. The official repository (public since owner-approved PR #21 review) is the source of truth for code, actual behavior and decisions; user instructions and verified test results outrank stale documentation. If they disagree, document the discrepancy and resolve it rather than guessing.
