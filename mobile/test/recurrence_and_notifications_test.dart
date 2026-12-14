import 'package:flutter_test/flutter_test.dart';
import 'package:intelligent_todo/models/task.dart';
import 'package:intelligent_todo/services/notification_service.dart';

void main() {
  group('Task recurrence logic', () {
    test('DAILY task occurs on start day and future days, tracks per-day completion', () {
      final t = Task(
        id: 't1',
        userId: 'u1',
        title: 'Morning Standup',
        status: 'TODO',
        dueAt: '2026-12-14T09:00:00',
        recurrenceType: 'DAILY',
        recurrenceCompletions: const ['2026-12-14'],
        createdAt: '2026-12-14T00:00:00Z',
        updatedAt: '2026-12-14T00:00:00Z',
      );

      final parsed = DateTime.parse(t.dueAt!);
      expect(t.occursOnDate(DateTime(2026, 12, 13), parsed), isFalse);
      expect(t.occursOnDate(DateTime(2026, 12, 14), parsed), isTrue);
      expect(t.occursOnDate(DateTime(2026, 12, 15), parsed), isTrue);
      expect(t.isCompletedOnDate('2026-12-14'), isTrue);
      expect(t.isCompletedOnDate('2026-12-15'), isFalse);
      expect(t.recurrenceLabel, 'Daily');
    });

    test('WEEKLY task occurs only on selected weekdays', () {
      // 2026-12-14 is Monday (JS weekday 1). Select Mon (1) and Wed (3).
      final t = Task(
        id: 't2',
        userId: 'u1',
        title: 'Gym',
        status: 'TODO',
        dueAt: '2026-12-14T18:00:00',
        recurrenceType: 'WEEKLY',
        recurrenceDays: const [1, 3],
        createdAt: '2026-12-14T00:00:00Z',
        updatedAt: '2026-12-14T00:00:00Z',
      );

      final parsed = DateTime.parse(t.dueAt!);
      expect(t.occursOnDate(DateTime(2026, 12, 14), parsed), isTrue); // Mon
      expect(t.occursOnDate(DateTime(2026, 12, 15), parsed), isFalse); // Tue
      expect(t.occursOnDate(DateTime(2026, 12, 16), parsed), isTrue); // Wed
      expect(t.recurrenceLabel, 'Mon, Wed');
    });
  });

  group('Teams-style pre-task notification planning', () {
    test('schedules pre-meeting alert leadTimeMinutes before scheduled task', () {
      final now = DateTime(2026, 12, 14, 10, 0);
      final oneTime = Task(
        id: 'meet-1',
        userId: 'u1',
        title: 'Design Review',
        status: 'TODO',
        category: 'Work',
        dueAt: '2026-12-14T11:00:00',
        createdAt: '2026-12-14T00:00:00Z',
        updatedAt: '2026-12-14T00:00:00Z',
      );
      final imminent = Task(
        id: 'meet-2',
        userId: 'u1',
        title: 'Quick Sync',
        status: 'TODO',
        dueAt: '2026-12-14T10:05:00',
        createdAt: '2026-12-14T00:00:00Z',
        updatedAt: '2026-12-14T00:00:00Z',
      );

      final plans = computeUpcomingNotificationPlans([oneTime, imminent], now: now, leadTimeMinutes: 15);
      expect(plans.length, 2);

      // Imminent task fires at event time since 15m before is already past
      expect(plans[0].taskId, 'meet-2');
      expect(plans[0].title, 'Starting now: Quick Sync');
      expect(plans[0].fireAt, DateTime(2026, 12, 14, 10, 5));

      // Future task fires 15m before
      expect(plans[1].taskId, 'meet-1');
      expect(plans[1].title, 'Starting in 15 min: Design Review');
      expect(plans[1].fireAt, DateTime(2026, 12, 14, 10, 45));
      expect(plans[1].body, contains('Work'));
    });

    test('schedules daily routine across lookahead days and skips completed dates', () {
      final now = DateTime(2026, 12, 14, 8, 0);
      final routine = Task(
        id: 'daily-1',
        userId: 'u1',
        title: 'Take Vitamins',
        status: 'TODO',
        dueAt: '2026-12-14T09:00:00',
        recurrenceType: 'DAILY',
        recurrenceCompletions: const ['2026-12-14'], // today already done
        createdAt: '2026-12-14T00:00:00Z',
        updatedAt: '2026-12-14T00:00:00Z',
      );

      final plans = computeUpcomingNotificationPlans([routine], now: now, leadTimeMinutes: 15, lookaheadDays: 4);
      // 4 days total, Dec 14 skipped because completed -> 3 plans (Dec 15, 16, 17)
      expect(plans.length, 3);
      expect(plans.first.fireAt, DateTime(2026, 12, 15, 8, 45));
      expect(plans.first.body, contains('Daily'));
    });
  });
}
