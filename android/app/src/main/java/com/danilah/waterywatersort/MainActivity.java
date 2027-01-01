package com.danilah.waterywatersort;

import android.os.Build;
import android.os.Bundle;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    WaterStartup startup;
    private boolean darkTopIcons=false,darkBottomIcons=false;
    void setSurfaceIcons(boolean top, boolean bottom){darkTopIcons=top;darkBottomIcons=bottom;styleNavigationBar();}
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        startup = new WaterStartup(this);
        bridgeBuilder.addWebViewListener(startup);
        registerPlugin(WaterSurfacePlugin.class);
        registerPlugin(FeelHapticsPlugin.class);
        registerPlugin(WaterRewardedPlugin.class);
        registerPlugin(WaterAdsPlugin.class);
        registerPlugin(WaterAnalyticsPlugin.class);
        try {
            super.onCreate(savedInstanceState);
        } catch (RuntimeException | LinkageError error) {
            startup.fail("bridge_init");
            throw error;
        }
        if (getBridge() == null) startup.fail("webview_missing");
        styleNavigationBar();
    }

    @Override public void onResume() { super.onResume(); startup.resume(); }
    @Override public void onPause() { startup.pause(); super.onPause(); }
    @Override public void onDestroy() { startup.destroy(); super.onDestroy(); }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) styleNavigationBar();
        if (FullscreenAds.windowChanged != null) FullscreenAds.windowChanged.run();
    }

    private void styleNavigationBar() {
        // Edge-to-edge draws the game behind the bar. Remove Android's light
        // three-button scrim and keep the system controls legible over it.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightStatusBars(darkTopIcons);
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
            .setAppearanceLightNavigationBars(darkBottomIcons);
    }
}
