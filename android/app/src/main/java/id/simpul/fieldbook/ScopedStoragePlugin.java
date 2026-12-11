package id.simpul.fieldbook;

import android.os.Handler;
import android.os.Looper;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Instance-bound Capacitor adapter. Deliberately NOT registered in MainActivity.
 * Only trusted native code may construct it with an already opened owner/session.
 * No default constructor, open, close, scope, path or credential JS command.
 * This is a transport rehearsal, not production authentication/origin policy.
 */
@CapacitorPlugin(name = "SimpulScopedStorage")
public final class ScopedStoragePlugin extends Plugin {
    private final NativeSessionOwner owner;
    private final String session;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final AtomicBoolean valid = new AtomicBoolean(true);
    private final AtomicBoolean pending = new AtomicBoolean();

    ScopedStoragePlugin(NativeSessionOwner owner, String session) {
        this.owner = Objects.requireNonNull(owner);
        this.session = Objects.requireNonNull(session);
        if (!owner.isCurrent(session)) throw new IllegalArgumentException("Invalid native session");
    }

    // Trusted lifecycle owner must invalidate on main BEFORE closing/replacing
    // the session or navigating. It separately owns background cleanup.
    void invalidate() { valid.set(false); }

    @Override protected void handleOnDestroy() { invalidate(); }

    private boolean current() {
        return valid.get() && owner.isCurrent(session);
    }

    private static void reject(PluginCall call, String code) {
        call.reject(code, code);
    }

    @PluginMethod
    public void command(PluginCall call) {
        JSObject input = call.getData();
        if (input == null || input.length() != 2 ||
            !(input.opt("session") instanceof String) ||
            !(input.opt("message") instanceof String)) {
            reject(call, "invalid-command");
            return;
        }
        String candidate = call.getString("session");
        String message = call.getString("message");
        if (!session.equals(candidate) || !current()) {
            reject(call, "session-closed");
            return;
        }
        if (message == null || message.length() > ScopedRecordGateway.MAX_MESSAGE_BYTES) {
            reject(call, "invalid-command");
            return;
        }
        // Include the queued native-to-main delivery in the admission bound.
        // Busy/invalid rejections do not queue a retained success response.
        if (!pending.compareAndSet(false, true)) {
            reject(call, "session-busy");
            return;
        }
        owner.submitForBridge(session, message, new NativeSessionFence.Reply() {
            @Override public void success(JSONObject result) { deliver(call, result, null); }
            @Override public void failure(String code) { deliver(call, null, code); }
        });
    }

    private void deliver(PluginCall call, JSONObject result, String error) {
        // Native worker callbacks remain short. Recheck generation on main
        // before handing a result to Capacitor; no durable operation is retried.
        boolean posted = main.post(() -> {
            try {
                if (!current()) reject(call, "session-closed");
                else if (error != null) reject(call, error);
                else {
                    JSObject output;
                    try { output = new JSObject(result.toString()); }
                    catch (Exception invalid) {
                        reject(call, "operation-failed");
                        return;
                    }
                    call.resolve(output);
                }
            } finally { pending.set(false); }
        });
        if (!posted) pending.set(false);
    }
}
