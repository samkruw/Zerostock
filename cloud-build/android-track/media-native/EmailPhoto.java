package ch.zerogen.zerostock;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import java.io.File;
import java.io.FileOutputStream;
import java.io.FileInputStream;
import java.io.IOException;

final class EmailPhoto {
    static final int MAX_BYTES = 768 * 1024;
    private static final int MAX_EDGE = 2200;

    private EmailPhoto() {}

    static long prepare(File source, File target) throws IOException {
        if (!source.isFile() || source.length() == 0) throw new IOException("Das Foto ist nicht auf diesem Gerät gespeichert.");
        if (target.exists()) throw new IOException("Der Fotoanhang ist bereits vorhanden.");
        File temporary = File.createTempFile(".mail-photo-", ".tmp", target.getParentFile());
        try {
            if (source.length() <= MAX_BYTES) {
                try (FileInputStream in = new FileInputStream(source); FileOutputStream out = new FileOutputStream(temporary)) {
                    byte[] buffer = new byte[32768];
                    for (int count; (count = in.read(buffer)) != -1;) out.write(buffer, 0, count);
                }
            } else {
                resize(source, temporary);
            }
            long bytes = temporary.length();
            if (bytes < 1 || bytes > MAX_BYTES || !temporary.renameTo(target)) {
                throw new IOException("Foto konnte nicht auf Mailgrösse verkleinert werden.");
            }
            return bytes;
        } finally {
            temporary.delete();
        }
    }

    private static void resize(File source, File target) throws IOException {
        BitmapFactory.Options info = new BitmapFactory.Options();
        info.inJustDecodeBounds = true;
        BitmapFactory.decodeFile(source.getPath(), info);
        if (info.outWidth < 1 || info.outHeight < 1) throw new IOException("Foto kann nicht gelesen werden.");
        BitmapFactory.Options decode = new BitmapFactory.Options();
        decode.inSampleSize = 1;
        while (Math.max(info.outWidth, info.outHeight) / decode.inSampleSize > MAX_EDGE * 2) decode.inSampleSize *= 2;
        Bitmap original = BitmapFactory.decodeFile(source.getPath(), decode);
        if (original == null) throw new IOException("Foto kann nicht gelesen werden.");
        try {
            int orientation = new ExifInterface(source.getPath()).getAttributeInt(ExifInterface.TAG_ORIENTATION,
                ExifInterface.ORIENTATION_NORMAL);
            Matrix transform = new Matrix();
            switch (orientation) {
                case ExifInterface.ORIENTATION_FLIP_HORIZONTAL: transform.setScale(-1, 1); break;
                case ExifInterface.ORIENTATION_ROTATE_180: transform.setRotate(180); break;
                case ExifInterface.ORIENTATION_FLIP_VERTICAL: transform.setScale(1, -1); break;
                case ExifInterface.ORIENTATION_TRANSPOSE: transform.setRotate(90); transform.postScale(-1, 1); break;
                case ExifInterface.ORIENTATION_ROTATE_90: transform.setRotate(90); break;
                case ExifInterface.ORIENTATION_TRANSVERSE: transform.setRotate(-90); transform.postScale(-1, 1); break;
                case ExifInterface.ORIENTATION_ROTATE_270: transform.setRotate(-90); break;
                default: break;
            }
            int edge = Math.max(original.getWidth(), original.getHeight());
            for (int limit : new int[] {MAX_EDGE, 1800, 1440, 1080, 800}) {
                Matrix scaled = new Matrix(transform);
                float scale = Math.min(1f, (float) limit / edge);
                scaled.postScale(scale, scale);
                Bitmap processed = Bitmap.createBitmap(original, 0, 0, original.getWidth(), original.getHeight(), scaled, true);
                try {
                    for (int quality : new int[] {86, 78, 68}) {
                        try (FileOutputStream out = new FileOutputStream(target, false)) {
                            if (!processed.compress(Bitmap.CompressFormat.JPEG, quality, out))
                                throw new IOException("Foto kann nicht gespeichert werden.");
                        }
                        if (target.length() > 0 && target.length() <= MAX_BYTES) return;
                    }
                } finally {
                    if (processed != original) processed.recycle();
                }
            }
            throw new IOException("Foto konnte nicht auf Mailgrösse verkleinert werden.");
        } finally {
            original.recycle();
        }
    }
}
