package id.simpul.fieldbook;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.security.MessageDigest;
import java.util.Arrays;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class NativeTransferStagingTest {
    private static final String A = "[\"server\",\"account-a\",\"work\"]";
    private static final String B = "[\"server\",\"account-b\",\"work\"]";

    private static Context context() {
        return InstrumentationRegistry.getInstrumentation().getTargetContext();
    }

    private static File tempRoot() throws IOException {
        File root = File.createTempFile("simpul-stage-test-", ".dir", context().getCacheDir());
        if (!root.delete() || !root.mkdir()) throw new IOException("Test directory unavailable");
        return root;
    }

    private static void write(File file, byte[] bytes) throws IOException {
        try (FileOutputStream output = new FileOutputStream(file)) { output.write(bytes); }
    }

    @Test public void exactOrphanRecoveryNeverDeletesOtherFilesOrActiveStage() throws Exception {
        File root = tempRoot();
        File dir = new File(root, NativeTransferStaging.DIRECTORY);
        File part = new File(dir, NativeTransferStaging.PART);
        File unrelated = new File(dir, "unrelated.part");
        File legacy = new File(root, "simpul-transfer-legacy.part");
        try {
            assertTrue(dir.mkdir());
            write(part, new byte[]{1,2,3});
            write(unrelated, new byte[]{4,5});
            write(legacy, new byte[]{6});
            try (NativeTransferStaging stage = NativeTransferStaging.acquire(root)) {
                assertEquals(0, stage.file().length());
                write(stage.file(), new byte[]{7,8,9});
                try {
                    NativeTransferStaging.acquire(root);
                    fail("Active stage replaced");
                } catch (NativeTransferStaging.Busy expected) { /* expected */ }
                assertEquals(3, part.length());
            }
            assertFalse(part.exists());
            assertEquals(2, unrelated.length());
            assertEquals(1, legacy.length());
            assertTrue(new File(dir, "staging.lock").isFile());
            try (NativeTransferStaging stage = NativeTransferStaging.acquire(root)) {
                assertEquals(0, stage.file().length());
            }
        } finally {
            part.delete(); unrelated.delete(); legacy.delete();
            new File(dir, "staging.lock").delete(); dir.delete(); root.delete();
        }
    }

    @Test public void unexpectedStageDirectoryFailsClosedWithoutRecursiveDeletion() throws Exception {
        File root = tempRoot();
        File dir = new File(root, NativeTransferStaging.DIRECTORY);
        File part = new File(dir, NativeTransferStaging.PART);
        File marker = new File(part, "keep");
        try {
            assertTrue(dir.mkdir());
            assertTrue(part.mkdir());
            write(marker, new byte[]{1});
            try {
                NativeTransferStaging.acquire(root);
                fail("Unexpected stage replaced");
            } catch (IOException expected) { /* expected */ }
            assertEquals(1, marker.length());
            assertTrue(marker.delete());
            assertTrue(part.delete());
            try (NativeTransferStaging stage = NativeTransferStaging.acquire(root)) {
                assertEquals(0, stage.file().length());
            }
        } finally {
            marker.delete(); part.delete();
            new File(dir, "staging.lock").delete(); dir.delete(); root.delete();
        }
    }

    @Test public void maximumAttachmentUsesSingleStageAndRecoversCommittedBytes() throws Exception {
        Context context = context();
        File dbFile = File.createTempFile("simpul-max-stage-", ".sqlite", context.getCacheDir());
        File stage = new File(new File(context.getNoBackupFilesDir(), NativeTransferStaging.DIRECTORY),
            NativeTransferStaging.PART);
        byte[] chunk = new byte[ScopedFileCache.CHUNK_BYTES];
        Arrays.fill(chunk, (byte) 0x5a);
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        int max = ScopedFileCache.MAX_BYTES;
        for (int offset = 0; offset < max; offset += chunk.length) digest.update(chunk);
        StringBuilder hex = new StringBuilder();
        for (byte b : digest.digest()) {
            hex.append(Character.forDigit((b & 255) >>> 4, 16));
            hex.append(Character.forDigit(b & 15, 16));
        }
        String hash = hex.toString();
        try {
            try (ScopedRecordDatabase a = new ScopedRecordDatabase(context, dbFile, A);
                 ScopedRecordDatabase b = new ScopedRecordDatabase(context, dbFile, B);
                 ScopedFileTransfer first = new ScopedFileTransfer(context, a);
                 ScopedFileTransfer second = new ScopedFileTransfer(context, b)) {
                try {
                    first.beginWrite(hash, max + 1);
                    fail("Oversized transfer accepted");
                } catch (IllegalArgumentException expected) { /* expected */ }
                String id = first.beginWrite(hash, max);
                for (int offset = 0; offset < max; offset += chunk.length)
                    first.append(id, offset, chunk);
                assertEquals(max, stage.length());
                try {
                    second.beginWrite(hash, 0);
                    fail("Concurrent staging accepted");
                } catch (NativeTransferStaging.Busy expected) { /* expected */ }
                assertEquals(max, stage.length());
                first.finishWrite(id);
                assertFalse(stage.exists());
                assertNull(second.beginRead(hash));
                ScopedFileTransfer.Download download = first.beginRead(hash);
                assertNotNull(download);
                assertEquals(max, download.size);
                for (int offset = 0; offset < max; offset += chunk.length)
                    assertArrayEquals(chunk, first.read(download.token, offset));
                first.finishRead(download.token);
                assertFalse(stage.exists());
            }
            // Simulate a killed transfer by creating only the known staging slot
            // after all previous leases are closed. Never touch durable DB bytes.
            write(stage, new byte[]{1,2,3});
            try (ScopedRecordDatabase reopened = new ScopedRecordDatabase(context, dbFile, A);
                 ScopedFileTransfer transfer = new ScopedFileTransfer(context, reopened)) {
                ScopedFileTransfer.Download download = transfer.beginRead(hash);
                assertNotNull(download);
                assertEquals(max, download.size);
                assertArrayEquals(chunk, transfer.read(download.token, 0));
                transfer.abort(download.token);
                assertFalse(stage.exists());
            }
        } finally { SQLiteDatabase.deleteDatabase(dbFile); }
    }
}
