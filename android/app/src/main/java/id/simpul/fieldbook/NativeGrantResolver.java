package id.simpul.fieldbook;

import android.os.SystemClock;
import android.util.JsonReader;
import android.util.JsonToken;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.StringReader;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.Objects;
import java.util.Set;
import java.util.function.LongSupplier;
import java.util.regex.Pattern;
import javax.net.ssl.HttpsURLConnection;

/**
 * Native-only online bootstrap. Trusted composition supplies deployment origin
 * and credential source; never take either from WebView JSON. No token storage,
 * provider implementation, signed offline entitlement or plugin registration.
 */
final class NativeGrantResolver implements NativeSessionOwner.Resolver {
    private static final int MAX_RESPONSE = 4096;
    private static final Pattern ID = Pattern.compile("[A-Za-z0-9][A-Za-z0-9._:-]{0,127}");
    private static final Pattern BEARER = Pattern.compile("[A-Za-z0-9._~+/-]+=*");

    interface CredentialSource { String credential() throws Exception; }
    interface Transport { String fetch(String workspace) throws Exception; }

    private final String deployment;
    private final Transport transport;
    private final LongSupplier clock;

    NativeGrantResolver(String deployment, Transport transport, LongSupplier clock) {
        if (!validId(deployment)) throw new IllegalArgumentException("Invalid deployment");
        this.deployment = deployment;
        this.transport = Objects.requireNonNull(transport);
        this.clock = Objects.requireNonNull(clock);
    }

    static NativeGrantResolver https(String deployment, URI origin, CredentialSource source) {
        URI endpoint = endpoint(origin);
        Objects.requireNonNull(source);
        return new NativeGrantResolver(deployment, workspace -> {
            String credential = source.credential();
            if (credential == null || credential.length() > 8185 || !BEARER.matcher(credential).matches())
                throw new IllegalStateException("Invalid credential");
            HttpsURLConnection connection = (HttpsURLConnection) endpoint.toURL().openConnection();
            try {
                connection.setInstanceFollowRedirects(false);
                connection.setUseCaches(false);
                connection.setConnectTimeout(5000);
                connection.setReadTimeout(5000);
                connection.setRequestMethod("GET");
                connection.setRequestProperty("Authorization", "Bearer " + credential);
                connection.setRequestProperty("X-Simpul-Workspace", workspace);
                connection.setRequestProperty("Accept", "application/json");
                connection.setRequestProperty("Cache-Control", "no-store");
                if (connection.getResponseCode() != 200)
                    throw new IllegalStateException("Grant unavailable");
                String contentType = connection.getContentType();
                if (contentType == null || !"application/json".equalsIgnoreCase(contentType.split(";", 2)[0].trim()))
                    throw new IllegalStateException("Invalid grant content type");
                try (InputStream input = connection.getInputStream();
                     ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[1024];
                    int n;
                    while ((n = input.read(chunk)) != -1) {
                        if (output.size() + n > MAX_RESPONSE)
                            throw new IllegalStateException("Grant response too large");
                        output.write(chunk, 0, n);
                    }
                    return new String(output.toByteArray(), StandardCharsets.UTF_8);
                }
            } finally { connection.disconnect(); }
        }, SystemClock::elapsedRealtime);
    }

    static URI endpoint(URI origin) {
        if (origin == null || !"https".equalsIgnoreCase(origin.getScheme()) ||
            origin.getHost() == null || origin.getRawUserInfo() != null ||
            origin.getRawQuery() != null || origin.getRawFragment() != null ||
            !(origin.getRawPath().isEmpty() || "/".equals(origin.getRawPath())))
            throw new IllegalArgumentException("Invalid trusted HTTPS origin");
        return origin.resolve("/api/native/session-grant");
    }

    private static boolean validId(String value) {
        return value != null && ID.matcher(value).matches();
    }

    private static String string(JsonReader reader) throws Exception {
        if (reader.peek() != JsonToken.STRING) throw new IllegalArgumentException("Invalid grant");
        return reader.nextString();
    }

    @Override public NativeSessionOwner.Grant resolve(String workspace) throws Exception {
        if (!validId(workspace) || "local".equals(workspace)) throw new IllegalArgumentException("Invalid workspace");
        long start = clock.getAsLong();
        if (start < 0) throw new IllegalStateException("Invalid clock");
        String raw = transport.fetch(workspace);
        if (raw == null || raw.length() > MAX_RESPONSE || raw.getBytes(StandardCharsets.UTF_8).length > MAX_RESPONSE)
            throw new IllegalArgumentException("Invalid grant");
        String server = null, user = null, work = null, role = null;
        boolean active = false;
        long ttl = 0;
        Set<String> seen = new HashSet<>();
        try (JsonReader reader = new JsonReader(new StringReader(raw))) {
            reader.setLenient(false);
            reader.beginObject();
            while (reader.hasNext()) {
                String name = reader.nextName();
                if (!seen.add(name)) throw new IllegalArgumentException("Duplicate grant field");
                switch (name) {
                    case "deployment": server = string(reader); break;
                    case "user": user = string(reader); break;
                    case "workspace": work = string(reader); break;
                    case "role": role = string(reader); break;
                    case "active":
                        if (reader.peek() != JsonToken.BOOLEAN) throw new IllegalArgumentException("Invalid grant");
                        active = reader.nextBoolean(); break;
                    case "ttlMs":
                        if (reader.peek() != JsonToken.NUMBER) throw new IllegalArgumentException("Invalid grant");
                        String number = reader.nextString();
                        if (!number.matches("[1-9][0-9]{0,6}")) throw new IllegalArgumentException("Invalid grant");
                        ttl = Long.parseLong(number); break;
                    default: throw new IllegalArgumentException("Unknown grant field");
                }
            }
            reader.endObject();
            if (reader.peek() != JsonToken.END_DOCUMENT) throw new IllegalArgumentException("Invalid grant");
        }
        long now = clock.getAsLong();
        // Start clock before network: latency can only shorten, never extend, the grant.
        if (seen.size() != 6 || !deployment.equals(server) || !validId(user) ||
            !workspace.equals(work) || !active || !("owner".equals(role) || "editor".equals(role)) ||
            ttl <= 0 || ttl > NativeSessionOwner.MAX_LEASE_MS || start > Long.MAX_VALUE - ttl ||
            now < start || start + ttl <= now)
            throw new IllegalStateException("Access denied");
        return new NativeSessionOwner.Grant(server, user, work, role, true, start + ttl);
    }
}
