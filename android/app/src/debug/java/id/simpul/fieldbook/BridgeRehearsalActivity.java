package id.simpul.fieldbook;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicReference;

/**
 * Debug-source-set only, non-exported, no intent-based activation.
 * Instrumentation arms exactly one already scoped synthetic plugin instance.
 * Register through the builder before Capacitor creates the bridge and
 * AndroidX starts the activity. A recreation cannot reuse the armed instance.
 */
public final class BridgeRehearsalActivity extends BridgeActivity {
    private static final AtomicReference<ScopedStoragePlugin> NEXT = new AtomicReference<>();

    static void arm(ScopedStoragePlugin plugin) {
        if (!NEXT.compareAndSet(null, Objects.requireNonNull(plugin)))
            throw new IllegalStateException("Rehearsal activity already armed");
    }

    static void disarm(ScopedStoragePlugin plugin) {
        NEXT.compareAndSet(plugin, null);
    }

    @Override protected void onCreate(Bundle savedInstanceState) {
        ScopedStoragePlugin plugin = NEXT.getAndSet(null);
        if (plugin != null) bridgeBuilder.addPluginInstance(plugin);
        super.onCreate(savedInstanceState);
        if (plugin == null) finish();
    }
}
