package com.danilah.waterywatersort;

import android.app.AlertDialog;
import android.content.pm.PackageInfo;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebView;
import com.getcapacitor.WebViewListener;
import io.appmetrica.analytics.AppMetrica;
import java.util.Map;

/** Monitor the app's WebView, never an ad WebView. Runs even when modules fail to parse. */
final class WaterStartup extends WebViewListener {
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final MainActivity activity;
    private final String version;
    private LaunchTrace trace;
    private boolean documentStarted, destroyed;
    private AlertDialog retry;
    private static long now() { return SystemClock.elapsedRealtime(); }

    WaterStartup(MainActivity activity) {
        this.activity = activity;
        version = provider();
        trace = new LaunchTrace(now(), this::send);
    }
    private static String provider() {
        if (Build.VERSION.SDK_INT >= 26) {
            try {
                PackageInfo pkg = WebView.getCurrentWebViewPackage();
                if (pkg != null && pkg.versionName != null && pkg.versionName.matches("[0-9.]{1,40}"))
                    return pkg.versionName;
            } catch (RuntimeException | LinkageError ignored) { /* Missing or disabled provider */ }
        }
        return "unknown";
    }
    private void send(String name, Map<String,Object> fields) {
        if ("boot_start".equals(name)) WaterAnalyticsPlugin.bootId = (String) fields.get("boot_id");
        fields.put("android_api", Build.VERSION.SDK_INT);
        fields.put("webview_version", version);
        fields.put("webview_major", version.split("[.]")[0]);
        fields.put("version_code", BuildConfig.VERSION_CODE);
        if (BuildConfig.DEBUG) android.util.Log.i("WaterStartup",name + " " + fields);
        if (WaterApplication.analyticsReady) AppMetrica.reportEvent(name,fields);
    }
    void mark(String stage, String reason) {
        if (destroyed) return;
        trace.mark(stage,reason,now());
        if (trace.isReady()) {
            ui.removeCallbacksAndMessages(null);
            hideFallback();
        }
    }
    String id() { return trace.id; }
    void fail(String code) { if (!destroyed) trace.fail(code,now()); }

    void resume() {
        if (destroyed || trace.active()) return;
        trace.resume(now());
        if (!trace.isReady()) schedule();
    }
    void pause() {
        ui.removeCallbacksAndMessages(null);
        trace.pause(now());
    }
    void destroy() {
        destroyed = true;
        ui.removeCallbacksAndMessages(null);
        hideFallback();
    }
    @Override public void onPageStarted(WebView view) {
        if (destroyed) return;
        if (documentStarted) {
            // Document retries must not inherit a previous timeout or an accepted frame.
            boolean resumed = trace.active();
            ui.removeCallbacksAndMessages(null);
            hideFallback();
            trace = new LaunchTrace(now(),this::send);
            if (resumed) resume();
        }
        documentStarted = true;
    }
    @Override public void onPageCommitVisible(WebView view, String url) { trace.visible(); }
    @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
        fail(detail.didCrash() ? "renderer_crash" : "renderer_killed");
        return false; // Leave platform handling intact. A dead WebView cannot be reused.
    }
    private void schedule() {
        // A missing/late Capacitor bridge can hide the JS notification. Read only a
        // fixed status field, not arbitrary page text. Keep a native deadline even
        // if a wedged renderer cannot answer evaluateJavascript.
        ui.postDelayed(this::probe,Math.min(1600,trace.remaining(now())));
        ui.postDelayed(this::deadline,trace.remaining(now()));
    }
    private void probe() {
        if (destroyed || !trace.active() || trace.isReady() || activity.getBridge()==null) return;
        LaunchTrace current = trace;
        try {
            activity.getBridge().getWebView().evaluateJavascript(
                "document.documentElement.getAttribute('data-water-startup')", value -> {
                if (destroyed || trace!=current || trace.isReady() || !trace.active()) return;
                if ("\"first_frame\"".equals(value)) mark("first_frame",null);
                else if ("\"js_boot\"".equals(value)) mark("js_boot",null);
                else if ("\"loading\"".equals(value)) mark("loading",null);
                else if ("\"failed:script\"".equals(value)) mark("failed","script");
                else if ("\"failed:runtime\"".equals(value)) mark("failed","runtime");
                else if ("\"failed:timeout\"".equals(value)) mark("failed","timeout");
                if (!trace.isReady() && trace.remaining(now())>0) ui.postDelayed(this::probe,2000);
            });
        } catch (RuntimeException ignored) { /* Native timer still owns the deadline. */ }
    }
    private void deadline() {
        if (destroyed || !trace.active() || trace.isReady()) return;
        trace.deadline(now());
        if (!trace.expired()) { ui.postDelayed(this::deadline,trace.remaining(now())); return; }
        // The early classic script owns the in-page error prompt once loaded.
        if (!trace.hasScript() && retry==null && !activity.isFinishing()) {
            retry = new AlertDialog.Builder(activity)
                .setTitle("Не удалось открыть игру")
                .setMessage("Попробуйте ещё раз. Если это не поможет, обновите Android System WebView или Chrome.")
                .setPositiveButton("Повторить",(dialog,which)-> {
                    mark("retry",null);
                    activity.recreate();
                })
                .setNegativeButton("Закрыть",(dialog,which)->activity.finish())
                .setOnDismissListener(dialog -> retry=null)
                .show();
        }
    }
    private void hideFallback() {
        if (retry!=null) { retry.dismiss(); retry=null; }
    }
}
