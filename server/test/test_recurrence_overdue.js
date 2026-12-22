import test from 'node:test';
import assert from 'node:assert/strict';
import { isTaskOverdue, localDateKey } from '../src/recurrence.js';

const daily = (completions, dueAt = '2026-12-20T09:00:00') => ({
  status: 'TODO',
  dueAt,
  recurrenceType: 'DAILY',
  recurrenceDays: [],
  recurrenceCompletions: completions
});

test('a daily task past its start stays overdue until that day is completed', () => {
  const now = new Date(2026, 11, 22, 15, 0, 0);
  assert.equal(isTaskOverdue(daily([]), now), true);
  assert.equal(isTaskOverdue(daily([localDateKey(now)]), now), false);
});

test('completing today clears a daily task even before today\'s scheduled time', () => {
  const now = new Date(2026, 11, 22, 7, 0, 0);
  // 9:00 has not arrived, so the open occurrence is yesterday.
  assert.equal(isTaskOverdue(daily([]), now), true);
  assert.equal(isTaskOverdue(daily(['2026-12-22']), now), false);
  // Yesterday's occurrence is done, and today's has not come due yet.
  assert.equal(isTaskOverdue(daily(['2026-12-21']), now), false);
});

test('one-off tasks still use status and due time', () => {
  const now = new Date(2026, 11, 22, 15, 0, 0);
  const past = { status: 'TODO', dueAt: '2026-12-21T09:00:00', recurrenceType: 'NONE', recurrenceCompletions: [] };
  assert.equal(isTaskOverdue(past, now), true);
  assert.equal(isTaskOverdue({ ...past, status: 'COMPLETED' }, now), false);
  assert.equal(isTaskOverdue({ ...past, dueAt: '2026-12-23T09:00:00' }, now), false);
});

test('a weekly task is overdue only for a missed selected day', () => {
  // 2026-12-22 is a Tuesday. Task repeats Monday (1).
  const now = new Date(2026, 11, 22, 15, 0, 0);
  const weekly = {
    status: 'TODO',
    dueAt: '2026-12-14T09:00:00',
    recurrenceType: 'WEEKLY',
    recurrenceDays: [1],
    recurrenceCompletions: []
  };
  assert.equal(isTaskOverdue(weekly, now), true);
  assert.equal(isTaskOverdue({ ...weekly, recurrenceCompletions: ['2026-12-21'] }, now), false);
});

test('a daily task that has not started yet is not overdue', () => {
  const now = new Date(2026, 11, 22, 15, 0, 0);
  assert.equal(isTaskOverdue(daily([], '2026-12-23T09:00:00'), now), false);
});
