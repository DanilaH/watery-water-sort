package com.danilah.waterywatersort;

import android.webkit.WebView;
import android.view.accessibility.AccessibilityNodeInfo;
import android.graphics.Bitmap;
import java.io.File;
import java.io.FileOutputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

/** Exercises the actual minified, signed release, not the debug WebView. */
public class ReleaseSmokeInstrumentation extends android.app.Instrumentation {
    private static void assertTrue(String message, boolean value) { if (!value) throw new AssertionError(message); }
    private static void assertTrue(boolean value) { assertTrue("Expected true", value); }
    private static void assertNotNull(String message, Object value) { assertTrue(message, value != null); }
    private static void assertEquals(Object a, Object b) { assertTrue(String.valueOf(a) + " != " + b, java.util.Objects.equals(a,b)); }
    private static void fail(String message) { throw new AssertionError(message); }
    @Override public void onCreate(android.os.Bundle arguments) { super.onCreate(arguments); start(); }
    @Override public void onStart() {
        android.os.Bundle results = new android.os.Bundle();
        try { smoke(); results.putString("stream", "\nOK (release smoke)\n"); finish(android.app.Activity.RESULT_OK, results); }
        catch (Throwable error) { android.util.Log.e("ReleaseSmoke", "Smoke failed", error); results.putString("stream", android.util.Log.getStackTraceString(error)); finish(android.app.Activity.RESULT_CANCELED, results); }
    }
    private MainActivity launch() { return (MainActivity) startActivitySync(new android.content.Intent(getTargetContext(), MainActivity.class).addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK)); }
    private void screenshot(MainActivity activity, String name) throws Exception {
        // The DOM can already be interactive while the GPU still shows the last page.
        CountDownLatch drawn = new CountDownLatch(1);
        runOnMainSync(() -> {
            WebView web = webView(activity.getWindow().getDecorView());
            web.postVisualStateCallback(1L, new WebView.VisualStateCallback() {
                @Override public void onComplete(long id) {
                    web.postOnAnimation(() -> web.postOnAnimation(drawn::countDown));
                }
            });
        });
        assertTrue("WebView did not draw " + name, drawn.await(15, TimeUnit.SECONDS));
        android.app.Instrumentation instrumentation = this;
        Bitmap image = instrumentation.getUiAutomation().takeScreenshot();
        assertNotNull("Screenshot unavailable", image);
        File directory = new File(instrumentation.getTargetContext().getExternalFilesDir(null), "release-smoke");
        assertTrue(directory.isDirectory() || directory.mkdirs());
        try (FileOutputStream out = new FileOutputStream(new File(directory, name + ".png"))) {
            assertTrue(image.compress(Bitmap.CompressFormat.PNG, 100, out));
        }
        image.recycle();
    }
    private String js(MainActivity activity, String expression) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> result = new AtomicReference<>();
        runOnMainSync(() -> {
            WebView web = webView(activity.getWindow().getDecorView());
            assertNotNull("Game WebView not found", web);
            web.evaluateJavascript(expression, value -> { result.set(value); done.countDown(); });
        });
        assertTrue("WebView did not answer", done.await(10, TimeUnit.SECONDS));
        return result.get();
    }

    // Find the real Android view without depending on Capacitor methods that
    // R8 is allowed to inline or merge in the shipped APK.
    private WebView webView(android.view.View view) {
        if (view instanceof WebView) return (WebView) view;
        if (view instanceof android.view.ViewGroup) {
            android.view.ViewGroup group = (android.view.ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) {
                WebView found = webView(group.getChildAt(i));
                if (found != null) return found;
            }
        }
        return null;
    }

    private void waitFor(MainActivity activity, String expression) throws Exception {
        waitFor(activity, expression, 30000);
    }

    private void waitFor(MainActivity activity, String expression, long timeoutMs) throws Exception {
        long deadline = System.currentTimeMillis() + timeoutMs;
        while (System.currentTimeMillis() < deadline) {
            if ("true".equals(js(activity, "Boolean(" + expression + ")"))) return;
            Thread.sleep(200);
        }
        fail("Timed out: " + expression + "; body=" +
            js(activity, "document.body && document.body.innerText.slice(0,1500)"));
    }

    // Exercise Android's virtual accessibility nodes, not canvas coordinates or DOM clicks.
    // WebView exposes virtual descendants through its node provider, but its
    // provider need not implement findAccessibilityNodeInfosByText. Traverse
    // the same tree as UIAutomator and still require an actual ACTION_CLICK.
    private boolean clickNode(AccessibilityNodeInfo node, String name, int depth, int[] stats) {
        if (node == null || depth > 64 || ++stats[0] > 1024) return false;
        String text = String.valueOf(node.getText()), description = String.valueOf(node.getContentDescription());
        if (text.startsWith(name) || description.startsWith(name)) {
            stats[1]++;
            if (node.isVisibleToUser() && node.isEnabled() && node.isClickable()) {
                stats[2]++;
                if (node.performAction(AccessibilityNodeInfo.ACTION_CLICK)) return true;
            }
        }
        for (int i = 0; i < node.getChildCount(); ++i) {
            AccessibilityNodeInfo child = node.getChild(i);
            if (child == null) continue;
            try {
                if (clickNode(child, name, depth + 1, stats)) return true;
            } finally { child.recycle(); }
        }
        return false;
    }

    private void accessibleClick(String name) throws Exception {
        long until = android.os.SystemClock.uptimeMillis() + 20000;
        int[] stats = new int[3];
        while (android.os.SystemClock.uptimeMillis() < until) {
            AccessibilityNodeInfo root = getUiAutomation().getRootInActiveWindow();
            if (root != null) {
                java.util.Arrays.fill(stats, 0);
                try {
                    if (clickNode(root, name, 0, stats)) return;
                } finally { root.recycle(); }
            }
            Thread.sleep(200);
        }
        fail("No clickable Android accessibility node: " + name +
            " (nodes, matches, actionable) " + java.util.Arrays.toString(stats));
    }
    private void semanticPour(MainActivity a,int from,int to,int moves)throws Exception{
        String source = "document.querySelector('[data-tube=\"" + (from - 1) + "\"]')";
        waitFor(a, "!document.hidden && document.body.dataset.gamePaused==='false' && " +
            source + "?.getBoundingClientRect().width>0");
        accessibleClick("Колба "+from+".");
        waitFor(a, source + ".getAttribute('aria-pressed')==='true'");
        accessibleClick("Колба "+to+".");
        waitFor(a,"document.querySelector('#moves').textContent==='Ходов: "+moves+"' && !document.body.classList.contains('pouring')");
    }

    private void smoke() throws Exception {
        MainActivity activity = launch();
        try {
            waitFor(activity, "document.body?.hasAttribute('data-app-ready') && document.querySelector('#startup-retry').hidden && document.querySelector('#home-play')");
            screenshot(activity, "home");
            js(activity, "document.querySelector('#home-play').click()");
            waitFor(activity, "!document.body.classList.contains('home') && document.querySelector('canvas')?.width > 0");
            screenshot(activity, "game");
            js(activity, "document.querySelector('#settings').click()");
            waitFor(activity, "document.querySelector('#dialog[open] .pause-preferences')");
            js(activity, "document.querySelector('.pause-preferences').click()");
            waitFor(activity, "document.querySelectorAll('.setting input').length === 4");
            screenshot(activity, "settings");
            // Settings handlers must still save through the production WebView origin.
            js(activity, "document.querySelector('.setting input').click()");
            String saved = js(activity, "JSON.parse(localStorage.getItem('water-sort-v1')).settings.sound");
            assertEquals("false", saved);
            js(activity, "document.querySelector('.dialog-close').click()");
            waitFor(activity, "document.querySelector('.pause-resume')");
            js(activity, "document.querySelector('.pause-resume').click()");
            waitFor(activity, "!document.querySelector('#dialog').open");
            // No ad is shown or reward granted by this probe. It checks reflected methods,
            // persisted reward receipts, native vibration and analytics bridge availability.
            js(activity, "(async()=>{try{const c=window.Capacitor; await c.nativePromise('FeelHaptics','impact',{event:'select'}); await c.nativePromise('WaterRewarded','pending',{}); await c.nativePromise('WaterAds','bannerDiagnostics',{}); await c.nativePromise('WaterAnalytics','event',{name:'release_smoke_probe',data:{}}); window.__releaseSmoke='ok';}catch(e){window.__releaseSmoke=String(e);}})()");
            waitFor(activity, "window.__releaseSmoke");
            assertEquals("\"ok\"", js(activity, "window.__releaseSmoke"));
            try (java.io.InputStream out = new android.os.ParcelFileDescriptor.AutoCloseInputStream(getUiAutomation().executeShellCommand("input keyevent KEYCODE_HOME"))) { out.readAllBytes(); }
            Thread.sleep(700);
            try (java.io.InputStream out = new android.os.ParcelFileDescriptor.AutoCloseInputStream(getUiAutomation().executeShellCommand("am start -n com.danilah.waterywatersort/.MainActivity"))) { out.readAllBytes(); }
            waitFor(activity, "!document.body.hasAttribute('data-booting') && !document.querySelector('#dialog').open");
            assertEquals(saved, js(activity, "JSON.parse(localStorage.getItem('water-sort-v1')).settings.sound"));
            screenshot(activity, "resumed");
            semanticPour(activity,2,4,1);
            accessibleClick("Отмена");
            waitFor(activity,"document.querySelector('#moves').textContent==='Ходов: 0' && !document.body.classList.contains('pouring')");
            semanticPour(activity,2,4,1);semanticPour(activity,1,2,2);semanticPour(activity,4,1,3);
            waitFor(activity,"!document.querySelector('#continue').hidden");
            // Activity recreation reloads the production assets and existing save.
            MainActivity previous = activity;
            runOnMainSync(previous::finish);
            waitForIdleSync();
            MainActivity fresh = launch();
            waitFor(fresh, "document.body?.hasAttribute('data-app-ready') && document.querySelector('#startup-retry').hidden && document.querySelector('#home-play')?.textContent === 'Играть · уровень 2'");
            assertEquals(saved, js(fresh, "JSON.parse(localStorage.getItem('water-sort-v1')).settings.sound"));
            waitFor(fresh, "document.querySelector('#home-summary').textContent==='Пройдено 1 из 500' && document.querySelector('#home-coins').textContent==='30' && document.querySelector('#home-star-total').textContent==='3'");
            screenshot(fresh, "victory-return");
            // Inspect the shipped map, without granting any progress to this profile.
            js(fresh, "document.getElementById('home-levels').click()");
            waitFor(fresh, "document.querySelectorAll('.map-pages option').length===10 && document.querySelectorAll('.levels button').length===50");
            waitFor(fresh, "document.querySelector('.levels button[aria-current=step]')?.dataset.level==='water-002'");
            js(fresh, "document.querySelector('.map-pages button:last-child').click()");
            waitFor(fresh, "document.querySelector('.levels button')?.dataset.level==='water-053'");
            js(fresh, "(()=>{const sel=document.querySelector('.map-pages select');sel.value='9';sel.dispatchEvent(new Event('change'));})()");
            waitFor(fresh, "document.querySelector('.levels button:last-child')?.dataset.level==='water-500' && document.querySelectorAll('.levels button:disabled').length===50");
            js(fresh, "document.querySelector('.levels button:last-child').scrollIntoView({block:'end'})");
            screenshot(fresh,"map-500");
            js(fresh, "document.querySelector('.dialog-close').click()");
            waitFor(fresh,"!document.querySelector('#dialog').open");
            // This asset exists only in the optimized validation test APK.
            if (java.util.Arrays.asList(getContext().getAssets().list("qa61")).contains("profile.js")) {
                try (java.io.InputStream asset=getContext().getAssets().open("qa61/profile.js")) {
                    String script=new String(asset.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
                    js(fresh,script+";WaterProfile61.profile().then(p=>window.__saveProfile=p);void 0");
                    waitFor(fresh,"window.__saveProfile",120000);
                    String data=js(fresh,"window.__saveProfile");
                    File file=new File(getTargetContext().getExternalFilesDir(null),"release-smoke/save-profile.json");
                    try(FileOutputStream out=new FileOutputStream(file)){out.write(data.getBytes(java.nio.charset.StandardCharsets.UTF_8));}
                    assertTrue(data, "true".equals(js(fresh,"__saveProfile.errors.length===0 && __saveProfile.samples.length===5")));
                }
            }
            runOnMainSync(fresh::finish);
        } finally { runOnMainSync(activity::finish); }
    }
}
