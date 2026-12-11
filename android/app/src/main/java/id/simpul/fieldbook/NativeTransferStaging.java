package id.simpul.fieldbook;

import java.io.File;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.nio.channels.FileLock;
import java.nio.channels.OverlappingFileLockException;

/**
 * One cooperative staging slot per app installation, across sessions/processes.
 * The root is a trusted private no-backup directory, never a bridge argument.
 * Keep the lock inode stable; do not put it in evictable cache or unlink it.
 */
final class NativeTransferStaging implements AutoCloseable {
    static final String DIRECTORY = "simpul-transfer-v2";
    static final String PART = "active.part";
    private static NativeTransferStaging held;
    private static boolean poisoned;

    static final class Busy extends IllegalStateException {
        Busy() { super("Transfer staging busy"); }
    }

    private final File part;
    private final RandomAccessFile guard;
    private final FileLock lock;

    private NativeTransferStaging(File part, RandomAccessFile guard, FileLock lock) {
        this.part = part;
        this.guard = guard;
        this.lock = lock;
    }

    private static File directChild(File directory, String name) throws IOException {
        File child = new File(directory, name);
        if (!child.equals(child.getCanonicalFile())) throw new IOException("Invalid staging path");
        return child;
    }

    private static void removePart(File part) throws IOException {
        if (!part.equals(part.getCanonicalFile())) throw new IOException("Invalid staging path");
        if (part.exists() && (!part.isFile() || !part.delete()))
            throw new IOException("Transfer cleanup failed");
    }

    static synchronized NativeTransferStaging acquire(File root) throws IOException {
        if (held != null || poisoned) throw new Busy();
        File directory = directChild(root.getCanonicalFile(), DIRECTORY);
        if (!directory.isDirectory() && !directory.mkdir() && !directory.isDirectory())
            throw new IOException("Transfer directory unavailable");
        File lockFile = directChild(directory, "staging.lock");
        File part = directChild(directory, PART);
        RandomAccessFile guard = new RandomAccessFile(lockFile, "rw");
        try {
            FileLock lock;
            try { lock = guard.getChannel().tryLock(); }
            catch (OverlappingFileLockException busy) { throw new Busy(); }
            if (lock == null) throw new Busy();
            // Only the exclusive owner may discard the exact uncommitted slot.
            // Never scan the cache, delete legacy files, or touch SQLite rows.
            removePart(part);
            if (!part.createNewFile()) throw new IOException("Transfer staging unavailable");
            return held = new NativeTransferStaging(part, guard, lock);
        } catch (IOException | RuntimeException failure) {
            try { guard.close(); }
            catch (IOException cleanup) { poisoned = true; failure.addSuppressed(cleanup); }
            throw failure;
        }
    }

    File file() { return part; }

    @Override public void close() throws IOException {
        synchronized (NativeTransferStaging.class) {
            if (held != this) return;
            if (!lock.isValid()) throw new IOException("Transfer lock lost");
            // Retain ownership on cleanup failure; close can retry deletion.
            removePart(part);
            guard.close();
            held = null;
        }
    }
}
