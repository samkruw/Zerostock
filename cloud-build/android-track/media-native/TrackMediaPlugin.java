package ch.zerogen.zerostock;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.provider.MediaStore;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;
import java.io.File;
import java.util.UUID;

@CapacitorPlugin(name = "TrackMedia", permissions = @Permission(alias = "camera", strings = {Manifest.permission.CAMERA}))
public class TrackMediaPlugin extends Plugin {
    private File pending;
    private Uri granted;

    @PluginMethod
    public void capture(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            requestPermissionForAlias("camera", call, "cameraGranted");
            return;
        }
        launchCamera(call);
    }

    @PermissionCallback
    private void cameraGranted(PluginCall call) {
        if (getPermissionState("camera") != PermissionState.GRANTED) {
            call.reject("Kamerazugriff fehlt.");
            return;
        }
        launchCamera(call);
    }

    private void launchCamera(PluginCall call) {
        if (pending != null) {
            call.reject("Fotoaufnahme läuft bereits.");
            return;
        }
        try {
            pending = new File(getContext().getCacheDir(), "ct-" + UUID.randomUUID() + ".jpg");
            if (!pending.createNewFile()) throw new java.io.IOException();
            granted = FileProvider.getUriForFile(getContext(), getContext().getPackageName()+".fileprovider", pending);
            Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            camera.putExtra(MediaStore.EXTRA_OUTPUT, granted);
            camera.setClipData(ClipData.newRawUri("Container Track", granted));
            camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            startActivityForResult(call, camera, "cameraFinished");
        } catch (Exception e) {
            if (pending != null) pending.delete();
            pending = null; granted = null;
            call.reject("Kamera konnte nicht geöffnet werden.", e);
        }
    }

    @ActivityCallback
    private void cameraFinished(PluginCall call, ActivityResult result) {
        File image = pending;
        pending = null;
        if (granted != null) getContext().revokeUriPermission(granted, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        granted = null;
        if (call == null || image == null || result.getResultCode() != Activity.RESULT_OK || image.length() == 0) {
            if (image != null) image.delete();
            if (call != null) call.reject("Aufnahme abgebrochen.");
            return;
        }
        if (Boolean.TRUE.equals(call.getBoolean("ocr", false))) {
            try {
                InputImage input = InputImage.fromFilePath(getContext(), Uri.fromFile(image));
                TextRecognizer reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
                reader.process(input).addOnSuccessListener(text -> {
                    JSObject value = new JSObject();
                    value.put("text", text.getText());
                    call.resolve(value);
                }).addOnFailureListener(e -> call.reject("Schilderkennung fehlgeschlagen.", e))
                  .addOnCompleteListener(task -> {reader.close(); image.delete();});
            } catch (Exception e) { image.delete(); call.reject("Foto nicht lesbar.", e); }
        } else {
            JSObject value = new JSObject();
            value.put("name", image.getName());
            value.put("uri", Uri.fromFile(image).toString());
            call.resolve(value);
        }
    }

    @PluginMethod
    public void releaseCapture(PluginCall call) {
        String name = call.getString("name", "");
        if (name.matches("ct-[a-f0-9-]{36}\\.jpg")) new File(getContext().getCacheDir(), name).delete();
        call.resolve();
    }
}
