const express = require('express');
const pool = require('./db');
const { requireAuth } = require('./auth');
const {
  getTodayIST,
  addDaysToDateString,
  buildDueAt,
  toISTIsoString,
} = require('./time');
const { ROLLING_DAYS_AHEAD, generateRoutineInstances } = require('./routines');

const router = express.Router();

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

// Converts a MySQL task row into the exact shape used by the frontend
function formatTaskRow(row) {
  return {
    id: row.id,
    text: row.text,
    done: Boolean(row.done),
    dueAt: toISTIsoString(row.due_at),
    hasCustomTime: Boolean(row.has_custom_time),
    date: row.task_date,
    routineId: row.routine_id ?? null,
  };
}

// Every task route requires a logged-in user
router.use(requireAuth);

// GET /api/tasks — returns all tasks owned by the current user
router.get('/', async (req, res) => {
  try {
    const [rows] = await pool.execute(
      `SELECT id, text, due_at, has_custom_time, task_date, done, routine_id
       FROM tasks
       WHERE user_id = ?
       ORDER BY task_date ASC, has_custom_time DESC, due_at ASC, id ASC`,
      [req.user.id]
    );
    return res.json({ tasks: rows.map(formatTaskRow) });
  } catch (err) {
    console.error('GET /api/tasks error:', err.message);
    return res.status(500).json({ error: 'Could not load tasks.' });
  }
});

// POST /api/tasks — creates a single task or a 31-day daily routine
router.post('/', async (req, res) => {
  try {
    const text = typeof req.body.text === 'string' ? req.body.text.trim() : '';
    const date = typeof req.body.date === 'string' ? req.body.date.trim() : getTodayIST();
    const time = typeof req.body.time === 'string' ? req.body.time.trim() : '';
    const repeatDaily = Boolean(req.body.repeatDaily);

    if (!text) {
      return res.status(400).json({ error: 'Please write something before adding.' });
    }
    if (text.length > 500) {
      return res.status(400).json({ error: 'Task text cannot exceed 500 characters.' });
    }
    if (!DATE_REGEX.test(date)) {
      return res.status(400).json({ error: 'Invalid date format.' });
    }
    if (time && !TIME_REGEX.test(time)) {
      return res.status(400).json({ error: 'Invalid time format.' });
    }

    const { dueAt, hasCustomTime, dueTime } = buildDueAt(date, time);

    if (repeatDaily) {
      const [routineResult] = await pool.execute(
        `INSERT INTO routines (user_id, text, due_time, active, start_date)
         VALUES (?, ?, ?, TRUE, ?)`,
        [req.user.id, text, dueTime, date]
      );
      const routineId = routineResult.insertId;

      // Generate today + next 30 days (or startDate + 30 days if scheduled further out)
      const todayWindowEnd = addDaysToDateString(getTodayIST(), ROLLING_DAYS_AHEAD);
      const startWindowEnd = addDaysToDateString(date, ROLLING_DAYS_AHEAD);
      const endDate = startWindowEnd > todayWindowEnd ? startWindowEnd : todayWindowEnd;

      await generateRoutineInstances(
        { id: routineId, user_id: req.user.id, text, due_time: dueTime },
        date,
        endDate
      );

      const [createdRows] = await pool.execute(
        `SELECT id, text, due_at, has_custom_time, task_date, done, routine_id
         FROM tasks
         WHERE user_id = ? AND routine_id = ?
         ORDER BY task_date ASC`,
        [req.user.id, routineId]
      );

      return res.status(201).json({ tasks: createdRows.map(formatTaskRow) });
    }

    const [result] = await pool.execute(
      `INSERT INTO tasks (user_id, text, due_at, has_custom_time, task_date, done, routine_id)
       VALUES (?, ?, ?, ?, ?, FALSE, NULL)`,
      [req.user.id, text, dueAt, hasCustomTime ? 1 : 0, date]
    );

    const [rows] = await pool.execute(
      `SELECT id, text, due_at, has_custom_time, task_date, done, routine_id
       FROM tasks
       WHERE id = ? AND user_id = ?`,
      [result.insertId, req.user.id]
    );

    return res.status(201).json({ tasks: rows.map(formatTaskRow) });
  } catch (err) {
    console.error('POST /api/tasks error:', err.message);
    return res.status(500).json({ error: 'Could not save task.' });
  }
});

// PATCH /api/tasks/:id — toggles done status
router.patch('/:id', async (req, res) => {
  try {
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }

    const done = Boolean(req.body.done);
    const [result] = await pool.execute(
      'UPDATE tasks SET done = ? WHERE id = ? AND user_id = ?',
      [done ? 1 : 0, taskId, req.user.id]
    );

    if (result.affectedRows === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    const [rows] = await pool.execute(
      `SELECT id, text, due_at, has_custom_time, task_date, done, routine_id
       FROM tasks
       WHERE id = ? AND user_id = ?`,
      [taskId, req.user.id]
    );

    return res.json({ task: formatTaskRow(rows[0]) });
  } catch (err) {
    console.error('PATCH /api/tasks/:id error:', err.message);
    return res.status(500).json({ error: 'Could not update task.' });
  }
});

// DELETE /api/tasks/completed — clears completed tasks (optionally for one date)
router.delete('/completed', async (req, res) => {
  try {
    const date = typeof req.query.date === 'string' ? req.query.date.trim() : '';
    if (date && DATE_REGEX.test(date)) {
      await pool.execute(
        'DELETE FROM tasks WHERE user_id = ? AND done = TRUE AND task_date = ?',
        [req.user.id, date]
      );
    } else {
      await pool.execute(
        'DELETE FROM tasks WHERE user_id = ? AND done = TRUE',
        [req.user.id]
      );
    }
    return res.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/tasks/completed error:', err.message);
    return res.status(500).json({ error: 'Could not clear completed tasks.' });
  }
});

// DELETE /api/tasks/:id — deletes one task or this-and-future routine copies
router.delete('/:id', async (req, res) => {
  try {
    const taskId = Number(req.params.id);
    if (!Number.isInteger(taskId) || taskId <= 0) {
      return res.status(400).json({ error: 'Invalid task ID.' });
    }

    const scope = req.query.scope === 'all-future' ? 'all-future' : 'single';

    const [rows] = await pool.execute(
      'SELECT id, routine_id, task_date FROM tasks WHERE id = ? AND user_id = ?',
      [taskId, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    const task = rows[0];

    if (scope === 'all-future' && task.routine_id) {
      // Stop future generation and remove this day + all upcoming copies
      await pool.execute(
        'UPDATE routines SET active = FALSE WHERE id = ? AND user_id = ?',
        [task.routine_id, req.user.id]
      );
      await pool.execute(
        'DELETE FROM tasks WHERE routine_id = ? AND user_id = ? AND task_date >= ?',
        [task.routine_id, req.user.id, task.task_date]
      );
      return res.json({
        ok: true,
        scope: 'all-future',
        routineId: task.routine_id,
        fromDate: task.task_date,
      });
    }

    await pool.execute('DELETE FROM tasks WHERE id = ? AND user_id = ?', [taskId, req.user.id]);
    return res.json({ ok: true, scope: 'single', id: taskId });
  } catch (err) {
    console.error('DELETE /api/tasks/:id error:', err.message);
    return res.status(500).json({ error: 'Could not delete task.' });
  }
});

module.exports = router;
