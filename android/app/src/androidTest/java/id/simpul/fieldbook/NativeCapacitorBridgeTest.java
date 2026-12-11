package id.simpul.fieldbook;

import android.content.Context;
import android.database.sqlite.SQLiteDatabase;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import com.getcapacitor.Bridge;
import org.json.JSONObject;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.io.File;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class NativeCapacitorBridgeTest {
    private static final String PLUGIN = "SimpulScopedStorage";
    private static final String SCOPE = "[\"qa-bridge\",\"qa-user\",\"qa-work\"]";
    private static final String HASH = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

    private static String evaluate(Bridge bridge, String script) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        bridge.eval(script, value -> { result.set(value); done.countDown(); });
        assertTrue("WebView evaluation timeout", done.await(10, TimeUnit.SECONDS));
        return result.get();
    }

    private static void waitForBridge(Bridge bridge) throws Exception {
        long deadline = SystemClock.elapsedRealtime() + 30000;
        do {
            if ("true".equals(evaluate(bridge,
                "location.origin === 'https://localhost' && " +
                "typeof window.Capacitor?.Plugins?.SimpulScopedStorage?.command === 'function'")))
                return;
            Thread.sleep(100);
        } while (SystemClock.elapsedRealtime() < deadline);
        fail("Packaged local WebView bridge not ready");
    }

    private static JSONObject invoke(Bridge bridge, JSONObject envelope) throws Exception {
        // Use the actual generated Capacitor plugin proxy, not a mock call.
        evaluate(bridge, "window.__simpulQaReply=null;window.Capacitor.Plugins." +
            PLUGIN + ".command(" + envelope.toString() +
            ").then(value=>{window.__simpulQaReply={ok:true,value};},error=>{" +
            "window.__simpulQaReply={ok:false,code:error.code||'',message:error.message||''};});void 0");
        long deadline = SystemClock.elapsedRealtime() + 10000;
        do {
            String value = evaluate(bridge, "window.__simpulQaReply");
            if (value != null && !"null".equals(value)) return new JSONObject(value);
            Thread.sleep(30);
        } while (SystemClock.elapsedRealtime() < deadline);
        throw new AssertionError("Capacitor command did not settle");
    }

    private static JSONObject envelope(String session, JSONObject command) throws Exception {
        return new JSONObject().put("session", session).put("message", command.toString());
    }

    private static JSONObject command(String op) throws Exception {
        return new JSONObject().put("op", op);
    }

    private static JSONObject ok(Bridge bridge, String session, JSONObject request) throws Exception {
        JSONObject response = invoke(bridge, envelope(session, request));
        assertTrue(response.toString(), response.getBoolean("ok"));
        return response.getJSONObject("value");
    }

    private static void denied(Bridge bridge, JSONObject request, String code) throws Exception {
        JSONObject response = invoke(bridge, request);
        assertFalse(response.toString(), response.getBoolean("ok"));
        assertEquals(code, response.getString("code"));
        assertFalse(response.has("value"));
    }

    @Test public void actualWebViewUsesScopedSqliteAndRejectsRevokedOrMalformedCommands() throws Exception {
        Context context = InstrumentationRegistry.getInstrumentation().getTargetContext();
        File file = File.createTempFile("simpul-capacitor-qa-", ".sqlite", context.getCacheDir());
        NativeSessionOwner owner = new NativeSessionOwner("qa-bridge",
            workspace -> new NativeSessionOwner.Grant("qa-bridge", "qa-user", workspace,
                "editor", true, SystemClock.elapsedRealtime() + 120000),
            scope -> new ScopedNativeSession(context, new ScopedRecordDatabase(context, file, scope)),
            SystemClock::elapsedRealtime);
        try {
            try (ActivityScenario<MainActivity> normal = ActivityScenario.launch(MainActivity.class)) {
                normal.onActivity(activity -> {
                    assertNotNull(activity.getBridge());
                    assertNull("Normal activity must not register storage plugin", activity.getBridge().getPlugin(PLUGIN));
                });
            }
            String session = owner.open("qa-work");
            ScopedStoragePlugin plugin = new ScopedStoragePlugin(owner, session);
            BridgeRehearsalActivity.arm(plugin);
            try (ActivityScenario<BridgeRehearsalActivity> scenario =
                     ActivityScenario.launch(BridgeRehearsalActivity.class)) {
                AtomicReference<Bridge> reference = new AtomicReference<>();
                scenario.onActivity(activity -> {
                    Bridge bridge = activity.getBridge();
                    assertNotNull(bridge);
                    assertNotNull(bridge.getPlugin(PLUGIN));
                    assertSame(plugin, bridge.getPlugin(PLUGIN).getInstance());
                    reference.set(bridge);
                });
                Bridge bridge = reference.get();
                waitForBridge(bridge);
                assertTrue(ok(bridge, session, command("snapshot")).isNull("token"));
                assertTrue(ok(bridge, session, command("commitDraft").put("key", "draft-v1:qa")
                    .put("expected", JSONObject.NULL).put("payload", "bridge-persisted")).getBoolean("committed"));
                assertEquals("bridge-persisted", ok(bridge, session, command("readDraft")
                    .put("key", "draft-v1:qa")).getString("payload"));

                String upload = ok(bridge, session, command("beginWrite").put("hash", HASH).put("size", 3))
                    .getString("token");
                ok(bridge, session, command("append").put("token", upload).put("offset", 0).put("data", "YWJj"));
                ok(bridge, session, command("finishWrite").put("token", upload));
                JSONObject download = ok(bridge, session, command("beginRead").put("hash", HASH));
                assertTrue(download.getBoolean("found"));
                assertEquals(3, download.getInt("size"));
                String token = download.getString("token");
                assertEquals("YWJj", ok(bridge, session, command("read").put("token", token).put("offset", 0))
                    .getString("data"));
                ok(bridge, session, command("finishRead").put("token", token));

                denied(bridge, envelope("wrong-session", command("snapshot")), "session-closed");
                denied(bridge, envelope(session, command("snapshot")).put("scope", "other"), "invalid-command");
                denied(bridge, envelope(session, command("snapshot").put("scope", "other")), "invalid-command");
                scenario.onActivity(activity -> plugin.invalidate());
                denied(bridge, envelope(session, command("snapshot")), "session-closed");
                assertTrue(owner.close(5, TimeUnit.SECONDS));
            } finally {
                BridgeRehearsalActivity.disarm(plugin);
                plugin.invalidate();
            }
            try (ScopedRecordDatabase reopened = new ScopedRecordDatabase(context, file, SCOPE)) {
                assertEquals("bridge-persisted", reopened.readDraft("draft-v1:qa"));
                assertArrayEquals(new byte[]{97, 98, 99}, reopened.readFile(HASH));
            }
            try (ScopedRecordDatabase other = new ScopedRecordDatabase(context, file,
                "[\"qa-bridge\",\"other-user\",\"qa-work\"]")) {
                assertNull(other.readDraft("draft-v1:qa"));
                assertNull(other.readFile(HASH));
            }
        } finally {
            if (owner.close(5, TimeUnit.SECONDS)) SQLiteDatabase.deleteDatabase(file);
            else fail("Synthetic session did not close");
        }
    }
}
