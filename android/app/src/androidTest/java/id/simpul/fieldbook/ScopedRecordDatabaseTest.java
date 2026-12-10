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
}
