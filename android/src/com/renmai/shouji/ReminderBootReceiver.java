package com.renmai.shouji;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Restores anniversary alarms after reboot, time/timezone changes and app updates,
 * because Android clears or shifts alarms on those events.
 */
public class ReminderBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        ReminderScheduler.rescheduleAll(context);
    }
}
