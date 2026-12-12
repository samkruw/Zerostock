package ch.zerogen.zerostock;

import java.nio.charset.StandardCharsets;

final class AdminOfflineLabProof {
    static final String PACKAGE = "ch.zerogen.zerostock.rehearsal";
    static final String PROJECT = "demo-zerostock-offline-proof";
    static final String UID = "demo-admin";
    private static final String DOMAIN = "zerostock.admin-offline-proof.v1";

    private static boolean canonical32(String value) {
        // 32 bytes encoded as 43 unpadded base64url characters.
        return value != null && value.matches("[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]");
    }

    static byte[] payload(String packageName, String project, String uid, String deviceId,
                         String actualId, String nonce, long issuedAt, long expiresAt, long now) {
        if (!PACKAGE.equals(packageName) || !PROJECT.equals(project) || !UID.equals(uid) ||
            !canonical32(actualId) || !actualId.equals(deviceId) || !canonical32(nonce) ||
            issuedAt < 0 || issuedAt > now || expiresAt <= now || expiresAt - issuedAt > 300000 ||
            expiresAt > 9007199254740991L) throw new SecurityException();
        // All strings are exact constants or constrained ASCII; match JSON.stringify on the verifier.
        return ("[\"" + DOMAIN + "\",\"" + project + "\",\"" + uid + "\",\"" +
            deviceId + "\",\"" + nonce + "\"," + issuedAt + "," + expiresAt + "]").getBytes(StandardCharsets.UTF_8);
    }
}
