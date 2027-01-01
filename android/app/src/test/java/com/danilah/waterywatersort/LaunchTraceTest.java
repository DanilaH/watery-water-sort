package com.danilah.waterywatersort;

import org.junit.Test;
import static org.junit.Assert.*;
import java.util.*;

public class LaunchTraceTest {
    private final List<String> events = new ArrayList<>();
    private final List<Map<String,Object>> payloads = new ArrayList<>();
    private final LaunchTrace boot = new LaunchTrace(100,(event,data) -> {
        events.add(event);
        payloads.add(data);
    });

    @Test public void backgroundDoesNotSpendLaunchBudgetAndTimeoutCanRecover() {
        boot.resume(500);
        boot.pause(1500);
        boot.pause(2000);
        boot.deadline(60000);
        boot.resume(70000);
        assertEquals(13000,boot.remaining(70000));
        boot.deadline(82999);
        assertFalse(boot.expired());
        boot.deadline(83000);
        boot.deadline(84000);
        boot.visible();
        boot.mark("first_frame",null,85000);
        boot.mark("first_frame",null,86000);
        boot.pause(87000);
        assertEquals(Arrays.asList("boot_start","boot_interrupted","boot_timeout","boot_ready"),events);
        assertEquals(14000L,payloads.get(2).get("foreground_ms"));
        assertEquals(true,payloads.get(3).get("timed_out"));
        assertEquals(true,payloads.get(3).get("page_visible"));
    }
    @Test public void erroredDocumentIsNotReportedAsReadyAndRetryGetsNewId() {
        boot.mark("failed","private raw string",150);
        boot.mark("failed","script",200);
        boot.mark("failed","runtime",210);
        boot.mark("retry",null,220);
        boot.mark("retry",null,230);
        assertTrue(boot.hasScript());
        assertFalse(boot.isReady());
        assertEquals(Arrays.asList("boot_start","boot_error","boot_retry"),events);
        assertEquals("script",payloads.get(1).get("reason"));
        assertNotEquals(boot.id,new LaunchTrace(240,(n,p)->{}).id);
    }
    @Test public void actionsDeduplicateAndOrderingIsObservable() {
        for (String stage : Arrays.asList("js_boot","loading","first_frame","play","board","tap","move","private")) {
            boot.mark(stage,"private",200);
            boot.mark(stage,null,210);
        }
        assertEquals(Arrays.asList("boot_start","boot_js","boot_loading","boot_ready","boot_play",
            "boot_board_ready","boot_first_tap","boot_first_move"),events);
        for (Map<String,Object> p:payloads) {
            assertEquals(boot.id,p.get("boot_id"));
            assertFalse(p.containsValue("private"));
        }
    }
    @Test public void sdkFailureDoesNotAffectReadiness() {
        LaunchTrace trace = new LaunchTrace(0,(n,p)->{throw new IllegalStateException();});
        trace.mark("first_frame",null,20);
        assertTrue(trace.isReady());
    }
}
