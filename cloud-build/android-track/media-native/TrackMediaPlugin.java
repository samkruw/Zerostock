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
import java.util.ArrayList;
import com.getcapacitor.JSArray;

@CapacitorPlugin(name = "TrackMedia", permissions = @Permission(alias = "camera", strings = {Manifest.permission.CAMERA}))
public class TrackMediaPlugin extends Plugin {
    private File pending;
    private Uri granted;
    private boolean sharing;
    private boolean shareStopped;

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
    public void prepareEmailPhoto(PluginCall call) {
        try {
            String source = call.getString("source", "");
            String path = call.getString("path", "");
            if (!source.matches("container-track/[A-Za-z0-9%_!~*'()-]{1,768}/photos/[a-f0-9]{64}\\.jpg") ||
                !path.matches("container-track-share/[a-f0-9-]{36}/[^/\\\\]+\\.jpg")) {
                throw new java.io.IOException("Ungültiger Fotoanhang.");
            }
            File originals = getContext().getFilesDir().getCanonicalFile();
            File input = new File(originals, source).getCanonicalFile();
            if (!input.equals(new File(originals, source))) throw new java.io.IOException("Ungültiger Fotopfad.");
            File cache = getContext().getCacheDir().getCanonicalFile();
            File target = new File(cache, path).getCanonicalFile();
            if (!target.equals(new File(cache, path))) throw new java.io.IOException("Ungültiger Dateipfad.");
            File folder = target.getParentFile();
            if (!folder.isDirectory() && !folder.mkdirs()) throw new java.io.IOException("Fotoanhang kann nicht vorbereitet werden.");
            JSObject result = new JSObject();
            result.put("bytes", EmailPhoto.prepare(input, target));
            call.resolve(result);
        } catch (Exception | OutOfMemoryError e) {
            call.reject(e instanceof java.io.IOException ? e.getMessage() : "Fotoanhang konnte nicht vorbereitet werden.");
        }
    }

    @PluginMethod
    public void shareAttachments(PluginCall call) {
        if (sharing) {
            call.reject("Das Teilen-Menü ist bereits geöffnet.");
            return;
        }
        try {
            JSArray files = call.getArray("files");
            if (files == null || files.length() == 0) {
                call.reject("Keine Dateien zum Teilen vorhanden.");
                return;
            }
            File cache = getContext().getCacheDir();
            File shareRoot = new File(cache, "container-track-share").getCanonicalFile();
            ArrayList<Uri> uris = new ArrayList<>();
            String mime = null;
            for (int i = 0; i < files.length(); i++) {
                String path = files.getString(i);
                if (!path.matches("container-track-share/[a-f0-9-]{36}/[^/\\\\]+\\.(jpg|xlsx|zip)")) {
                    throw new java.io.IOException("Ungültiger Anhang.");
                }
                File file = new File(cache, path).getCanonicalFile();
                if (!file.getParentFile().getParentFile().equals(shareRoot) || !file.isFile() || file.length() == 0) {
                    throw new java.io.IOException("Ein Anhang ist nicht auf diesem Gerät verfügbar.");
                }
                String fileMime = file.getName().endsWith(".jpg") ? "image/jpeg" :
                    file.getName().endsWith(".xlsx") ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/zip";
                mime = mime == null || mime.equals(fileMime) ? fileMime : "*/*";
                uris.add(FileProvider.getUriForFile(getContext(), getContext().getPackageName()+".fileprovider", file));
            }

            boolean multiple = uris.size() > 1;
            Intent share = new Intent(multiple ? Intent.ACTION_SEND_MULTIPLE : Intent.ACTION_SEND);
            share.setType(mime);
            share.putExtra(Intent.EXTRA_SUBJECT, call.getString("title", ""));
            share.putExtra(Intent.EXTRA_TEXT, call.getString("text", ""));
            if (multiple) share.putParcelableArrayListExtra(Intent.EXTRA_STREAM, uris);
            else share.putExtra(Intent.EXTRA_STREAM, uris.get(0));

            ClipData clips = new ClipData("Container Track", new String[]{mime}, new ClipData.Item(uris.get(0)));
            for (int i = 1; i < uris.size(); i++) clips.addItem(new ClipData.Item(uris.get(i)));
            share.setClipData(clips);
            share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(share, call.getString("dialogTitle", "Dateien teilen"));
            sharing = true;
            shareStopped = false;
            startActivityForResult(call, chooser, "shareFinished");
        } catch (Exception e) {
            sharing = false;
            call.reject("Anhänge konnten nicht an Android übergeben werden.", e);
        }
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        if (sharing) shareStopped = true;
    }

    @ActivityCallback
    private void shareFinished(PluginCall call, ActivityResult result) {
        sharing = false;
        if (call == null) return;
        if (result.getResultCode() == Activity.RESULT_CANCELED && !shareStopped) {
            call.reject("Teilen abgebrochen.");
            return;
        }
        // The chooser returned; only the recipient app can confirm sending.
        call.resolve();
    }

    @PluginMethod
    public void releaseCapture(PluginCall call) {
        String name = call.getString("name", "");
        if (name.matches("ct-[a-f0-9-]{36}\\.jpg")) new File(getContext().getCacheDir(), name).delete();
        call.resolve();
    }
}
