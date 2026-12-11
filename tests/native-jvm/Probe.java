package id.simpul.fieldbook;
import java.io.*;
import java.nio.file.*;
public class Probe {
    public static void main(String[] args) throws Exception {
        File root = new File(args[1]);
        if (args[0].equals("child")) {
            NativeTransferStaging a = NativeTransferStaging.acquire(root);
            Files.write(a.file().toPath(), new byte[]{1,2,3});
            System.out.println("LOCKED"); System.out.flush();
            Thread.sleep(60000); return;
        }
        File unrelated = new File(root, "unrelated"); Files.writeString(unrelated.toPath(), "keep");
        try (NativeTransferStaging a = NativeTransferStaging.acquire(root)) {
            Files.write(a.file().toPath(), new byte[]{1,2,3});
            try { NativeTransferStaging.acquire(root); throw new AssertionError("accepted overlapping JVM lease"); }
            catch (NativeTransferStaging.Busy expected) { }
            if (a.file().length()!=3) throw new AssertionError("live staging erased");
        }
        Process p = new ProcessBuilder(System.getProperty("java.home")+"/bin/java", "-cp",System.getProperty("java.class.path"), Probe.class.getName(), "child", root.toString()).redirectErrorStream(true).start();
        try {
            if (!"LOCKED".equals(p.inputReader().readLine())) throw new AssertionError("child startup");
            try { NativeTransferStaging.acquire(root); throw new AssertionError("accepted cross-process lease"); }
            catch (NativeTransferStaging.Busy expected) { }
            File part = new File(new File(root,NativeTransferStaging.DIRECTORY), NativeTransferStaging.PART);
            if (part.length()!=3) throw new AssertionError("live cross-process stage erased");
            p.destroyForcibly().waitFor();
            try (NativeTransferStaging b = NativeTransferStaging.acquire(root)) {
                if (b.file().length()!=0) throw new AssertionError("orphan retained");
                if (!"keep".equals(Files.readString(unrelated.toPath()))) throw new AssertionError("unrelated data changed");
            }
            if(part.exists()) throw new AssertionError("cleanup failed");
            if(!new File(part.getParentFile(),"staging.lock").isFile()) throw new AssertionError("lock inode removed");
        } finally { if(p.isAlive()) p.destroyForcibly().waitFor(); }
        System.out.println("PASS same JVM exclusion, cross-process lock, force-kill recovery, unrelated file preservation, stable lock file");
    }
}
