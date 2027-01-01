package com.danilah.waterywatersort;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

/** One visible document, one ID. Pure state machine, driven on the activity's UI thread. */
final class LaunchTrace {
    interface Sink { void send(String event, Map<String,Object> data); }
    static final long DEADLINE = 14_000;
    private final Sink sink;
    final String id = UUID.randomUUID().toString();
    private final long created;
    private long resumed = -1, active;
    private String phase = "native";
    private boolean visible, script, loading, interrupted, timedOut, failed, ready, retry;
    private boolean webFallback, request, board, tap, move;

    LaunchTrace(long now, Sink sink) {
        this.created = now;
        this.sink = sink;
        emit("boot_start", null, now);
    }
    boolean active() { return resumed >= 0; }
    boolean isReady() { return ready; }
    boolean hasScript() { return script || loading || webFallback; }
    boolean expired() { return timedOut; }
    private long foreground(long now) { return active + (active() ? now - resumed : 0); }
    long remaining(long now) { return Math.max(0, DEADLINE - foreground(now)); }
    void resume(long now) { if (!active()) resumed = now; }
    void pause(long now) {
        if (!active()) return;
        active = foreground(now);
        resumed = -1;
        if (!ready && !interrupted) {
            interrupted = true;
            emit("boot_interrupted", "activity_pause", now);
        }
    }
    void visible() { visible = true; }
    void deadline(long now) {
        if (!active() || timedOut || ready || remaining(now) > 0) return;
        timeout(now);
    }
    private void timeout(long now) {
        if (timedOut || ready) return;
        timedOut = true;
        emit("boot_timeout", "foreground_deadline", now);
    }
    void fail(String reason, long now) {
        if (failed || ready) return;
        failed = true;
        emit("boot_error", reason, now);
    }
    void mark(String stage, String reason, long now) {
        if (stage == null) return;
        switch(stage) {
            case "js_boot":
                if (script || ready) return;
                script = true;
                if (!loading) phase = "script";
                emit("boot_js", null, now);
                return;
            case "loading":
                if (loading || ready) return;
                loading = true;
                phase = "loading";
                emit("boot_loading", null, now);
                return;
            case "first_frame":
                if (ready) return;
                ready = true;
                phase = "first_frame";
                emit("boot_ready", null, now);
                return;
            case "failed":
                webFallback = "timeout".equals(reason) || "runtime".equals(reason) || "script".equals(reason);
                if ("timeout".equals(reason)) timeout(now);
                else if ("runtime".equals(reason) || "script".equals(reason)) fail(reason, now);
                return;
            case "retry":
                if (!retry && !ready) { retry = true; emit("boot_retry", null, now); }
                return;
            case "play":
                if (!request) { request = true; emit("boot_play", null, now); }
                return;
            case "board":
                if (!board) { board = true; emit("boot_board_ready", null, now); }
                return;
            case "tap":
                if (!tap) { tap = true; emit("boot_first_tap", null, now); }
                return;
            case "move":
                if (!move) { move = true; emit("boot_first_move", null, now); }
                return;
            default: // No free-form messages from the page.
        }
    }
    private void emit(String event, String reason, long now) {
        Map<String,Object> fields = new HashMap<>();
        fields.put("boot_id",id);
        fields.put("phase",phase);
        fields.put("elapsed_ms",now-created);
        fields.put("foreground_ms",foreground(now));
        fields.put("page_visible",visible);
        fields.put("timed_out",timedOut);
        fields.put("had_error",failed);
        if (reason != null) fields.put("reason",reason);
        try { sink.send(event, fields); } catch (RuntimeException | LinkageError ignored) {
            // Optional telemetry cannot stop activity creation.
        }
    }
}
