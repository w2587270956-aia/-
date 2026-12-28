package com.renmai.shouji;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Receives AlarmManager broadcasts and posts the anniversary notification.
 * Works while the app is closed or in the background.
 */
public class ReminderAlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        ReminderScheduler.handleAlarm(context, intent);
    }
}
