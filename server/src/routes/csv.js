import express from 'express';
import { randomUUID } from 'node:crypto';
import { db } from '../db.js';
import { authenticate } from '../auth.js';
import { normalizeCsvPayload, parseCsv, sanitizeCsvName, serializeCsv } from '../csv.js';

const router = express.Router();
router.use(authenticate);

function formatCsvSummary(row) {
  const parsed = parseCsv(row.content || '');
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description || null,
    headers: parsed.headers,
    rowCount: Number(row.row_count ?? parsed.rows.length),
    colCount: Number(row.col_count ?? parsed.headers.length),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function formatCsvFull(row) {
  const parsed = parseCsv(row.content || '');
  return {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    description: row.description || null,
    headers: parsed.headers,
    rows: parsed.rows,
    content: row.content || '',
    rowCount: Number(row.row_count ?? parsed.rows.length),
    colCount: Number(row.col_count ?? parsed.headers.length),
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

// GET /api/v1/csv - List all app-scoped CSV files for the authenticated user
router.get('/', async (req, res, next) => {
  try {
    const { q } = req.query;
    let query = 'SELECT * FROM csv_files WHERE user_id = ?';
    const params = [req.user.id];

    if (q && String(q).trim()) {
      const term = `%${String(q).trim()}%`;
      query += ' AND (name LIKE ? OR description LIKE ? OR content LIKE ?)';
      params.push(term, term, term);
    }

    query += ' ORDER BY updated_at DESC';
    const rows = await db.prepare(query).all(...params);
    res.json(rows.map(formatCsvSummary));
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/csv/:id - Get full CSV file (parsed + raw)
router.get('/:id', async (req, res, next) => {
  try {
    const row = await db
      .prepare('SELECT * FROM csv_files WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!row) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'CSV file not found' } });
    }
    res.json(formatCsvFull(row));
  } catch (err) {
    next(err);
  }
});

// GET /api/v1/csv/:id/download - Download app-scoped CSV as .csv
router.get('/:id/download', async (req, res, next) => {
  try {
    const row = await db
      .prepare('SELECT * FROM csv_files WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!row) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'CSV file not found' } });
    }
    const safeFileName = sanitizeCsvName(row.name) || 'export.csv';
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    res.send(row.content || '');
  } catch (err) {
    next(err);
  }
});

// POST /api/v1/csv - Create a new app-scoped CSV file (blank, imported, or from app data)
router.post('/', async (req, res, next) => {
  try {
    const { name, description = null, headers, rows, content, source } = req.body || {};

    let normalized;
    let defaultName = name;

    if (source === 'tasks') {
      const tasks = await db
        .prepare('SELECT title, status, priority, category, eisenhower_quadrant, due_at, completed_at, created_at FROM tasks WHERE user_id = ? ORDER BY created_at DESC')
        .all(req.user.id);
      const taskHeaders = ['Title', 'Status', 'Priority', 'Category', 'Quadrant', 'Due At', 'Completed At', 'Created At'];
      const taskRows = tasks.map((t) => [
        t.title || '',
        t.status || '',
        t.priority || '',
        t.category || '',
        t.eisenhower_quadrant || '',
        t.due_at || '',
        t.completed_at || '',
        t.created_at || ''
      ]);
      normalized = {
        headers: taskHeaders,
        rows: taskRows,
        content: serializeCsv(taskHeaders, taskRows),
        rowCount: taskRows.length,
        colCount: taskHeaders.length
      };
      if (!defaultName) defaultName = `tasks-${new Date().toISOString().slice(0, 10)}.csv`;
    } else if (source === 'notes') {
      const notes = await db
        .prepare('SELECT title, topic, is_pinned, is_archived, content, updated_at FROM notes WHERE user_id = ? ORDER BY updated_at DESC')
        .all(req.user.id);
      const noteHeaders = ['Title', 'Topic', 'Pinned', 'Archived', 'Content', 'Updated At'];
      const noteRows = notes.map((n) => [
        n.title || 'Untitled',
        n.topic || '',
        n.is_pinned ? 'Yes' : 'No',
        n.is_archived ? 'Yes' : 'No',
        n.content || '',
        n.updated_at || ''
      ]);
      normalized = {
        headers: noteHeaders,
        rows: noteRows,
        content: serializeCsv(noteHeaders, noteRows),
        rowCount: noteRows.length,
        colCount: noteHeaders.length
      };
      if (!defaultName) defaultName = `notes-${new Date().toISOString().slice(0, 10)}.csv`;
    } else {
      normalized = normalizeCsvPayload({
        headers: headers !== undefined ? headers : (content === undefined ? ['Column 1', 'Column 2', 'Column 3'] : undefined),
        rows: rows !== undefined ? rows : (content === undefined && headers === undefined ? [['', '', '']] : undefined),
        content
      });
    }

    const cleanName = sanitizeCsvName(defaultName);
    if (!cleanName) {
      return res.status(400).json({ error: { code: 'INVALID_NAME', message: 'A valid CSV file name is required' } });
    }

    const id = randomUUID();
    const now = new Date().toISOString();
    const cleanDesc = description && String(description).trim() ? String(description).trim().slice(0, 500) : null;

    await db.prepare(`
      INSERT INTO csv_files (id, user_id, name, description, content, row_count, col_count, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, req.user.id, cleanName, cleanDesc, normalized.content, normalized.rowCount, normalized.colCount, now, now);

    const created = await db.prepare('SELECT * FROM csv_files WHERE id = ?').get(id);
    res.status(201).json(formatCsvFull(created));
  } catch (err) {
    next(err);
  }
});

// PATCH /api/v1/csv/:id - Modify CSV name, description, headers/rows, or raw content
router.patch('/:id', async (req, res, next) => {
  try {
    const existing = await db
      .prepare('SELECT * FROM csv_files WHERE id = ? AND user_id = ?')
      .get(req.params.id, req.user.id);
    if (!existing) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'CSV file not found' } });
    }

    const { name, description, headers, rows, content } = req.body || {};

    let nextName = existing.name;
    if (name !== undefined) {
      const sanitized = sanitizeCsvName(name);
      if (!sanitized) {
        return res.status(400).json({ error: { code: 'INVALID_NAME', message: 'CSV file name cannot be empty' } });
      }
      nextName = sanitized;
    }

    const nextDesc =
      description === undefined
        ? existing.description
        : description && String(description).trim()
          ? String(description).trim().slice(0, 500)
          : null;

    let nextContent = existing.content;
    let nextRowCount = existing.row_count;
    let nextColCount = existing.col_count;

    if (headers !== undefined || rows !== undefined || content !== undefined) {
      const currentParsed = parseCsv(existing.content || '');
      const normalized = normalizeCsvPayload({
        headers: headers !== undefined ? headers : (content !== undefined ? undefined : currentParsed.headers),
        rows: rows !== undefined ? rows : (content !== undefined ? undefined : currentParsed.rows),
        content
      });
      nextContent = normalized.content;
      nextRowCount = normalized.rowCount;
      nextColCount = normalized.colCount;
    }

    const now = new Date().toISOString();
    await db.prepare(`
      UPDATE csv_files
      SET name = ?,
          description = ?,
          content = ?,
          row_count = ?,
          col_count = ?,
          updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(nextName, nextDesc, nextContent, nextRowCount, nextColCount, now, req.params.id, req.user.id);

    const updated = await db.prepare('SELECT * FROM csv_files WHERE id = ?').get(req.params.id);
    res.json(formatCsvFull(updated));
  } catch (err) {
    next(err);
  }
});

// DELETE /api/v1/csv/:id - Delete an app-scoped CSV file
router.delete('/:id', async (req, res, next) => {
  try {
    const result = await db
      .prepare('DELETE FROM csv_files WHERE id = ? AND user_id = ?')
      .run(req.params.id, req.user.id);
    if (!result.changes) {
      return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'CSV file not found' } });
    }
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
