import test from 'node:test';
import assert from 'node:assert';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'todo-export-test-'));
process.env.DATA_DIR = tmpDir;

const { initDb, db } = await import('../src/db.js');
const { hashPassword } = await import('../src/auth.js');
const { default: authRoutes } = await import('../src/routes/auth.js');
const { buildUserExportPayload } = await import('../src/exportData.js');

test('POST /api/v1/auth/export verifies credentials and exports only that user data', async () => {
  await initDb();

  const userId = randomUUID();
  const otherUserId = randomUUID();
  const username = `export_${userId.slice(0, 8)}`;
  const email = `${username}@example.com`;
  const password = 'ExportTest!123';
  const passwordHash = await hashPassword(password);
  const now = new Date().toISOString();

  await db.prepare(`
    INSERT INTO users (id, email, username, password_hash, display_name, time_zone, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(userId, email, username, passwordHash, 'Export User', 'UTC', now, now);

  await db.prepare(`
    INSERT INTO users (id, email, username, password_hash, display_name, time_zone, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(otherUserId, `other_${otherUserId.slice(0, 8)}@example.com`, `other_${otherUserId.slice(0, 8)}`, passwordHash, 'Other User', 'UTC', now, now);

  const taskId = randomUUID();
  const otherTaskId = randomUUID();
  await db.prepare(`
    INSERT INTO tasks (id, user_id, title, status, created_at, updated_at)
    VALUES (?, ?, ?, 'INBOX', ?, ?)
  `).run(taskId, userId, 'My exported task', now, now);

  await db.prepare(`
    INSERT INTO tasks (id, user_id, title, status, created_at, updated_at)
    VALUES (?, ?, ?, 'INBOX', ?, ?)
  `).run(otherTaskId, otherUserId, 'Other user task', now, now);

  const app = express();
  app.use(express.json());
  app.use('/api/v1/auth', authRoutes);
  app.use((err, req, res, _next) => {
    res.status(err.status || 500).json({ error: { code: err.code || 'ERROR', message: err.message } });
  });

  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });

  try {
    const { port } = server.address();
    const baseUrl = `http://127.0.0.1:${port}/api/v1/auth/export`;

    // 1. Missing credentials -> 400
    const missingRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: username })
    });
    assert.strictEqual(missingRes.status, 400);

    // 2. Wrong password -> 401
    const badRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: username, password: 'WrongPassword!1' })
    });
    assert.strictEqual(badRes.status, 401);

    // 3. Valid credentials -> 200 with attachment header and scoped payload
    const okRes = await fetch(baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: username, password })
    });
    assert.strictEqual(okRes.status, 200);
    const disposition = okRes.headers.get('content-disposition') || '';
    assert.match(disposition, /attachment; filename="productivity-backup-/);

    const data = await okRes.json();
    assert.strictEqual(data.user.id, userId);
    assert.strictEqual(data.user.password_hash, undefined);
    assert.ok(Array.isArray(data.tasks));
    assert.strictEqual(data.tasks.length, 1);
    assert.strictEqual(data.tasks[0].id, taskId);

    // Direct helper check
    const directPayload = await buildUserExportPayload(userId);
    assert.strictEqual(directPayload.tasks.length, 1);
    assert.strictEqual(directPayload.tasks[0].title, 'My exported task');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
