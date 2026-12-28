package com.renmai.shouji;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Schedules anniversary reminders with AlarmManager and posts them as system
 * notifications, even when the WebView / app is closed.
 *
 * The web layer stays the source of truth for contact data and calls
 * syncAnniversaries() through the JavaScript bridge whenever contacts or
 * anniversaries change. Native code only stores the reminder list needed to
 * schedule alarms and build notifications.
 */
final class ReminderScheduler {

    static final int REMINDER_HOUR = 9;

    private static final String PREFS = "renmai_reminders";
    private static final String KEY_ITEMS = "items";
    private static final String KEY_NEXT_CODE = "next_code";
    private static final String LAST_PREFIX = "last_";
    private static final String CHANNEL_ID = "anniversary_reminders";
    private static final String CHANNEL_PERIOD_ID = "period_reminders";
    private static final String CHANNEL_TODO_ID = "todo_reminders";
    private static final String ACTION_ALARM = "com.renmai.shouji.REMINDER_ALARM";
    private static final String EXTRA_KEY = "reminder_key";
    private static final String EXTRA_OPEN_ROUTE = "open_route";
    private static final String OPEN_ROUTE_CALENDAR = "#/calendar";
    private static final int TEST_NOTIFICATION_ID = 9999;
    private static final Object LOCK = new Object();
    private static final Pattern DATE_PATTERN = Pattern.compile("^(\\d{4})-(\\d{2})-(\\d{2})$");

    private ReminderScheduler() {
    }

    static final class Reminder {
        String key;
        String kind;
        String contactId;
        String contactName;
        String title;
        String date;
        String startDate;
        int cycle;
        int remindDays;
        int requestCode;
    }

    static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static String clean(String value, int maxLength) {
        if (value == null) return "";
        String cleaned = value.trim();
        if (cleaned.length() > maxLength) cleaned = cleaned.substring(0, maxLength);
        return cleaned;
    }

    private static String todoKind(String value) {
        if ("period".equals(value)) return "period";
        if ("todo".equals(value)) return "todo";
        return "anniversary";
    }

    private static int[] parseDate(String value) {
        if (value == null) return null;
        Matcher matcher = DATE_PATTERN.matcher(value);
        if (!matcher.matches()) return null;
        int year;
        int month;
        int day;
        try {
            year = Integer.parseInt(matcher.group(1));
            month = Integer.parseInt(matcher.group(2));
            day = Integer.parseInt(matcher.group(3));
        } catch (NumberFormatException error) {
            return null;
        }
        if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
        Calendar probe = Calendar.getInstance();
        probe.clear();
        probe.set(year, month - 1, day);
        if (probe.get(Calendar.YEAR) != year || probe.get(Calendar.MONTH) != month - 1
            || probe.get(Calendar.DAY_OF_MONTH) != day) {
            return null;
        }
        return new int[]{year, month, day};
    }

    private static boolean isLeapYear(int year) {
        return (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0);
    }

    private static long occurrenceMillis(int originalYear, int month, int day, int targetYear) {
        if (targetYear < originalYear) return -1L;
        int observedDay = day;
        if (month == 2 && day == 29 && !isLeapYear(targetYear)) observedDay = 28;
        Calendar calendar = Calendar.getInstance();
        calendar.clear();
        calendar.set(targetYear, month - 1, observedDay, REMINDER_HOUR, 0, 0);
        return calendar.getTimeInMillis();
    }

    private static String pad2(int value) {
        return value < 10 ? "0" + value : String.valueOf(value);
    }

    private static String stamp(long millis) {
        Calendar calendar = Calendar.getInstance();
        calendar.setTimeInMillis(millis);
        return calendar.get(Calendar.YEAR) + "-" + pad2(calendar.get(Calendar.MONTH) + 1) + "-" + pad2(calendar.get(Calendar.DAY_OF_MONTH));
    }

    private static long dateAtHourMillis(String date, int hour) {
        int[] ymd = parseDate(date);
        if (ymd == null) return -1L;
        Calendar calendar = Calendar.getInstance();
        calendar.clear();
        calendar.set(ymd[0], ymd[1] - 1, ymd[2], hour, 0, 0);
        return calendar.getTimeInMillis();
    }

