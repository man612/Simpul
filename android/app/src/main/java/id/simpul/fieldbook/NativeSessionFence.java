package id.simpul.fieldbook;

import org.json.JSONObject;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.locks.ReentrantLock;

/**
 * One native lifetime, one running operation, no waiting command queue.
 * A native owner revokes before account change. Delivery is serialized with
 * revocation; Reply must be a short nonblocking, non-reentrant callback.
 * Not authentication. A started durable operation can finish in old scope.
 */
final class NativeSessionFence {
    interface Reply {
        void success(JSONObject result);
        void failure(String code);
    }

    private final String id = UUID.randomUUID().toString();
    private final Object lifetime = new Object();
    private final ReentrantLock work = new ReentrantLock();
    private boolean revoked;

    String id() { return id; }

    private boolean valid(String candidate) {
        return !revoked && id.equals(candidate);
    }

    void revoke() {
        synchronized (lifetime) { revoked = true; }
    }

    void dispatch(String candidate, Callable<JSONObject> operation, Reply reply) {
        synchronized (lifetime) {
            if (!valid(candidate)) {
                reply.failure("session-closed");
                return;
            }
        }
        if (work.isHeldByCurrentThread() || !work.tryLock()) {
            synchronized (lifetime) {
                reply.failure(valid(candidate) ? "session-busy" : "session-closed");
            }
            return;
        }
        try {
            synchronized (lifetime) {
                if (!valid(candidate)) {
                    reply.failure("session-closed");
                    return;
                }
            }
            JSONObject result;
            String error = null;
            try {
                result = operation.call();
            } catch (NativeTransferStaging.Busy busy) {
                result = null;
                error = "session-busy";
            } catch (IllegalArgumentException | org.json.JSONException invalid) {
                result = null;
                error = "invalid-command";
            } catch (Exception failure) {
                result = null;
                error = "operation-failed";
            }
            synchronized (lifetime) {
                if (!valid(candidate)) reply.failure("session-closed");
                else if (error != null) reply.failure(error);
                else reply.success(result);
            }
        } finally { work.unlock(); }
    }

    // Call off UI thread. Revoke immediately, then drain before closing
    // owned native resources. No cancellation or retry of committed writes.
    void drain(Callable<Void> cleanup) throws Exception {
        revoke();
        if (work.isHeldByCurrentThread())
            throw new IllegalStateException("Reentrant session close");
        work.lock();
        try { cleanup.call(); }
        finally { work.unlock(); }
    }
}
