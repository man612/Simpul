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
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class NativeSessionOwnerTest {
    private static NativeSessionOwner.Grant grant(String user, String workspace, String role, long expiry) {
        return new NativeSessionOwner.Grant("server", user, workspace, role, true, expiry);
    }

    private static final class Reply implements NativeSessionFence.Reply {
        final CountDownLatch done = new CountDownLatch(1);
        JSONObject value;
        String error;
        @Override public void success(JSONObject result) { value = result; done.countDown(); }
        @Override public void failure(String code) { error = code; done.countDown(); }
        void await() throws Exception { assertTrue(done.await(5, TimeUnit.SECONDS)); }
    }

    private static Reply call(NativeSessionOwner owner, String id, String message) throws Exception {
        Reply reply = new Reply();
        owner.submit(id, message, reply);
        reply.await();
        return reply;
    }

    private static void denied(NativeSessionOwner owner, String workspace) throws Exception {
        try { owner.open(workspace); fail("Access unexpectedly granted"); }
        catch (IllegalStateException expected) { assertEquals("Access denied", expected.getMessage()); }
    }

    @Test public void grantMismatchExpiryAndReadOnlyRoleFailBeforeOpeningDatabase() throws Exception {
        AtomicLong now = new AtomicLong(100);
        AtomicReference<NativeSessionOwner.Grant> resolved = new AtomicReference<>();
        AtomicInteger opens = new AtomicInteger();
        NativeSessionOwner owner = new NativeSessionOwner("server", workspace -> resolved.get(), scope -> {
            opens.incrementAndGet();
            throw new IOException("Must not open");
        }, now::get);
        NativeSessionOwner.Grant[] rejected = {
            null,
            grant("u", "other", "owner", 200),
            grant("u", "work", "viewer", 200),
            grant("u", "work", "admin", 200),
            grant("u", "work", "editor", 100),
            grant("u", "work", "editor", 101 + NativeSessionOwner.MAX_LEASE_MS),
            grant("bad user", "work", "owner", 200),
            new NativeSessionOwner.Grant("foreign", "u", "work", "owner", true, 200),
            new NativeSessionOwner.Grant("server", "u", "work", "owner", false, 200)
        };
        for (NativeSessionOwner.Grant item : rejected) {
            resolved.set(item);
            denied(owner, "work");
        }
        assertEquals(0, opens.get());
        assertTrue(owner.close(5, TimeUnit.SECONDS));
    }

    @Test public void singleOwnerReopensOnlyAfterCloseAndKeepsInternalIdentityScopes() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-owner-", ".sqlite", context.getCacheDir());
        AtomicLong now = new AtomicLong(100);
        AtomicReference<String> user = new AtomicReference<>("account-a");
        AtomicInteger opens = new AtomicInteger();
        NativeSessionOwner owner = new NativeSessionOwner("server",
            workspace -> grant(user.get(), workspace, "editor", 200),
            scope -> {
                opens.incrementAndGet();
                return new ScopedNativeSession(context, new ScopedRecordDatabase(context, file, scope));
            }, now::get);
        try {
            String a = owner.open("work");
            Reply saved = call(owner, a, "{\"op\":\"commitDraft\",\"key\":\"draft-v1:editor\",\"expected\":null,\"payload\":\"saved\"}");
            assertNull(saved.error);
            assertTrue(saved.value.getBoolean("committed"));
            user.set("account-b");
            try { owner.open("work"); fail("Concurrent session opened"); }
            catch (IllegalStateException expected) { assertEquals("Session already owned", expected.getMessage()); }
            assertEquals(1, opens.get());
            assertTrue(owner.close(5, TimeUnit.SECONDS));
            String b = owner.open("work");
            assertNotEquals(a, b);
            assertEquals("session-closed", call(owner, a, "{\"op\":\"snapshot\"}").error);
            Reply missing = call(owner, b, "{\"op\":\"readDraft\",\"key\":\"draft-v1:editor\"}");
            assertNull(missing.error);
            assertTrue(missing.value.isNull("payload"));
            assertTrue(owner.close(5, TimeUnit.SECONDS));
            user.set("account-a");
            String fresh = owner.open("work");
            Reply recovered = call(owner, fresh, "{\"op\":\"readDraft\",\"key\":\"draft-v1:editor\"}");
            assertNull(recovered.error);
            assertEquals("saved", recovered.value.getString("payload"));
            now.set(200);
            assertEquals("session-closed", call(owner, fresh, "{\"op\":\"snapshot\"}").error);
        } finally {
            assertTrue(owner.close(5, TimeUnit.SECONDS));
            SQLiteDatabase.deleteDatabase(file);
        }
    }

    @Test public void expiredInFlightReplyAndTimedOutCleanupCannotExposeOrReplaceSession() throws Exception {
        AtomicLong now = new AtomicLong(100);
        CountDownLatch entered = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CountDownLatch cleanupEntered = new CountDownLatch(1);
        CountDownLatch cleanupRelease = new CountDownLatch(1);
        AtomicInteger opens = new AtomicInteger();
        NativeSessionOwner owner = new NativeSessionOwner("server", workspace -> grant("u", workspace, "owner", 200),
            scope -> {
                opens.incrementAndGet();
                return new NativeSessionWorker.Endpoint() {
                    final NativeSessionFence fence = new NativeSessionFence();
                    @Override public String id() { return fence.id(); }
                    @Override public void revoke() { fence.revoke(); }
                    @Override public void dispatch(String id, String message, NativeSessionFence.Reply reply) {
                        fence.dispatch(id, () -> {
                            entered.countDown();
                            if (!release.await(5, TimeUnit.SECONDS)) throw new IOException("Test timeout");
                            return new JSONObject().put("private", "old");
                        }, reply);
                    }
                    @Override public void close() throws Exception {
                        cleanupEntered.countDown();
                        if (!cleanupRelease.await(5, TimeUnit.SECONDS)) throw new IOException("Test timeout");
                    }
                };
            }, now::get);
        try {
            String id = owner.open("work");
            Reply pending = new Reply();
            owner.submit(id, "snapshot", pending);
            assertTrue(entered.await(5, TimeUnit.SECONDS));
            now.set(200);
            release.countDown();
            pending.await();
            assertEquals("session-closed", pending.error);
            assertNull(pending.value);
            assertFalse(owner.close(0, TimeUnit.MILLISECONDS));
            assertTrue(cleanupEntered.await(5, TimeUnit.SECONDS));
            try { owner.open("work"); fail("Replacement opened during cleanup"); }
            catch (IllegalStateException expected) { assertEquals("Session already owned", expected.getMessage()); }
            assertEquals(1, opens.get());
            assertEquals("session-closed", call(owner, id, "snapshot").error);
        } finally {
            release.countDown();
            cleanupRelease.countDown();
            assertTrue(owner.close(5, TimeUnit.SECONDS));
        }
    }
}
