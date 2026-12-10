# Simpul — repository instructions for coding agents

## Mission and authority
Simpul is a mobile-first field workspace for IT/low-voltage technicians, including beginners. It is not a generic notes CRUD app or a full architectural BIM authoring product. The goal is to complete real jobs from survey through planning, installation, testing, handover and maintenance, with location, physical infrastructure, knowledge and work linked together.

Read this file, then [docs/START-HERE.md](docs/START-HERE.md), [docs/STATUS.md](docs/STATUS.md), [docs/ROADMAP.md](docs/ROADMAP.md), and the relevant specification(s) before editing. Inspect actual code and current git HEAD; docs distinguish observed baseline from target. User's explicit current task supersedes backlog ordering, not safety/integrity. Repository docs are durable shared context, not proof that a feature exists.

## Non-negotiable product constraints
- Preserve React/Vite, Capacitor Android + PWA, Fastify/Drizzle/PostgreSQL, Podman CLI local deployment unless owner explicitly approves a change. Do not replace PostgreSQL with SQLite: SQLite is a proposed local Android store, PostgreSQL remains server authority. No Rust/native rewrite for its own sake.
- Preserve Langkah/TREK-derived AGPL-3.0 source/notices, existing Poppins/Geist, warm-paper/black action identity, Industrial Soft semantic colors, 5 global destinations (Beranda, Proyek, Alat, Pustaka, Lainnya), all 64 existing original 3D-rendered WebP assets, engineering functionality and user data. Extend with purpose, not randomly recolor/rebrand.
- Mobile first, desktop also works: touch, mouse drag, wheel, keyboard, visible focus, usable 320px width, safe areas, soft keyboard, dark mode. Hide decorative native browser scrollbars without disabling scrolling or accessibility. Avoid generic browser controls/unstyled popup chrome; use accessible semantic HTML within custom design system.
- Every purposeful action has clear state feedback. Smooth, interruptible transitions, drag tracks refresh rate, no jump/bounce/abrupt unmount; reduced motion respected. 120 Hz is a target (8.33 ms/frame), not an unverified promise. Never trade data integrity or accessibility for animation.
- Workflow before records: infer project/location/room from context; quick capture + guided workflows + advanced editor; no unnecessary re-entry, support bulk/repeat and offline drafts. No forced wizard for simple actions. Keep tools/library independently accessible.
- Data is precious. Never delete/reset production volume, seed over real data, silently merge sites by name, or drop unknown fields/IDs during migration. Backup + restore test, idempotency, explicit conflict handling, migration report. Use isolated synthetic data for tests.
- Geometry and calculations must distinguish measured, vendor reference, estimated, unknown and not applicable. Never invent measured conditions, certified coverage, safety compliance or device specifications. Fire alarm/nurse call are safety-critical; documentation and validated manual/standard references, competent signoff, no automatic certification.
- No credentials, customer photos, floor plans, backups, local logs, .env, keys or private datasets in git/cloud artifacts. Localhost is not an authenticated multi-user service. No public exposure without explicit security design. Preserve LICENSE/NOTICE; inspect license of new code/models/catalogs.

## Engineering workflow for every session
1. Check branch/HEAD, git status, docs status and task IDs. Read relevant code and existing tests. Do not overwrite other work or use force push/reset/clean.
2. Confirm behavior by inspecting source, reproducing or profiling. Decide smallest coherent vertical slice from roadmap, with explicit acceptance criteria and dependencies. Research primary docs and implementation for unfamiliar technical issues, record URLs/version and limitations.
3. Keep UI, domain rules, repository/storage, platform adapters separate. Pure engineering functions and deterministic tests; no monolithic App or copy-pasted parallel design systems. Avoid gratuitous dependencies and refactors. Read docs/SOFTWARE-ENGINEERING.md for boundary rules. Keep client/server/shared dependency boundaries enforced by `npm run test:architecture`; do not bypass this test. During the owner-prioritized maintenance phase, preserve all user-visible behavior and defer new product functionality.
4. Implement real behavior end-to-end; verify error, empty, loading, offline and conflict states. Never replace working engineering with decorative mockups. Use existing assets, don't claim screenshot/prototype is running app.
5. Run `npm run check:syntax` before committing source (native Node checks for server/shared/tooling/test JS, TypeScript parser for JSX/TS). Run applicable checks in docs/DEVELOPMENT.md; build, unit/integration/interaction regression, viewport and accessibility checks, performance traces when relevant. Record actual commands, environment, failures and skips; don't claim Android/120 FPS without physical tests.
6. Update docs/STATUS.md and relevant roadmap IDs, add a dated handoff entry in docs/HANDOFF.md. Record base SHA, commits/PR, changed files, migrations, tests, metrics, known blockers and next step. Keep baseline audit historical; update current status, not historical measurements.
7. Commit coherent changes. Codex Cloud should create a branch/PR from latest main when possible; review and merge to main after tests/owner approval. For authorized direct main changes, fast-forward only, verify remote SHA. Do not assume Codex has pushed or merged. No force push.
8. If environment is limited, complete verifiable work, document what remains and how to reproduce. Never pretend local F: drive or physical phone is available in cloud.

## Reading map
- Product and workflows: docs/PRODUCT-SPEC.md
- Visual system and interactions: docs/DESIGN-SYSTEM.md
- Data, offline, security and migration: docs/ARCHITECTURE.md
- Engineering geometry, topology, calculators, evidence: docs/ENGINEERING.md
- Research and code audit: docs/RESEARCH-AUDIT.md
- Master roadmap, canonical task status and acceptance: docs/ROADMAP.md
- Separate tracks: docs/roadmaps/PRODUCT.md and docs/roadmaps/SOFTWARE-ENGINEERING.md
- Required software engineering standards and current audit: docs/SOFTWARE-ENGINEERING.md, docs/SOFTWARE-AUDIT.md
- Build, testing, performance and Codex environment: docs/DEVELOPMENT.md
- Current state and handoff: docs/STATUS.md, docs/HANDOFF.md
- Copy-ready ChatGPT Project/Codex prompts: docs/PROJECT-HUB.md

Communicate with owner in natural Indonesian unless requested otherwise. Explain technical terms when first needed, be specific about tradeoffs, evidence and limitations. Code/documentation can use English for maintainability. Never treat roadmap as completed functionality.
