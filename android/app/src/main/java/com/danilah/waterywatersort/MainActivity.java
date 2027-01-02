package com.danilah.waterywatersort;

import android.content.res.Configuration;
import android.os.Build;
import android.os.Bundle;
import android.view.View;
import androidx.core.view.WindowCompat;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    WaterStartup startup;
    private boolean darkTopIcons=false,darkBottomIcons=false;
    void setSurfaceIcons(boolean top, boolean bottom){darkTopIcons=top;darkBottomIcons=bottom;styleSystemBars();}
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
        styleSystemBars();
    }

    @Override public void onResume() { super.onResume(); startup.resume(); }
    @Override public void onPause() { startup.pause(); super.onPause(); }
    @Override public void onDestroy() { startup.destroy(); super.onDestroy(); }

    @Override
    public void onConfigurationChanged(Configuration config) {
        super.onConfigurationChanged(config);
        // SystemBars reapplies the device theme here. The game can use a different one.
        styleSystemBars();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) styleSystemBars();
        if (FullscreenAds.windowChanged != null) FullscreenAds.windowChanged.run();
    }

    @SuppressWarnings("deprecation") // Window bar colors are required on Android 14 and below.
    private void styleSystemBars() {
        int dark = getColor(R.color.game_navigation_background);
        int light = getColor(R.color.game_light_background);
        int topColor = darkTopIcons ? light : dark;
        boolean bottomIcons = darkBottomIcons && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            getWindow().setStatusBarColor(topColor);
            getWindow().setNavigationBarColor(bottomIcons ? light : dark);
        } else if (getBridge() != null && getBridge().getWebView().getParent() instanceof View frame) {
            // Capacitor pads this frame on WebViews without safe-area passthrough.
            // Its default window background can be white even with a dark game.
            frame.setBackgroundColor(topColor);
            if (frame.getPaddingBottom() > 0) bottomIcons = darkTopIcons;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            getWindow().setNavigationBarContrastEnforced(false);
        }
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView()).setAppearanceLightStatusBars(darkTopIcons);
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
            .setAppearanceLightNavigationBars(bottomIcons);
    }
}