    private static String addDays(String date, int days) {
        int[] ymd = parseDate(date);
        if (ymd == null) return "";
        Calendar calendar = Calendar.getInstance();
        calendar.clear();
        calendar.set(ymd[0], ymd[1] - 1, ymd[2] + days);
        return calendar.get(Calendar.YEAR) + "-" + pad2(calendar.get(Calendar.MONTH) + 1) + "-" + pad2(calendar.get(Calendar.DAY_OF_MONTH));
    }

    private static long utcDayMillis(String date) {
        int[] ymd = parseDate(date);
        if (ymd == null) return -1L;
        Calendar calendar = Calendar.getInstance(TimeZone.getTimeZone("UTC"));
        calendar.clear();
        calendar.set(ymd[0], ymd[1] - 1, ymd[2]);
        return calendar.getTimeInMillis();
    }

    private static long daysBetweenDates(String fromDate, String toDate) {
        long from = utcDayMillis(fromDate);
        long to = utcDayMillis(toDate);
        if (from < 0L || to < 0L) return 0L;
        return Math.round((to - from) / 86400000.0);
    }

    private static String monthDayLabel(String date) {
        int[] ymd = parseDate(date);
        if (ymd == null) return "";
        return ymd[1] + "月" + ymd[2] + "日";
    }

    private static boolean matchesOnDate(String date, Calendar day) {
        int[] ymd = parseDate(date);
        if (ymd == null) return false;
        int year = day.get(Calendar.YEAR);
        if (year < ymd[0]) return false;
        if (day.get(Calendar.MONTH) + 1 != ymd[1]) return false;
        Calendar probe = Calendar.getInstance();
        probe.clear();
        probe.set(year, ymd[1] - 1, 1);
        int maxDay = probe.getActualMaximum(Calendar.DAY_OF_MONTH);
        int expectedDay = Math.min(ymd[2], maxDay);
        return day.get(Calendar.DAY_OF_MONTH) == expectedDay;
    }

    private static Intent baseAlarmIntent(Context context) {
        Intent intent = new Intent(context, ReminderAlarmReceiver.class);
        intent.setAction(ACTION_ALARM);
        return intent;
    }

