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
                assertEquals(2,check.getVersion());
            }
        } finally { SQLiteDatabase.deleteDatabase(file); }
    }
}
