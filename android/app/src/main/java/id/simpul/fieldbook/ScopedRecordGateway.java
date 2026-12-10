package id.simpul.fieldbook;

import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.util.Objects;

/**
 * Unmounted native-side command boundary. No Plugin, JavaScriptInterface,
 * registration, network, file path, raw SQL or caller-selected scope.
 * Trusted native composition must supply the already scoped database.
 * This class owns that handle. Close permanently fences future calls.
 */
final class ScopedRecordGateway implements AutoCloseable {
    static final int MAX_MESSAGE_BYTES = 1024 * 1024;
    static final int MAX_ROWS = 1024;
    private final ScopedRecordDatabase database;
    private boolean closed;

    ScopedRecordGateway(ScopedRecordDatabase database) {
        this.database = Objects.requireNonNull(database);
    }

    private static void require(boolean condition, String message) {
        if (!condition) throw new IllegalArgumentException(message);
    }

    private static void fields(JSONObject value, String... names) {
        require(value.length() == names.length, "Invalid command fields");
        for (String name : names) require(value.has(name), "Invalid command fields");
    }

    private static String text(JSONObject value, String key, int maxBytes, boolean nullable) throws Exception {
        Object item = value.get(key);
        if (nullable && item == JSONObject.NULL) return null;
        require(item instanceof String, "Invalid command value");
        String string = (String) item;
        require(!string.isEmpty() && string.length() <= maxBytes &&
            string.getBytes(StandardCharsets.UTF_8).length <= maxBytes, "Invalid command size");
        return string;
    }

    private static void budget(JSONObject value) {
        require(value.toString().getBytes(StandardCharsets.UTF_8).length <= MAX_MESSAGE_BYTES,
            "Command byte limit");
    }

    private static void validateChanges(JSONArray changes) throws Exception {
        require(changes.length() > 0 && changes.length() <= MAX_ROWS, "Invalid change count");
        long bytes = 256;
        for (int i = 0; i < changes.length(); i++) {
            JSONObject row = changes.getJSONObject(i);
            String op = text(row, "op", 16, false);
            if ("put".equals(op)) {
                fields(row, "op", "bucket", "key", "payload");
                text(row, "payload", 256 * 1024, false);
            } else {
                require("delete".equals(op), "Invalid operation");
                fields(row, "op", "bucket", "key");
            }
            String bucket = text(row, "bucket", 16, false);
            String key = text(row, "key", 4096, false);
            require("confirmed".equals(bucket) || "pending".equals(bucket) ||
                ("meta".equals(bucket) && "state".equals(key)), "Invalid row identity");
            bytes += row.toString().getBytes(StandardCharsets.UTF_8).length + 1L;
            require(bytes <= MAX_MESSAGE_BYTES, "Command byte limit");
        }
    }

    // Synchronous on purpose: future plugin must dispatch on a bounded
    // background executor, not the UI thread. No retry on ambiguous failure.
    synchronized JSONObject execute(JSONObject request) throws Exception {
        if (closed) throw new IllegalStateException("Gateway closed");
        require(request != null, "Missing command");
        String op = text(request, "op", 32, false);
        JSONObject response = new JSONObject();
        switch (op) {
            case "snapshot":
                fields(request, "op");
                response = database.snapshot(MAX_ROWS, MAX_MESSAGE_BYTES);
                break;
            case "commit": {
                fields(request, "op", "expected", "changes");
                String expected = text(request, "expected", 128, true);
                JSONArray changes = request.getJSONArray("changes");
                validateChanges(changes);
                budget(request);
                response.put("committed", database.commit(expected, changes));
                break;
            }
            case "readDraft": {
                fields(request, "op", "key");
                String payload = database.readDraft(text(request, "key", 137, false));
                response.put("payload", payload == null ? JSONObject.NULL : payload);
                break;
            }
            case "commitDraft": {
                fields(request, "op", "key", "expected", "payload");
                String key = text(request, "key", 137, false);
                String expected = text(request, "expected", 256 * 1024, true);
                String payload = text(request, "payload", 256 * 1024, false);
                budget(request);
                response.put("committed", database.commitDraft(key, expected, payload));
                break;
            }
            default:
                throw new IllegalArgumentException("Unsupported command");
        }
        budget(response);
        return response;
    }

    @Override public synchronized void close() {
        if (closed) return;
        closed = true;
        database.close();
    }
}
