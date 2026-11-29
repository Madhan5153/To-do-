const pool = require('./db');
const { getTodayIST, addDaysToDateString, buildDueAt } = require('./time');

const ROLLING_DAYS_AHEAD = 30;

// Creates task instances for one routine from startDate through endDate (inclusive).
// Relies on UNIQUE(routine_id, task_date) + INSERT IGNORE so repeated runs are safe.
async function generateRoutineInstances(routine, startDate, endDate) {
  let currentDate = startDate;
  while (currentDate <= endDate) {
    const { dueAt, hasCustomTime } = buildDueAt(currentDate, routine.due_time);
    await pool.execute(
      `INSERT IGNORE INTO tasks
        (user_id, text, due_at, has_custom_time, task_date, done, routine_id)
       VALUES (?, ?, ?, ?, ?, FALSE, ?)`,
      [routine.user_id, routine.text, dueAt, hasCustomTime ? 1 : 0, currentDate, routine.id]
    );
    currentDate = addDaysToDateString(currentDate, 1);
  }
}

// Ensures every active routine has task rows for today plus the next 30 days.
async function rollForwardAllRoutines() {
  const today = getTodayIST();
  const windowEnd = addDaysToDateString(today, ROLLING_DAYS_AHEAD);

  const [routines] = await pool.execute(
    'SELECT id, user_id, text, due_time, start_date FROM routines WHERE active = TRUE'
  );

  for (const routine of routines) {
    // Never backfill dates earlier than when the routine started
    const effectiveStart = routine.start_date > today ? routine.start_date : today;
    if (effectiveStart <= windowEnd) {
      await generateRoutineInstances(routine, effectiveStart, windowEnd);
    }
  }
}

module.exports = {
  ROLLING_DAYS_AHEAD,
  generateRoutineInstances,
  rollForwardAllRoutines,
};
