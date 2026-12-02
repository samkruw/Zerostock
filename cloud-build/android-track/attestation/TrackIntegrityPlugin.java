package ch.zerogen.zerostock;

import android.os.SystemClock;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.play.core.integrity.IntegrityManagerFactory;
import com.google.android.play.core.integrity.StandardIntegrityManager;
import com.google.android.play.core.integrity.StandardIntegrityManager.StandardIntegrityTokenProvider;

@CapacitorPlugin(name = "TrackIntegrity")
public class TrackIntegrityPlugin extends Plugin {
    private StandardIntegrityTokenProvider provider;
    private long project;

    @PluginMethod
    public void clock(PluginCall call) {
        JSObject value = new JSObject();
        value.put("elapsed", SystemClock.elapsedRealtime());
        value.put("boot", Settings.Global.getInt(getContext().getContentResolver(), Settings.Global.BOOT_COUNT, -1));
        call.resolve(value);
    }

    @PluginMethod
    public void attest(PluginCall call) {
        final String hash = call.getString("requestHash", "");
        final String projectText = call.getString("cloudProjectNumber", "");
        if (!hash.matches("[A-Za-z0-9_-]{43}") || !projectText.matches("[1-9][0-9]{0,15}")) {
            call.reject("Ungültige Konfiguration.");
            return;
        }
        final long number = Long.parseLong(projectText);
        if (provider != null && project == number) {
            request(call, provider, hash);
            return;
        }
        StandardIntegrityManager manager = IntegrityManagerFactory.createStandard(getContext());
        manager.prepareIntegrityToken(StandardIntegrityManager.PrepareIntegrityTokenRequest.builder()
            .setCloudProjectNumber(number).build())
            .addOnSuccessListener(p -> {
                provider = p;
                project = number;
                request(call, p, hash);
            }).addOnFailureListener(e -> call.reject("Android-Gerätenachweis nicht verfügbar."));
    }

    private void request(PluginCall call, StandardIntegrityTokenProvider p, String hash) {
        p.request(StandardIntegrityManager.StandardIntegrityTokenRequest.builder().setRequestHash(hash).build())
         .addOnSuccessListener(token -> {
             JSObject value = new JSObject();
             value.put("token", token.token());
             call.resolve(value);
         }).addOnFailureListener(e -> {
             provider = null;
             call.reject("Android-Gerätenachweis fehlgeschlagen.");
         });
    }
}
