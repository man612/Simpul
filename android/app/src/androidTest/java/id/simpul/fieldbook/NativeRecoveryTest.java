package id.simpul.fieldbook;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.util.*;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class NativeRecoveryTest {
    private static final String A = "[\"server\",\"a\",\"work\"]";
    private static final String B = "[\"server\",\"b\",\"work\"]";
    private static final String MISSING = "ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff";
    private static final Set<String> SCOPES = new HashSet<>(Arrays.asList(A, B));
    private static final String DRAFT = "[\"o\",[[\"revision\",[\"v\",\"rev-1\"]],[\"value\",[\"u\"]]]]";
    private static final String MARKER = "[\"o\",[[\"revision\",[\"v\",\"rev-2\"]],[\"deleted\",[\"v\",true]]]]";

    private static class Fixture implements AutoCloseable {
        final File root, source;
        final Context context;
        final byte[] data = new byte[2 * ScopedFileCache.CHUNK_BYTES + 1];
        final String hash, packed;
        final SQLiteDatabase raw;

        Fixture() throws Exception {
            context = InstrumentationRegistry.getInstrumentation().getTargetContext();
            root = new File(context.getCacheDir().getCanonicalFile(), "native-recovery-" + UUID.randomUUID());
            assertTrue(root.mkdir());
            source = new File(root, "active.sqlite");
            Arrays.fill(data, (byte) 91);
            hash = ScopedFileCache.digest(data);
            packed = "[\"o\",[[\"id\",[\"v\",\"r\"]],[\"unknown\",[\"u\"]]," +
                "[\"background\",[\"f\",\"data:image/png;base64,\",\"" + hash + "\"]]]]";
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context, source, A)) {
                a.writeFile(hash, data);
                assertTrue(a.commit(null, new JSONArray().put(new JSONObject()
                    .put("op", "put").put("bucket", "confirmed").put("key", "r").put("payload", packed))
                    .put(new JSONObject().put("op", "put").put("bucket", "meta").put("key", "state")
                        .put("payload", "[\"o\",[[\"outbox\",[\"v\",\"op-1\"]],[\"cursor\",[\"v\",7]]]]"))));
                assertTrue(a.commitDraft("draft-v1:edit", null, DRAFT));
                assertTrue(a.commitDraft("draft-v1:removed", null, MARKER));
            }
            try (ScopedRecordDatabase b = new ScopedRecordDatabase(context, source, B)) {
                assertTrue(b.commitDraft("draft-v1:edit", null, DRAFT));
            }
            raw = NativeRecoveryAudit.open(source, SQLiteDatabase.OPEN_READWRITE);
        }

        int slots() {
            String[] names = root.list((dir, name) -> name.startsWith("recovery-"));
            assertNotNull(names);
            return names.length;
        }

        void refuseCapture(String reason) throws Exception {
            int before = slots();
            try {
                NativeRecovery.capture(raw, root, SCOPES);
                fail("Accepted invalid backup");
            } catch (IOException expected) {
                assertEquals(reason, expected.getMessage());
            }
            assertEquals(before, slots());
            assertTrue(source.isFile());
        }

        @Override public void close() throws Exception {
            raw.close();
            File[] children = root.listFiles();
            assertNotNull(children);
            for (File child : children) {
                if (child.isDirectory()) NativeRecoveryFiles.discard(new File(child, "candidate.sqlite"));
            }
            SQLiteDatabase.deleteDatabase(source);
            assertTrue(root.delete());
        }
    }

    @Test public void committedWalSnapshotRestoresToSeparateFileAndPreservesBothScopes() throws Exception {
        try (Fixture f = new Fixture()) {
            assertTrue(f.raw.enableWriteAheadLogging());
            f.raw.execSQL("UPDATE draft_rows SET payload=? WHERE scope=? AND draft_key=?",
                new Object[]{MARKER, A, "draft-v1:edit"});
            NativeRecovery.Candidate backup = NativeRecovery.capture(f.raw, f.root, SCOPES);
            assertEquals(2, backup.report.scopes);
            assertEquals(2, backup.report.records);
            assertEquals(3, backup.report.drafts);
            assertEquals(1, backup.report.files);
            assertEquals(1, backup.report.references);
            assertEquals(backup.sha256, NativeRecoveryFiles.digest(backup.file));
            f.raw.execSQL("UPDATE draft_rows SET payload=? WHERE scope=? AND draft_key=?",
                new Object[]{DRAFT, A, "draft-v1:edit"});
            NativeRecovery.Candidate restored = NativeRecovery.restoreToNewFile(backup, f.root);
            assertNotEquals(backup.file, restored.file);
            assertNotEquals(f.source, restored.file);
            assertEquals(backup.sha256, restored.sha256);
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(f.context, restored.file, A);
                 ScopedRecordDatabase b = new ScopedRecordDatabase(f.context, restored.file, B)) {
                assertEquals(MARKER, a.readDraft("draft-v1:edit"));
                assertEquals(MARKER, a.readDraft("draft-v1:removed"));
                assertArrayEquals(f.data, a.readFile(f.hash));
                assertNull(b.readFile(f.hash));
                assertEquals(DRAFT, b.readDraft("draft-v1:edit"));
                JSONArray rows = a.snapshot().getJSONArray("rows");
                assertEquals(f.packed, rows.getJSONObject(0).getString("payload"));
                assertTrue(rows.getJSONObject(1).getString("payload").contains("op-1"));
            }
            try (Cursor cursor = f.raw.rawQuery("SELECT payload FROM draft_rows WHERE scope=? AND draft_key=?",
                new String[]{A, "draft-v1:edit"})) {
                assertTrue(cursor.moveToFirst());
                assertEquals(DRAFT, cursor.getString(0));
            }
            assertEquals(backup.sha256, NativeRecoveryFiles.digest(backup.file));
        }
    }

    @Test public void validSqlitePagesWithBrokenReferencesOrFileBytesCannotPublish() throws Exception {
        try (Fixture f = new Fixture()) {
            f.raw.execSQL("UPDATE record_rows SET payload=? WHERE scope=? AND bucket='confirmed'",
                new Object[]{f.packed.replace(f.hash, MISSING), A});
            f.refuseCapture("Missing recovery attachment");
            f.raw.execSQL("UPDATE record_rows SET payload=? WHERE scope=? AND bucket='confirmed'",
                new Object[]{f.packed, A});
            f.raw.execSQL("UPDATE file_chunks SET payload=zeroblob(length(payload)) WHERE scope=? AND part=0",
                new Object[]{A});
            f.refuseCapture("Recovery file checksum mismatch");
            f.raw.execSQL("UPDATE file_chunks SET payload=? WHERE scope=? AND part=0",
                new Object[]{Arrays.copyOf(f.data, ScopedFileCache.CHUNK_BYTES), A});
            f.raw.execSQL("DELETE FROM file_chunks WHERE scope=? AND part=1", new Object[]{A});
            f.refuseCapture("Recovery file chunks");
            f.raw.execSQL("INSERT INTO file_chunks(scope,hash,part,payload) VALUES(?,?,?,?)",
                new Object[]{A, f.hash, 1, Arrays.copyOf(f.data, ScopedFileCache.CHUNK_BYTES)});
            f.raw.execSQL("UPDATE draft_rows SET payload=? WHERE scope=? AND draft_key=?",
                new Object[]{"[\"o\",[[\"revision\",[\"v\",\"rev\"]]]]", A, "draft-v1:edit"});
            f.refuseCapture("Recovery draft shape");
            f.raw.execSQL("UPDATE draft_rows SET payload=? WHERE scope=? AND draft_key=?",
                new Object[]{DRAFT, A, "draft-v1:edit"});
            assertEquals(1, NativeRecovery.capture(f.raw, f.root, SCOPES).report.files);
        }
    }

    @Test public void wrongScopeUnknownSchemaTransactionAndTamperNeverReplaceActiveData() throws Exception {
        try (Fixture f = new Fixture()) {
            try {
                NativeRecovery.capture(f.raw, f.root, Collections.singleton(A));
                fail("Wrong scope accepted");
            } catch (IOException expected) { assertEquals("Recovery scope mismatch", expected.getMessage()); }
            assertEquals(0, f.slots());
            f.raw.setVersion(99);
            f.refuseCapture("Unsupported recovery schema");
            f.raw.setVersion(3);
            f.raw.beginTransaction();
            try { f.refuseCapture("Recovery requires idle maintenance connection"); }
            finally { f.raw.endTransaction(); }
            NativeRecovery.Candidate backup = NativeRecovery.capture(f.raw, f.root, SCOPES);
            NativeRecovery.Candidate healthy = NativeRecovery.restoreToNewFile(backup, f.root);
            int before = f.slots();
            try (RandomAccessFile handle = new RandomAccessFile(backup.file, "rw")) {
                handle.seek(0);
                handle.write(0);
            }
            try {
                NativeRecovery.restoreToNewFile(backup, f.root);
                fail("Tampered backup accepted");
            } catch (IOException expected) { assertEquals("Recovery checksum mismatch", expected.getMessage()); }
            assertEquals(before, f.slots());
            assertEquals(healthy.sha256, NativeRecoveryFiles.digest(healthy.file));
            assertTrue(f.source.isFile());
            assertEquals(DRAFT, scalarDraft(f));
        }
    }

    private static String scalarDraft(Fixture f) {
        try (Cursor cursor = f.raw.rawQuery("SELECT payload FROM draft_rows WHERE scope=? AND draft_key=?",
            new String[]{A, "draft-v1:edit"})) {
            assertTrue(cursor.moveToFirst());
            return cursor.getString(0);
        }
    }
}
