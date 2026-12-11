package id.simpul.fieldbook;

import android.content.Context;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Objects;
import java.util.concurrent.TimeUnit;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;

/**
 * Native-only composition contract, not an authentication implementation.
 * Resolver MUST be supplied by independently authenticated native/server
 * composition. Never construct grants from untrusted WebView JSON.
 * Lifecycle calls run on one trusted background owner, not the UI thread.
 */
final class NativeSessionOwner {
    static final long MAX_LEASE_MS = 15 * 60 * 1000L;
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._:-]{0,127}");

    interface Resolver {
        Grant resolve(String workspace) throws Exception;
    }

    interface Factory {
        NativeSessionWorker.Endpoint open(String scope) throws Exception;
    }

    // Native adapter output only. Expiry uses the current boot's monotonic
    // elapsed clock; never persist or accept an expiry from JavaScript.
    static final class Grant {
        final String deployment, user, workspace, role;
        final boolean active;
        final long expiresAt;
        Grant(String deployment, String user, String workspace, String role,
              boolean active, long expiresAt) {
            this.deployment = deployment;
            this.user = user;
            this.workspace = workspace;
            this.role = role;
            this.active = active;
            this.expiresAt = expiresAt;
        }
    }

    private static final class Slot {
        final Grant grant;
        final NativeSessionWorker worker;
        Slot(Grant grant, NativeSessionWorker worker) {
            this.grant = grant;
            this.worker = worker;
        }
    }

    private final String deployment;
    private final Resolver resolver;
    private final Factory factory;
    private final LongSupplier clock;
    private volatile Slot current;
    private volatile boolean closing;

    NativeSessionOwner(String deployment, Resolver resolver, Factory factory, LongSupplier clock) {
        if (!validId(deployment)) throw new IllegalArgumentException("Invalid deployment");
        this.deployment = deployment;
        this.resolver = Objects.requireNonNull(resolver);
        this.factory = Objects.requireNonNull(factory);
        this.clock = Objects.requireNonNull(clock);
    }

    static NativeSessionOwner rehearsal(Context context, String deployment, Resolver resolver) {
        Context app = context.getApplicationContext();
        return new NativeSessionOwner(deployment, resolver, scope ->
            new ScopedNativeSession(app, ScopedRecordDatabase.open(app, scope)),
            SystemClock::elapsedRealtime);
    }

    private static boolean validId(String value) {
        return value != null && ID.matcher(value).matches();
    }

    private boolean fresh(Grant grant) {
        long now = clock.getAsLong();
        return now >= 0 && grant.expiresAt > now && grant.expiresAt - now <= MAX_LEASE_MS;
    }

    private boolean allowed(Grant grant, String workspace) {
        return grant != null && grant.active && deployment.equals(grant.deployment) &&
            validId(grant.user) && workspace.equals(grant.workspace) &&
            ("owner".equals(grant.role) || "editor".equals(grant.role)) && fresh(grant);
    }

    private NativeSessionWorker.Endpoint leased(Grant grant, NativeSessionWorker.Endpoint endpoint) {
        return new NativeSessionWorker.Endpoint() {
            @Override public String id() { return endpoint.id(); }
            @Override public void revoke() { endpoint.revoke(); }
            @Override public void close() throws Exception { endpoint.close(); }
            @Override public void dispatch(String id, String message, NativeSessionFence.Reply reply) {
                if (!fresh(grant)) {
                    reply.failure("session-closed");
                    return;
                }
                endpoint.dispatch(id, message, new NativeSessionFence.Reply() {
                    @Override public void success(JSONObject result) {
                        if (fresh(grant)) reply.success(result);
                        else reply.failure("session-closed");
                    }
                    @Override public void failure(String code) {
                        reply.failure(fresh(grant) ? code : "session-closed");
                    }
                });
            }
        };
    }

    // No implicit replacement: old resources must close successfully first.
    // A verified viewer is denied until a separate read-only contract exists.
    synchronized String open(String workspace) throws Exception {
        if (current != null) throw new IllegalStateException("Session already owned");
        if (!validId(workspace) || "local".equals(workspace))
            throw new IllegalArgumentException("Invalid workspace");
        Grant grant;
        try { grant = resolver.resolve(workspace); }
        catch (Exception failure) { throw new IllegalStateException("Identity unavailable"); }
        if (!allowed(grant, workspace)) throw new IllegalStateException("Access denied");
        String scope = new JSONArray().put(deployment).put(grant.user).put(workspace).toString();
        NativeSessionWorker.Endpoint endpoint;
        try { endpoint = Objects.requireNonNull(factory.open(scope)); }
        catch (Exception failure) { throw new IllegalStateException("Session open failed"); }
        // Recheck after potentially slow native DB opening. Own the endpoint
        // even if its lease expired; require successful cleanup before reuse.
        NativeSessionWorker worker = new NativeSessionWorker(leased(grant, endpoint));
        current = new Slot(grant, worker);
        closing = false;
        if (!fresh(grant)) {
            closing = true;
            worker.closeAsync();
            throw new IllegalStateException("Access denied");
        }
        return worker.id();
    }

    // Recheck at the native delivery boundary, not only before submission.
    boolean isCurrent(String id) {
        Slot slot = current;
        return slot != null && !closing && slot.worker.id().equals(id) && fresh(slot.grant);
    }

    void submit(String id, String message, NativeSessionFence.Reply reply) {
        submit(id, message, reply, false);
    }

    void submitForBridge(String id, String message, NativeSessionFence.Reply reply) {
        submit(id, message, reply, true);
    }

    private void submit(String id, String message, NativeSessionFence.Reply reply, boolean bridgeDelivery) {
        Objects.requireNonNull(reply);
        Slot slot = current;
        if (slot == null || closing || !slot.worker.id().equals(id) || !fresh(slot.grant)) {
            reply.failure("session-closed");
            return;
        }
        if (bridgeDelivery) slot.worker.submitForBridge(id, message, reply);
        else slot.worker.submit(id, message, reply);
    }

    // Timeout/failure retains ownership and denies replacement. Caller may
    // wait again after timeout; failure requires an explicit recovery policy.
    synchronized boolean close(long timeout, TimeUnit unit) throws InterruptedException {
        Slot slot = current;
        if (slot == null) return true;
        closing = true;
        slot.worker.closeAsync();
        if (!slot.worker.awaitClosed(timeout, unit)) return false;
        current = null;
        closing = false;
        return true;
    }
}
