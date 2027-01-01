package com.danilah.waterywatersort;

import org.junit.Test;
import static org.junit.Assert.*;

public class FeedbackGateTest {
    private final FeedbackGate g = new FeedbackGate();
    @Test public void jsonCountersAcceptSmallAndLargeNumbersOnly() {
        assertEquals(3,FeedbackGate.counter(3));
        assertEquals(1712345678123000L,FeedbackGate.counter(1712345678123000L));
        assertEquals(5,FeedbackGate.counter(5.0));
        for (Object raw:new Object[]{"5",null,false,3.2,-3,0,Double.NaN,1L<<53}) assertEquals(-1,FeedbackGate.counter(raw));
    }
    @Test public void staleConfigurationsCannotReenableAndResumeRequiresFreshEpoch() {
        assertTrue(g.configure(2,false));
        assertFalse(g.configure(1,true));
        assertFalse(g.accept(2,9,9,9,"ui"));
        assertTrue(g.configure(3,true));
        g.pause();
        g.resume();
        assertFalse(g.accept(3,9,9,9,"ui"));
        assertTrue(g.configure(4,true));
        assertFalse(g.accept(3,9,9,9,"ui"));
        assertFalse(g.accept(4,9,200,9,"ui"));
        assertFalse(g.accept(4,20,10,9,"ui"));
        assertTrue(g.accept(4,9,9,9,"ui"));
        g.destroy();
        assertFalse(g.configure(5,true));
        assertFalse(g.accept(4,9,9,200,"ui"));
    }
    @Test public void victoryCanInterruptATapButNotBeReplacedByLanding() {
        g.configure(1,true);
        assertTrue(g.accept(1,1,1,100,"select"));
        assertFalse(g.accept(1,1,1,110,"select"));
        assertTrue(g.accept(1,1,1,111,"victoryPeak"));
        assertFalse(g.accept(1,1,1,155,"land"));
        assertTrue(g.accept(1,1,1,230,"ui"));
    }
}
