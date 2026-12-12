package id.simpul.fieldbook;

import java.io.*;
import java.security.MessageDigest;
import java.util.UUID;

/** Private, bounded, non-overwriting candidate files; no active-store pointer. */
final class NativeRecoveryFiles {
    static final long MAX_BYTES = 256L * 1024 * 1024;
    private static final int BUFFER_BYTES = 64 * 1024;

    static File newSlot(File root) throws IOException {
        File parent = root.getCanonicalFile();
        if (!parent.equals(root.getAbsoluteFile()) || !parent.isDirectory())
            throw new IOException("Invalid recovery root");
        File slot = new File(parent, "recovery-" + UUID.randomUUID());
        if (!slot.mkdir()) throw new IOException("Recovery slot unavailable");
        return new File(slot, "candidate.sqlite");
    }

    static long check(File file) throws IOException {
        if (!file.equals(file.getCanonicalFile()) || !file.isFile())
            throw new IOException("Invalid recovery file");
        for (String suffix : new String[]{"-wal", "-shm", "-journal"}) {
            if (new File(file.getPath() + suffix).exists())
                throw new IOException("Recovery sidecar present");
        }
        long size = file.length();
        if (size <= 0 || size > MAX_BYTES) throw new IOException("Recovery size limit");
        return size;
    }

    static String hex(byte[] data) {
        StringBuilder result = new StringBuilder(data.length * 2);
        for (byte b : data) {
            result.append(Character.forDigit((b & 255) >>> 4, 16));
            result.append(Character.forDigit(b & 15, 16));
        }
        return result.toString();
    }

    static String digest(File file) throws Exception {
        long size = check(file), count = 0;
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(file)) {
            byte[] buffer = new byte[BUFFER_BYTES];
            for (int n; (n = input.read(buffer)) != -1;) {
                count += n;
                if (count > size) throw new IOException("Recovery changed");
                digest.update(buffer, 0, n);
            }
        }
        if (count != size || check(file) != size) throw new IOException("Recovery changed");
        return hex(digest.digest());
    }

    static void sync(File file) throws IOException {
        check(file);
        try (RandomAccessFile handle = new RandomAccessFile(file, "rw")) {
            handle.getFD().sync();
        }
    }

    // Destination belongs to a newly allocated slot. Refuse existing files.
    static void copyVerified(File source, File destination, long size, String expected) throws Exception {
        if (check(source) != size || !destination.equals(destination.getCanonicalFile()) ||
            !destination.createNewFile()) throw new IOException("Recovery copy refused");
        long count = 0;
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        try (InputStream input = new FileInputStream(source);
             FileOutputStream output = new FileOutputStream(destination)) {
            byte[] buffer = new byte[BUFFER_BYTES];
            for (int n; (n = input.read(buffer)) != -1;) {
                count += n;
                if (count > size) throw new IOException("Recovery changed");
                digest.update(buffer, 0, n);
                output.write(buffer, 0, n);
            }
            output.getFD().sync();
        }
        if (count != size || check(source) != size || !hex(digest.digest()).equals(expected) ||
            !digest(destination).equals(expected)) throw new IOException("Recovery checksum mismatch");
    }

    // Only for a slot allocated by this invocation. No recursive deletion,
    // source deletion, arbitrary directory scan or deletion of old backups.
    static void discard(File candidate) throws IOException {
        for (String suffix : new String[]{"", "-wal", "-shm", "-journal"}) {
            File file = new File(candidate.getPath() + suffix);
            if (!file.equals(file.getCanonicalFile()) ||
                (file.exists() && (!file.isFile() || !file.delete())))
                throw new IOException("Recovery cleanup failed");
        }
        if (!candidate.getParentFile().delete()) throw new IOException("Recovery slot retained");
    }
}
