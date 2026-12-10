# ENG-12.1 — first isolated browser implementation review

Base ed4b581819845acaa2e0baa8be71082e632361d5. Not production or a UI login. Prior detailed design: [ENG-10 research](ENG-10-authenticated-offline-session-research.md).

## Decision and trade-offs

Separate database per stable tuple (deployment, internal account, workspace) rather than compound keys across every store. JSON array encoding is injective for validated ASCII identifiers; versioned prefix excludes legacy default and metadata must match on open. Session lifetime is intentionally not in the persistent name: reauthentication to the same verified tuple must recover unsynced work. Credentials remain captured in memory and are not stored. Scope does not authenticate a caller or establish that a deployment is trusted; future verified bootstrap must supply identity and endpoint. This first slice uses same-origin relative URLs and injected transport only; no user-configurable remote URL or provider installed.

Guard every scoped DB call and request, combine lifetime abort with timeout, reject redirects and ambient cookies. On close, reject late data and close the old handle after started transactions settle. A transaction already committed to its old partition remains valid; a remote write already committed survives cancellation and must replay with its original operation ID. The app must explicitly close on switch; there is no account manager or automatic offline unlock. A denied session cannot continue. Caller must close it to release resources. No private response service-worker cache is introduced. Local API and bootstrap remain unchanged.

## Evidence and alternatives

- IndexedDB is origin-scoped, not account-scoped. Transaction abort rolls back uncommitted changes; close waits for outstanding transactions. https://www.w3.org/TR/IndexedDB/ and https://developer.mozilla.org/en-US/docs/Web/API/IDBDatabase/close
- Browser shutdown/quota/eviction are not backup guarantees. https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB and https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria
- Abort cancels fetch/body consumption but cannot undo a server commit. Combine timeout and lifetime signal. https://developer.mozilla.org/en-US/docs/Web/API/AbortSignal/any_static and https://developer.mozilla.org/en-US/docs/Web/API/AbortController/abort
- Same-origin XSS can read/write IndexedDB regardless of separate names; don't treat this as encryption or an authorization boundary. https://cheatsheetseries.owasp.org/cheatsheets/HTML5_Security_Cheat_Sheet.html

## Verification and next gates

Run npm test, npm run build and npm run test:ui (includes real Chromium scope rehearsal with deterministic POST barrier); full existing DB, browser offline and cutover suites unchanged. Browser test uses synthetic same-ID records and fake transport, not production auth. CI pending. Extend to actual HEAD/PUT/file-cache races, source generation mismatch, corrupted metadata, quota/failed write, two tabs, persistent profile restart, drafts/mode/thumbnail cleanup, actual provider session/denial and native adapter. Retention/expiry and shared-device threat model require owner approval. No silent deletion or automatic legacy claim. Rollback before integration: close review PR; no live migration or data effect.

- Follow-up review: post-merge main CI 48461543456 completed/success on Linux and Windows. Browser rehearsal additionally blocks late HEAD/PUT responses at deterministic barriers, checks no subsequent upload/POST or stale cache write, same-hash cache isolation and missing scope metadata rejection. Source bodies passed isolated V8 parse after ESM stripping; full native check and real browser CI still pending.

## Follow-on tab coordination review

Web Locks chosen over homemade localStorage leases (clock/expiry races), BroadcastChannel leader election (messages are not ownership), and holding an IndexedDB transaction across network awaits (transaction can auto-close). The lock name includes the stable scope; default exclusive mode, cancellation signal for queued requests; active job releases on settle, not by stealing or assuming abort rolls back a server commit. Real browser termination releases the lock; server idempotency still required across devices, origins and lost responses. A malicious/suspended tab can block progress; no security or availability guarantee. No global logout or retention policy implied; separate decision and production session verification required. Normal local runtime has no new requirement. Sources: https://www.w3.org/TR/web-locks/ (working draft), https://developer.mozilla.org/en-US/docs/Web/API/LockManager/request, https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API/Using_IndexedDB, https://playwright.dev/docs/api/class-browsertype#browser-type-launch-persistent-context .

Test uses deterministic lock query/response barrier rather than sleep, separate account concurrently, abort queued request, failed structured-clone transaction, source mismatch and actual Chromium persistent profile restart. No quota simulation described as actual disk exhaustion; no power-failure guarantee. CI pending.

## Draft rehearsal decision

Use existing meta store inside the validated partition with a reserved versioned key namespace, not localStorage or a global draft ID. A readwrite transaction compares the caller's revision to the stored token before put/delete; fresh random revision on every write avoids ABA on delete/recreate. No transaction spans network requests; no automatic discard after record sync. Separate unsaved draft from locally committed record/outbox and synced data. Structured clone failures must preserve the previous value. Source: https://www.w3.org/TR/IndexedDB/ (transaction scheduling and atomicity), https://developer.mozilla.org/en-US/docs/Web/API/IDBTransaction, https://developer.mozilla.org/en-US/docs/Web/API/Crypto/randomUUID. Rehearsal accepts structured-clone values from trusted test/UI caller; eventual draft validation, size/quota/retention and explicit discard policy require further review. Existing editor not connected to authenticated rehearsal. Scoped metadata is not encrypted or proof of account authorization. No global mode or thumbnail access added.
