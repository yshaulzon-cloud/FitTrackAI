package com.areto.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.UserManager;

import com.capacitorjs.plugins.localnotifications.LocalNotification;
import com.capacitorjs.plugins.localnotifications.LocalNotificationManager;
import com.capacitorjs.plugins.localnotifications.LocalNotificationSchedule;
import com.capacitorjs.plugins.localnotifications.NotificationStorage;
import com.getcapacitor.CapConfig;

import java.util.ArrayList;
import java.util.Date;
import java.util.List;

// Puts the scheduled reminders back after the phone starts up — instead of the Capacitor plugin's
// own LocalNotificationRestoreReceiver, which AndroidManifest.xml removes (tools:node="remove").
//
// The plugin's receiver moved every reminder whose time had passed while the phone was off to "now +
// 15 seconds", so switching the phone back on delivered all the missed reminders at once. This one
// keeps reminders whose time is still ahead exactly as they were, shows at most one missed reminder
// (the latest, and only if it was due less than 30 minutes ago) and drops the rest. The decision is
// RestorePlan.decide; this class only reads and writes the plugin's own storage and schedules.
//
// Everything else is the same as the plugin's receiver: same boot actions, nothing before the user
// has unlocked the phone (the reminders live in storage that is not readable until then), and the
// notifications are scheduled through the plugin's own LocalNotificationManager.
public class AretoNotificationRestoreReceiver extends BroadcastReceiver {

    // How long after "now" the one late reminder that is kept is shown.
    private static final long DELIVER_DELAY_MS = 15L * 1000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        UserManager um = context.getSystemService(UserManager.class);
        if (um == null || !um.isUserUnlocked()) return;

        NotificationStorage storage = new NotificationStorage(context);
        List<String> ids = storage.getSavedNotificationIds();

        List<String> savedIds = new ArrayList<>(ids.size());
        List<LocalNotification> saved = new ArrayList<>(ids.size());
        for (String id : ids) {
            LocalNotification notification = storage.getSavedNotification(id);
            if (notification == null) continue;
            savedIds.add(id);
            saved.add(notification);
        }

        Long[] times = new Long[saved.size()];
        for (int i = 0; i < saved.size(); i++) {
            LocalNotificationSchedule schedule = saved.get(i).getSchedule();
            Date at = schedule != null ? schedule.getAt() : null;
            times[i] = at != null ? at.getTime() : null;
        }

        long now = System.currentTimeMillis();
        List<RestorePlan.Action> actions = RestorePlan.decide(times, now);

        List<LocalNotification> toSchedule = new ArrayList<>();
        List<LocalNotification> rewritten = new ArrayList<>();
        for (int i = 0; i < saved.size(); i++) {
            LocalNotification notification = saved.get(i);
            switch (actions.get(i)) {
                case KEEP:
                    toSchedule.add(notification);
                    break;
                case DELIVER_NOW: {
                    // The plugin does not schedule a time that is already past, so the one kept is
                    // moved a few seconds ahead, as the plugin's own receiver did for all of them.
                    LocalNotificationSchedule schedule = notification.getSchedule();
                    schedule.setAt(new Date(now + DELIVER_DELAY_MS));
                    notification.setSchedule(schedule);
                    rewritten.add(notification);
                    toSchedule.add(notification);
                    break;
                }
                case DROP:
                default:
                    // Forget it, so it does not pile up in storage or come back at the next start.
                    storage.deleteNotification(savedIds.get(i));
                    break;
            }
        }

        if (!rewritten.isEmpty()) {
            storage.appendNotifications(rewritten);
        }

        CapConfig config = CapConfig.loadDefault(context);
        LocalNotificationManager manager = new LocalNotificationManager(storage, null, context, config);
        manager.schedule(null, toSchedule);
    }
}
