package id.simpul.fieldbook;

import java.io.*;
import java.nio.file.*;
import java.util.Arrays;

public class RecoveryProbe {
    public static void main(String[] args) throws Exception {
        File root = new File(args[0]).getCanonicalFile();
        File source = new File(root, "source.sqlite");
        byte[] data = new byte[65537]; Arrays.fill(data, (byte) 91);
        Files.write(source.toPath(), data);
        String hash = NativeRecoveryFiles.digest(source);
        File candidate = NativeRecoveryFiles.newSlot(root);
        NativeRecoveryFiles.copyVerified(source, candidate, data.length, hash);
        if (!Arrays.equals(data, Files.readAllBytes(candidate.toPath()))) throw new AssertionError("copy");
        try {
            NativeRecoveryFiles.copyVerified(source, candidate, data.length, hash);
            throw new AssertionError("overwrote candidate");
        } catch (IOException expected) { }
        File bad = NativeRecoveryFiles.newSlot(root);
        data[0] = 0; Files.write(source.toPath(), data);
        try {
            NativeRecoveryFiles.copyVerified(source, bad, data.length, hash);
            throw new AssertionError("accepted modified source");
        } catch (IOException expected) { NativeRecoveryFiles.discard(bad); }
        if (!NativeRecoveryFiles.digest(candidate).equals(hash)) throw new AssertionError("damaged candidate");
        File sidecar = new File(source.getPath() + "-wal"); Files.write(sidecar.toPath(), new byte[]{1});
        try {
            NativeRecoveryFiles.digest(source);
            throw new AssertionError("accepted sidecar");
        } catch (IOException expected) { }
        if (!sidecar.delete()) throw new AssertionError("sidecar cleanup");
        File unrelated = new File(root, "keep"); Files.writeString(unrelated.toPath(), "keep");
        NativeRecoveryFiles.discard(candidate);
        if (!source.isFile() || !unrelated.isFile() || candidate.getParentFile().exists())
            throw new AssertionError("wrong cleanup");
        System.out.println("PASS exact copy, no overwrite, modified source rejection, sidecar rejection, targeted cleanup");
    }
}
