package com.areto.app;

import static org.junit.Assert.assertEquals;

import java.util.Arrays;
import java.util.List;
import org.junit.Test;

// The rule for reminders after a phone restart (RestorePlan). Run: cd client/android && ./gradlew testDebugUnitTest
public class RestorePlanTest {

    private static final long NOW = 1_800_000_000_000L;
    private static final long MIN = 60_000L;

    private static List<RestorePlan.Action> decide(Long... times) {
        return RestorePlan.decide(times, NOW);
    }

    @Test
    public void reminders_still_ahead_are_kept_as_they_are() {
        assertEquals(
            Arrays.asList(RestorePlan.Action.KEEP, RestorePlan.Action.KEEP),
            decide(NOW + 2 * MIN, NOW + 60 * MIN)
        );
    }

    @Test
    public void a_reminder_due_exactly_now_is_not_missed() {
        assertEquals(Arrays.asList(RestorePlan.Action.KEEP), decide(NOW));
    }

    @Test
    public void a_repeating_reminder_without_a_fixed_time_is_kept() {
        assertEquals(Arrays.asList(RestorePlan.Action.KEEP), decide((Long) null));
    }

    @Test
    public void the_avalanche_case_only_the_latest_missed_reminder_is_shown() {
        // phone off for 5 minutes: reminders at -4 min and -2 min were missed, +60 min is still ahead
        assertEquals(
            Arrays.asList(RestorePlan.Action.DROP, RestorePlan.Action.DELIVER_NOW, RestorePlan.Action.KEEP),
            decide(NOW - 4 * MIN, NOW - 2 * MIN, NOW + 60 * MIN)
        );
    }

    @Test
    public void the_order_of_the_input_does_not_matter() {
        assertEquals(
            Arrays.asList(RestorePlan.Action.DELIVER_NOW, RestorePlan.Action.DROP),
            decide(NOW - 2 * MIN, NOW - 4 * MIN)
        );
    }

    @Test
    public void a_reminder_missed_by_30_minutes_or_more_is_dropped() {
        assertEquals(Arrays.asList(RestorePlan.Action.DROP), decide(NOW - 30 * MIN));
        assertEquals(Arrays.asList(RestorePlan.Action.DROP), decide(NOW - 31 * MIN));
        assertEquals(Arrays.asList(RestorePlan.Action.DELIVER_NOW), decide(NOW - 30 * MIN + 1));
    }

    @Test
    public void an_old_reminder_never_wins_over_a_recent_one_and_never_stands_alone() {
        assertEquals(
            Arrays.asList(RestorePlan.Action.DROP, RestorePlan.Action.DROP, RestorePlan.Action.DELIVER_NOW),
            decide(NOW - 5 * 60 * MIN, NOW - 3 * 24 * 60 * MIN, NOW - 10 * MIN)
        );
        assertEquals(
            Arrays.asList(RestorePlan.Action.DROP, RestorePlan.Action.DROP),
            decide(NOW - 5 * 60 * MIN, NOW - 3 * 24 * 60 * MIN)
        );
    }

    @Test
    public void a_tie_keeps_the_first_of_the_equally_late_reminders() {
        assertEquals(
            Arrays.asList(RestorePlan.Action.DELIVER_NOW, RestorePlan.Action.DROP),
            decide(NOW - 5 * MIN, NOW - 5 * MIN)
        );
    }

    @Test
    public void nothing_saved_means_nothing_to_do() {
        assertEquals(Arrays.<RestorePlan.Action>asList(), decide());
    }
}
