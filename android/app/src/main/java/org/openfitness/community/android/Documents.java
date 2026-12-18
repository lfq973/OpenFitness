package org.openfitness.community.android;

import android.content.ContentResolver;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

/** Storage Access Framework I/O. The web client validates plan structure before applying it. */
final class Documents {
    static final int LIMIT = 512 * 1024;
    static final class TooLarge extends IOException {}

    private final ContentResolver resolver;
    private final Uri uri;

    Documents(Context context, Uri uri) throws IOException {
        if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) throw new IOException();
        this.resolver = context.getContentResolver();
        this.uri = uri;
    }

    static String suggestedName(String name) {
        if (name == null || !name.matches("[\\p{L}\\p{N}_ -]{1,90}\\.json"))
            return "OpenFitness.json";
        return name;
    }

    private InputStream open() throws IOException {
        InputStream stream = resolver.openInputStream(uri);
        if (stream == null) throw new IOException();
        return stream;
    }

    String readPlan() throws IOException {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        try (InputStream input = open()) {
            byte[] buffer = new byte[8192];
            int n;
            while ((n = input.read(buffer)) != -1) {
                if (bytes.size() + n > LIMIT) throw new TooLarge();
                bytes.write(buffer, 0, n);
            }
        }
        // Reject malformed UTF-8 instead of replacing broken characters in a user's plan.
        String text = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes.toByteArray())).toString();
        return text.startsWith("\ufeff") ? text.substring(1) : text;
    }

    void writePlan(byte[] plan) throws IOException {
        if (plan == null || plan.length == 0 || plan.length > LIMIT) throw new IOException();
        try (OutputStream out = resolver.openOutputStream(uri, "wt")) {
            if (out == null) throw new IOException();
            out.write(plan);
        }
    }

    /** Decode at a bounded resolution. Only newly encoded pixels are stored, without EXIF metadata. */
    String copyPhoto(File photos) throws IOException {
        BitmapFactory.Options options = new BitmapFactory.Options();
        options.inJustDecodeBounds = true;
        try (InputStream input = open()) {
            BitmapFactory.decodeStream(input, null, options);
        }
        if (options.outWidth <= 0 || options.outHeight <= 0) throw new IOException();
        int longest = Math.max(options.outWidth, options.outHeight);
        options.inJustDecodeBounds = false;
        options.inSampleSize = 1;
        while (longest / options.inSampleSize > 2560) options.inSampleSize *= 2;
        int rotation = 1;
        try (InputStream input = open()) {
            rotation = new ExifInterface(input).getAttributeInt(ExifInterface.TAG_ORIENTATION, 1);
        } catch (IOException unsupportedMetadata) { /* Optional hint. */ }
        Bitmap source;
        try (InputStream input = open()) {
            source = BitmapFactory.decodeStream(input, null, options);
        }
        if (source == null) throw new IOException();
        Bitmap image = null;
        try {
            Matrix matrix = new Matrix();
            float scale = Math.min(1f, 1800f / Math.max(source.getWidth(), source.getHeight()));
            matrix.setScale(scale, scale);
            if (rotation == 3 || rotation == 4) matrix.postRotate(180);
            if (rotation == 5 || rotation == 6) matrix.postRotate(90);
            if (rotation == 7 || rotation == 8) matrix.postRotate(-90);
            if (rotation == 2 || rotation == 4 || rotation == 5 || rotation == 7) matrix.postScale(-1, 1);
            image = Bitmap.createBitmap(source, 0, 0, source.getWidth(), source.getHeight(), matrix, true);
            File target = new File(photos, UUID.randomUUID() + ".jpg");
            try (FileOutputStream stream = new FileOutputStream(target)) {
                if (!image.compress(Bitmap.CompressFormat.JPEG, 88, stream)) throw new IOException();
            } catch (IOException failure) {
                target.delete();
                throw failure;
            }
            return target.getName();
        } finally {
            if (image != null && image != source) image.recycle();
            source.recycle();
        }
    }
}
