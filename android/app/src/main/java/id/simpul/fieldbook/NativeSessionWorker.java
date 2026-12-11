package id.simpul.fieldbook;

import java.util.Objects;
import org.json.JSONObject;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;

/**
 * Unmounted background scheduler for one owned, already scoped session.
 * Accept at most one command including queued/running work and its reply.
 * Reserve one cleanup slot. Never execute database work on the submitter.
 * Callbacks are short, nonblocking and non-reentrant; actual WebView delivery
 * still needs its own generation check. This is not a global resource quota.
 */
final class NativeSessionWorker {
    interface Endpoint extends AutoCloseable {
        String id();
        void revoke();
        void dispatch(String id, String message, NativeSessionFence.Reply reply);
        @Override void close() throws Exception;
    }

    private final Endpoint endpoint;
    private final String id;
    private final Object admission = new Object();
    private final CountDownLatch drained = new CountDownLatch(1);
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(
        1, 1, 0L, TimeUnit.MILLISECONDS, new ArrayBlockingQueue<>(2),
        runnable -> new Thread(runnable, "simpul-native-session"),
        new ThreadPoolExecutor.AbortPolicy());
    private boolean busy, closing;
    private volatile boolean cleanupFailed;

    NativeSessionWorker(Endpoint endpoint) {
        this.endpoint = Objects.requireNonNull(endpoint);
        id = Objects.requireNonNull(endpoint.id());
    }

    String id() { return id; }

    // Rejections return on the submitting thread; accepted responses on the
    // worker thread. Do not hold admission while invoking external callbacks.
    void submit(String candidate, String message, NativeSessionFence.Reply reply) {
        submit(candidate, message, reply, false);
    }

    // The bridge already reserves its pending-delivery slot. Do not publish
    // its callback while dispatch still owns the worker's admission flag.
    void submitForBridge(String candidate, String message, NativeSessionFence.Reply reply) {
        submit(candidate, message, reply, true);
    }

    private void submit(String candidate, String message, NativeSessionFence.Reply reply, boolean bridgeDelivery) {
        Objects.requireNonNull(reply);
        String error;
        synchronized (admission) {
            if (closing || !id.equals(candidate)) error = "session-closed";
            else if (message == null || message.length() > ScopedRecordGateway.MAX_MESSAGE_BYTES)
                error = "invalid-command";
            else if (busy) error = "session-busy";
            else {
                busy = true;
                try {
                    executor.execute(() -> {
                        if (bridgeDelivery) dispatchForBridge(candidate, message, reply);
                        else {
                            try { endpoint.dispatch(candidate, message, reply); }
                            finally {
                                synchronized (admission) { busy = false; }
                            }
                        }
                    });
                    return;
                } catch (RejectedExecutionException rejected) {
                    busy = false;
                    error = "operation-failed";
                }
            }
        }
        reply.failure(error);
    }

    private void dispatchForBridge(String candidate, String message, NativeSessionFence.Reply reply) {
        // Endpoint dispatch is synchronous. Capture only one bounded result;
        // leave the endpoint fence before releasing admission or posting it.
        final class Captured implements NativeSessionFence.Reply {
            JSONObject value;
            String error;
            @Override public void success(JSONObject result) { value = result; }
            @Override public void failure(String code) { error = code; }
        }
        Captured captured = new Captured();
        boolean revoked;
        try { endpoint.dispatch(candidate, message, captured); }
        catch (RuntimeException failure) { captured.error = "operation-failed"; }
        finally {
            synchronized (admission) {
                busy = false;
                revoked = closing;
            }
        }
        // The bridge must still recheck the owner at actual main delivery.
        if (revoked) reply.failure("session-closed");
        else if (captured.error != null) reply.failure(captured.error);
        else if (captured.value != null) reply.success(captured.value);
        else reply.failure("operation-failed");
    }

    // Immediate admission fence; revoke before returning to the first caller.
    // Cleanup runs after previously accepted work. No interrupt/cancel/retry.
    // Do not call while holding a callback or wait for closure on the UI thread.
    void closeAsync() {
        synchronized (admission) {
            if (closing) return;
            closing = true;
        }
        // Never hold admission while acquiring the endpoint lifetime lock.
        endpoint.revoke();
        try {
            executor.execute(() -> {
                try { endpoint.close(); }
                catch (Exception failure) { cleanupFailed = true; }
                finally { drained.countDown(); }
            });
        } catch (RejectedExecutionException rejected) {
            cleanupFailed = true;
            drained.countDown();
        } finally { executor.shutdown(); }
    }

    // Native owner/test seam only. A timeout is not proof of cleanup or
    // permission to open a replacement session. No automatic retry.
    boolean awaitClosed(long timeout, TimeUnit unit) throws InterruptedException {
        if (!drained.await(timeout, unit)) return false;
        if (cleanupFailed) throw new IllegalStateException("Session cleanup failed");
        return executor.awaitTermination(timeout, unit);
    }
}
