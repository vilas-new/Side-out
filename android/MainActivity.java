package app.sideout.volleyball;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";

    private WebView scorer;
    private ValueCallback<Uri[]> photoPicker;
    private String pendingExport;

    public final class DeviceActions {
        @JavascriptInterface public void share(String text) {
            if (text == null || text.length() > 60000) return;
            runOnUiThread(() -> {
                Intent message = new Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, text);
                startActivity(Intent.createChooser(message, "Share from Sideout"));
            });
        }

        @JavascriptInterface public void saveResults(String json) {
            if (json == null || json.length() > 12000000) return;
            runOnUiThread(() -> {
                pendingExport = json;
                Intent save = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("application/json")
                    .putExtra(Intent.EXTRA_TITLE, "sideout-results.json");
                try { startActivityForResult(save, 17); }
                catch (ActivityNotFoundException ex) {
                    pendingExport = null;
                    Toast.makeText(MainActivity.this, "File picker unavailable", Toast.LENGTH_SHORT).show();
                }
            });
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == 18) {
            ValueCallback<Uri[]> callback = photoPicker;
            photoPicker = null;
            Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
            if (callback != null) callback.onReceiveValue(uri != null && "content".equals(uri.getScheme()) ? new Uri[]{uri} : null);
            return;
        }
        if (request != 17) return;
        String content = pendingExport;
        pendingExport = null;
        if (result != RESULT_OK || data == null || data.getData() == null || content == null) return;
        try (OutputStream file = getContentResolver().openOutputStream(data.getData(), "wt")) {
            if (file == null) throw new IOException("File unavailable");
            file.write(content.getBytes(StandardCharsets.UTF_8));
            Toast.makeText(this, "Results exported", Toast.LENGTH_SHORT).show();
        } catch (IOException ex) {
            Toast.makeText(this, "Could not save results", Toast.LENGTH_SHORT).show();
        }
    }

    @Override public void onBackPressed() {
        scorer.evaluateJavascript("typeof sideoutBack==='function' && sideoutBack()", value -> {
            if (!"true".equals(value)) MainActivity.super.onBackPressed();
        });
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WebView web = new WebView(this);
        scorer = web;
        web.addJavascriptInterface(new DeviceActions(), "SideoutDevice");
        FrameLayout frame = new FrameLayout(this);
        frame.setOnApplyWindowInsetsListener((v, insets) -> {
            v.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                         insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets.consumeSystemWindowInsets();
        });
        frame.addView(web);
        setContentView(frame);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (photoPicker != null) photoPicker.onReceiveValue(null);
                photoPicker = callback;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*"), 18);
                } catch (ActivityNotFoundException ex) {
                    photoPicker = null;
                    callback.onReceiveValue(null);
                }
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String path = uri.getPath();
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost()) && path != null
                    && path.matches("/(index\\.html|(app|umpires|players|drafts|media|rules|court|profiles|tournament|live|room|device|social|account|teams)\\.js|style\\.css|icon-(192|512)\\.png|manifest\\.webmanifest)")) {
                    String mime = path.endsWith(".js") ? "application/javascript" : path.endsWith(".css") ? "text/css"
                        : path.endsWith(".png") ? "image/png" : path.endsWith(".html") ? "text/html" : "application/manifest+json";
                    try {
                        return new WebResourceResponse(mime, path.endsWith(".png") ? null : "utf-8", getAssets().open(path.substring(1)));
                    } catch (IOException ignored) { }
                }
                String host = uri.getHost();
                if (!request.isForMainFrame() && "http".equals(uri.getScheme()) && "192.168.1.77".equals(host)
                    && uri.getPort()==8791 && path!=null && (path.startsWith("/api/") || path.startsWith("/rooms"))) return null;
                if (!request.isForMainFrame() && "https".equals(uri.getScheme()) && uri.getPort() == -1
                    && host != null && host.endsWith(".workers.dev") && path != null
                    && (path.startsWith("/api/") || path.startsWith("/rooms"))) return null;
                return new WebResourceResponse("text/plain","utf-8",404,"Missing",null,null);
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if (request.isForMainFrame() && "https".equals(uri.getScheme()) && host != null
                    && (host.equals("wa.me") || host.equals("youtu.be") || host.equals("youtube.com") || host.equals("www.youtube.com") || host.equals("m.youtube.com"))) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (ActivityNotFoundException ex) { Toast.makeText(MainActivity.this,"Install a browser to open this link.",Toast.LENGTH_SHORT).show(); }
                }
                return true;
            }
        });
        web.loadUrl("https://" + HOST + "/index.html");
    }
}
