package id.simpul.fieldbook;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.io.IOException;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class NativeSessionWorkerTest {
    private static final String A = "[\"server\",\"account-a\",\"work\"]";

    private static final class Reply implements NativeSessionFence.Reply {
        final CountDownLatch done = new CountDownLatch(1);
        final AtomicInteger calls = new AtomicInteger();
        JSONObject value;
        String error;
        Thread thread;
        @Override public void success(JSONObject result) {
            value = result; complete();
        }
        @Override public void failure(String code) {
            error = code; complete();
        }
        private void complete() {
            thread = Thread.currentThread(); calls.incrementAndGet(); done.countDown();
        }
        void await() throws Exception {
            assertTrue("Reply timeout", done.await(5, TimeUnit.SECONDS));
            assertEquals(1, calls.get());
        }
    }

    private static final class BlockedEndpoint implements NativeSessionWorker.Endpoint {
        final NativeSessionFence fence = new NativeSessionFence();
        final CountDownLatch entered = new CountDownLatch(1);
        final CountDownLatch release = new CountDownLatch(1);
        final AtomicInteger runs = new AtomicInteger();
        final AtomicInteger closes = new AtomicInteger();
        final boolean failClose;
        volatile boolean finished;
        BlockedEndpoint(boolean failClose) { this.failClose = failClose; }
        @Override public String id() { return fence.id(); }
        @Override public void revoke() { fence.revoke(); }
        @Override public void dispatch(String id, String message, NativeSessionFence.Reply reply) {
            fence.dispatch(id, () -> {
                runs.incrementAndGet();
                entered.countDown();
                if (!release.await(5, TimeUnit.SECONDS)) throw new IOException("Test timeout");
                finished = true;
                return new JSONObject().put("private", "old result");
            }, reply);
        }
        @Override public void close() throws Exception {
            fence.drain(() -> {
                if (runs.get() != 0 && !finished) throw new IllegalStateException("Closed before work finished");
                closes.incrementAndGet();
                if (failClose) throw new IOException("Private path");
                return null;
            });
        }
    }

    @Test public void busyAdmissionAndCloseReserveRejectStaleWork() throws Exception {
        BlockedEndpoint endpoint = new BlockedEndpoint(false);
        NativeSessionWorker worker = new NativeSessionWorker(endpoint);
        Thread caller = Thread.currentThread();
        Reply started = new Reply();
        try {
            worker.submit(worker.id(), "snapshot", started);
            assertTrue(endpoint.entered.await(5, TimeUnit.SECONDS));
            for (int i = 0; i < 32; i++) {
                Reply busy = new Reply();
                worker.submit(worker.id(), "snapshot", busy);
                busy.await();
                assertEquals("session-busy", busy.error);
                assertSame(caller, busy.thread);
            }
            Reply wrong = new Reply();
            worker.submit("wrong-id", "snapshot", wrong);
            wrong.await();
            assertEquals("session-closed", wrong.error);
            worker.closeAsync();
            worker.closeAsync();
            assertFalse(worker.awaitClosed(0, TimeUnit.MILLISECONDS));
            Reply closed = new Reply();
            worker.submit(worker.id(), "snapshot", closed);
            closed.await();
            assertEquals("session-closed", closed.error);
            endpoint.release.countDown();
            started.await();
            assertEquals("session-closed", started.error);
            assertNull(started.value);
            assertNotSame(caller, started.thread);
            assertTrue(worker.awaitClosed(5, TimeUnit.SECONDS));
            assertEquals(1, endpoint.runs.get());
            assertEquals(1, endpoint.closes.get());
        } finally {
            endpoint.release.countDown();
            worker.closeAsync();
            assertTrue(worker.awaitClosed(5, TimeUnit.SECONDS));
        }
    }

    @Test public void realSessionExecutesSqliteOnWorkerAndPersistsAfterClosure() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-worker-", ".sqlite", context.getCacheDir());
        try {
            NativeSessionWorker worker = new NativeSessionWorker(
                new ScopedNativeSession(context, new ScopedRecordDatabase(context, file, A)));
            try {
                Reply invalid = new Reply();
                worker.submit(worker.id(), new String(new char[ScopedRecordGateway.MAX_MESSAGE_BYTES + 1]), invalid);
                invalid.await();
                assertEquals("invalid-command", invalid.error);
                Reply saved = new Reply();
                worker.submit(worker.id(), "{\"op\":\"commitDraft\",\"key\":\"draft-v1:editor\",\"expected\":null,\"payload\":\"saved\"}", saved);
                saved.await();
                assertNull(saved.error);
                assertTrue(saved.value.getBoolean("committed"));
                assertNotSame(Thread.currentThread(), saved.thread);
            } finally {
                worker.closeAsync();
                assertTrue(worker.awaitClosed(5, TimeUnit.SECONDS));
            }
            try (ScopedRecordDatabase reopened = new ScopedRecordDatabase(context, file, A)) {
                assertEquals("saved", reopened.readDraft("draft-v1:editor"));
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    @Test public void bridgeDeliveryReleasesAdmissionBeforeTheNextCommand() throws Exception {
        BlockedEndpoint endpoint = new BlockedEndpoint(false);
        NativeSessionWorker worker = new NativeSessionWorker(endpoint);
        Reply first = new Reply(), next = new Reply();
        try {
            worker.submitForBridge(worker.id(), "snapshot", new NativeSessionFence.Reply() {
                @Override public void success(JSONObject result) {
                    // Deterministic fast consumer: submit before the first
                    // delivery callback returns. Old worker ordering rejects it.
                    worker.submitForBridge(worker.id(), "snapshot", next);
                    first.success(result);
                }
                @Override public void failure(String code) { first.failure(code); }
            });
            assertTrue(endpoint.entered.await(5, TimeUnit.SECONDS));
            Reply busy = new Reply();
            worker.submitForBridge(worker.id(), "snapshot", busy);
            busy.await();
            assertEquals("session-busy", busy.error);
            endpoint.release.countDown();
            first.await();
            assertNull(first.error);
            next.await();
            assertNull(next.error);
            assertNotNull(next.value);
            assertEquals(2, endpoint.runs.get());
        } finally {
            endpoint.release.countDown();
            worker.closeAsync();
            assertTrue(worker.awaitClosed(5, TimeUnit.SECONDS));
        }
    }

    @Test public void cleanupFailureRemainsClosedAndSanitized() throws Exception {
        BlockedEndpoint endpoint = new BlockedEndpoint(true);
        NativeSessionWorker worker = new NativeSessionWorker(endpoint);
        worker.closeAsync();
        try {
            worker.awaitClosed(5, TimeUnit.SECONDS);
            fail("Cleanup failure swallowed");
        } catch (IllegalStateException expected) {
            assertEquals("Session cleanup failed", expected.getMessage());
            assertNull(expected.getCause());
        }
        worker.closeAsync();
        Reply closed = new Reply();
        worker.submit(worker.id(), "snapshot", closed);
        closed.await();
        assertEquals("session-closed", closed.error);
        assertEquals(1, endpoint.closes.get());
        assertEquals(0, endpoint.runs.get());
    }
}
