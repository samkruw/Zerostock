package ch.zerogen.zerostock;

import android.app.AlertDialog;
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
import org.json.JSONObject;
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
    private boolean labDialogOpen; // Read and written only on the Android UI thread.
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

    private static long labInteger(JSONObject request, String field) throws Exception {
        Object value = request.get(field);
        if (!(value instanceof Integer) && !(value instanceof Long)) throw new SecurityException();
        return ((Number) value).longValue();
    }

    @PluginMethod
    public void prepareOfflineLabProof(PluginCall call) {
        String packageName = getContext().getPackageName();
        if (!AdminOfflineLabProof.PACKAGE.equals(packageName) || getActivity() == null) {
            call.reject("Nur in der Offline-Vorschau verfügbar.");
            return;
        }
        String raw = call.getString("request", "");
        if (raw == null || raw.length() > 512) {
            call.reject("Ungültige Testanfrage.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (labDialogOpen || getActivity().isFinishing() || getActivity().isDestroyed()) {
                call.reject("Testanfrage nicht verfügbar.");
                return;
            }
            try {
                JSONObject request = new JSONObject(raw);
                if (request.length() != 6) throw new SecurityException();
                String project = request.getString("project"), uid = request.getString("uid"),
                    deviceId = request.getString("deviceId"), nonce = request.getString("nonce");
                long issuedAt = labInteger(request, "issuedAt"), expiresAt = labInteger(request, "expiresAt");
                KeyStore.PrivateKeyEntry initial = entry(false);
                byte[] publicKey = initial.getCertificate().getPublicKey().getEncoded();
                String actualId = b64(MessageDigest.getInstance("SHA-256").digest(publicKey));
                AdminOfflineLabProof.payload(packageName, project, uid, deviceId, actualId, nonce,
                    issuedAt, expiresAt, System.currentTimeMillis());
                AlertDialog dialog = new AlertDialog.Builder(getActivity())
                    .setTitle("Test-Gerätenachweis bestätigen")
                    .setMessage("Nur für das Demokonto. Es wird kein Gerät freigegeben.\n\nGerätekennung: " + actualId)
                    .setNegativeButton("Abbrechen", (view, which) -> call.reject("Test abgebrochen."))
                    .setOnCancelListener(view -> call.reject("Test abgebrochen."))
                    .setPositiveButton("Test signieren", (view, which) -> {
                        try {
                            if (getActivity().isFinishing() || getActivity().isDestroyed()) throw new SecurityException();
                            KeyStore.PrivateKeyEntry identity = entry(false);
                            byte[] key = identity.getCertificate().getPublicKey().getEncoded();
                            byte[] bytes = AdminOfflineLabProof.payload(packageName, project, uid, deviceId,
                                b64(MessageDigest.getInstance("SHA-256").digest(key)), nonce,
                                issuedAt, expiresAt, System.currentTimeMillis());
                            Signature signer = Signature.getInstance("SHA256withECDSA");
                            signer.initSign(identity.getPrivateKey());
                            signer.update(bytes);
                            JSObject result = new JSObject();
                            result.put("publicKey", b64(key));
                            result.put("signature", b64(signer.sign()));
                            call.resolve(result);
                        } catch (Exception ignored) {
                            call.reject("Testnachweis nicht verfügbar.");
                        }
                    }).create();
                dialog.setOnDismissListener(view -> labDialogOpen = false);
                labDialogOpen = true;
                dialog.show();
            } catch (Exception ignored) {
                labDialogOpen = false;
                call.reject("Testanfrage passt nicht oder ist abgelaufen.");
            }
        });
    }

    @PluginMethod
    public void clock(PluginCall call) {
        JSObject value = new JSObject();
        value.put("elapsed", SystemClock.elapsedRealtime());
        value.put("boot", Settings.Global.getInt(getContext().getContentResolver(), Settings.Global.BOOT_COUNT, -1));
        call.resolve(value);
    }
}
