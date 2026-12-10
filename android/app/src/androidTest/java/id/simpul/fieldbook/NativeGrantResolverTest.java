package id.simpul.fieldbook;

import androidx.test.ext.junit.runners.AndroidJUnit4;
import org.junit.Test;
import org.junit.runner.RunWith;
import java.net.URI;
import java.util.concurrent.atomic.AtomicLong;
import static org.junit.Assert.*;

@RunWith(AndroidJUnit4.class)
public class NativeGrantResolverTest {
    private static final String GOOD = "{\"deployment\":\"server\",\"user\":\"internal-42\",\"workspace\":\"work\",\"role\":\"editor\",\"active\":true,\"ttlMs\":1000}";

    @Test public void grantUsesRequestStartAndRejectsExpiredNetworkResponse() throws Exception {
        AtomicLong now = new AtomicLong(100);
        NativeGrantResolver resolver = new NativeGrantResolver("server", workspace -> {
            assertEquals("work", workspace);
            now.set(500);
            return GOOD;
        }, now::get);
        NativeSessionOwner.Grant grant = resolver.resolve("work");
        assertEquals("internal-42", grant.user);
        assertEquals(1100, grant.expiresAt);
        now.set(100);
        NativeGrantResolver late = new NativeGrantResolver("server", workspace -> {
            now.set(1100);
            return GOOD;
        }, now::get);
        try { late.resolve("work"); fail("Expired response granted"); }
        catch (IllegalStateException expected) { assertEquals("Access denied", expected.getMessage()); }
    }

    @Test public void malformedForeignAndEscalatedGrantResponsesAreRejected() throws Exception {
        String[] invalid = {
            GOOD.replace("\"server\"", "\"other\""),
            GOOD.replace("\"work\"", "\"other\""),
            GOOD.replace("\"editor\"", "\"viewer\""),
            GOOD.replace("true", "false"),
            GOOD.replace("1000", "900001"),
            GOOD.replace("1000", "\"1000\""),
            GOOD.replace("1000", "1.5"),
            GOOD.replace("\"ttlMs\":1000", "\"ttlMs\":1000,\"ttlMs\":1000"),
            GOOD.replace("\"ttlMs\":1000", "\"ttlMs\":1000,\"extra\":true"),
            GOOD + "{}"
        };
        for (String raw : invalid) {
            try {
                new NativeGrantResolver("server", workspace -> raw, () -> 100).resolve("work");
                fail("Invalid grant accepted");
            } catch (IllegalArgumentException | IllegalStateException | java.io.IOException expected) { /* expected */ }
        }
    }

    @Test public void nativeEndpointAllowsOnlyConfiguredHttpsOrigin() throws Exception {
        assertEquals("https://example.invalid/api/native/session-grant",
            NativeGrantResolver.endpoint(new URI("https://example.invalid/")).toString());
        for (String invalid : new String[]{"http://example.invalid", "https://u@example.invalid",
            "https://example.invalid/path", "https://example.invalid?q=x", "https://example.invalid/#x"}) {
            try { NativeGrantResolver.endpoint(new URI(invalid)); fail("Invalid origin accepted"); }
            catch (IllegalArgumentException expected) { /* expected */ }
        }
    }
}
