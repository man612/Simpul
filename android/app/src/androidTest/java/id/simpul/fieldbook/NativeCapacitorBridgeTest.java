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
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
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
        return invokePromise(bridge, "window.Capacitor.Plugins." +
            PLUGIN + ".command(" + envelope.toString() + ")");
    }

    private static JSONObject invokePromise(Bridge bridge, String expression) throws Exception {
        evaluate(bridge, "window.__simpulQaReply=null;(" + expression +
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

    private static void exerciseJsDriver(Bridge bridge, String session) throws Exception {
        // Test APK asset is the actual repository module, not a handwritten JS substitute.
        String source;
        try (InputStream input = InstrumentationRegistry.getInstrumentation().getContext()
                 .getAssets().open("capacitor-sqlite-driver.js");
             ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            for (int n; (n = input.read(buffer)) != -1;) bytes.write(buffer, 0, n);
            source = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
        }
        assertTrue(source.contains("export function createCapacitorSqliteDriver"));
        assertEquals("true", evaluate(bridge, "(function(){\n" +
            source.replace("export function createCapacitorSqliteDriver", "function createCapacitorSqliteDriver") +
            "\nwindow.__simpulQaDriverFactory=createCapacitorSqliteDriver;return true;})()"));
        JSONObject response = invokePromise(bridge, "(async()=>{" +
            "const controller=new AbortController();let phase='snapshot';const trace=[];" +
            "const proxy=window.Capacitor.Plugins." + PLUGIN + ";" +
            "const plugin={async command(envelope){const op=JSON.parse(envelope.message).op;" +
            "try{const result=await proxy.command(envelope);trace.push(op+':'+(result===null?'null':" +
            "typeof result+':'+Object.keys(result??{}).sort().join('/')));return result;}" +
            "catch(e){trace.push(op+':'+(e.code||e.name||'error'));throw e;}}};" +
            "const driver=window.__simpulQaDriverFactory({plugin,session:" +
            JSONObject.quote(session) + ",signal:controller.signal});" +
            "try{const before=await driver.snapshot();" +
            "if(before.token!==null||before.rows.length!==0)throw Error('snapshot');" +
            "phase='commit';if(!await driver.commit(null,[{op:'put',bucket:'confirmed',key:'qa-driver',payload:'opaque'}]))throw Error('commit');" +
            "phase='stale-cas';if(await driver.commit(null,[{op:'delete',bucket:'confirmed',key:'qa-driver'}]))throw Error('stale CAS');" +
            "phase='read-row';if((await driver.snapshot()).rows[0].payload!=='opaque')throw Error('row');" +
            "phase='draft-commit';if(!await driver.commitDraft('draft-v1:driver',null,'driver-persisted'))throw Error('draft commit');" +
            "phase='draft-read';if(await driver.readDraft('draft-v1:driver')!=='driver-persisted')throw Error('draft read');" +
            "phase='digest';const data=new Uint8Array(65537).fill(91);" +
            "const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),b=>b.toString(16).padStart(2,'0')).join('');" +
            "phase='upload';await driver.writeFile(hash,data);phase='download';const restored=await driver.readFile(hash);" +
            "if(restored.length!==data.length||!restored.every((b,i)=>b===data[i]))throw Error('file');" +
            "phase='explicit-revocation';controller.abort();let denied=false;" +
            "try{await driver.snapshot()}catch(e){denied=e.name==='AbortError'&&e.code==='session-closed'}" +
            "if(!denied)throw Error('old session');return {passed:true};" +
            "}catch(e){throw Error(phase+' '+(e.code||e.name||'error')+' '+trace.join(','));}" +
            "finally{driver.close();delete window.__simpulQaDriverFactory;}})()");
        assertTrue(response.toString(), response.getBoolean("ok"));
        assertTrue(response.getJSONObject("value").getBoolean("passed"));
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

                exerciseJsDriver(bridge, session);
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
                assertEquals("driver-persisted", reopened.readDraft("draft-v1:driver"));
                assertEquals("opaque", reopened.snapshot().getJSONArray("rows").getJSONObject(0).getString("payload"));
                assertArrayEquals(new byte[]{97, 98, 99}, reopened.readFile(HASH));
            }
            try (ScopedRecordDatabase other = new ScopedRecordDatabase(context, file,
                "[\"qa-bridge\",\"other-user\",\"qa-work\"]")) {
                assertNull(other.readDraft("draft-v1:qa"));
                assertNull(other.readDraft("draft-v1:driver"));
                assertEquals(0, other.snapshot().getJSONArray("rows").length());
                assertNull(other.readFile(HASH));
            }
        } finally {
            if (owner.close(5, TimeUnit.SECONDS)) SQLiteDatabase.deleteDatabase(file);
            else fail("Synthetic session did not close");
        }
    }
}
