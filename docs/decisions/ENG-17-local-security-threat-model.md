# ENG-17.1 — local trust boundary and remote security gate

Status: draft engineering threat model, 2026-12-08. Base main e74ce920. The config/runtime review is an incremental mitigation, not a security certification, authentication implementation or authorization to expose the service. Product owner must approve remote deployment and provider choice.

## Current system and trust boundaries

- Human operator / browser or Capacitor WebView -> same-origin Fastify HTTP API. Current app has no real login/session/membership/authorization; API trusts callers who reach the listener. Local Windows Podman host publishes 127.0.0.1:4290 only; inside container the server must bind wildcard to receive mapped traffic. Direct launch now defaults to loopback. Localhost is not an identity, malware defense, or protection from other processes/container peers. Development Vite remains a separate local tool; never expose its proxy.
- Fastify -> PostgreSQL using server-only DATABASE_URL. Legacy single JSONB workspace is current default authority. Optional installed staged record-sync schema holds records, versions, outbox receipts, file blobs and thumbnails. Workspace identity hardcoded local. No owner-data cutover authorized. SQL parameterization and transaction fences exist; they are not tenant isolation.
- Browser -> IndexedDB and service worker. Records/drafts/outbox and file cache survive offline; a PWA cache of application shell is separate from data authorization. Local data and export files remain sensitive. Native SQLite and secure token storage are target only.
- Operator -> backups, migration/rollback scripts, Podman network/volume and container images. Secrets/local backups/customer data must never reach Git, CI artifacts or image build context. Synthetic tests only.
- Future external identity provider, HTTPS reverse proxy and remote storage are not installed. No implied trusted proxy or public network mode.

Assets: customer locations and floor plans, device IP/serials and network topology, photos, wiring, inspection evidence, notes and cost, authentication secrets, backup blobs, data integrity/availability and audit history.

## Risk register and gates

| Threat / failure | Current evidence / mitigation | Required before remote or multiuser release |
|---|---|---|
| Unauthorized API access, cross-workspace read/write/delete | No authentication or membership; loopback host publication only; direct launch safer default | Verified sessions, deny by default, server-side workspace/project/object policy on every route including files, feed, snapshot and mutation; negative cross-tenant tests, no role from client |
| Token forgery, identity collision, account takeover | No identity implementation | Verify issuer, audience, signature, expiry, token type and revocation/session policy using maintained provider adapters; safe key rotation; no email-only auto-link; test invalid and expired credentials |
| Network interception or unsafe proxy trust | Local HTTP only, no TLS claim; pg URI passed unchanged | TLS with verified DB and HTTP certificates, explicit proxy trust/address allowlist, firewall, no insecure fallback; confirm deployment config and browser origin |
| Offline device theft, stale authority, shared device | IndexedDB retained and no per-user separation | Scope offline store and caches to internal user/workspace, logout/lock and revocation/reconnect policy, secure native storage and offline access limits; never silently delete pending edits; test switching accounts and stolen/revoked sessions |
| Record tampering, replay, rollback | Existing version checks, transaction fences, replay hashes, conflict UI and synthetic DB restore | Preserve invariants, per-workspace authz and operation audit; validate bounds and authority under concurrency; real owner-approved backup/restore and cutover plan |
| File abuse, unauthorized downloads, oversized input | Existing 25 MiB body limit, hash links, binary attachment and thumbnail handling; no full content scanning/authz | Scope file access by ownership not hash secrecy; type/size/decode/resource limits and safe downloads; abuse/negative tests; no customer uploads to CI |
| Secret exposure, logs, backups and image context | Config errors now avoid raw URI; existing .env/keys ignored, add DB/SQL build exclusions | Audit full build context and images, secret scanning, redacted logs incl request query/body/token, least-privilege DB roles, rotate credentials, recovery runbook; no blanket claim of log safety |
| Denial of service and failed shutdown | Body limits, graceful HTTP/pool lifecycle review | Request/concurrency/rate limits, DB timeouts and health readiness, disk quota, tested SIGTERM/rollback and repeat recovery; measure on actual host |

## Provider portability proposal (not implementation)

Authentication establishes who the caller is; authorization determines what that caller can do. Keep a stable internal Simpul user ID and workspace membership independent of the provider. For stable OIDC identity use verified issuer + subject (not email); persist provider mapping only after proof and explicit account linking. Different providers can have different subject identifiers, session formats, export/migration and offline behavior. A provider adapter verifies supported credentials into a normalized principal; application policy uses internal IDs and membership, not provider-specific claims. Reject missing, invalid, expired and unsupported credentials. Do not introduce a fake local administrator, insecure bypass or trust client-provided user ID. No auth provider installed, no credentials minted, no data migrated. ENG-09.1 must evaluate Firebase, Clerk, Supabase, Keycloak capabilities, export/re-login/migration, operational cost and failure modes with primary docs before choosing. Use synthetic tests for linking, identity collision, invalid token, provider outage and account switch. Preserve legacy local data until an approved ownership mapping and backup/rollback exists.

## Verification and review

Current review only covers config validation, syntax gate, owned runtime cleanup using test doubles and documentation. Actual isolated container startup, full CI, authenticated request tests, two-workspace denial tests, TLS, native device isolation, backup/restore drill, supply chain review and physical Android remain separate acceptance items. Revisit this model when architecture or exposure changes; ASVS/MASVS are checklists, not automatic compliance.

References: [OWASP Threat Modeling](https://cheatsheetseries.owasp.org/cheatsheets/Threat_Modeling_Cheat_Sheet.html), [OWASP Authorization](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html), [ASVS](https://owasp.org/projects/asvs), [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html), [Podman run/publish](https://docs.podman.io/en/latest/markdown/podman-run.1.html), [node-postgres TLS](https://node-postgres.com/features/ssl), [Fastify server](https://fastify.dev/docs/v5.8.x/Reference/Server/).
