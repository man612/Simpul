package id.simpul.fieldbook;

import android.database.DatabaseUtils;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;
import java.io.IOException;
import java.util.*;

/** Unmounted whole-database maintenance rehearsal. Only trusted native code
 * with an explicitly quiesced maintenance source may call this. Never pass a
 * scoped session or JS input here. No active-store swap or durable catalog. */
final class NativeRecovery {
    static final class Candidate {
        final File file;
        final long bytes;
        final String sha256;
        final Set<String> scopes;
        final NativeRecoveryAudit.Report report;
        private Candidate(File file, long bytes, String sha256, Set<String> scopes,
                          NativeRecoveryAudit.Report report) {
            this.file = file;
            this.bytes = bytes;
            this.sha256 = sha256;
            this.scopes = scopes;
            this.report = report;
        }
    }

    private static Candidate verify(File file, Set<String> scopes) throws Exception {
        long size = NativeRecoveryFiles.check(file);
        String hash = NativeRecoveryFiles.digest(file);
        NativeRecoveryAudit.Report report = NativeRecoveryAudit.audit(file, scopes);
        NativeRecoveryAudit.require(size == NativeRecoveryFiles.check(file) &&
            hash.equals(NativeRecoveryFiles.digest(file)), "Recovery changed during audit");
        return new Candidate(file, size, hash, scopes, report);
    }

    static Candidate capture(SQLiteDatabase source, File privateRoot, Set<String> expectedScopes)
        throws Exception {
        Set<String> scopes = Collections.unmodifiableSet(new HashSet<>(expectedScopes));
        NativeRecoveryAudit.require(source.isOpen() && !source.isReadOnly() && !source.inTransaction(),
            "Recovery requires idle maintenance connection");
        NativeRecoveryAudit.require(source.getVersion() == 3, "Unsupported recovery schema");
        long pages = DatabaseUtils.longForQuery(source, "PRAGMA page_count", null);
        long pageSize = DatabaseUtils.longForQuery(source, "PRAGMA page_size", null);
        NativeRecoveryAudit.require(pages > 0 && pageSize > 0 &&
            pages <= NativeRecoveryFiles.MAX_BYTES / pageSize, "Recovery source size limit");
        File file = NativeRecoveryFiles.newSlot(privateRoot);
        try {
            // SQLite 3.27+; unsupported engines fail closed. Never raw-copy an
            // active DB or run a destructive fallback. Includes committed WAL.
            source.execSQL("VACUUM INTO ?", new Object[]{file.getPath()});
            NativeRecoveryFiles.sync(file);
            return verify(file, scopes);
        } catch (Exception failure) {
            cleanup(file, failure);
            throw failure;
        }
    }

    static Candidate restoreToNewFile(Candidate backup, File privateRoot) throws Exception {
        File file = NativeRecoveryFiles.newSlot(privateRoot);
        try {
            // Recheck against the in-memory trusted seal; no caller-supplied
            // checksum or scope and no publication to the active path.
            NativeRecoveryFiles.copyVerified(backup.file, file, backup.bytes, backup.sha256);
            Candidate restored = verify(file, backup.scopes);
            NativeRecoveryAudit.require(restored.bytes == backup.bytes &&
                restored.sha256.equals(backup.sha256), "Recovery seal mismatch");
            return restored;
        } catch (Exception failure) {
            cleanup(file, failure);
            throw failure;
        }
    }

    private static void cleanup(File file, Exception failure) {
        try { NativeRecoveryFiles.discard(file); }
        catch (IOException cleanup) { failure.addSuppressed(cleanup); }
    }
}
