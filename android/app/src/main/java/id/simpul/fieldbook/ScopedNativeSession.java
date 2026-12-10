package id.simpul.fieldbook;

import android.content.Context;
import android.util.Base64;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;

/**
 * Unregistered native composition. A trusted owner supplies an already
 * scoped database and runs dispatch/close on a bounded background executor.
 * No caller-provided scope, path, credential, SQL or session-open command.
 */
final class ScopedNativeSession implements NativeSessionWorker.Endpoint {
    private static final int MAX_CHUNK = ScopedFileCache.CHUNK_BYTES;
    private static final int MAX_ENCODED = ((MAX_CHUNK + 2) / 3) * 4;
    private final NativeSessionFence fence = new NativeSessionFence();
    private final ScopedRecordGateway records;
    private final ScopedFileTransfer files;
    private boolean recordsClosed;

    ScopedNativeSession(Context context, ScopedRecordDatabase database) {
        files = new ScopedFileTransfer(context, database);
        records = new ScopedRecordGateway(database);
    }

    @Override public String id() { return fence.id(); }
    @Override public void revoke() { fence.revoke(); }

    @Override public void dispatch(String id, String message, NativeSessionFence.Reply reply) {
        fence.dispatch(id, () -> execute(message), reply);
    }

    private static void require(boolean condition) {
        if (!condition) throw new IllegalArgumentException("Invalid session command");
    }

    private static void fields(JSONObject value, String... names) {
        require(value.length() == names.length);
        for (String name : names) require(value.has(name));
    }

    private static String text(JSONObject value, String key, int max) throws Exception {
        Object item = value.get(key);
        require(item instanceof String);
        String string = (String) item;
        require(!string.isEmpty() && string.length() <= max);
        return string;
    }

    private static int integer(JSONObject value, String key) throws Exception {
        Object item = value.get(key);
        require(item instanceof Integer || item instanceof Long);
        long number = ((Number) item).longValue();
        require(number >= 0 && number <= ScopedFileCache.MAX_BYTES);
        return (int) number;
    }

    private static byte[] chunk(JSONObject value) throws Exception {
        String encoded = text(value, "data", MAX_ENCODED);
        byte[] bytes = Base64.decode(encoded, Base64.NO_WRAP);
        require(bytes.length > 0 && bytes.length <= MAX_CHUNK &&
            Base64.encodeToString(bytes, Base64.NO_WRAP).equals(encoded));
        return bytes;
    }

    private JSONObject execute(String message) throws Exception {
        require(message != null && message.length() <= ScopedRecordGateway.MAX_MESSAGE_BYTES);
        require(message.getBytes(StandardCharsets.UTF_8).length <= ScopedRecordGateway.MAX_MESSAGE_BYTES);
        JSONObject request = new JSONObject(message);
        String op = text(request, "op", 32);
        JSONObject result = new JSONObject();
        switch (op) {
            case "beginWrite":
                fields(request, "op", "hash", "size");
                return result.put("token", files.beginWrite(text(request, "hash", 64),
                    integer(request, "size")));
            case "append":
                fields(request, "op", "token", "offset", "data");
                files.append(text(request, "token", 36), integer(request, "offset"), chunk(request));
                return result;
            case "finishWrite":
                fields(request, "op", "token");
                files.finishWrite(text(request, "token", 36));
                return result;
            case "beginRead": {
                fields(request, "op", "hash");
                ScopedFileTransfer.Download download = files.beginRead(text(request, "hash", 64));
                if (download == null) return result.put("found", false);
                return result.put("found", true).put("token", download.token).put("size", download.size);
            }
            case "read":
                fields(request, "op", "token", "offset");
                return result.put("data", Base64.encodeToString(
                    files.read(text(request, "token", 36), integer(request, "offset")), Base64.NO_WRAP));
            case "finishRead":
                fields(request, "op", "token");
                files.finishRead(text(request, "token", 36));
                return result;
            case "abort":
                fields(request, "op", "token");
                files.abort(text(request, "token", 36));
                return result;
            default:
                return records.execute(request);
        }
    }

    @Override public void close() throws Exception {
        fence.drain(() -> {
            // Always close DB even if staging cleanup fails. A later close
            // may retry only staging cleanup, never reopen a revoked session.
            try { files.close(); }
            finally {
                if (!recordsClosed) {
                    records.close();
                    recordsClosed = true;
                }
            }
            return null;
        });
    }
}
