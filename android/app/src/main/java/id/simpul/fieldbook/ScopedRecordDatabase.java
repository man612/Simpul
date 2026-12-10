package id.simpul.fieldbook;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Unmounted SQLite rehearsal. No Capacitor plugin or arbitrary SQL endpoint.
 * Bound to one stable identity; callers must establish trusted identity before
 * any future bridge registration. No auth tokens or owner migration.
 */
final class ScopedRecordDatabase implements AutoCloseable {
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._:-]{0,127}");
    private static final Pattern DRAFT_KEY = Pattern.compile("draft-v1:[A-Za-z0-9][A-Za-z0-9._:-]{0,127}");
    private static final int MAX_ROW_BYTES = 256 * 1024;
    private final SQLiteDatabase db;
    private final String scope;
    private final JSONObject sql;
    private final ScopedFileCache files;

    static ScopedRecordDatabase open(Context context, String scope) throws Exception {
        return new ScopedRecordDatabase(context,
            new File(context.getNoBackupFilesDir(), "simpul-records-rehearsal-v1.sqlite"), scope);
    }

    // Package-private file seam for disposable instrumented tests.
    ScopedRecordDatabase(Context context, File file, String scope) throws Exception {
        JSONArray ids = new JSONArray(scope);
        if (ids.length() != 3 || !ids.toString().equals(scope)) throw new IllegalArgumentException("Invalid scope");
        for (int i = 0; i < 3; i++) {
            if (!(ids.get(i) instanceof String) || !ID.matcher(ids.getString(i)).matches())
                throw new IllegalArgumentException("Invalid scope");
        }
        if ("local".equals(ids.getString(2))) throw new IllegalArgumentException("Invalid scope");
        this.scope = scope;
        try (InputStream stream = context.getAssets().open("simpul-record-sql-v3.json");
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096]; int n;
            while ((n = stream.read(buffer)) != -1) bytes.write(buffer, 0, n);
            sql = new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
        }
        db = SQLiteDatabase.openOrCreateDatabase(file, null);
        try {
            db.beginTransactionNonExclusive();
            try {
                int version = db.getVersion();
                if (version == 0) {
                    JSONArray schema = sql.getJSONArray("schema");
                    for (int i = 0; i < schema.length(); i++) db.execSQL(schema.getString(i));
                    db.setVersion(sql.getInt("version"));
                } else {
                    if (version < 1 || version > sql.getInt("version")) throw new IllegalStateException("Unsupported SQLite schema");
                    while (version < sql.getInt("version")) {
                        JSONArray migration = sql.getJSONArray("upgradeFrom" + version);
                        for (int i = 0; i < migration.length(); i++) db.execSQL(migration.getString(i));
                        db.setVersion(++version);
                    }
                }
                db.setTransactionSuccessful();
            } finally { db.endTransaction(); }
        } catch (Exception failure) { db.close(); throw failure; }
        files = new ScopedFileCache(db,sql,scope);
    }

    private String token() throws Exception {
        try (Cursor cursor = db.rawQuery(sql.getString("token"), new String[]{scope})) {
            return cursor.moveToFirst() ? cursor.getString(0) : null;
        }
    }

    synchronized JSONObject snapshot() throws Exception {
        return snapshot(Integer.MAX_VALUE, Long.MAX_VALUE);
    }

    // Rehearsal gateway bounds serialized row collection before returning to a bridge.
    synchronized JSONObject snapshot(int maxRows, long maxBytes) throws Exception {
        db.beginTransactionNonExclusive();
        try {
            JSONObject result = new JSONObject();
            String token = token();
            result.put("token", token == null ? JSONObject.NULL : token);
            JSONArray rows = new JSONArray();
            try (Cursor cursor = db.rawQuery(sql.getString("rows"), new String[]{scope})) {
                long bytes = 256; // envelope and UUID token allowance
                while (cursor.moveToNext()) {
                    if (rows.length() >= maxRows) throw new IllegalStateException("Snapshot row limit");
                    JSONObject row = new JSONObject()
                        .put("bucket", cursor.getString(0)).put("key", cursor.getString(1))
                        .put("payload", cursor.getString(2));
                    bytes += row.toString().getBytes(StandardCharsets.UTF_8).length + 1L;
                    if (bytes > maxBytes) throw new IllegalStateException("Snapshot byte limit");
                    rows.put(row);
                }
            }
            result.put("rows", rows);
            db.setTransactionSuccessful();
            return result;
        } finally { db.endTransaction(); }
    }

    private static String string(JSONObject entry, String name) throws Exception {
        Object value = entry.get(name);
        if (!(value instanceof String)) throw new IllegalArgumentException("Invalid change");
        return (String) value;
    }

    synchronized boolean commit(String expected, JSONArray changes) throws Exception {
        if (changes.length() == 0) throw new IllegalArgumentException("Empty commit");
        db.beginTransactionNonExclusive();
        try {
            if (!Objects.equals(expected, token())) return false;
            for (int i = 0; i < changes.length(); i++) {
                JSONObject entry = changes.getJSONObject(i);
                String bucket = string(entry,"bucket"), key = string(entry,"key"), op = string(entry,"op");
                if (key.isEmpty() || key.length() > 4096 ||
                    !("confirmed".equals(bucket) || "pending".equals(bucket) ||
                      ("meta".equals(bucket) && "state".equals(key))))
                    throw new IllegalArgumentException("Invalid row identity");
                if ("put".equals(op)) {
                    String payload = string(entry,"payload");
                    if (payload.getBytes(StandardCharsets.UTF_8).length > MAX_ROW_BYTES)
                        throw new IllegalArgumentException("SQLite rehearsal row exceeds size limit");
                    db.execSQL(sql.getString("put"), new Object[]{scope,bucket,key,payload});
                } else if ("delete".equals(op)) {
                    db.execSQL(sql.getString("remove"), new Object[]{scope,bucket,key});
                } else throw new IllegalArgumentException("Invalid operation");
            }
            db.execSQL(sql.getString("setToken"), new Object[]{scope,UUID.randomUUID().toString()});
            db.setTransactionSuccessful();
            return true;
        } finally { db.endTransaction(); }
    }


    private static void validateDraftKey(String key) {
        if (key == null || !DRAFT_KEY.matcher(key).matches())
            throw new IllegalArgumentException("Invalid draft key");
    }

    synchronized String readDraft(String key) throws Exception {
        validateDraftKey(key);
        try (Cursor cursor = db.rawQuery(sql.getString("draftRead"), new String[]{scope,key})) {
            return cursor.moveToFirst() ? cursor.getString(0) : null;
        }
    }

    synchronized boolean commitDraft(String key, String expected, String payload) throws Exception {
        validateDraftKey(key);
        if (payload == null || payload.isEmpty() ||
            payload.getBytes(StandardCharsets.UTF_8).length > MAX_ROW_BYTES)
            throw new IllegalArgumentException("Invalid draft payload");
        db.beginTransactionNonExclusive();
        try {
            if (!Objects.equals(expected, readDraft(key))) return false;
            db.execSQL(sql.getString("draftPut"), new Object[]{scope,key,payload});
            db.setTransactionSuccessful();
            return true;
        } finally { db.endTransaction(); }
    }

    synchronized byte[] readFile(String hash) throws Exception { return files.read(hash); }
    synchronized void writeFile(String hash, byte[] bytes) throws Exception { files.write(hash,bytes); }

    synchronized boolean copyVerifiedFile(String hash, java.io.OutputStream destination) throws Exception {
        return files.copyVerified(hash, destination);
    }

    synchronized void writeVerifiedFile(String hash, int size, InputStream source) throws Exception {
        files.writeVerified(hash, size, source);
    }

    @Override public synchronized void close() { db.close(); }
}
