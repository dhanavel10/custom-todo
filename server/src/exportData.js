import { db } from './db.js';

/**
 * Collects all account data for a given user ID into a portable JSON backup payload.
 */
export async function buildUserExportPayload(userId) {
  const [
    user,
    preferences,
    captures,
    tasks,
    notes,
    reminders,
    notifications,
    plans,
    planItems,
    csvFiles
  ] = await Promise.all([
    db.prepare(
      'SELECT id, email, username, display_name as displayName, avatar_url as avatarUrl, time_zone as timeZone, created_at as createdAt FROM users WHERE id = ?'
    ).get(userId),
    db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(userId),
    db.prepare('SELECT * FROM captures WHERE user_id = ? ORDER BY created_at DESC').all(userId),
    db.prepare('SELECT * FROM tasks WHERE user_id = ? ORDER BY created_at DESC').all(userId),
    db.prepare('SELECT * FROM notes WHERE user_id = ? ORDER BY created_at DESC').all(userId),
    db.prepare('SELECT * FROM reminders WHERE user_id = ? ORDER BY created_at DESC').all(userId),
    db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC').all(userId),
    db.prepare('SELECT * FROM plans WHERE user_id = ? ORDER BY created_at DESC').all(userId),
    db.prepare('SELECT * FROM plan_items WHERE user_id = ? ORDER BY scheduled_at ASC').all(userId),
    db.prepare('SELECT * FROM csv_files WHERE user_id = ? ORDER BY updated_at DESC').all(userId)
  ]);

  return {
    exportedAt: new Date().toISOString(),
    version: '1.0',
    user,
    preferences,
    captures,
    tasks,
    notes,
    reminders,
    notifications,
    plans,
    planItems,
    csvFiles
  };
}

/**
 * Writes the export payload as a downloadable JSON attachment.
 */
export function sendExportJsonResponse(res, payload) {
  const safeLabel = (payload?.user?.username || 'account').replace(/[^a-z0-9_-]/gi, '');
  const dateStamp = new Date().toISOString().slice(0, 10);
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="productivity-backup-${safeLabel}-${dateStamp}.json"`);
  res.json(payload);
}
