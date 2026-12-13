import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { parseCsv, serializeCsv, sanitizeCsvName, normalizeCsvPayload } from '../src/csv.js';
import { db } from '../src/db.js';

test('CSV parser and serializer handle RFC 4180 quotes, commas, and newlines', () => {
  const input = '\uFEFFName,Role,Bio\r\n"Doe, Jane",Engineer,"Loves ""TypeScript""\nand CSVs"\r\nBob,PM,Simple';
  const parsed = parseCsv(input);

  assert.deepEqual(parsed.headers, ['Name', 'Role', 'Bio']);
  assert.deepEqual(parsed.rows, [
    ['Doe, Jane', 'Engineer', 'Loves "TypeScript"\nand CSVs'],
    ['Bob', 'PM', 'Simple']
  ]);

  const roundTrip = serializeCsv(parsed.headers, parsed.rows);
  const reparsed = parseCsv(roundTrip);
  assert.deepEqual(reparsed, parsed);
});

test('CSV parser rejects unclosed quoted fields', () => {
  assert.throws(() => parseCsv('a,b\n"unclosed,2'), /unclosed quoted field/i);
});

test('sanitizeCsvName keeps names closed to app scope without path traversal', () => {
  assert.equal(sanitizeCsvName('budget'), 'budget.csv');
  assert.equal(sanitizeCsvName('  ../../etc/passwd  '), 'passwd.csv');
  assert.equal(sanitizeCsvName('C:\\secret\\tasks.csv'), 'tasks.csv');
  assert.equal(sanitizeCsvName('   '), '');
});

test('csv_files table supports create, modify, delete, and strict user-scope isolation', async () => {
  const userA = `test-user-a-${randomUUID()}`;
  const userB = `test-user-b-${randomUUID()}`;
  const csvId = randomUUID();
  const now = new Date().toISOString();

  await db.prepare(`
    INSERT INTO users (id, email, password_hash, display_name, time_zone, created_at, updated_at)
    VALUES (?, ?, 'hash', 'User A', 'UTC', ?, ?)
  `).run(userA, `${userA}@example.com`, now, now);

  await db.prepare(`
    INSERT INTO users (id, email, password_hash, display_name, time_zone, created_at, updated_at)
    VALUES (?, ?, 'hash', 'User B', 'UTC', ?, ?)
  `).run(userB, `${userB}@example.com`, now, now);

  try {
    const initial = normalizeCsvPayload({
      headers: ['Item', 'Amount'],
      rows: [['Coffee', '4.50'], ['Notebook', '12.00']]
    });

    await db.prepare(`
      INSERT INTO csv_files (id, user_id, name, description, content, row_count, col_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(csvId, userA, 'expenses.csv', 'Daily expenses', initial.content, initial.rowCount, initial.colCount, now, now);

    // User A can read; User B cannot
    const rowForA = await db.prepare('SELECT * FROM csv_files WHERE id = ? AND user_id = ?').get(csvId, userA);
    const rowForB = await db.prepare('SELECT * FROM csv_files WHERE id = ? AND user_id = ?').get(csvId, userB);
    assert.ok(rowForA);
    assert.equal(rowForA.row_count, 2);
    assert.equal(rowForB, undefined);

    // Modify by User A
    const updated = normalizeCsvPayload({
      headers: ['Item', 'Amount', 'Category'],
      rows: [['Coffee', '4.50', 'Food']]
    });
    await db.prepare(`
      UPDATE csv_files SET content = ?, row_count = ?, col_count = ?, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(updated.content, updated.rowCount, updated.colCount, new Date().toISOString(), csvId, userA);

    const modified = await db.prepare('SELECT * FROM csv_files WHERE id = ? AND user_id = ?').get(csvId, userA);
    assert.equal(modified.row_count, 1);
    assert.equal(modified.col_count, 3);

    // User B cannot delete User A's file
    const delByB = await db.prepare('DELETE FROM csv_files WHERE id = ? AND user_id = ?').run(csvId, userB);
    assert.equal(delByB.changes, 0);

    // User A deletes it
    const delByA = await db.prepare('DELETE FROM csv_files WHERE id = ? AND user_id = ?').run(csvId, userA);
    assert.equal(delByA.changes, 1);
  } finally {
    await db.prepare('DELETE FROM users WHERE id IN (?, ?)').run(userA, userB);
  }
});
