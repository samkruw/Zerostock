package ch.zerogen.zerostock;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.media.Image;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.ComponentActivity;
import androidx.camera.core.Camera;
import androidx.camera.core.CameraSelector;
import androidx.camera.core.ExperimentalGetImage;
import androidx.camera.core.ImageAnalysis;
import androidx.camera.core.ImageProxy;
import androidx.camera.core.Preview;
import androidx.camera.core.TorchState;
import androidx.camera.lifecycle.ProcessCameraProvider;
import androidx.camera.view.PreviewView;
import androidx.core.content.ContextCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;

import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

public final class TrackLiveScanActivity extends ComponentActivity {
    static final String SERIAL = "serial";
    static final String ERROR = "scan_error";
    private final StablePlate plate = new StablePlate();
    private PreviewView view;
    private Button torch;
    private TextView info;
    private TextRecognizer reader;
    private Camera camera;
    private ImageAnalysis analysis;
    private ProcessCameraProvider provider;
    private Preview preview;
    private boolean processing, active, destroyed;
    private int epoch;
    private long nextAt;

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            fail("Kamerazugriff fehlt.");
            return;
        }

        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setBackgroundColor(Color.rgb(19,56,50));
        ViewCompat.setOnApplyWindowInsetsListener(content, (v, window) -> {
            Insets insets = window.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            v.setPadding(insets.left+dp(12), insets.top+dp(8), insets.right+dp(12), insets.bottom+dp(12));
            return window;
        });
        TextView title = text("Seriennummer live scannen",22);
        ViewCompat.setAccessibilityHeading(title,true);
        content.addView(title);
        info = text("Kamera wird geöffnet …", 16);
        content.addView(info);

        view = new PreviewView(this);
        view.setImplementationMode(PreviewView.ImplementationMode.COMPATIBLE);
        view.setScaleType(PreviewView.ScaleType.FIT_CENTER);
        content.addView(view,new LinearLayout.LayoutParams(-1,0,1));

        LinearLayout bar = new LinearLayout(this);
        bar.setGravity(Gravity.CENTER);
        torch = new Button(this);
        torch.setText("Licht einschalten"); torch.setMinHeight(dp(48)); torch.setEnabled(false);
        torch.setOnClickListener(v -> {
            if (camera == null || !camera.getCameraInfo().hasFlashUnit()) return;
            try {
                boolean on = Integer.valueOf(TorchState.ON).equals(camera.getCameraInfo().getTorchState().getValue());
                ListenableFuture<Void> request = camera.getCameraControl().enableTorch(!on);
                request.addListener(() -> {
                    try { request.get(); }
                    catch (Exception e) { if (active && !isFinishing()) info.setText("Licht konnte nicht umgeschaltet werden."); }
                }, ContextCompat.getMainExecutor(this));
            } catch (RuntimeException e) { info.setText("Licht konnte nicht umgeschaltet werden."); }
        });
        Button cancel = new Button(this);
        cancel.setText("Abbrechen"); cancel.setMinHeight(dp(48));
        cancel.setOnClickListener(v -> finish());
        bar.addView(torch,new LinearLayout.LayoutParams(0,-2,1));
        bar.addView(cancel,new LinearLayout.LayoutParams(0,-2,1));
        content.addView(bar);
        setContentView(content);
        ViewCompat.requestApplyInsets(content);

        try {
            reader = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
            ListenableFuture<ProcessCameraProvider> future = ProcessCameraProvider.getInstance(this);
            future.addListener(() -> {
                if (isFinishing() || isDestroyed()) return;
                try {
                    provider = future.get();
                    preview = new Preview.Builder().build();
                    preview.setSurfaceProvider(view.getSurfaceProvider());
                    analysis = new ImageAnalysis.Builder().setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST).build();
                    analysis.setAnalyzer(ContextCompat.getMainExecutor(this), this::frame);
                    camera = provider.bindToLifecycle(this,CameraSelector.DEFAULT_BACK_CAMERA,preview,analysis);
                    if (camera.getCameraInfo().hasFlashUnit()) {
                        camera.getCameraInfo().getTorchState().observe(this, state ->
                            torch.setText(Integer.valueOf(TorchState.ON).equals(state) ? "Licht ausschalten" : "Licht einschalten"));
                        torch.setEnabled(true);
                    } else {
                        torch.setText("Kein Kameralicht");
                    }
                    info.setText("Halte nur das Etikett ruhig ins Bild.");
                    view.getPreviewStreamState().observe(this, state -> {
                        if (state == PreviewView.StreamState.STREAMING) info.setText("Halte nur das Etikett ruhig ins Bild.");
                    });
                    camera.getCameraInfo().getCameraState().observe(this, state -> {
                        if (state.getError() != null && active && !isFinishing()) {
                            info.setText("Kamera gerade nicht verfügbar. Abbrechen und erneut öffnen.");
                        }
                    });
                } catch (Exception e) {
                    fail("Live-Kamera nicht verfügbar. Nutze die Fotoerkennung oder gib die Nummer ein.");
                }
            }, ContextCompat.getMainExecutor(this));
        } catch (RuntimeException e) {
            fail("Live-Scan konnte nicht gestartet werden.");
        }
    }

    private TextView text(String value,int size) {
        TextView label = new TextView(this);
        label.setText(value); label.setTextSize(size); label.setTextColor(Color.WHITE);
        label.setPadding(dp(4),dp(6),dp(4),dp(6));
        return label;
    }

    private int dp(int pixels) { return Math.round(getResources().getDisplayMetrics().density*pixels); }

    @ExperimentalGetImage
    private void frame(ImageProxy frame) {
        long now = SystemClock.elapsedRealtime();
        if (!active || processing || isFinishing() || now < nextAt || reader == null) { frame.close(); return; }
        Image image = frame.getImage();
        if (image == null) { frame.close(); return; }
        nextAt=now+300;
        final int frameEpoch=epoch;
        processing=true;
        try {
            reader.process(InputImage.fromMediaImage(image,frame.getImageInfo().getRotationDegrees()))
                .addOnCompleteListener(ContextCompat.getMainExecutor(this), task -> {
                    frame.close();
                    processing=false;
                    if (destroyed) { closeReader(); return; }
                    if (frameEpoch != epoch || !active || isFinishing()) return;
                    if (!task.isSuccessful() || task.getResult() == null) { plate.reset(); return; }
                    String candidate=plate.scan(task.getResult().getText(),now);
                    if (!candidate.isEmpty()) {
                        setResult(RESULT_OK,new Intent().putExtra(SERIAL,candidate));
                        finish();
                    }
                });
        } catch (RuntimeException e) {
            frame.close();processing=false;plate.reset();
        }
    }

    private void fail(String message) {
        setResult(RESULT_FIRST_USER,new Intent().putExtra(ERROR,message));
        finish();
    }

    private void closeReader() {
        if (reader != null) { reader.close(); reader=null; }
    }

    @Override protected void onResume() { super.onResume(); active=true; }

    @Override protected void onPause() {
        active=false;epoch++;plate.reset();
        if (camera != null) camera.getCameraControl().enableTorch(false);
        super.onPause();
    }

    @Override protected void onDestroy() {
        destroyed=true;
        if (analysis != null) analysis.clearAnalyzer();
        if (provider != null && preview != null && analysis != null) provider.unbind(preview,analysis);
        if (!processing) closeReader();
        super.onDestroy();
    }
}
