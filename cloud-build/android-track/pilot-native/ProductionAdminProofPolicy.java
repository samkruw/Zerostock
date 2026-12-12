package ch.zerogen.zerostock;

import java.nio.charset.StandardCharsets;
import java.util.regex.Pattern;

/*
 * Native policy for the future gated bridge. Not registered in an APK.
 * The caller must get the installed signer's digest from PackageManager, not the WebView.
 * This pin is a local guard, not something the operator can trust as remote attestation.
 */
final class ProductionAdminProofPolicy {
    static final String PACKAGE = "ch.zerogen.zerostock";
    static final String PROJECT = "zerostock-v6-produktiv";
    static final String CERT = "ea278794174af099e57faae01bc8c209a0fbc4fd95dfb3b702d8fa75a9436f8a";
    static final String DOMAIN = "zerostock.admin-owner-proof.v1";
    static final String KEY_ALIAS = "zerostock.track.production.device.v1";
    private static final Pattern UID = Pattern.compile("[A-Za-z0-9_-]{1,128}");
    private static final Pattern ID32 = Pattern.compile("[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]");

    private static boolean valid(Pattern pattern, String value) {
        return value != null && pattern.matcher(value).matches();
    }

    static byte[] payload(String installedPackage, String[] installedSignerDigests,
                          String project, String uid, String signedInUid,
                          String deviceId, String observedId, String nonce,
                          long issuedAt, long expiresAt, long now) {
        if (!PACKAGE.equals(installedPackage) || installedSignerDigests == null ||
            installedSignerDigests.length != 1 || !CERT.equals(installedSignerDigests[0]) ||
            !PROJECT.equals(project) || !valid(UID, uid) || !uid.equals(signedInUid) ||
            !valid(ID32, deviceId) || !deviceId.equals(observedId) || !valid(ID32, nonce) ||
            issuedAt < 0 || issuedAt > now || expiresAt <= now || expiresAt - issuedAt > 300000L ||
            expiresAt > 9007199254740991L) throw new SecurityException();
        return ("[\"" + DOMAIN + "\",\"" + project + "\",\"" + PACKAGE + "\",\"" + uid +
                "\",\"" + deviceId + "\",\"" + nonce + "\"," + issuedAt + "," + expiresAt + "]")
                .getBytes(StandardCharsets.UTF_8);
    }
}
