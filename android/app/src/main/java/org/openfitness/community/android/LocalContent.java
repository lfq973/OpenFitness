package org.openfitness.community.android;

import android.content.res.AssetManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Collections;
import java.util.Locale;

/** An offline origin for the shared client. No arbitrary files, URLs or navigations. */
final class LocalContent extends WebViewClient {
    private static final String ORIGIN = "https://appassets.androidplatform.net/";
    static final String ENTRY = ORIGIN + "index.html";
    static final String PHOTO = "[0-9a-f-]{36}\\.jpg";

    private final AssetManager assets;
    private final File photos;
    private final Runnable ready;

    LocalContent(AssetManager assets, File photos, Runnable ready) {
        this.assets = assets;
        this.photos = photos;
        this.ready = ready;
    }

    @Override public void onPageFinished(WebView view, String url) {
        if (ENTRY.equals(url)) ready.run();
    }

    @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
        return true;
    }

    @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        String url = request.getUrl().toString();
        if (!"GET".equals(request.getMethod()) || !url.startsWith(ORIGIN)
                || (request.isForMainFrame() && !ENTRY.equals(url))) return missing();

        String path = request.getUrl().getPath();
        if (path == null || path.contains("..") || path.contains("//")
                || !path.matches("/[a-zA-Z0-9_.\\-/]+")) return missing();
        path = path.substring(1);
        try {
            if (path.startsWith("private/")) {
                String name = path.substring("private/".length());
                if (!name.matches(PHOTO)) return missing();
                return response("image/jpeg", new FileInputStream(new File(photos, name)));
            }
            String type;
            switch (path.substring(path.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT)) {
                case "js": case "mjs": type = "application/javascript"; break;
                case "css": type = "text/css"; break;
                case "html": type = "text/html"; break;
                case "txt": type = "text/plain"; break;
                case "json": type = "application/json"; break;
                case "glb": type = "model/gltf-binary"; break;
                case "gltf": type = "model/gltf+json"; break;
                case "bin": type = "application/octet-stream"; break;
                case "jpg": case "jpeg": type = "image/jpeg"; break;
                case "png": type = "image/png"; break;
                case "svg": type = "image/svg+xml"; break;
                case "webp": type = "image/webp"; break;
                case "woff2": type = "font/woff2"; break;
                default: return missing();
            }
            return response(type, assets.open(path, AssetManager.ACCESS_STREAMING));
        } catch (IOException error) {
            return missing();
        }
    }

    private static WebResourceResponse response(String type, InputStream stream) {
        String encoding = type.startsWith("text/") || type.equals("application/json")
                || type.equals("application/javascript") ? "UTF-8" : null;
        return new WebResourceResponse(type, encoding, 200, "OK",
                Collections.singletonMap("Cache-Control", "no-store"), stream);
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }
}
