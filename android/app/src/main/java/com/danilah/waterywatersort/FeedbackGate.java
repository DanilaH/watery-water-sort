package com.danilah.waterywatersort;

/** UI thread only. A delayed pulse cannot revive feedback after pause or disabled preferences. */
final class FeedbackGate {
    private long epoch, last = -1;
    private boolean enabled, paused, destroyed;
    private int rank;
    static long counter(Object raw) {
        if (!(raw instanceof Number)) return -1;
        double n = ((Number)raw).doubleValue();
        return n > 0 && n <= 9007199254740991L && n == (long)n ? (long)n : -1;
    }
    boolean configure(long next, boolean on) {
        if (destroyed || next <= epoch) return false;
        epoch = next;
        enabled = on && !paused;
        last = -1;
        return true;
    }
    void pause() { paused = true; enabled = false; }
    void resume() { paused = false; }
    void destroy() { pause(); destroyed = true; }
    boolean accept(long generation, long issued, long wall, long now, String cue) {
        if (!enabled || generation != epoch || issued <= 0 || issued > wall || wall-issued > 120) return false;
        int priority = cue.startsWith("victory") ? 3 : cue.startsWith("color") || cue.equals("ice") ? 2 : cue.equals("accept") ? 1 : 0;
        if (last >= 0 && priority <= rank && now-last < (rank >= 2 && priority < rank ? 95 : 25)) return false;
        last = now;
        rank = priority;
        return true;
    }
}
