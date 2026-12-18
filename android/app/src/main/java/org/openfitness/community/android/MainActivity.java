package org.openfitness.community.android;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Insets;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.AtomicFile;
import android.view.HapticFeedbackConstants;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final int PHOTO = 51, IMPORT = 52, EXPORT = 53;
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private WebView web;
    private AtomicFile state;
    private File photos;
    private int picker;
    private String photoToken;
    private byte[] export;
    private String pendingCallback;
    private boolean ready;
    private boolean wasStopped;
    private boolean keepAwake;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        setVolumeControlStream(AudioManager.STREAM_MUSIC);
        state = new AtomicFile(new File(getFilesDir(), "openfitness-v1.json"));
        photos = new File(getFilesDir(), "progress");
        photos.mkdirs();
        if (saved != null) {
            picker = saved.getInt("picker", 0);
            photoToken = saved.getString("token");
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff101114);
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((view, window) -> {
                Insets edges = window.getInsets(WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
                view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
                return WindowInsets.CONSUMED;
            });
        }

        web = new WebView(this);
        web.setBackgroundColor(0xff101114);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
        web.setWebViewClient(new LocalContent(getAssets(), photos, () -> {
            ready = true;
            deliver();
        }));
        web.addJavascriptInterface(new Local(), "HomeDevice");
        web.loadUrl(LocalContent.ENTRY);
    }

    @Override protected void onSaveInstanceState(Bundle bundle) {
        super.onSaveInstanceState(bundle);
        bundle.putInt("picker", picker);
        bundle.putString("token", photoToken);
    }

    @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        web.evaluateJavascript("!!(window.onDeviceBack && window.onDeviceBack())", handled -> {
            if (!"true".equals(handled)) moveTaskToBack(true);
        });
    }

    @Override protected void onStop() {
        wasStopped = true;
        super.onStop();
    }

    @Override protected void onPause() {
        web.evaluateJavascript("if(window.setVisible) window.setVisible(false,false)", null);
        web.onPause();
        super.onPause();
    }

    @Override protected void onResume() {
        super.onResume();
        web.onResume();
        boolean resumed = wasStopped && picker == 0;
        web.evaluateJavascript("if(window.setVisible) window.setVisible(true," + resumed + ")", null);
        wasStopped = false;
    }

    @Override protected void onDestroy() {
        io.shutdown();
        if (web != null) {
            web.removeJavascriptInterface("HomeDevice");
            web.destroy();
            web = null;
        }
        super.onDestroy();
    }

    /** Only the app's offline origin is loaded. Do not add arbitrary URL navigation to this WebView. */
    private final class Local {
        @JavascriptInterface public synchronized String read() {
            try {
                return new String(state.readFully(), StandardCharsets.UTF_8);
            } catch (FileNotFoundException firstRun) {
                return "";
            } catch (Exception failed) {
                return "!error";
            }
        }

        @JavascriptInterface public synchronized boolean persist(String json) {
            FileOutputStream stream = null;
            try {
                if (new JSONObject(json).getInt("version") != 1) return false;
                byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
                stream = state.startWrite();
                stream.write(bytes);
                state.finishWrite(stream);
                return true;
            } catch (Exception failed) {
                if (stream != null) state.failWrite(stream);
                return false;
            }
        }

        @JavascriptInterface public String timer() { return PulseService.snapshot(); }

        @JavascriptInterface public void command(String action, int seconds, String label, String key) {
            runOnUiThread(() -> PulseService.command(MainActivity.this, action, seconds, label, key));
        }

        @JavascriptInterface public boolean muted() {
            return getSystemService(AudioManager.class).getStreamVolume(AudioManager.STREAM_MUSIC) == 0;
        }

        @JavascriptInterface public void awake(boolean on) {
            runOnUiThread(() -> {
                if (keepAwake == on) return;
                keepAwake = on;
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }

        @JavascriptInterface public void haptic() {
            runOnUiThread(() -> {
                if (web != null) web.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP);
            });
        }

        @JavascriptInterface public void pick(String token) {
            if (token == null || !token.matches("[0-9-]{10}_(front|side|back)")) return;
            runOnUiThread(() -> {
                if (picker != 0) return;
                photoToken = token;
                pickFile(PHOTO, new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*"));
            });
        }

        @JavascriptInterface public void discard(String file) {
            if (file != null && file.matches(LocalContent.PHOTO)) new File(photos, file).delete();
        }

        @JavascriptInterface public void importPlan() {
            runOnUiThread(() -> {
                if (picker != 0) return;
                // File providers assign several different MIME types to JSON.
                Intent request = new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*");
                request.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{
                        "application/json", "text/json", "text/plain", "application/octet-stream"});
                pickFile(IMPORT, request);
            });
        }

        @JavascriptInterface public void exportPlan(String text, String filename) {
            runOnUiThread(() -> {
                if (picker != 0) return;
                export = text == null ? null : text.getBytes(StandardCharsets.UTF_8);
                if (export == null || export.length == 0 || export.length > Documents.LIMIT) {
                    export = null;
                    result(EXPORT, "", "计划文件应为不超过 512 KiB 的 JSON 文件。");
                    return;
                }
                Intent request = new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("application/json");
                request.putExtra(Intent.EXTRA_TITLE, Documents.suggestedName(filename));
                pickFile(EXPORT, request);
            });
        }
    }

    private void pickFile(int request, Intent intent) {
        picker = request;
        try {
            startActivityForResult(intent.addCategory(Intent.CATEGORY_OPENABLE), request);
        } catch (RuntimeException unavailable) {
            result(request, "", "系统文件选择器不可用。");
        }
    }

    @Override protected void onActivityResult(int request, int code, Intent data) {
        super.onActivityResult(request, code, data);
        if (request != picker || picker == 0) return;
        Uri uri = data == null ? null : data.getData();
        if (code != RESULT_OK || uri == null) {
            result(request, "", request == PHOTO ? "" : "cancel");
            return;
        }
        byte[] payload = export;
        if (request == EXPORT && payload == null) {
            // Never write an empty file over a selected document after process death.
            result(EXPORT, "", "应用已重启，请重新导出计划。");
            return;
        }
        io.execute(() -> {
            try {
                Documents file = new Documents(this, uri);
                if (request == IMPORT) result(request, file.readPlan(), "");
                if (request == PHOTO) result(request, file.copyPhoto(photos), "");
                if (request == EXPORT) {
                    file.writePlan(payload);
                    result(request, "", "");
                }
            } catch (Documents.TooLarge tooLarge) {
                result(request, "", "计划文件超过 512 KiB。");
            } catch (Exception | OutOfMemoryError failed) {
                String error = request == IMPORT ? "无法读取文件，请选择 UTF-8 编码的 JSON 计划。"
                        : request == EXPORT ? "无法写入文件，请检查剩余空间或更换位置。"
                        : "无法导入照片，请选择其他图片。";
                result(request, "", error);
            }
        });
    }

    private static String quote(String text) {
        return JSONObject.quote(text).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
    }

    private void result(int request, String value, String error) {
        runOnUiThread(() -> {
            String arg = quote(value) + "," + quote(error);
            if (request == IMPORT) pendingCallback = "window.onPlanFile(" + arg + ")";
            if (request == EXPORT) pendingCallback = "window.onPlanExport(" + quote(error) + ")";
            if (request == PHOTO) pendingCallback = "window.onPhoto(" + quote(photoToken) + "," + arg + ")";
            picker = 0;
            photoToken = null;
            export = null;
            deliver();
        });
    }

    private void deliver() {
        if (ready && web != null && pendingCallback != null) {
            String script = pendingCallback;
            pendingCallback = null;
            web.evaluateJavascript(script, null);
        }
    }
}
