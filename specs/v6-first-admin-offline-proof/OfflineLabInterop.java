package ch.zerogen.zerostock;

import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;
import java.util.Base64;

class OfflineLabInterop {
    public static void main(String[] args) throws Exception {
        var generator = KeyPairGenerator.getInstance("EC");
        generator.initialize(new ECGenParameterSpec("secp256r1"));
        var identity = generator.generateKeyPair();
        var encoder = Base64.getUrlEncoder().withoutPadding();
        byte[] key = identity.getPublic().getEncoded(), nonceBytes = new byte[32];
        new SecureRandom().nextBytes(nonceBytes);
        String id = encoder.encodeToString(MessageDigest.getInstance("SHA-256").digest(key));
        String nonce = encoder.encodeToString(nonceBytes);
        long time = 1800000000000L;
        expectRejected("ch.zerogen.zerostock.pilot", AdminOfflineLabProof.PROJECT, AdminOfflineLabProof.UID, id, id, nonce, time, time+1, time);
        expectRejected("ch.zerogen.zerostock", AdminOfflineLabProof.PROJECT, AdminOfflineLabProof.UID, id, id, nonce, time, time+1, time);
        expectRejected(AdminOfflineLabProof.PACKAGE, "zerostock-v6-produktiv", AdminOfflineLabProof.UID, id, id, nonce, time, time+1, time);
        expectRejected(AdminOfflineLabProof.PACKAGE, AdminOfflineLabProof.PROJECT, "other-admin", id, id, nonce, time, time+1, time);
        expectRejected(AdminOfflineLabProof.PACKAGE, AdminOfflineLabProof.PROJECT, AdminOfflineLabProof.UID, nonce, id, nonce, time, time+1, time);
        expectRejected(AdminOfflineLabProof.PACKAGE, AdminOfflineLabProof.PROJECT, AdminOfflineLabProof.UID, id, id, nonce, time, time+1, time+1);
        var bytes = AdminOfflineLabProof.payload(AdminOfflineLabProof.PACKAGE, AdminOfflineLabProof.PROJECT, AdminOfflineLabProof.UID, id, id, nonce, time, time+300000, time);
        var signer = Signature.getInstance("SHA256withECDSA");
        signer.initSign(identity.getPrivate());
        signer.update(bytes);
        System.out.println(String.join(" ", id, nonce, encoder.encodeToString(key), encoder.encodeToString(signer.sign())));
    }

    private static void expectRejected(String pkg, String project, String uid, String id, String actual, String nonce,
                                       long issued, long expires, long now) {
        try { AdminOfflineLabProof.payload(pkg, project, uid, id, actual, nonce, issued, expires, now); }
        catch (SecurityException expected) { return; }
        throw new AssertionError("Unexpected acceptance");
    }
}
