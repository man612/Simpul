package id.simpul.fieldbook;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class ScopedRecordDatabaseTest {
    private static final String A = "[\"server\",\"account-a\",\"work\"]";
    private static final String B = "[\"server\",\"account-b\",\"work\"]";
    private static JSONObject put(String key, String payload) throws Exception {
        return new JSONObject().put("op","put").put("bucket","confirmed").put("key",key).put("payload",payload);
    }
    @Test public void restartIsolationStaleWriteAndAtomicFailure() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-native-rehearsal-", ".sqlite", context.getCacheDir());
        String token;
        try {
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context,file,A);
                 ScopedRecordDatabase b = new ScopedRecordDatabase(context,file,B)) {
                assertTrue(a.snapshot().isNull("token"));
                assertTrue(a.commit(null,new JSONArray().put(put("same-id","original"))));
                token = a.snapshot().getString("token");
                assertFalse(a.commit(null,new JSONArray().put(put("same-id","stale"))));
                assertTrue(b.commit(null,new JSONArray().put(put("same-id","other account"))));
                JSONObject before = a.snapshot();
                try {
                    a.commit(token,new JSONArray().put(put("same-id","changed"))
                        .put(new JSONObject().put("op","invalid").put("bucket","confirmed").put("key","x")));
                    fail("Invalid operation committed");
                } catch (IllegalArgumentException expected) { /* expected */ }
                assertEquals(before.toString(),a.snapshot().toString());
                assertEquals("other account",b.snapshot().getJSONArray("rows").getJSONObject(0).getString("payload"));
            }
            try (ScopedRecordDatabase reopened = new ScopedRecordDatabase(context,file,A)) {
                assertEquals(token,reopened.snapshot().getString("token"));
                assertEquals("original",reopened.snapshot().getJSONArray("rows").getJSONObject(0).getString("payload"));
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    @Test public void additiveUpgradeDraftIsolationAndRevisionFence() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-draft-rehearsal-", ".sqlite", context.getCacheDir());
        String key = "draft-v1:editor";
        try {
            // Actual v1 schema fixture, not a downgrade of an existing user DB.
            try (SQLiteDatabase old = SQLiteDatabase.openOrCreateDatabase(file, null)) {
                old.execSQL("CREATE TABLE scope_tokens (scope TEXT PRIMARY KEY NOT NULL, token TEXT NOT NULL)");
                old.execSQL("CREATE TABLE record_rows (scope TEXT NOT NULL, bucket TEXT NOT NULL CHECK(bucket IN ('confirmed','pending','meta')), row_key TEXT NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(scope,bucket,row_key))");
                old.execSQL("INSERT INTO scope_tokens(scope,token) VALUES (?,?)", new Object[]{A,"old-token"});
                old.execSQL("INSERT INTO record_rows(scope,bucket,row_key,payload) VALUES (?,?,?,?)", new Object[]{A,"confirmed","r","old-payload"});
                old.setVersion(1);
            }
            String previous;
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context,file,A);
                 ScopedRecordDatabase b = new ScopedRecordDatabase(context,file,B)) {
                previous = a.snapshot().toString();
                assertEquals("old-token",a.snapshot().getString("token"));
                assertEquals("old-payload",a.snapshot().getJSONArray("rows").getJSONObject(0).getString("payload"));
                assertNull(a.readDraft(key));
                assertTrue(a.commitDraft(key,null,"first"));
                assertFalse(a.commitDraft(key,null,"stale"));
                assertTrue(b.commitDraft(key,null,"other"));
                assertTrue(a.commitDraft(key,"first","deleted-marker"));
                assertFalse(a.commitDraft(key,"first","resurrection"));
                assertEquals("other",b.readDraft(key));
                assertEquals(previous,a.snapshot().toString());
                try {
                    a.commitDraft("../invalid",null,"bad");
                    fail("Invalid draft key accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
                try {
                    a.commitDraft(key,"deleted-marker",new String(new char[262145]).replace('\0','x'));
                    fail("Oversized draft accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
                assertEquals("deleted-marker",a.readDraft(key));
            }
            try (ScopedRecordDatabase reopened = new ScopedRecordDatabase(context,file,A)) {
                assertEquals("deleted-marker",reopened.readDraft(key));
                assertEquals(previous,reopened.snapshot().toString());
                assertTrue(reopened.commitDraft(key,"deleted-marker","new"));
            }
            try (SQLiteDatabase check = SQLiteDatabase.openDatabase(file.getPath(),null,SQLiteDatabase.OPEN_READONLY)) {
                assertEquals(3,check.getVersion());
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    @Test public void chunkedFileRecoveryIsolationAndAtomicRepair() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-file-rehearsal-", ".sqlite", context.getCacheDir());
        byte[] bytes = new byte[3 * 1024 * 1024 + 3];
        for (int i = 0; i < bytes.length; i++) bytes[i] = (byte)(i * 13 + (i >>> 16) * 17);
        String hash = ScopedFileCache.digest(bytes);
        byte[] empty = new byte[0];
        String emptyHash = ScopedFileCache.digest(empty);
        try {
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context,file,A);
                 ScopedRecordDatabase b = new ScopedRecordDatabase(context,file,B)) {
                String before = a.snapshot().toString();
                assertNull(a.readFile(hash));
                a.writeFile(hash,bytes);
                a.writeFile(emptyHash,empty);
                assertArrayEquals(bytes,a.readFile(hash));
                assertArrayEquals(empty,a.readFile(emptyHash));
                assertNull(b.readFile(hash));
                assertEquals(before,a.snapshot().toString());
                try {
                    a.writeFile(hash,new byte[]{1});
                    fail("Checksum mismatch accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
                assertArrayEquals(bytes,a.readFile(hash));
            }
            try (SQLiteDatabase raw = SQLiteDatabase.openOrCreateDatabase(file,null)) {
                raw.execSQL("UPDATE file_chunks SET payload=? WHERE scope=? AND hash=? AND part=0",new Object[]{new byte[65536],A,hash});
                raw.execSQL("CREATE TRIGGER fail_chunk BEFORE INSERT ON file_chunks WHEN NEW.part=1 BEGIN SELECT RAISE(ABORT,'injected failure'); END");
            }
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context,file,A)) {
                assertNull(a.readFile(hash));
                try {
                    a.writeFile(hash,bytes);
                    fail("Partial repair committed");
                } catch (android.database.sqlite.SQLiteException expected) { /* expected */ }
                assertNull(a.readFile(hash));
            }
            try (SQLiteDatabase raw = SQLiteDatabase.openOrCreateDatabase(file,null)) {
                try (android.database.Cursor cursor = raw.rawQuery("SELECT count(*) FROM file_chunks WHERE scope=? AND hash=?",new String[]{A,hash})) {
                    assertTrue(cursor.moveToFirst());
                    assertEquals(49,cursor.getInt(0));
                }
                try (android.database.Cursor cursor = raw.rawQuery("SELECT payload FROM file_chunks WHERE scope=? AND hash=? AND part=0",new String[]{A,hash})) {
                    assertTrue(cursor.moveToFirst());
                    assertArrayEquals(new byte[65536],cursor.getBlob(0));
                }
                raw.execSQL("DROP TRIGGER fail_chunk");
            }
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context,file,A);
                 ScopedRecordDatabase b = new ScopedRecordDatabase(context,file,B)) {
                a.writeFile(hash,bytes);
                assertArrayEquals(bytes,a.readFile(hash));
                assertArrayEquals(empty,a.readFile(emptyHash));
                assertNull(b.readFile(hash));
                try {
                    a.readFile("../bad");
                    fail("Invalid hash accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    private static JSONObject command(String op) throws Exception {
        return new JSONObject().put("op", op);
    }

    private static JSONObject writeCommand(Object expected, JSONArray changes) throws Exception {
        return command("commit").put("expected", expected).put("changes", changes);
    }

    @Test public void gatewayFixedScopeCasDraftAndLifetime() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-gateway-", ".sqlite", context.getCacheDir());
        try {
            try (ScopedRecordGateway a = new ScopedRecordGateway(new ScopedRecordDatabase(context, file, A));
                 ScopedRecordGateway b = new ScopedRecordGateway(new ScopedRecordDatabase(context, file, B))) {
                assertTrue(a.execute(command("snapshot")).isNull("token"));
                assertTrue(a.execute(writeCommand(JSONObject.NULL, new JSONArray().put(put("r", "a"))))
                    .getBoolean("committed"));
                assertTrue(b.execute(writeCommand(JSONObject.NULL, new JSONArray().put(put("r", "b"))))
                    .getBoolean("committed"));
                JSONObject saved = a.execute(command("snapshot"));
                assertFalse(a.execute(writeCommand(JSONObject.NULL, new JSONArray().put(put("r", "stale"))))
                    .getBoolean("committed"));
                assertTrue(a.execute(command("commitDraft").put("key", "draft-v1:editor")
                    .put("expected", JSONObject.NULL).put("payload", "saved")).getBoolean("committed"));
                assertFalse(a.execute(command("commitDraft").put("key", "draft-v1:editor")
                    .put("expected", JSONObject.NULL).put("payload", "stale")).getBoolean("committed"));
                assertTrue(b.execute(command("readDraft").put("key", "draft-v1:editor")).isNull("payload"));
                assertEquals(saved.toString(), a.execute(command("snapshot")).toString());
                a.close();
                a.close();
                try {
                    a.execute(command("snapshot"));
                    fail("Closed gateway accepted command");
                } catch (IllegalStateException expected) { assertEquals("Gateway closed", expected.getMessage()); }
                assertEquals("b", b.execute(command("snapshot")).getJSONArray("rows").getJSONObject(0).getString("payload"));
            }
            try (ScopedRecordGateway reopened = new ScopedRecordGateway(new ScopedRecordDatabase(context, file, A))) {
                assertEquals("saved", reopened.execute(command("readDraft").put("key", "draft-v1:editor")).getString("payload"));
                assertEquals("a", reopened.execute(command("snapshot")).getJSONArray("rows").getJSONObject(0).getString("payload"));
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    @Test public void gatewayRejectsUnknownFieldsTypesAndCommandsBeforeMutation() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-gateway-invalid-", ".sqlite", context.getCacheDir());
        try {
            try (ScopedRecordGateway gateway = new ScopedRecordGateway(new ScopedRecordDatabase(context, file, A))) {
                assertTrue(gateway.execute(writeCommand(JSONObject.NULL, new JSONArray().put(put("r", "original"))))
                    .getBoolean("committed"));
                JSONObject saved = gateway.execute(command("snapshot"));
                String token = saved.getString("token");
                JSONObject[] invalid = {
                    command("snapshot").put("scope", B),
                    command("sql").put("query", "SELECT 1"),
                    command("readFile").put("hash", "x"),
                    command("commit").put("expected", JSONObject.NULL),
                    writeCommand(7, new JSONArray().put(put("r", "wrong type"))),
                    writeCommand(token, new JSONArray().put(put("r", "changed")).put(put("r2", "bad").put("scope", B))),
                    writeCommand(token, new JSONArray().put(put("r", "changed")).put(new JSONObject()
                        .put("op", "delete").put("bucket", "meta").put("key", "wrong"))),
                    command("commitDraft").put("key", "draft-v1:editor").put("expected", JSONObject.NULL)
                        .put("payload", 17),
                    command("readDraft").put("key", "../invalid")
                };
                for (JSONObject request : invalid) {
                    try {
                        gateway.execute(request);
                        fail("Invalid request accepted: " + request.getString("op"));
                    } catch (IllegalArgumentException | org.json.JSONException expected) { /* expected */ }
                    assertEquals(saved.toString(), gateway.execute(command("snapshot")).toString());
                }
                assertTrue(gateway.execute(command("readDraft").put("key", "draft-v1:editor")).isNull("payload"));
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    @Test public void gatewayRejectsAggregateOversizeWithoutPartialResultsOrWrites() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-gateway-budget-", ".sqlite", context.getCacheDir());
        try {
            try (ScopedRecordDatabase writer = new ScopedRecordDatabase(context, file, A);
                 ScopedRecordGateway gateway = new ScopedRecordGateway(new ScopedRecordDatabase(context, file, A))) {
                JSONObject before = gateway.execute(command("snapshot"));
                String large = new String(new char[256 * 1024]).replace('\0', 'x');
                JSONArray changes = new JSONArray();
                for (int i = 0; i < 5; i++) changes.put(put("r" + i, large));
                try {
                    gateway.execute(writeCommand(JSONObject.NULL, changes));
                    fail("Oversized commit accepted");
                } catch (IllegalArgumentException expected) { assertEquals("Command byte limit", expected.getMessage()); }
                assertEquals(before.toString(), gateway.execute(command("snapshot")).toString());
                assertTrue(writer.commit(null, changes));
                String saved = writer.snapshot().getString("token");
                try {
                    gateway.execute(command("snapshot"));
                    fail("Oversized snapshot returned");
                } catch (IllegalStateException expected) { assertEquals("Snapshot byte limit", expected.getMessage()); }
                assertEquals(saved, writer.snapshot().getString("token"));
                JSONArray remove = new JSONArray();
                for (int i = 0; i < 5; i++) remove.put(new JSONObject()
                    .put("op", "delete").put("bucket", "confirmed").put("key", "r" + i));
                assertTrue(writer.commit(saved, remove));
                JSONArray many = new JSONArray();
                for (int i = 0; i <= ScopedRecordGateway.MAX_ROWS; i++) many.put(put("small" + i, "x"));
                String current = writer.snapshot().getString("token");
                try {
                    gateway.execute(writeCommand(current, many));
                    fail("Oversized change count accepted");
                } catch (IllegalArgumentException expected) { assertEquals("Invalid change count", expected.getMessage()); }
                assertEquals(current, writer.snapshot().getString("token"));
                assertTrue(writer.commit(current, many));
                try {
                    gateway.execute(command("snapshot"));
                    fail("Oversized row count returned");
                } catch (IllegalStateException expected) { assertEquals("Snapshot row limit", expected.getMessage()); }
                assertEquals(1025, writer.snapshot().getJSONArray("rows").length());
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    private static byte[] streamBytes(int size) {
        byte[] bytes = new byte[size];
        for (int i = 0; i < bytes.length; i++) bytes[i] = (byte)(i * 13 + (i >>> 16) * 17);
        return bytes;
    }

    private static void appendAll(ScopedFileTransfer transfer, String token, byte[] bytes) throws Exception {
        for (int offset = 0; offset < bytes.length; offset += ScopedFileCache.CHUNK_BYTES) {
            transfer.append(token, offset, java.util.Arrays.copyOfRange(bytes, offset,
                Math.min(bytes.length, offset + ScopedFileCache.CHUNK_BYTES)));
        }
    }

    @Test public void streamedTransferRoundTripScopeAndEmptyFile() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-stream-", ".sqlite", context.getCacheDir());
        byte[] bytes = streamBytes(3 * 1024 * 1024 + 3);
        String hash = ScopedFileCache.digest(bytes);
        String emptyHash = ScopedFileCache.digest(new byte[0]);
        try {
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context, file, A);
                 ScopedRecordDatabase b = new ScopedRecordDatabase(context, file, B);
                 ScopedFileTransfer upload = new ScopedFileTransfer(context, a);
                 ScopedFileTransfer other = new ScopedFileTransfer(context, b)) {
                String before = a.snapshot().toString();
                String id = upload.beginWrite(hash, bytes.length);
                appendAll(upload, id, bytes);
                assertNull(a.readFile(hash));
                assertNull(b.readFile(hash));
                try {
                    other.beginRead(hash);
                    fail("Second staging lease accepted");
                } catch (NativeTransferStaging.Busy expected) { /* expected */ }
                upload.finishWrite(id);
                assertEquals(before, a.snapshot().toString());
                assertNull(other.beginRead(hash));
                String empty = upload.beginWrite(emptyHash, 0);
                upload.finishWrite(empty);
                ScopedFileTransfer.Download download = upload.beginRead(emptyHash);
                assertNotNull(download);
                assertEquals(0, download.size);
                upload.finishRead(download.token);
            }
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context, file, A);
                 ScopedFileTransfer transfer = new ScopedFileTransfer(context, a)) {
                ScopedFileTransfer.Download download = transfer.beginRead(hash);
                assertNotNull(download);
                assertEquals(bytes.length, download.size);
                for (int offset = 0; offset < bytes.length; offset += ScopedFileCache.CHUNK_BYTES) {
                    byte[] chunk = transfer.read(download.token, offset);
                    assertArrayEquals(java.util.Arrays.copyOfRange(bytes, offset,
                        Math.min(bytes.length, offset + ScopedFileCache.CHUNK_BYTES)), chunk);
                }
                transfer.finishRead(download.token);
                assertArrayEquals(bytes, a.readFile(hash));
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    @Test public void streamedTransferRejectsWrongOffsetHandleAndChecksum() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-stream-fence-", ".sqlite", context.getCacheDir());
        byte[] bytes = streamBytes(65537);
        String hash = ScopedFileCache.digest(bytes);
        try {
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context, file, A);
                 ScopedFileTransfer transfer = new ScopedFileTransfer(context, a)) {
                a.writeFile(hash, bytes);
                String id = transfer.beginWrite(hash, bytes.length);
                try {
                    transfer.append(id, 1, new byte[65536]);
                    fail("Wrong offset accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
                try {
                    transfer.append("stale", 0, new byte[65536]);
                    fail("Wrong handle accepted");
                } catch (IllegalStateException expected) { /* expected */ }
                try {
                    transfer.finishWrite(id);
                    fail("Incomplete upload accepted");
                } catch (IllegalStateException expected) { /* expected */ }
                appendAll(transfer, id, new byte[bytes.length]);
                try {
                    transfer.finishWrite(id);
                    fail("Wrong digest accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
                assertArrayEquals(bytes, a.readFile(hash));
                String next = transfer.beginWrite(hash, bytes.length);
                assertNotEquals(id, next);
                transfer.abort(next);
                ScopedFileTransfer.Download download = transfer.beginRead(hash);
                assertNotNull(download);
                try {
                    transfer.read(download.token, 1);
                    fail("Wrong read offset accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
                transfer.close();
                try {
                    transfer.read(download.token, 0);
                    fail("Closed transfer accepted read");
                } catch (IllegalStateException expected) { /* expected */ }
                assertArrayEquals(bytes, a.readFile(hash));
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    @Test public void streamedTransferRejectsCorruptionAndRollsBackInjectedSqlFailure() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-stream-rollback-", ".sqlite", context.getCacheDir());
        byte[] bytes = streamBytes(65537);
        String hash = ScopedFileCache.digest(bytes);
        try {
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context, file, A)) {
                a.writeFile(hash, bytes);
            }
            try (SQLiteDatabase raw = SQLiteDatabase.openOrCreateDatabase(file, null)) {
                raw.execSQL("CREATE TRIGGER fail_stream BEFORE INSERT ON file_chunks WHEN NEW.part=1 BEGIN SELECT RAISE(ABORT,'stream failure'); END");
            }
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context, file, A);
                 ScopedFileTransfer transfer = new ScopedFileTransfer(context, a)) {
                String id = transfer.beginWrite(hash, bytes.length);
                appendAll(transfer, id, bytes);
                try {
                    transfer.finishWrite(id);
                    fail("Partial replacement committed");
                } catch (android.database.sqlite.SQLiteException expected) { /* expected */ }
                assertArrayEquals(bytes, a.readFile(hash));
                try {
                    a.writeVerifiedFile(hash, bytes.length, new java.io.ByteArrayInputStream(new byte[0]));
                    fail("Truncated stream accepted");
                } catch (java.io.EOFException expected) { /* expected */ }
                assertArrayEquals(bytes, a.readFile(hash));
            }
            try (SQLiteDatabase raw = SQLiteDatabase.openOrCreateDatabase(file, null)) {
                raw.execSQL("DROP TRIGGER fail_stream");
                raw.execSQL("UPDATE file_chunks SET payload=? WHERE scope=? AND hash=? AND part=0",
                    new Object[]{new byte[65536], A, hash});
            }
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context, file, A);
                 ScopedFileTransfer transfer = new ScopedFileTransfer(context, a)) {
                assertNull(transfer.beginRead(hash));
                String id = transfer.beginWrite(hash, bytes.length);
                appendAll(transfer, id, bytes);
                transfer.finishWrite(id);
                assertArrayEquals(bytes, a.readFile(hash));
                assertNotNull(transfer.beginRead(hash));
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    private static final class SessionReply implements NativeSessionFence.Reply {
        JSONObject value;
        String error;
        int calls;
        @Override public void success(JSONObject result) { value = result; calls++; }
        @Override public void failure(String code) { error = code; calls++; }
    }

    private static SessionReply sessionCall(ScopedNativeSession session, String id, JSONObject command) {
        SessionReply reply = new SessionReply();
        session.dispatch(id, command.toString(), reply);
        assertEquals(1, reply.calls);
        return reply;
    }

    private static JSONObject sessionOk(ScopedNativeSession session, JSONObject command) {
        SessionReply reply = sessionCall(session, session.id(), command);
        assertNull(reply.error);
        assertNotNull(reply.value);
        return reply.value;
    }

    @Test public void nativeSessionComposesRecordsAndCanonicalChunkTransport() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-session-", ".sqlite", context.getCacheDir());
        byte[] bytes = streamBytes(65537);
        String hash = ScopedFileCache.digest(bytes);
        try {
            try (ScopedNativeSession a = new ScopedNativeSession(context, new ScopedRecordDatabase(context, file, A));
                 ScopedNativeSession b = new ScopedNativeSession(context, new ScopedRecordDatabase(context, file, B))) {
                assertTrue(sessionOk(a, writeCommand(JSONObject.NULL, new JSONArray().put(put("r", "a"))))
                    .getBoolean("committed"));
                String id = sessionOk(a, command("beginWrite").put("hash", hash).put("size", bytes.length))
                    .getString("token");
                assertEquals("session-closed", sessionCall(b, a.id(), command("snapshot")).error);
                assertEquals("session-busy", sessionCall(b, b.id(),
                    command("beginRead").put("hash", hash)).error);
                JSONObject first = command("append").put("token", id).put("offset", 0);
                String data = android.util.Base64.encodeToString(java.util.Arrays.copyOf(bytes, 65536), android.util.Base64.NO_WRAP);
                assertEquals("invalid-command", sessionCall(a, a.id(), first.put("data", data + "\n")).error);
                sessionOk(a, first.put("data", data));
                sessionOk(a, command("append").put("token", id).put("offset", 65536)
                    .put("data", android.util.Base64.encodeToString(new byte[]{bytes[65536]}, android.util.Base64.NO_WRAP)));
                sessionOk(a, command("finishWrite").put("token", id));
                JSONObject read = sessionOk(a, command("beginRead").put("hash", hash));
                assertEquals(bytes.length, read.getInt("size"));
                String token = read.getString("token");
                assertArrayEquals(java.util.Arrays.copyOf(bytes, 65536), android.util.Base64.decode(
                    sessionOk(a, command("read").put("token", token).put("offset", 0)).getString("data"), android.util.Base64.NO_WRAP));
                assertArrayEquals(new byte[]{bytes[65536]}, android.util.Base64.decode(
                    sessionOk(a, command("read").put("token", token).put("offset", 65536)).getString("data"), android.util.Base64.NO_WRAP));
                sessionOk(a, command("finishRead").put("token", token));
                assertFalse(sessionOk(b, command("beginRead").put("hash", hash)).getBoolean("found"));
                assertEquals("invalid-command", sessionCall(a, a.id(), command("snapshot").put("scope", B)).error);
                assertEquals("invalid-command", sessionCall(a, a.id(), command("beginWrite").put("hash", hash).put("size", 1.5)).error);
                SessionReply oversized = new SessionReply();
                a.dispatch(a.id(), new String(new char[ScopedRecordGateway.MAX_MESSAGE_BYTES + 1]), oversized);
                assertEquals("invalid-command", oversized.error);
                a.revoke();
                assertEquals("session-closed", sessionCall(a, a.id(), command("snapshot")).error);
                assertTrue(sessionOk(b, command("snapshot")).isNull("token"));
            }
            try (ScopedNativeSession fresh = new ScopedNativeSession(context, new ScopedRecordDatabase(context, file, A))) {
                assertEquals("a", sessionOk(fresh, command("snapshot")).getJSONArray("rows").getJSONObject(0).getString("payload"));
                assertTrue(sessionOk(fresh, command("beginRead").put("hash", hash)).getBoolean("found"));
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }

    @Test public void nativeFenceRejectsBusyAndRevokedInFlightResult() throws Exception {
        NativeSessionFence fence = new NativeSessionFence();
        java.util.concurrent.CountDownLatch entered = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch release = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.atomic.AtomicInteger runs = new java.util.concurrent.atomic.AtomicInteger();
        SessionReply old = new SessionReply();
        java.util.concurrent.ExecutorService executor = java.util.concurrent.Executors.newSingleThreadExecutor();
        try {
            java.util.concurrent.Future<?> job = executor.submit(() -> fence.dispatch(fence.id(), () -> {
                runs.incrementAndGet();
                entered.countDown();
                if (!release.await(5, java.util.concurrent.TimeUnit.SECONDS))
                    throw new IllegalStateException("Test timed out");
                return new JSONObject().put("private", "old result");
            }, old));
            assertTrue(entered.await(5, java.util.concurrent.TimeUnit.SECONDS));
            SessionReply busy = new SessionReply();
            fence.dispatch(fence.id(), () -> { runs.incrementAndGet(); return new JSONObject(); }, busy);
            assertEquals("session-busy", busy.error);
            assertEquals(1, busy.calls);
            fence.revoke();
            release.countDown();
            job.get(5, java.util.concurrent.TimeUnit.SECONDS);
            assertEquals("session-closed", old.error);
            assertNull(old.value);
            assertEquals(1, old.calls);
            SessionReply stale = new SessionReply();
            fence.dispatch(fence.id(), () -> { runs.incrementAndGet(); return new JSONObject(); }, stale);
            assertEquals("session-closed", stale.error);
            assertEquals(1, runs.get());
            fence.drain(() -> null);
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }

    @Test public void nativeFenceSanitizesFailureAndDrainsBeforeCleanup() throws Exception {
        NativeSessionFence fence = new NativeSessionFence();
        SessionReply failed = new SessionReply();
        fence.dispatch(fence.id(), () -> { throw new java.io.IOException("private path or SQL"); }, failed);
        assertEquals("operation-failed", failed.error);
        assertNull(failed.value);
        assertEquals(1, failed.calls);
        java.util.concurrent.CountDownLatch entered = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.CountDownLatch release = new java.util.concurrent.CountDownLatch(1);
        java.util.concurrent.atomic.AtomicBoolean finished = new java.util.concurrent.atomic.AtomicBoolean();
        java.util.concurrent.atomic.AtomicBoolean cleaned = new java.util.concurrent.atomic.AtomicBoolean();
        java.util.concurrent.ExecutorService executor = java.util.concurrent.Executors.newFixedThreadPool(2);
        try {
            SessionReply reply = new SessionReply();
            java.util.concurrent.Future<?> job = executor.submit(() -> fence.dispatch(fence.id(), () -> {
                entered.countDown();
                if (!release.await(5, java.util.concurrent.TimeUnit.SECONDS))
                    throw new IllegalStateException("Test timed out");
                finished.set(true);
                return new JSONObject();
            }, reply));
            assertTrue(entered.await(5, java.util.concurrent.TimeUnit.SECONDS));
            fence.revoke();
            java.util.concurrent.Future<?> close = executor.submit(() -> {
                fence.drain(() -> { assertTrue(finished.get()); cleaned.set(true); return null; });
                return null;
            });
            assertFalse(cleaned.get());
            release.countDown();
            job.get(5, java.util.concurrent.TimeUnit.SECONDS);
            close.get(5, java.util.concurrent.TimeUnit.SECONDS);
            assertTrue(cleaned.get());
            assertEquals("session-closed", reply.error);
            assertEquals(1, reply.calls);
        } finally {
            release.countDown();
            executor.shutdownNow();
        }
    }
}
