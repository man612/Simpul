package id.simpul.fieldbook;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import java.util.regex.Pattern;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONTokener;

/** Audit a private immutable v3 candidate, not an arbitrary imported database.
 * Deliberate rehearsal caps; not full JS semantic or authorization validation. */
final class NativeRecoveryAudit {
    private static final String[] TABLES = {
        "scope_tokens", "record_rows", "draft_rows", "file_metadata", "file_chunks"
    };
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._:-]{0,127}");
    private static final Pattern DRAFT = Pattern.compile("draft-v1:[A-Za-z0-9][A-Za-z0-9._:-]{0,127}");
    private static final Pattern PREFIX = Pattern.compile("data:[^,]*;base64,", Pattern.CASE_INSENSITIVE);
    private static final int MAX_ROW = 256 * 1024;
    private static final int MAX_ROWS = 100000;
    private int count;
    private final SQLiteDatabase db;
    private final Set<String> scopes;
    private final Report report = new Report();

    static final class Report {
        int scopes, records, drafts, files, references;
    }

    private NativeRecoveryAudit(SQLiteDatabase db, Set<String> scopes) {
        this.db = db;
        this.scopes = scopes;
    }

    static void require(boolean ok, String message) throws IOException {
        if (!ok) throw new IOException(message);
    }

    // Android's default corruption handler may delete the database. Never use
    // it for a recovery audit; preserve bytes for explicit owner diagnosis.
    static SQLiteDatabase open(File path, int flags) {
        return SQLiteDatabase.openDatabase(path.getPath(), null,
            flags | SQLiteDatabase.NO_LOCALIZED_COLLATORS, corrupt -> { });
    }

    static Report audit(File path, Set<String> scopes) throws Exception {
        NativeRecoveryFiles.check(path);
        try (SQLiteDatabase db = open(path, SQLiteDatabase.OPEN_READONLY)) {
            return new NativeRecoveryAudit(db, scopes).run();
        }
    }

    private void row() throws IOException {
        require(++count <= MAX_ROWS, "Recovery row budget");
    }

    private static String text(Cursor cursor, int column, int max) throws IOException {
        require(cursor.getType(column) == Cursor.FIELD_TYPE_STRING, "Recovery text type");
        String value = cursor.getString(column);
        require(!value.isEmpty() && value.getBytes(StandardCharsets.UTF_8).length <= max,
            "Recovery text size");
        return value;
    }

    private static void validScope(String scope) throws Exception {
        JSONArray ids = new JSONArray(scope);
        require(ids.length() == 3 && ids.toString().equals(scope), "Recovery scope identity");
        for (int i = 0; i < 3; i++)
            require(ids.get(i) instanceof String && ID.matcher(ids.getString(i)).matches(),
                "Recovery scope identity");
        require(!"local".equals(ids.getString(2)), "Recovery scope identity");
    }

    private Report run() throws Exception {
        require(db.getVersion() == 3, "Unsupported recovery schema");
        try (Cursor cursor = db.rawQuery("PRAGMA integrity_check", null)) {
            require(cursor.moveToFirst() && "ok".equals(cursor.getString(0)) &&
                !cursor.moveToNext(), "Recovery database integrity failure");
        }
        try (Cursor cursor = db.rawQuery("PRAGMA foreign_key_check", null)) {
            require(!cursor.moveToFirst(), "Recovery foreign key failure");
        }
        Set<String> tables = new HashSet<>();
        try (Cursor cursor = db.rawQuery(
            "SELECT type,name FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'", null)) {
            while (cursor.moveToNext()) {
                require("table".equals(cursor.getString(0)), "Unexpected recovery schema object");
                String name = cursor.getString(1);
                if (!"android_metadata".equals(name)) tables.add(name);
            }
        }
        require(tables.equals(new HashSet<>(Arrays.asList(TABLES))), "Unexpected recovery tables");
        Set<String> found = new HashSet<>();
        for (String table : TABLES) {
            try (Cursor cursor = db.rawQuery("SELECT DISTINCT scope FROM " + table, null)) {
                while (cursor.moveToNext()) {
                    String scope = text(cursor, 0, 512);
                    validScope(scope);
                    require(scopes.contains(scope), "Recovery scope mismatch");
                    found.add(scope);
                }
            }
        }
        require(found.equals(scopes), "Recovery scope mismatch");
        report.scopes = found.size();
        try (Cursor cursor = db.rawQuery("SELECT token FROM scope_tokens", null)) {
            while (cursor.moveToNext()) { row(); text(cursor, 0, 128); }
        }
        try (Cursor cursor = db.rawQuery(
            "SELECT scope,bucket,row_key,payload FROM record_rows", null)) {
            while (cursor.moveToNext()) {
                row();
                String scope = cursor.getString(0), bucket = text(cursor, 1, 16);
                String key = text(cursor, 2, 4096);
                JSONArray node = inspect(scope, text(cursor, 3, MAX_ROW));
                require("o".equals(node.get(0)), "Recovery record value");
                if ("meta".equals(bucket)) require("state".equals(key), "Recovery record identity");
                else {
                    require("confirmed".equals(bucket) || "pending".equals(bucket), "Recovery bucket");
                    require(key.equals(scalar(property(node, "id"))), "Recovery record identity");
                }
                report.records++;
            }
        }
        try (Cursor cursor = db.rawQuery("SELECT scope,draft_key,payload FROM draft_rows", null)) {
            while (cursor.moveToNext()) {
                row();
                require(DRAFT.matcher(text(cursor, 1, 137)).matches(), "Recovery draft key");
                JSONArray node = inspect(cursor.getString(0), text(cursor, 2, MAX_ROW));
                require("o".equals(node.get(0)), "Recovery draft value");
                Object revision = scalar(property(node, "revision"));
                require(revision instanceof String && !((String) revision).isEmpty(), "Recovery draft revision");
                JSONArray deleted = property(node, "deleted"), value = property(node, "value");
                require(deleted == null ? value != null :
                    Boolean.TRUE.equals(scalar(deleted)) && value == null, "Recovery draft shape");
                report.drafts++;
            }
        }
        try (Cursor cursor = db.rawQuery("SELECT scope,hash,size FROM file_metadata", null)) {
            while (cursor.moveToNext()) {
                row();
                String hash = text(cursor, 1, 64);
                ScopedFileCache.validateHash(hash);
                require(cursor.getType(2) == Cursor.FIELD_TYPE_INTEGER, "Recovery file size type");
                long size = cursor.getLong(2);
                require(size >= 0 && size <= ScopedFileCache.MAX_BYTES, "Recovery file size");
                verifyFile(cursor.getString(0), hash, size);
                report.files++;
            }
        }
        try (Cursor cursor = db.rawQuery("SELECT 1 FROM file_chunks c LEFT JOIN file_metadata m " +
            "ON c.scope=m.scope AND c.hash=m.hash WHERE m.hash IS NULL LIMIT 1", null)) {
            require(!cursor.moveToFirst(), "Recovery chunk without metadata");
        }
        return report;
    }

    private void verifyFile(String scope, String hash, long size) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        long offset = 0;
        int part = 0;
        try (Cursor cursor = db.rawQuery("SELECT part,payload FROM file_chunks " +
            "WHERE scope=? AND hash=? ORDER BY part", new String[]{scope, hash})) {
            while (cursor.moveToNext()) {
                row();
                require(cursor.getType(0) == Cursor.FIELD_TYPE_INTEGER &&
                    cursor.getLong(0) == part++ && offset < size &&
                    cursor.getType(1) == Cursor.FIELD_TYPE_BLOB, "Recovery file chunks");
                byte[] data = cursor.getBlob(1);
                require(data.length == Math.min(ScopedFileCache.CHUNK_BYTES, size - offset),
                    "Recovery file chunks");
                digest.update(data);
                offset += data.length;
            }
        }
        require(offset == size && NativeRecoveryFiles.hex(digest.digest()).equals(hash),
            "Recovery file checksum mismatch");
    }

    private JSONArray inspect(String scope, String payload) throws Exception {
        JSONTokener parser = new JSONTokener(payload);
        Object value = parser.nextValue();
        require(value instanceof JSONArray && parser.nextClean() == 0, "Recovery packed row");
        JSONArray node = (JSONArray) value;
        visit(scope, node, 0);
        return node;
    }

    private static JSONArray array(Object value) throws IOException {
        require(value instanceof JSONArray, "Recovery packed node");
        return (JSONArray) value;
    }

    private void visit(String scope, JSONArray node, int depth) throws Exception {
        require(depth <= 64 && node.length() > 0 && node.get(0) instanceof String,
            "Recovery packed depth or shape");
        String tag = node.getString(0);
        if ("u".equals(tag)) {
            require(node.length() == 1, "Recovery undefined tag");
            return;
        }
        if ("f".equals(tag)) {
            require(node.length() == 3 && node.get(1) instanceof String && node.get(2) instanceof String,
                "Recovery reference shape");
            String prefix = node.getString(1), hash = node.getString(2);
            require(prefix.length() <= 1024 && PREFIX.matcher(prefix).matches(), "Recovery reference prefix");
            ScopedFileCache.validateHash(hash);
            try (Cursor cursor = db.rawQuery("SELECT 1 FROM file_metadata WHERE scope=? AND hash=?",
                new String[]{scope, hash})) {
                require(cursor.moveToFirst(), "Missing recovery attachment");
            }
            report.references++;
            return;
        }
        require(node.length() == 2, "Recovery packed shape");
        Object value = node.get(1);
        if ("v".equals(tag)) {
            require(value == JSONObject.NULL || value instanceof String || value instanceof Boolean ||
                (value instanceof Number && Double.isFinite(((Number) value).doubleValue())),
                "Recovery scalar");
        } else if ("a".equals(tag)) {
            JSONArray children = array(value);
            for (int i = 0; i < children.length(); i++) visit(scope, array(children.get(i)), depth + 1);
        } else if ("o".equals(tag)) {
            JSONArray children = array(value);
            Set<String> keys = new HashSet<>();
            for (int i = 0; i < children.length(); i++) {
                JSONArray pair = array(children.get(i));
                require(pair.length() == 2 && pair.get(0) instanceof String &&
                    keys.add(pair.getString(0)), "Recovery object key");
                visit(scope, array(pair.get(1)), depth + 1);
            }
        } else throw new IOException("Recovery packed tag");
    }

    private static JSONArray property(JSONArray node, String key) throws Exception {
        JSONArray pairs = node.getJSONArray(1);
        for (int i = 0; i < pairs.length(); i++) {
            JSONArray pair = pairs.getJSONArray(i);
            if (key.equals(pair.getString(0))) return pair.getJSONArray(1);
        }
        return null;
    }

    private static Object scalar(JSONArray node) throws Exception {
        return node != null && node.length() == 2 && "v".equals(node.get(0)) ? node.get(1) : null;
    }
}
