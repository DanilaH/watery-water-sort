package com.danilah.waterywatersort;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.provider.Settings;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** One immediate material beat per visual event; no delayed native vibration queues. */
@CapacitorPlugin(name = "FeelHaptics")
public class FeelHapticsPlugin extends Plugin {
    private final FeedbackGate gate = new FeedbackGate();
    private void cancelMotor() {
        try { Vibrator v = vibrator(); if (v != null) v.cancel(); }
        catch (RuntimeException | LinkageError ignored) { /* Optional hardware. */ }
    }
    @PluginMethod
    public void configure(PluginCall call) {
        long epoch = FeedbackGate.counter(call.getData().opt("epoch"));
        boolean enabled = Boolean.TRUE.equals(call.getData().opt("enabled"));
        getActivity().runOnUiThread(() -> {
            if (gate.configure(epoch,enabled)) cancelMotor();
            call.resolve();
        });
    }
    private Vibrator vibrator() {
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager manager = (VibratorManager)getContext().getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
            return manager == null ? null : manager.getDefaultVibrator();
        }
        return (Vibrator)getContext().getSystemService(Context.VIBRATOR_SERVICE);
    }
    @PluginMethod
    public void impact(PluginCall call) {
        String event = call.getString("event", "");
        long epoch = FeedbackGate.counter(call.getData().opt("epoch"));
        long issued = FeedbackGate.counter(call.getData().opt("issuedAt"));
        getActivity().runOnUiThread(() -> {
            try { pulse(call,event,epoch,issued); }
            catch (RuntimeException | LinkageError ignored) { /* Gameplay never waits for hardware. */ }
            finally { call.resolve(); }
        });
    }
    private void pulse(PluginCall call,String event,long epoch,long issued) {
            if (!getBridge().getWebView().hasWindowFocus() || Settings.System.getInt(getContext().getContentResolver(), Settings.System.HAPTIC_FEEDBACK_ENABLED, 1) == 0) return;
            Vibrator v = vibrator();
            if (v == null || !v.hasVibrator()) return;
            int duration=22, amplitude=155;
            switch (event) {
                case "ui": duration=14;amplitude=105;break;
                case "select": duration=17;amplitude=135;break;
                case "reveal": duration=16;amplitude=135;break;
                case "ice": duration=45;amplitude=220;break;
                case "collect": duration=15;amplitude=125;break;
                case "land": duration=24;amplitude=165;break;
                case "accept": duration=26;amplitude=175;break;
                case "color": duration=30;amplitude=175;break;
                case "colorRise": duration=40;amplitude=210;break;
                case "colorSeal": duration=55;amplitude=245;break;
                case "victory": duration=40;amplitude=185;break;
                case "victoryRise": duration=50;amplitude=220;break;
                case "victoryPeak": duration=65;amplitude=255;break;
                default: return;
            }
            if (!gate.accept(epoch,issued,System.currentTimeMillis(),android.os.SystemClock.elapsedRealtime(),event)) return;
            if (Boolean.TRUE.equals(call.getBoolean("heavy", false))) {duration=Math.min(90,Math.round(duration*1.35f));amplitude=Math.min(255,Math.round(amplitude*1.15f));}
            if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createOneShot(duration, v.hasAmplitudeControl() ? amplitude : VibrationEffect.DEFAULT_AMPLITUDE));
            else v.vibrate(duration);
    }
    @Override protected void handleOnPause() { gate.pause(); cancelMotor(); }
    @Override protected void handleOnResume() { gate.resume(); }
    @Override protected void handleOnDestroy() { gate.destroy(); cancelMotor(); }
}
