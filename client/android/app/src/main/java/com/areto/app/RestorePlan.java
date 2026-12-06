package com.areto.app;

import java.util.ArrayList;
import java.util.List;

// What to do with each saved reminder when the phone has just started up (see
// AretoNotificationRestoreReceiver). Pure Java, no Android classes, so it can be unit-tested on a
// computer (RestorePlanTest).
//
// Why this exists: Android forgets every scheduled alarm when the phone is switched off, so the
// reminders are scheduled again at boot. The Capacitor plugin's own receiver did that by moving
// EVERY reminder whose time had already passed to "now + 15 seconds" — so after a phone that was
// off for a few hours, all the missed reminders (meal, workout, streak, sleep ...) arrived at the
// same moment. The rule here:
//
//   • a reminder whose time is still ahead, or one without a fixed time (repeating), stays as it is;
//   • of the reminders that were missed, at most ONE is shown — the most recent one — and only if it
//     was due less than GRACE_MS ago (a reminder that is hours old is no longer useful);
//   • every other missed reminder is dropped.
//
// The app builds its 7-day window of reminders again each time it is opened, so a dropped reminder
// of a day that has not happened yet is not lost: only reminders whose time has passed are dropped.
final class RestorePlan {

    // A missed reminder older than this is not shown at all.
    static final long GRACE_MS = 30L * 60L * 1000L;

    enum Action {
        // schedule it as it is (time still ahead, or repeating)
        KEEP,
        // missed a little while ago: show it now (the one late reminder that is kept)
        DELIVER_NOW,
        // missed: forget it
        DROP,
    }

    private RestorePlan() {}

    // atMillis[i] = the fixed time of reminder i in epoch milliseconds, or null when it has none
    // (a repeating reminder). Returns one Action per reminder, in the same order.
    static List<Action> decide(Long[] atMillis, long nowMillis) {
        List<Action> out = new ArrayList<>(atMillis.length);
        int bestIdx = -1;
        for (int i = 0; i < atMillis.length; i++) {
            Long at = atMillis[i];
            if (at == null || at >= nowMillis) {
                out.add(Action.KEEP);
                continue;
            }
            out.add(Action.DROP);
            long lateBy = nowMillis - at;
            if (lateBy < GRACE_MS && (bestIdx == -1 || at > atMillis[bestIdx])) {
                bestIdx = i;
            }
        }
        if (bestIdx != -1) {
            out.set(bestIdx, Action.DELIVER_NOW);
        }
        return out;
    }
}
