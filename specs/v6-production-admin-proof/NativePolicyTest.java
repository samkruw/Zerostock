package ch.zerogen.zerostock;

import java.nio.charset.StandardCharsets;

class NativePolicyTest {
    static final String ID = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
    static final String CERT = ProductionAdminProofPolicy.CERT;

    public static void main(String[] args) {
        var valid = proof("ch.zerogen.zerostock", new String[]{CERT}, "zerostock-v6-produktiv", "synthetic-owner", 90L);
        reject(() -> proof("ch.zerogen.zerostock.rehearsal.adminlab", new String[]{CERT}, "zerostock-v6-produktiv", "synthetic-owner", 90L));
        reject(() -> proof("ch.zerogen.zerostock", new String[]{"not-the-signer"}, "zerostock-v6-produktiv", "synthetic-owner", 90L));
        reject(() -> proof("ch.zerogen.zerostock", new String[]{CERT,CERT}, "zerostock-v6-produktiv", "synthetic-owner", 90L));
        reject(() -> proof("ch.zerogen.zerostock", new String[]{CERT}, "demo-zerostock-offline-proof", "synthetic-owner", 90L));
        reject(() -> proof("ch.zerogen.zerostock", new String[]{CERT}, "zerostock-v6-produktiv", "wrong-user", 90L));
        reject(() -> proof("ch.zerogen.zerostock", new String[]{CERT}, "zerostock-v6-produktiv", "synthetic-owner", 300090L));
        System.out.println(new String(valid, StandardCharsets.UTF_8));
    }

    static byte[] proof(String app, String[] certs, String project, String observedUid, long now) {
        return ProductionAdminProofPolicy.payload(app, certs, project, "synthetic-owner", observedUid, ID, ID, ID, 90L, 300090L, now);
    }

    static void reject(Runnable r) {
        try { r.run(); }
        catch (SecurityException expected) { return; }
        throw new AssertionError("Incorrectly accepted");
    }
}
