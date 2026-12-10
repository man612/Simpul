package id.simpul.fieldbook;

import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import org.json.JSONObject;
import java.security.MessageDigest;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.DataInputStream;
import java.util.Arrays;
import java.util.regex.Pattern;

/** Isolated content-addressed cache. Not a backup, attachment reference store,
 * file-format validator or registered Capacitor plugin. */
final class ScopedFileCache {
    static final int CHUNK_BYTES = 64 * 1024;
    static final int MAX_BYTES = 25 * 1024 * 1024;
    private static final Pattern HASH = Pattern.compile("[0-9a-f]{64}");
    private final SQLiteDatabase db;
    private final JSONObject sql;
    private final String scope;

    ScopedFileCache(SQLiteDatabase db, JSONObject sql, String scope) {
        this.db = db; this.sql = sql; this.scope = scope;
    }

    static void validateHash(String hash) {
        if (hash == null || !HASH.matcher(hash).matches())
            throw new IllegalArgumentException("Invalid attachment hash");
    }

    static String digest(byte[] bytes) throws Exception {
        return hex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    private static String hex(byte[] digest) {
        StringBuilder result = new StringBuilder(64);
        for (byte b : digest) {
            int v = b & 255;
            result.append(Character.forDigit(v >>> 4, 16));
            result.append(Character.forDigit(v & 15, 16));
        }
        return result.toString();
    }

    byte[] read(String hash) throws Exception {
        validateHash(hash);
        db.beginTransactionNonExclusive();
        try {
            byte[] result = readInside(hash);
            db.setTransactionSuccessful();
            return result;
        } finally { db.endTransaction(); }
    }

    private byte[] readInside(String hash) throws Exception {
        long size;
        try (Cursor cursor = db.rawQuery(sql.getString("fileSize"), new String[]{scope,hash})) {
            if (!cursor.moveToFirst()) return null;
            if (cursor.getType(0) != Cursor.FIELD_TYPE_INTEGER) return null;
            size = cursor.getLong(0);
        }
        if (size < 0 || size > MAX_BYTES) return null;
        byte[] bytes = new byte[(int) size];
        int offset = 0, part = 0;
        try (Cursor cursor = db.rawQuery(sql.getString("fileChunks"), new String[]{scope,hash})) {
            while (cursor.moveToNext()) {
                if (cursor.getType(0) != Cursor.FIELD_TYPE_INTEGER ||
                    cursor.getLong(0) != part || offset >= bytes.length ||
                    cursor.getType(1) != Cursor.FIELD_TYPE_BLOB) return null;
                byte[] chunk = cursor.getBlob(1);
                if (chunk.length != Math.min(CHUNK_BYTES, bytes.length - offset)) return null;
                System.arraycopy(chunk,0,bytes,offset,chunk.length);
                offset += chunk.length;
                part++;
            }
        }
        return offset == bytes.length && digest(bytes).equals(hash) ? bytes : null;
    }

    void write(String hash, byte[] source) throws Exception {
        validateHash(hash);
        if (source == null || source.length > MAX_BYTES)
            throw new IllegalArgumentException("Invalid attachment size");
        byte[] bytes = source.clone();
        if (!digest(bytes).equals(hash)) throw new IllegalArgumentException("Attachment checksum mismatch");
        db.beginTransactionNonExclusive();
        try {
            // Keep healthy identical data; repair damaged cache only after validation.
            if (readInside(hash) == null) {
                db.execSQL(sql.getString("fileClearChunks"), new Object[]{scope,hash});
                db.execSQL(sql.getString("filePutSize"), new Object[]{scope,hash,bytes.length});
                for (int offset=0, part=0; offset<bytes.length; offset+=CHUNK_BYTES, part++) {
                    byte[] chunk = Arrays.copyOfRange(bytes,offset,Math.min(bytes.length,offset+CHUNK_BYTES));
                    db.execSQL(sql.getString("filePutChunk"), new Object[]{scope,hash,part,chunk});
                }
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }

    // Caller must keep the destination private and discard it on false/error.
    // No bytes are considered verified until the final digest matches.
    boolean copyVerified(String hash, OutputStream destination) throws Exception {
        validateHash(hash);
        db.beginTransactionNonExclusive();
        try {
            long size;
            try (Cursor cursor = db.rawQuery(sql.getString("fileSize"), new String[]{scope,hash})) {
                if (!cursor.moveToFirst() || cursor.getType(0) != Cursor.FIELD_TYPE_INTEGER) return false;
                size = cursor.getLong(0);
            }
            if (size < 0 || size > MAX_BYTES) return false;
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            long offset = 0;
            int part = 0;
            try (Cursor cursor = db.rawQuery(sql.getString("fileChunks"), new String[]{scope,hash})) {
                while (cursor.moveToNext()) {
                    if (cursor.getType(0) != Cursor.FIELD_TYPE_INTEGER ||
                        cursor.getLong(0) != part || offset >= size ||
                        cursor.getType(1) != Cursor.FIELD_TYPE_BLOB) return false;
                    byte[] chunk = cursor.getBlob(1);
                    if (chunk.length != Math.min(CHUNK_BYTES, size - offset)) return false;
                    digest.update(chunk);
                    destination.write(chunk);
                    offset += chunk.length;
                    part++;
                }
            }
            boolean verified = offset == size && hex(digest.digest()).equals(hash);
            if (verified) db.setTransactionSuccessful();
            return verified;
        } finally { db.endTransaction(); }
    }

    // The previous metadata and chunks survive every failed validation/write.
    // No transaction spans multiple calls to the future transport.
    void writeVerified(String hash, int size, InputStream source) throws Exception {
        validateHash(hash);
        if (source == null || size < 0 || size > MAX_BYTES)
            throw new IllegalArgumentException("Invalid attachment size");
        DataInputStream input = new DataInputStream(source);
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        db.beginTransactionNonExclusive();
        try {
            db.execSQL(sql.getString("fileClearChunks"), new Object[]{scope,hash});
            db.execSQL(sql.getString("filePutSize"), new Object[]{scope,hash,size});
            for (int offset = 0, part = 0; offset < size; part++) {
                byte[] chunk = new byte[Math.min(CHUNK_BYTES, size - offset)];
                input.readFully(chunk);
                digest.update(chunk);
                db.execSQL(sql.getString("filePutChunk"), new Object[]{scope,hash,part,chunk});
                offset += chunk.length;
            }
            if (input.read() != -1 || !hex(digest.digest()).equals(hash))
                throw new IllegalArgumentException("Attachment size or checksum mismatch");
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }
}
