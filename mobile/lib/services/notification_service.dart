import 'dart:io' show Platform;
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:intl/intl.dart';
import 'package:timezone/data/latest_all.dart' as tz_data;
import 'package:timezone/timezone.dart' as tz;
import '../models/task.dart';
import '../widgets/ui.dart';

class ScheduledNotificationPlan {
  final int id;
  final String taskId;
  final String title;
  final String body;
  final DateTime fireAt;
  final DateTime eventAt;

  const ScheduledNotificationPlan({
    required this.id,
    required this.taskId,
    required this.title,
    required this.body,
    required this.fireAt,
    required this.eventAt,
  });
}

/// Computes Teams-style pre-task notification plans for upcoming scheduled and routine tasks.
List<ScheduledNotificationPlan> computeUpcomingNotificationPlans(
  List<Task> tasks, {
  DateTime? now,
  int leadTimeMinutes = 15,
  int lookaheadDays = 7,
}) {
  final current = now ?? DateTime.now();
  final lead = leadTimeMinutes.clamp(0, 120);
  final plans = <ScheduledNotificationPlan>[];
  final timeFmt = DateFormat('h:mm a');

  int stableId(String taskId, String suffix) {
    // Positive 31-bit deterministic int ID
    return ('$taskId:$suffix'.hashCode & 0x7fffffff);
  }

  void addOccurrence(Task task, DateTime eventLocal, String suffix) {
    if (!eventLocal.isAfter(current)) return;

    final preAlertAt = eventLocal.subtract(Duration(minutes: lead));
    final fireAt = (lead > 0 && preAlertAt.isAfter(current)) ? preAlertAt : eventLocal;
    final minsBefore = eventLocal.difference(fireAt).inMinutes;

    final title = minsBefore > 0
        ? 'Starting in $minsBefore min: ${task.title}'
        : 'Starting now: ${task.title}';

    final parts = <String>['Scheduled for ${timeFmt.format(eventLocal)}'];
    if (task.recurrenceLabel != null) parts.add(task.recurrenceLabel!);
    if (task.category != null && task.category!.isNotEmpty) parts.add(task.category!);

    plans.add(ScheduledNotificationPlan(
      id: stableId(task.id, suffix),
      taskId: task.id,
      title: title,
      body: parts.join(' · '),
      fireAt: fireAt,
      eventAt: eventLocal,
    ));
  }

  final todayStart = DateTime(current.year, current.month, current.day);

  for (final task in tasks) {
    if (task.status == 'ARCHIVED') continue;
    final parsedDue = parseDate(task.dueAt);
    if (parsedDue == null) continue;
    final dueLocal = parsedDue.toLocal();

    if (!task.isRecurring) {
      if (task.isCompleted) continue;
      addOccurrence(task, dueLocal, 'once');
      continue;
    }

    for (var offset = 0; offset < lookaheadDays; offset++) {
      final day = todayStart.add(Duration(days: offset));
      if (!task.occursOnDate(day, dueLocal)) continue;
      final dateKey = DateFormat('yyyy-MM-dd').format(day);
      if (task.isCompletedOnDate(dateKey)) continue;

      final occurrence = DateTime(day.year, day.month, day.day, dueLocal.hour, dueLocal.minute);
      addOccurrence(task, occurrence, dateKey);
    }
  }

  plans.sort((a, b) => a.fireAt.compareTo(b.fireAt));
  return plans;
}

class NotificationService {
  static final NotificationService _instance = NotificationService._internal();
  factory NotificationService() => _instance;
  NotificationService._internal();

  static const _channelId = 'scheduled_tasks_channel';
  static const _channelName = 'Scheduled Task Reminders';
  static const _channelDesc = 'Pre-task alerts before scheduled tasks and daily routines';

  final FlutterLocalNotificationsPlugin _plugin = FlutterLocalNotificationsPlugin();
  bool _initialized = false;
  int _lastLeadTimeMinutes = 15;
  bool _enabled = true;

  int get leadTimeMinutes => _lastLeadTimeMinutes;

  Future<void> init() async {
    if (_initialized || kIsWeb) return;
    try {
      tz_data.initializeTimeZones();
      const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
      const darwinInit = DarwinInitializationSettings(
        requestAlertPermission: true,
        requestBadgePermission: true,
        requestSoundPermission: true,
      );
      const linuxInit = LinuxInitializationSettings(defaultActionName: 'Open');

      await _plugin.initialize(
        const InitializationSettings(
          android: androidInit,
          iOS: darwinInit,
          macOS: darwinInit,
          linux: linuxInit,
        ),
      );
      _initialized = true;
      await requestPermissions();
    } catch (e) {
      debugPrint('NotificationService init skipped: $e');
    }
  }

  Future<void> requestPermissions() async {
    if (!_initialized || kIsWeb) return;
    try {
      if (Platform.isAndroid) {
        final android = _plugin.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
        await android?.requestNotificationsPermission();
        await android?.requestExactAlarmsPermission();
      } else if (Platform.isIOS) {
        final ios = _plugin.resolvePlatformSpecificImplementation<IOSFlutterLocalNotificationsPlugin>();
        await ios?.requestPermissions(alert: true, badge: true, sound: true);
      }
    } catch (e) {
      debugPrint('Notification permission request failed: $e');
    }
  }

  Future<void> syncScheduledTaskNotifications(
    List<Task> tasks, {
    int? leadTimeMinutes,
    bool? enabled,
  }) async {
    if (leadTimeMinutes != null) _lastLeadTimeMinutes = leadTimeMinutes;
    if (enabled != null) _enabled = enabled;
    if (!_initialized || kIsWeb) return;

    try {
      await _plugin.cancelAll();
      if (!_enabled) return;

      final plans = computeUpcomingNotificationPlans(
        tasks,
        leadTimeMinutes: _lastLeadTimeMinutes,
      );

      // Android allows up to 500 concurrent alarms; cap at 64 upcoming alerts.
      for (final plan in plans.take(64)) {
        final tzTime = tz.TZDateTime.from(plan.fireAt, tz.local);
        final details = NotificationDetails(
          android: AndroidNotificationDetails(
            _channelId,
            _channelName,
            channelDescription: _channelDesc,
            importance: Importance.max,
            priority: Priority.high,
            category: AndroidNotificationCategory.event,
            visibility: NotificationVisibility.public,
            ticker: plan.title,
          ),
          iOS: const DarwinNotificationDetails(
            presentAlert: true,
            presentBadge: true,
            presentSound: true,
            interruptionLevel: InterruptionLevel.timeSensitive,
          ),
        );

        await _plugin.zonedSchedule(
          plan.id,
          plan.title,
          plan.body,
          tzTime,
          details,
          androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
          uiLocalNotificationDateInterpretation: UILocalNotificationDateInterpretation.absoluteTime,
          payload: plan.taskId,
        );
      }
    } catch (e) {
      debugPrint('Failed to sync scheduled task notifications: $e');
    }
  }
}
