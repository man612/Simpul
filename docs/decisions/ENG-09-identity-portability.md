# ENG-09.1 — provider-independent identity (draft)

Date 2026-12-10. Base main 96c08267. This is a proposed architecture and experimental contract, not a provider selection or production login. Existing local unauthenticated deployment remains local-only. Follow ENG-17 threat model and owner approval before remote exposure.

## Separate identity from permissions and credentials

Simpul should own a stable internal user ID and membership/ownership relations. Provider login proves a caller controls an external identity. A verified OIDC issuer and subject pair identifies that identity; the issuer includes its full configured namespace and subject is case-sensitive. The pair is not necessarily stable across issuers or clients using pairwise subjects. No email matching, no client-provided role or local user ID. Future database: internal user table, unique (issuer, subject) mapping referencing user, active/disabled status, workspace membership and explicit scoped permissions. Persist through reviewed migrations with constraints and rollback; no such tables added here. Application permissions must be checked server-side on each request, including objects, files, change feed and sync operations. Authentication is not authorization.

## Provider capability comparison (official documentation consulted 2026-12-10)

| Candidate | Verification / identity | Migration / operational trade-off |
|---|---|---|
| Firebase Auth | Admin SDK verifies client ID tokens; issuer and audience tied to configured project. Revocation checking is separate and may require network. | CLI/Admin exports/imports supported; Firebase scrypt parameters and hash eligibility matter. Do not assume all imported users' password hashes export or MFA/sessions transfer. Managed operation, SDK/project coupling. |
| Clerk | Backend SDK or documented session verification, instance issuer, signature/claims and session policy; pending sessions must not grant access. | Dashboard export can include password digests/TOTP secrets; CLI/API export differs and omits sensitive credentials. Custom migration can retain external ID; unsupported hashes/reset and re-login must be planned. Managed operation. |
| Supabase Auth | Auth user ID and JWT signing key verification; asymmetric JWKS supported; issuer/audience/session policy must be explicit. | Documented auth-schema migration between Supabase projects can preserve password hashes; signing key/session/provider settings require review. This is not automatic arbitrary-provider migration. Keep Simpul Fastify/PG separate; no direct database access merely because Supabase offers it. Managed or self-hosted operation. |
| Keycloak | OIDC realms with issuer and subject; maintained OIDC verification and explicit client/session policy. | Realm import/export and brokering; export/import procedure has operational constraints and Admin Console partial export is not a full backup. Automatic existing-account linking can be unsafe. Self-hosting offers control but adds upgrades, monitoring, backups and availability responsibilities. |

Price, quota, contract and tier-specific features change; no cost ranking or procurement decision in this slice. Test exact account types, MFA, passkeys, social identities, enterprise federation and token/session revocation with chosen provider and plan. Do not store password hashes or MFA seeds in Simpul; sensitive migration exports remain encrypted and operator-controlled, never Git/CI.

## Incremental implementation and fail-closed contract

`server/identity/resolve-principal.mjs` is intentionally not registered as a route. The composition root in a future reviewed authenticated mode must configure a trusted provider verifier (no issuer discovery based on untrusted token), credential size limits, transport and timeouts, supported algorithms, signature, audience, issuer, token type, expiry, revocation/session policy and relevant nonce. Verifier returns null for rejected credentials, throws for unavailable provider and returns normalized verified proof with epoch-millisecond expiry only for accepted credentials. Resolver checks issuer/subject/expiry, reads existing identity mapping plus active user status, rechecks expiry after lookup, returns internal userId only. Missing/foreign/expired/unlinked/inactive/unavailable are denied; no side-effect creation, linking or reactivation. No fake provider in runtime. Test doubles are not cryptographic verification. Internal failures must translate to safe HTTP errors without leaking account existence before future routing. Verify adapter proof before any lookup; never accept decoded JWT or user-provided mapping. No credentials, membership permissions or database schema in this implementation.

Future login flow: browser authorization code with PKCE where supported, secure session design and CSRF defenses; Android system browser/native OAuth flow and secure storage, not embedded credential collection; choose based on provider-specific supported flow and threat model. When interacting with multiple authorization servers, prevent issuer mix-up. Validate redirects and callback state/nonce. Avoid storing bearer tokens in unprotected client persistence. Offline access is a distinct bounded policy; partition caches/outbox by internal user/workspace and prevent replay under another account. Existing unowned local data requires explicit owner-approved ownership mapping and backup/restore, not automatic account claiming.

## Migration rehearsal and exit gate

1. Inventory supported account types, export rights, provider identifier/issuer and exact password/MFA/session portability; verify legal/operational requirements and test synthetic accounts. Plan reauthentication/reset where credentials are incompatible; do not promise seamless token transfer.
2. Create a backup and tested rollback. Establish explicit pre-linked external identity mapping through trusted migration/re-authentication or secure operator process. Enforce uniqueness and transactionality. Never link based solely on matching email, including verified email. No provider provisioning yet.
3. Resolve old/new independently verified identity to the same internal user ID; retain data ownership and membership. Test wrong issuer, missing mapping, duplicate/conflicting links, revoked/expired session, disabled accounts, provider outage, two-workspace denial, logout/account switch and offline pending edits. Re-authenticate with destination provider; expire old sessions by policy.
4. Confirm counts, mappings, membership, file access, data parity and recoverability; staged cutover with explicit owner approval. Security gates: actual cryptographic verification, TLS, server authorization on every route, safe sessions/CSRF, offline isolation, negative tests, physical Android and backup restore. No deployment until passed.

Current evidence: five real Node tests exercise pre-linked mappings, issuer collision, expiry, no email/role trust, disabled/unavailable rejection, expiry during lookup; strict checkJs passed. No real provider or database mapping, no user ID migration, no security certification.

Sources:
- https://openid.net/specs/openid-connect-core-1_0.html
- https://www.rfc-editor.org/rfc/rfc9700.html
- https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html
- https://firebase.google.com/docs/auth/admin/verify-id-tokens
- https://firebase.google.com/docs/auth/admin/manage-sessions
- https://firebase.google.com/docs/auth/import-export-users-cli
- https://clerk.com/docs/guides/development/migrating/export-from-clerk
- https://clerk.com/docs/guides/development/migrating/plan-your-migration
- https://clerk.com/docs/guides/sessions/manual-jwt-verification
- https://supabase.com/kb/troubleshooting/migrating-auth-users-between-projects
- https://supabase.com/docs/guides/auth/signing-keys
- https://www.keycloak.org/server/importExport
- https://www.keycloak.org/docs/latest/server_admin/

### Follow-on rehearsal (ENG-10.1, 2026-12-10)

Candidate identity and membership persistence, read-only PG adapter and coarse workspace policy are in review; see [ENG-10](ENG-10-workspace-access.md). This supersedes the prior statement that no candidate schema code exists, not the no-live-schema/no-provider/no-route gate. All installation is explicit and limited to disposable test DB; pre-linked identities are synthetic, not real migration.
