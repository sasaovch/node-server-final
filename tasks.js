const { randomUUID } = require('node:crypto');
const express = require('express');
const { Pool } = require('pg');

function validRunId(value) {
  return typeof value === 'string' && value.length >= 1 && value.length <= 64 && !/[^A-Za-z0-9_-]/.test(value);
}

function taskRoutes(env) {
  const router = express.Router();
  const connectionString = env.DATABASE_URL?.trim();
  const pool = connectionString ? new Pool({
    connectionString,
    connectionTimeoutMillis: 3000,
    statement_timeout: 3000,
    allowExitOnIdle: true
  }) : null;
  pool?.on('error', err => console.error('PostgreSQL idle connection error:', err.code));
  const owner = env.AUTHOR_LOGIN;
  const fields = 'id, "ownerLogin", title, done, "runId", "createdAt"';

  function query(sql, params) {
    if (!pool) throw new Error('Missing configuration: DATABASE_URL');
    return pool.query(sql, params);
  }

  router.post('/', express.json(), async (req, res) => {
    const body = req.body;
    const title = typeof body?.title === 'string' && body.title.trim();
    if (!title || [...title].length > 200 || title.includes('\0') || !title.isWellFormed() ||
        !validRunId(body.runId) || Object.keys(body).length !== 2) {
      return res.status(400).json({ error: 'Проверьте название дела и runId.' });
    }
    const result = await query(
      'INSERT INTO tasks (id, "ownerLogin", title, "runId") VALUES ($1, $2, $3, $4) RETURNING ' + fields,
      [randomUUID(), owner, title, body.runId]);
    res.status(201).json(result.rows[0]);
  });
  router.get('/', async (req, res) => {
    if (!validRunId(req.query.runId) || Object.keys(req.query).length !== 1) {
      return res.status(400).json({ error: 'Укажите один корректный runId.' });
    }
    const result = await query('SELECT ' + fields +
      ' FROM tasks WHERE "ownerLogin" = $1 AND "runId" = $2 ORDER BY "createdAt", id', [owner, req.query.runId]);
    res.json(result.rows);
  });
  router.get('/:id', async (req, res) => {
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(req.params.id) || req.params.id.length !== 36) {
      return res.status(400).json({ error: 'Некорректный UUID.' });
    }
    const result = await query('SELECT ' + fields + ' FROM tasks WHERE "ownerLogin" = $1 AND id = $2',
      [owner, req.params.id]);
    if (!result.rowCount) return res.status(404).json({ error: 'Дело не найдено.' });
    res.json(result.rows[0]);
  });
  router.use((err, req, res, next) => {
    if (err.status >= 400 && err.status < 500) return res.status(400).json({ error: 'Некорректный запрос.' });
    console.error('PostgreSQL query error:', err.code || err.message);
    res.status(503).json({ error: 'База данных недоступна.' });
  });
  return router;
}

module.exports = { taskRoutes };