    private static PendingIntent alarmPendingIntent(Context context, Reminder reminder) {
        Intent intent = baseAlarmIntent(context);
        intent.putExtra(EXTRA_KEY, reminder.key);
        return PendingIntent.getBroadcast(
            context, reminder.requestCode, intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static void cancelAlarm(Context context, int requestCode) {
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        PendingIntent existing = PendingIntent.getBroadcast(
            context, requestCode, baseAlarmIntent(context),
            PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (existing != null) {
            alarmManager.cancel(existing);
            existing.cancel();
        }
    }

    /**
     * Inexact but allowed during Doze and does not require the special exact
     * alarm permission. The system may defer delivery slightly for battery
     * optimization, but the reminder still fires on the right day.
     */
    private static void scheduleAt(Context context, Reminder reminder, long triggerAtMillis) {
        if (triggerAtMillis <= 0L) return;
        AlarmManager alarmManager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarmManager == null) return;
        try {
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP, triggerAtMillis, alarmPendingIntent(context, reminder));
        } catch (SecurityException error) {
            // Should not happen for inexact alarms; swallow so scheduling never crashes the app.
        }
    }

    private static long nextTriggerMillis(SharedPreferences preferences, Reminder reminder, long nowMillis) {
        int[] ymd = parseDate(reminder.date);
        if (ymd == null) return -1L;
        Calendar now = Calendar.getInstance();
        now.setTimeInMillis(nowMillis);
        int nowYear = now.get(Calendar.YEAR);
        String today = stamp(nowMillis);

        int startYear = Math.max(nowYear, ymd[0]);
        long occurrence = occurrenceMillis(ymd[0], ymd[1], ymd[2], startYear);
        if (occurrence > 0L) {
            String occurrenceDay = stamp(occurrence);
            if (occurrenceDay.equals(today)) {
                if (occurrence > nowMillis) return occurrence;
                if (!today.equals(preferences.getString(LAST_PREFIX + reminder.key, ""))) {
                    // Anniversary is today and the scheduled 9:00 slot already passed:
                    // deliver shortly after sync instead of skipping the day entirely.
                    return nowMillis + 3000L;
                }
            } else if (occurrence > nowMillis) {
                return occurrence;
            }
        }
        int nextYear = Math.max(nowYear + 1, ymd[0]);
        return occurrenceMillis(ymd[0], ymd[1], ymd[2], nextYear);
    }

    private static String periodStartForToday(String startDate, int cycle, String today) {
        String start = startDate;
        int step = cycle >= 1 && cycle <= 400 ? cycle : 28;
        for (int i = 0; i < 1000 && start.compareTo(today) < 0; i++) {
            start = addDays(start, step);
        }
        return start;
    }

    /**
     * Period reminders repeat every cycle length. The stored date is the next
     * reminder date computed by the web layer; startDate/cycle keep the schedule
     * consistent across later cycles even when the app is not opened.
     */
    private static long nextPeriodTriggerMillis(SharedPreferences preferences, Reminder reminder, long nowMillis) {
        if (parseDate(reminder.date) == null) return -1L;
        String start = parseDate(reminder.startDate) != null ? reminder.startDate : reminder.date;
        int cycle = reminder.cycle >= 1 && reminder.cycle <= 400 ? reminder.cycle : 28;
        int remind = reminder.remindDays >= 0 && reminder.remindDays <= 7 ? reminder.remindDays : 0;
        String today = stamp(nowMillis);
        String last = preferences.getString(LAST_PREFIX + reminder.key, "");
        String cursor = start;
        for (int i = 0; i < 1000; i++) {
            cursor = periodStartForToday(cursor, cycle, today);
            String ideal = addDays(cursor, -remind);
            if (ideal.compareTo(today) < 0) ideal = today;
            long trigger = dateAtHourMillis(ideal, REMINDER_HOUR);
            if (trigger <= 0L) return -1L;
            if (ideal.equals(today)) {
                if (trigger > nowMillis) return trigger;
                if (!today.equals(last)) return nowMillis + 3000L;
                cursor = addDays(cursor, cycle);
                continue;
            }
            return trigger;
        }
        return -1L;
    }

    private static long nextTodoTriggerMillis(SharedPreferences preferences, Reminder reminder, long nowMillis) {
        String date = reminder.date;
        if (date == null || parseDate(date) == null) return -1L;
        String today = stamp(nowMillis);
        if (date.compareTo(today) < 0) return -1L;
        if (date.compareTo(today) > 0) {
            return dateAtHourMillis(date, REMINDER_HOUR);
        }
        long trigger = dateAtHourMillis(date, REMINDER_HOUR);
        if (trigger <= 0L) return -1L;
        if (trigger > nowMillis) return trigger;
        String last = preferences.getString(LAST_PREFIX + reminder.key, "");
        if (!today.equals(last)) return nowMillis + 3000L;
        return -1L;
    }

    private static long computeNextTriggerMillis(SharedPreferences preferences, Reminder reminder, long nowMillis) {
        if (reminder != null && "period".equals(reminder.kind)) {
            return nextPeriodTriggerMillis(preferences, reminder, nowMillis);
        }
        if (reminder != null && "todo".equals(reminder.kind)) {
            return nextTodoTriggerMillis(preferences, reminder, nowMillis);
        }
        return nextTriggerMillis(preferences, reminder, nowMillis);
    }

    private static void scheduleNext(Context context, SharedPreferences preferences, Reminder reminder) {
        long trigger = computeNextTriggerMillis(preferences, reminder, System.currentTimeMillis());
        scheduleAt(context, reminder, trigger);
    }

    private static List<Reminder> loadReminders(SharedPreferences preferences) {
        List<Reminder> reminders = new ArrayList<Reminder>();
        String raw = preferences.getString(KEY_ITEMS, "[]");
        try {
            JSONArray array = new JSONArray(raw);
            for (int i = 0; i < array.length(); i++) {
                JSONObject item = array.optJSONObject(i);
                if (item == null) continue;
                Reminder reminder = new Reminder();
                reminder.key = item.optString("key", "");
                reminder.kind = todoKind(item.optString("kind", ""));
                reminder.contactId = item.optString("contactId", "");
                reminder.contactName = item.optString("contactName", "");
                reminder.title = item.optString("title", "");
                reminder.date = item.optString("date", "");
                reminder.startDate = item.optString("startDate", "");
                reminder.cycle = item.optInt("cycle", 28);
                reminder.remindDays = item.optInt("remindDays", 2);
                reminder.requestCode = item.optInt("requestCode", 0);
                if (reminder.key.isEmpty() || reminder.requestCode <= 0 || parseDate(reminder.date) == null) continue;
                if ("period".equals(reminder.kind)) {
                    if (parseDate(reminder.startDate) == null || reminder.cycle < 1 || reminder.cycle > 400) continue;
                } else if ("todo".equals(reminder.kind)) {
                    if (parseDate(reminder.startDate) == null) continue;
                }
                reminders.add(reminder);
            }
        } catch (Exception error) {
            // Corrupt native cache only affects system notifications; the web app's data is untouched.
        }
        return reminders;
    }

    private static String serialize(List<Reminder> reminders) {
        JSONArray array = new JSONArray();
        for (int i = 0; i < reminders.size(); i++) {
            Reminder reminder = reminders.get(i);
            try {
                JSONObject item = new JSONObject();
                item.put("key", reminder.key);
                item.put("kind", reminder.kind);
                item.put("contactId", reminder.contactId);
                item.put("contactName", reminder.contactName);
                item.put("title", reminder.title);
                item.put("date", reminder.date);
                item.put("startDate", reminder.startDate == null ? "" : reminder.startDate);
                item.put("cycle", reminder.cycle);
                item.put("remindDays", reminder.remindDays);
                item.put("requestCode", reminder.requestCode);
                array.put(item);
            } catch (Exception error) {
                // Skip malformed item.
            }
        }
        return array.toString();
    }

    /**
     * Called from the web layer through the JavaScript bridge with a JSON array:
     * [{ key, contactId, contactName, title, date }]. Replaces the native
     * reminder list, cancels removed alarms and schedules every current item.
     */
    static void sync(Context context, String payload) {
        if (payload == null) return;
        JSONArray array;
        try {
            array = new JSONArray(payload);
        } catch (Exception error) {
            return;
        }
        Context app = context.getApplicationContext();
        synchronized (LOCK) {
            SharedPreferences preferences = prefs(app);
            List<Reminder> oldList = loadReminders(preferences);
            Map<String, Integer> oldCodes = new HashMap<String, Integer>();
            Set<String> usedCodes = new HashSet<String>();
            for (int i = 0; i < oldList.size(); i++) {
                Reminder old = oldList.get(i);
                oldCodes.put(old.key, Integer.valueOf(old.requestCode));
                usedCodes.add(String.valueOf(old.requestCode));
            }

            int nextCode = preferences.getInt(KEY_NEXT_CODE, 6100);
            List<Reminder> nextList = new ArrayList<Reminder>();
            Set<String> newKeys = new HashSet<String>();
            for (int i = 0; i < array.length(); i++) {
                JSONObject object = array.optJSONObject(i);
                if (object == null) continue;
                Reminder reminder = new Reminder();
                reminder.key = clean(object.optString("key", ""), 160);
                reminder.kind = todoKind(object.optString("kind", ""));
                reminder.contactId = clean(object.optString("contactId", ""), 120);
                reminder.contactName = clean(object.optString("contactName", ""), 60);
                reminder.title = clean(object.optString("title", ""), 40);
                reminder.date = clean(object.optString("date", ""), 10);
                reminder.startDate = clean(object.optString("startDate", ""), 10);
                reminder.cycle = object.optInt("cycle", 28);
                reminder.remindDays = object.optInt("remindDays", 2);
                if (reminder.key.isEmpty() || reminder.title.isEmpty() || parseDate(reminder.date) == null) {
                    continue;
                }
                if ("anniversary".equals(reminder.kind) && reminder.contactName.isEmpty()) continue;
                if ("period".equals(reminder.kind)
                    && (reminder.contactName.isEmpty() || parseDate(reminder.startDate) == null
                        || reminder.cycle < 1 || reminder.cycle > 400)) {
                    continue;
                }
                if ("todo".equals(reminder.kind) && parseDate(reminder.startDate) == null) continue;
                if (newKeys.contains(reminder.key)) continue;
                newKeys.add(reminder.key);
                Integer existing = oldCodes.get(reminder.key);
                if (existing != null) {
                    reminder.requestCode = existing.intValue();
                } else {
                    while (usedCodes.contains(String.valueOf(nextCode))) nextCode++;
                    reminder.requestCode = nextCode;
                    usedCodes.add(String.valueOf(nextCode));
                    nextCode++;
                }
                nextList.add(reminder);
            }

            for (int i = 0; i < oldList.size(); i++) {
                Reminder old = oldList.get(i);
                if (!newKeys.contains(old.key)) cancelAlarm(app, old.requestCode);
            }

            SharedPreferences.Editor editor = preferences.edit();
            Map<String, ?> all = preferences.getAll();
            for (String prefKey : new ArrayList<String>(all.keySet())) {
                if (prefKey.startsWith(LAST_PREFIX)) {
                    String reminderKey = prefKey.substring(LAST_PREFIX.length());
                    if (!newKeys.contains(reminderKey)) editor.remove(prefKey);
                }
            }
            editor.putInt(KEY_NEXT_CODE, nextCode);
            editor.putString(KEY_ITEMS, serialize(nextList));
            editor.apply();

            for (int i = 0; i < nextList.size(); i++) {
                scheduleNext(app, preferences, nextList.get(i));
            }
        }
    }

    /**
     * Re-schedules every stored reminder. Called on boot, time/timezone changes
     * and app updates, because alarms do not survive those events.
     */
    static void rescheduleAll(Context context) {
        Context app = context.getApplicationContext();
        synchronized (LOCK) {
            SharedPreferences preferences = prefs(app);
            List<Reminder> reminders = loadReminders(preferences);
            for (int i = 0; i < reminders.size(); i++) {
                scheduleNext(app, preferences, reminders.get(i));
            }
        }
    }

    /**
     * Handles an alarm fired by AlarmManager (app may be closed or in the background).
     */
    static void handleAlarm(Context context, Intent intent) {
        if (intent == null) return;
        String key = intent.getStringExtra(EXTRA_KEY);
        if (key == null || key.isEmpty()) return;
        Context app = context.getApplicationContext();
        synchronized (LOCK) {
            SharedPreferences preferences = prefs(app);
            List<Reminder> reminders = loadReminders(preferences);
            Reminder target = null;
            for (int i = 0; i < reminders.size(); i++) {
                if (key.equals(reminders.get(i).key)) {
                    target = reminders.get(i);
                    break;
                }
            }
            if (target == null) return;

            long now = System.currentTimeMillis();
            Calendar today = Calendar.getInstance();
            today.setTimeInMillis(now);
            String todayStamp = stamp(now);
            boolean alreadyNotified = todayStamp.equals(preferences.getString(LAST_PREFIX + target.key, ""));

            if ("todo".equals(target.kind)) {
                boolean dueToday = todayStamp.equals(target.date);
                if (dueToday && !alreadyNotified) {
                    if (areNotificationsEnabled(app)) {
                        createChannels(app);
                        showTodoNotification(app, target);
                        preferences.edit().putString(LAST_PREFIX + target.key, todayStamp).apply();
                    }
                }
                // 待办只提醒一次；不重新排期。
                return;
            }

            if ("period".equals(target.kind)) {
                String base = parseDate(target.startDate) != null ? target.startDate : target.date;
                int cycle = target.cycle >= 1 && target.cycle <= 400 ? target.cycle : 28;
                int remind = target.remindDays >= 0 && target.remindDays <= 7 ? target.remindDays : 0;
                String cycleStart = periodStartForToday(base, cycle, todayStamp);
                long daysUntil = daysBetweenDates(todayStamp, cycleStart);
                String windowStart = addDays(cycleStart, -remind);
                String lastNotified = preferences.getString(LAST_PREFIX + target.key, "");
                boolean alreadyThisCycle = !lastNotified.isEmpty() && lastNotified.compareTo(windowStart) >= 0;
                boolean dueToday = daysUntil >= 0L && daysUntil <= remind;
                if (dueToday && !alreadyThisCycle) {
                    if (areNotificationsEnabled(app)) {
                        createChannels(app);
                        showPeriodNotification(app, target, cycleStart);
                        preferences.edit().putString(LAST_PREFIX + target.key, todayStamp).apply();
                        scheduleNext(app, preferences, target);
                    } else {
                        // No permission: skip this cycle instead of looping every few seconds.
                        String nextStart = addDays(cycleStart, cycle);
                        String nextDate = addDays(nextStart, -remind);
                        scheduleAt(app, target, dateAtHourMillis(nextDate, REMINDER_HOUR));
                    }
                } else {
                    scheduleNext(app, preferences, target);
                }
                return;
            }

            boolean dueToday = matchesOnDate(target.date, today);

            if (dueToday && !alreadyNotified) {
                if (areNotificationsEnabled(app)) {
                    createChannels(app);
                    showAnniversaryNotification(app, target);
                    preferences.edit().putString(LAST_PREFIX + target.key, todayStamp).apply();
                    scheduleNext(app, preferences, target);
                } else {
                    // No permission or notifications disabled: do not loop every few seconds.
                    // Try again next year; when the user opens the app, the web layer re-syncs
                    // and can still deliver today's reminder after permission is granted.
                    int[] ymd = parseDate(target.date);
                    if (ymd != null) {
                        int nextYear = Math.max(today.get(Calendar.YEAR) + 1, ymd[0]);
                        scheduleAt(app, target, occurrenceMillis(ymd[0], ymd[1], ymd[2], nextYear));
                    }
                }
            } else {
                // Late/early delivery or duplicate alarm: just schedule the next occurrence.
                scheduleNext(app, preferences, target);
            }
        }
    }

    static void createChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (manager.getNotificationChannel(CHANNEL_ID) == null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "纪念日提醒", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("在联系人纪念日当天提醒你送上问候");
            channel.enableVibration(true);
            manager.createNotificationChannel(channel);
        }
        if (manager.getNotificationChannel(CHANNEL_PERIOD_ID) == null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_PERIOD_ID, "生理期提醒", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("在联系人生理期到来前提醒你提前准备");
            channel.enableVibration(true);
            manager.createNotificationChannel(channel);
        }
        if (manager.getNotificationChannel(CHANNEL_TODO_ID) == null) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL_TODO_ID, "待办提醒", NotificationManager.IMPORTANCE_HIGH);
            channel.setDescription("在待办到期前提醒你处理");
            channel.enableVibration(true);
            manager.createNotificationChannel(channel);
        }
    }

    /**
     * True when the app is allowed to post notifications and neither reminder
     * channel has been disabled by the user.
     */
    static boolean areNotificationsEnabled(Context context) {
        Context app = context.getApplicationContext();
        if (Build.VERSION.SDK_INT >= 33
            && app.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        NotificationManager manager = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && !manager.areNotificationsEnabled()) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            createChannels(app);
            NotificationChannel anniversary = manager.getNotificationChannel(CHANNEL_ID);
            if (anniversary != null && anniversary.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
            NotificationChannel period = manager.getNotificationChannel(CHANNEL_PERIOD_ID);
            if (period != null && period.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
            NotificationChannel todo = manager.getNotificationChannel(CHANNEL_TODO_ID);
            if (todo != null && todo.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        }
        return true;
    }

    private static PendingIntent openRoutePendingIntent(Context context, String route, int requestCode) {
        Intent open = new Intent(context, MainActivity.class);
        open.setAction(Intent.ACTION_MAIN);
        open.addCategory(Intent.CATEGORY_LAUNCHER);
        open.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        open.putExtra(EXTRA_OPEN_ROUTE, route);
        return PendingIntent.getActivity(
            context, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static PendingIntent openCalendarPendingIntent(Context context) {
        return openRoutePendingIntent(context, OPEN_ROUTE_CALENDAR, 7100);
    }

    private static String contactRoute(String contactId) {
        if (contactId != null && contactId.matches("^[A-Za-z0-9_-]{1,120}$")) {
            return "#/contacts/" + contactId;
        }
        return OPEN_ROUTE_CALENDAR;
    }

    @SuppressWarnings("deprecation")
    private static Notification buildNotification(Context context, String channelId, String title, String text, PendingIntent contentIntent) {
        Notification.Builder builder;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            builder = new Notification.Builder(context, channelId);
        } else {
            builder = new Notification.Builder(context);
        }
        builder.setSmallIcon(R.drawable.ic_stat_reminder)
            .setColor(0xFF1F5C54)
            .setContentTitle(title)
            .setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text))
            .setAutoCancel(true)
            .setContentIntent(contentIntent)
            .setWhen(System.currentTimeMillis())
            .setShowWhen(true);
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            builder.setPriority(Notification.PRIORITY_HIGH);
            builder.setDefaults(Notification.DEFAULT_ALL);
        }
        return builder.build();
    }

    private static void showAnniversaryNotification(Context context, Reminder reminder) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        String title = "今天是 " + reminder.contactName + " 的" + reminder.title;
        String text = "记得送上一句问候，别让重要的日子悄悄过去。点开查看纪念日日历。";
        try {
            manager.notify(reminder.requestCode, buildNotification(
                context, CHANNEL_ID, title, text, openCalendarPendingIntent(context)));
        } catch (SecurityException error) {
            // Permission revoked between check and notify.
        }
    }

    private static void showPeriodNotification(Context context, Reminder reminder, String startDate) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        String today = stamp(System.currentTimeMillis());
        String start = parseDate(startDate) != null ? startDate : reminder.date;
        long daysUntil = daysBetweenDates(today, start);
        String startLabel = monthDayLabel(start);
        String timing;
        if (daysUntil == 0L) {
            timing = "预计今天开始，记得多关心一下。";
        } else if (daysUntil == 1L) {
            timing = "预计明天（" + startLabel + "）开始，记得提前准备。";
        } else if (daysUntil > 1L) {
            timing = "预计 " + daysUntil + " 天后（" + startLabel + "）开始，记得提前准备。";
        } else {
            timing = "原定 " + startLabel + " 开始，记得关心一下。";
        }
        String title = reminder.contactName + " 的生理期可能快到了";
        String text = timing + "点开查看生理期日历。";
        try {
            manager.notify(reminder.requestCode, buildNotification(
                context, CHANNEL_PERIOD_ID, title, text,
                openRoutePendingIntent(context, contactRoute(reminder.contactId), 100000 + reminder.requestCode)));
        } catch (SecurityException error) {
            // Permission revoked between check and notify.
        }
    }

    private static void showTodoNotification(Context context, Reminder reminder) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        String today = stamp(System.currentTimeMillis());
        String due = parseDate(reminder.startDate) != null ? reminder.startDate : reminder.date;
        long daysUntil = daysBetweenDates(today, due);
        String dueLabel = monthDayLabel(due);
        String timing;
        if (daysUntil == 0L) {
            timing = "今天到期，记得处理。";
        } else if (daysUntil == 1L) {
            timing = "明天（" + dueLabel + "）到期，记得处理。";
        } else if (daysUntil > 1L) {
            timing = "还有 " + daysUntil + " 天到期（" + dueLabel + "），记得处理。";
        } else {
            timing = "原定 " + dueLabel + " 到期，记得处理。";
        }
        String title = "待办提醒：" + reminder.title;
        String text = timing + "点开查看待办列表。";
        try {
            manager.notify(reminder.requestCode, buildNotification(
                context, CHANNEL_TODO_ID, title, text,
                openRoutePendingIntent(context, "#/todos", 200000 + reminder.requestCode)));
        } catch (SecurityException error) {
            // Permission revoked between check and notify.
        }
    }

    static boolean showTestNotification(Context context) {
        Context app = context.getApplicationContext();
        createChannels(app);
        if (!areNotificationsEnabled(app)) return false;
        NotificationManager manager = (NotificationManager) app.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return false;
        try {
            manager.notify(
                TEST_NOTIFICATION_ID,
                buildNotification(app, CHANNEL_ID, "人脉助手 · 通知测试",
                    "系统通知已开启，纪念日、生理期与待办提醒会在这里通知你。", openCalendarPendingIntent(app)));
            return true;
        } catch (SecurityException error) {
            return false;
        }
    }

    static String getStatusJson(Context context) {
        Context app = context.getApplicationContext();
        String permission = areNotificationsEnabled(app) ? "granted" : "denied";
        int scheduled = 0;
        synchronized (LOCK) {
            scheduled = loadReminders(prefs(app)).size();
        }
        try {
            JSONObject status = new JSONObject();
            status.put("native", true);
            status.put("permission", permission);
            status.put("scheduled", scheduled);
            status.put("hour", REMINDER_HOUR);
            return status.toString();
        } catch (Exception error) {
            return "{\"native\":true,\"permission\":\"" + permission + "\",\"scheduled\":" + scheduled + ",\"hour\":" + REMINDER_HOUR + "}";
        }
    }
}
