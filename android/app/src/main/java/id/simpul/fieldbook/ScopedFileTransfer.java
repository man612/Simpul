package id.simpul.fieldbook;

import android.content.Context;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.RandomAccessFile;
import java.util.Objects;
import java.util.UUID;

/**
 * Unmounted binary transfer rehearsal. One cooperative app-wide staging slot.
 * The trusted native owner binds the database and closes this object before
 * closing that database. Paths and scope are never supplied by the caller.
 */
final class ScopedFileTransfer implements AutoCloseable {
    private final File root;
    private NativeTransferStaging lease;
    private final ScopedRecordDatabase database;
    private boolean closed;
    private File staged;
    private String token, hash;
    private boolean writing;
    private int size, offset;

    ScopedFileTransfer(Context context, ScopedRecordDatabase database) {
        root = context.getNoBackupFilesDir();
        this.database = Objects.requireNonNull(database);
    }

    static final class Download {
        final String token;
        final int size;
        Download(String token, int size) { this.token = token; this.size = size; }
    }

    private void idle() {
        if (closed) throw new IllegalStateException("Transfer closed");
        if (staged != null) throw new IllegalStateException("Transfer already active");
    }

    private void active(String id, boolean write) {
        if (closed || staged == null || !token.equals(id) || writing != write)
            throw new IllegalStateException("Invalid transfer handle");
    }

    private void open(String hash, int size, boolean write) throws IOException {
        lease = NativeTransferStaging.acquire(root);
        staged = lease.file();
        token = UUID.randomUUID().toString();
        this.hash = hash;
        this.size = size;
        writing = write;
        offset = 0;
    }

    private void clear() throws IOException {
        if (lease != null) lease.close();
        lease = null;
        staged = null;
        token = null;
        hash = null;
        size = offset = 0;
    }

    private void discardAfter(Exception failure) {
        try { clear(); } catch (IOException cleanup) { failure.addSuppressed(cleanup); }
    }

    synchronized String beginWrite(String hash, int size) throws IOException {
        idle();
        ScopedFileCache.validateHash(hash);
        if (size < 0 || size > ScopedFileCache.MAX_BYTES)
            throw new IllegalArgumentException("Invalid attachment size");
        open(hash, size, true);
        return token;
    }

    synchronized void append(String id, int position, byte[] bytes) throws IOException {
        active(id, true);
        if (position != offset || bytes == null || offset >= size ||
            bytes.length != Math.min(ScopedFileCache.CHUNK_BYTES, size - offset))
            throw new IllegalArgumentException("Invalid transfer chunk");
        try {
            if (!staged.isFile()) throw new IOException("Incomplete staged file");
        } catch (IOException failure) {
            discardAfter(failure);
            throw failure;
        }
        try (RandomAccessFile file = new RandomAccessFile(staged, "rw")) {
            if (file.length() != offset) throw new IOException("Incomplete staged file");
            file.seek(offset);
            file.write(bytes);
        } catch (IOException failure) {
            discardAfter(failure);
            throw failure;
        }
        offset += bytes.length;
    }

    synchronized void finishWrite(String id) throws Exception {
        active(id, true);
        if (offset != size) throw new IllegalStateException("Incomplete transfer");
        try (FileInputStream input = new FileInputStream(staged)) {
            database.writeVerifiedFile(hash, size, input);
        } catch (Exception failure) {
            discardAfter(failure);
            throw failure;
        }
        // A cleanup failure after commit is ambiguous to the caller. Never
        // automatically retry; future transport must reconcile by hash.
        clear();
    }

    synchronized Download beginRead(String hash) throws Exception {
        idle();
        ScopedFileCache.validateHash(hash);
        open(hash, 0, false);
        try {
            boolean verified;
            try (FileOutputStream output = new FileOutputStream(staged)) {
                verified = database.copyVerifiedFile(hash, output);
            }
            if (!verified) {
                clear();
                return null;
            }
            size = (int) staged.length();
            return new Download(token, size);
        } catch (Exception failure) {
            discardAfter(failure);
            throw failure;
        }
    }

    synchronized byte[] read(String id, int position) throws IOException {
        active(id, false);
        if (position != offset || offset >= size)
            throw new IllegalArgumentException("Invalid transfer position");
        byte[] chunk = new byte[Math.min(ScopedFileCache.CHUNK_BYTES, size - offset)];
        try (RandomAccessFile file = new RandomAccessFile(staged, "r")) {
            if (file.length() != size) throw new IOException("Incomplete staged file");
            file.seek(offset);
            file.readFully(chunk);
        } catch (IOException failure) {
            discardAfter(failure);
            throw failure;
        }
        offset += chunk.length;
        return chunk;
    }

    synchronized void finishRead(String id) throws IOException {
        active(id, false);
        if (offset != size) throw new IllegalStateException("Incomplete transfer");
        clear();
    }

    synchronized void abort(String id) throws IOException {
        if (closed || staged == null || !token.equals(id))
            throw new IllegalStateException("Invalid transfer handle");
        clear();
    }

    @Override public synchronized void close() throws IOException {
        closed = true;
        clear();
    }
}
