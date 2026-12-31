package tw.jiaen.coffee;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.os.Message;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.List;

public final class MainActivity extends Activity {
    private static final String HOST = "jiaen-coffee-sandbox.jin358.workers.dev";
    private static final String HOME = "https://" + HOST + "/?launch=home&android=1.0.108";
    private static final int PICK_FILES = 1;
    private static final int WEB_PERMISSIONS = 2;
    private static final int LOCATION = 3;

    private WebView web;
    private int topInset;
    private ValueCallback<Uri[]> files;
    private PermissionRequest mediaRequest;
    private GeolocationPermissions.Callback locationCallback;
    private String locationOrigin;

    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        Window window = getWindow();
        window.setDecorFitsSystemWindows(false);
        WindowManager.LayoutParams attributes = window.getAttributes();
        attributes.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        window.setAttributes(attributes);
        window.setStatusBarColor(Color.TRANSPARENT);
        window.setStatusBarContrastEnforced(false);

        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(Color.rgb(21, 36, 29));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(21, 36, 29));
        frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
        frame.setOnApplyWindowInsetsListener((view, insets) -> {
            Insets system = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
            Insets keyboard = insets.getInsets(WindowInsets.Type.ime());
            topInset = system.top;
            view.setPadding(system.left, 0, system.right, Math.max(system.bottom, keyboard.bottom));
            publishInsets();
            return WindowInsets.CONSUMED;
        });
        setContentView(frame);
        WindowInsetsController controller = window.getInsetsController();
        if (controller != null) {
            controller.setSystemBarsAppearance(0, WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS);
        }
        frame.requestApplyInsets();

        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.getSettings().setAllowFileAccess(false);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setSupportMultipleWindows(true);
        web.getSettings().setUserAgentString(web.getSettings().getUserAgentString() + " JiaenAndroidPreview/1.0");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame() || trusted(request.getUrl())) return false;
                openExternal(request.getUrl());
                return true;
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                publishInsets();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                publishInsets();
            }
        });
        web.setWebChromeClient(new SiteChrome());
        if (state == null || web.restoreState(state) == null) web.loadUrl(HOME);
    }

    private static boolean trusted(Uri url) {
        return url != null && "https".equals(url.getScheme()) && HOST.equalsIgnoreCase(url.getHost())
                && (url.getPort() == -1 || url.getPort() == 443);
    }

    private void publishInsets() {
        if (web == null || web.getUrl() == null || !trusted(Uri.parse(web.getUrl()))) return;
        int cssPixels = (int) Math.ceil(topInset / getResources().getDisplayMetrics().density);
        web.evaluateJavascript("if (document.documentElement) document.documentElement.style.setProperty("
                + "'--jiaen-native-top','" + cssPixels + "px');", null);
    }

    private void openExternal(Uri uri) {
        String scheme = uri.getScheme();
        if (!"https".equals(scheme) && !"http".equals(scheme)
                && !"tel".equals(scheme) && !"mailto".equals(scheme)) return;
        try {
            startActivity(new Intent("tel".equals(scheme) ? Intent.ACTION_DIAL : Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
            Toast.makeText(this, "此裝置沒有可開啟連結的應用程式", Toast.LENGTH_SHORT).show();
        }
    }

    private boolean hasPermission(String permission) {
        return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private static String permissionFor(String resource) {
        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)) return Manifest.permission.CAMERA;
        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) return Manifest.permission.RECORD_AUDIO;
        return null;
    }

    private void finishMediaRequest() {
        if (mediaRequest == null) return;
        PermissionRequest request = mediaRequest;
        mediaRequest = null;
        List<String> granted = new ArrayList<>();
        for (String resource : request.getResources()) {
            String permission = permissionFor(resource);
            if (permission != null && hasPermission(permission)) granted.add(resource);
        }
        if (granted.isEmpty()) request.deny();
        else request.grant(granted.toArray(new String[0]));
    }

    private final class SiteChrome extends WebChromeClient {
        @Override
        public boolean onCreateWindow(WebView view, boolean isDialog, boolean userGesture, Message resultMsg) {
            if (!userGesture) return false;
            WebView popup = new WebView(MainActivity.this);
            popup.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView source, WebResourceRequest request) {
                    if (!request.isForMainFrame()) return false;
                    openExternal(request.getUrl());
                    source.post(source::destroy);
                    return true;
                }
            });
            ((WebView.WebViewTransport) resultMsg.obj).setWebView(popup);
            resultMsg.sendToTarget();
            return true;
        }

        @Override
        public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams chooser) {
            if (files != null) files.onReceiveValue(null);
            files = callback;
            try {
                startActivityForResult(chooser.createIntent(), PICK_FILES);
            } catch (ActivityNotFoundException ignored) {
                files = null;
                callback.onReceiveValue(null);
            }
            return true;
        }

        @Override
        public void onPermissionRequest(PermissionRequest request) {
            if (!trusted(request.getOrigin()) || mediaRequest != null || locationCallback != null) {
                request.deny();
                return;
            }
            mediaRequest = request;
            List<String> missing = new ArrayList<>();
            for (String resource : request.getResources()) {
                String permission = permissionFor(resource);
                if (permission != null && !hasPermission(permission) && !missing.contains(permission)) {
                    missing.add(permission);
                }
            }
            if (missing.isEmpty()) finishMediaRequest();
            else requestPermissions(missing.toArray(new String[0]), WEB_PERMISSIONS);
        }

        @Override
        public void onPermissionRequestCanceled(PermissionRequest request) {
            if (mediaRequest == request) mediaRequest = null;
        }

        @Override
        public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
            if (!trusted(Uri.parse(origin)) || locationCallback != null || mediaRequest != null) {
                callback.invoke(origin, false, false);
            } else if (hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION)) {
                callback.invoke(origin, true, false);
            } else {
                locationCallback = callback;
                locationOrigin = origin;
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,
                        Manifest.permission.ACCESS_COARSE_LOCATION}, LOCATION);
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_FILES || files == null) return;
        ValueCallback<Uri[]> callback = files;
        files = null;
        callback.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data));
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode == WEB_PERMISSIONS) finishMediaRequest();
        if (requestCode == LOCATION && locationCallback != null) {
            GeolocationPermissions.Callback callback = locationCallback;
            locationCallback = null;
            callback.invoke(locationOrigin, hasPermission(Manifest.permission.ACCESS_COARSE_LOCATION), false);
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        web.saveState(state);
        super.onSaveInstanceState(state);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        if (files != null) files.onReceiveValue(null);
        ((FrameLayout) web.getParent()).removeView(web);
        web.destroy();
        web = null;
        super.onDestroy();
    }
}
