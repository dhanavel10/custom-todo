/** Local calendar-day helpers for repeating tasks. Mirrors client/src/lib/date.ts. */

export function localDateKey(d = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function addDays(d, n) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function isRecurringTask(task) {
  return !!task.recurrenceType && task.recurrenceType !== 'NONE';
}

export function taskOccursOnDay(task, day) {
  const rec = task.recurrenceType || 'NONE';
  if (rec === 'NONE') {
    if (!task.dueAt) return false;
    const due = new Date(task.dueAt);
    if (isNaN(due.getTime())) return false;
    return startOfDay(due).getTime() === startOfDay(day).getTime();
  }
  if (task.dueAt) {
    const start = startOfDay(new Date(task.dueAt));
    if (isNaN(start.getTime()) || startOfDay(day).getTime() < start.getTime()) return false;
  }
  if (rec === 'DAILY') return true;
  if (rec === 'WEEKLY') return Array.isArray(task.recurrenceDays) && task.recurrenceDays.includes(day.getDay());
  return false;
}

export function isTaskDoneOnDay(task, dateKey) {
  if (!isRecurringTask(task)) return task.status === 'COMPLETED';
  return Array.isArray(task.recurrenceCompletions) && task.recurrenceCompletions.includes(dateKey);
}

export function latestDueOccurrence(task, now = new Date()) {
  if (!task.dueAt || !isRecurringTask(task)) return null;
  const start = startOfDay(new Date(task.dueAt));
  if (isNaN(start.getTime())) return null;
  let day = startOfDay(now);
  for (let i = 0; i < 400 && day.getTime() >= start.getTime(); i++) {
    if (taskOccursOnDay(task, day)) {
      const due = new Date(task.dueAt);
      const inst = new Date(day);
      inst.setHours(due.getHours(), due.getMinutes(), due.getSeconds(), due.getMilliseconds());
      if (inst.getTime() <= now.getTime()) return inst;
    }
    day = addDays(day, -1);
  }
  return null;
}

export function isTaskOverdue(task, now = new Date()) {
  if (task.status === 'COMPLETED' || task.status === 'ARCHIVED') return false;
  if (!task.dueAt) return false;
  const due = new Date(task.dueAt);
  if (isNaN(due.getTime())) return false;
  if (!isRecurringTask(task)) return due.getTime() < now.getTime();

  const todayKey = localDateKey(now);
  if (taskOccursOnDay(task, now) && isTaskDoneOnDay(task, todayKey)) return false;

  const latest = latestDueOccurrence(task, now);
  if (!latest) return false;
  return !isTaskDoneOnDay(task, localDateKey(latest));
}
