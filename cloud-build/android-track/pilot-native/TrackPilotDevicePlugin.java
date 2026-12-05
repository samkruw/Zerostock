package ch.zerogen.zerostock;

import android.os.SystemClock;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.KeyPairGenerator;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.security.Signature;
import java.security.spec.ECGenParameterSpec;

@CapacitorPlugin(name = "TrackPilotDevice")
public class TrackPilotDevicePlugin extends Plugin {
    private static final String ALIAS = "zerostock.track.pilot.device.v1";
    private static final String PILOT_PACKAGE = "ch.zerogen.zerostock.pilot";

    private String b64(byte[] bytes) {
        return Base64.encodeToString(bytes, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    private synchronized KeyStore.PrivateKeyEntry entry(boolean create) throws Exception {
        if (!PILOT_PACKAGE.equals(getContext().getPackageName())) throw new SecurityException();
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(ALIAS) && create) {
            KeyPairGenerator gen = KeyPairGenerator.getInstance(KeyProperties.KEY_ALGORITHM_EC, "AndroidKeyStore");
            gen.initialize(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_SIGN)
                .setAlgorithmParameterSpec(new ECGenParameterSpec("secp256r1"))
                .setDigests(KeyProperties.DIGEST_SHA256)
                .build());
            gen.generateKeyPair();
        }
        KeyStore.Entry key = store.getEntry(ALIAS, null);
        if (!(key instanceof KeyStore.PrivateKeyEntry)) throw new SecurityException();
        KeyStore.PrivateKeyEntry entry = (KeyStore.PrivateKeyEntry) key;
        KeyFactory kf = KeyFactory.getInstance(entry.getPrivateKey().getAlgorithm(), "AndroidKeyStore");
        KeyInfo info = kf.getKeySpec(entry.getPrivateKey(), KeyInfo.class);
        if (!info.isInsideSecureHardware()) throw new SecurityException();
        return entry;
    }

    @PluginMethod
    public void publicIdentity(PluginCall call) {
        try {
            byte[] key = entry(true).getCertificate().getPublicKey().getEncoded();
            JSObject result = new JSObject();
            result.put("deviceLabel", android.os.Build.MODEL);
            result.put("deviceId", b64(MessageDigest.getInstance("SHA-256").digest(key)));
            result.put("publicKey", b64(key));
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Dieses Gerät konnte keinen hardwaregeschützten Pilotschlüssel bereitstellen.");
        }
    }

    @PluginMethod
    public void sign(PluginCall call) {
        String payload = call.getString("payload", "");
        try {
            byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
            boolean track = payload.startsWith("[\"zerostock.track.pilot.v1\",");
            boolean approval = payload.startsWith("[\"zerostock.device-approval.v1\",");
            if (bytes.length == 0 || !(track && bytes.length <= 665600 || approval && bytes.length <= 24500)) {
                throw new SecurityException();
            }
            KeyStore.PrivateKeyEntry identity = entry(false);
            Signature signer = Signature.getInstance("SHA256withECDSA");
            signer.initSign(identity.getPrivateKey());
            signer.update(bytes);
            JSObject result = new JSObject();
            result.put("signature", b64(signer.sign()));
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Pilotsignatur nicht verfügbar.");
        }
    }

    @PluginMethod
    public void clock(PluginCall call) {
        JSObject value = new JSObject();
        value.put("elapsed", SystemClock.elapsedRealtime());
        value.put("boot", Settings.Global.getInt(getContext().getContentResolver(), Settings.Global.BOOT_COUNT, -1));
        call.resolve(value);
    }
}
