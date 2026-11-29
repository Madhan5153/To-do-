const pool = require('./db');
const { getTodayIST, getNowISTString, parseISTDateTimeMs } = require('./time');
const { sendReminderEmail } = require('./mailer');

const ONE_HOUR_INTERVAL_MS = 55 * 60 * 1000;
const TWO_HOUR_INTERVAL_MS = 115 * 60 * 1000;
const DUE_NOW_WINDOW_MS = 5 * 60 * 1000;

let isRunning = false;

// Determines whether a task needs a reminder right now and returns { slotKey, isDueNow, diffMs } or null
function evaluateTaskReminder(task, nowMs) {
  const dueMs = parseISTDateTimeMs(task.due_at);
  const diffMs = dueMs - nowMs;
  const lastSentMs = task.last_sent_at ? parseISTDateTimeMs(task.last_sent_at) : null;
  const sentCount = Number(task.sent_count) || 0;

  if (task.has_custom_time) {
    // Final "due now" reminder right at the deadline
    if (diffMs <= 0 && diffMs >= -DUE_NOW_WINDOW_MS) {
      if (Number(task.due_now_sent) === 0) {
        return { slotKey: 'due-now', isDueNow: true, diffMs: 0 };
      }
      return null;
    }

    // Deadline already passed
    if (diffMs < -DUE_NOW_WINDOW_MS) {
      return null;
    }

    // Before deadline: hourly reminders
    if (lastSentMs === null || nowMs - lastSentMs >= ONE_HOUR_INTERVAL_MS) {
      return { slotKey: `h-${sentCount + 1}`, isDueNow: false, diffMs };
    }
    return null;
  }

  // No custom time (due 23:59): every 2 hours until end of day
  if (diffMs >= 0) {
    if (lastSentMs === null || nowMs - lastSentMs >= TWO_HOUR_INTERVAL_MS) {
      return { slotKey: `2h-${sentCount + 1}`, isDueNow: false, diffMs };
    }
  }
  return null;
}

// Runs every 5 minutes in IST; groups due tasks per user into one email
async function processReminders() {
  if (isRunning) return;
  isRunning = true;

  try {
    const today = getTodayIST();
    const nowMs = Date.now();
    const nowIST = getNowISTString(new Date(nowMs));

    const [rows] = await pool.execute(
      `SELECT
         t.id,
         t.user_id,
         t.text,
         t.due_at,
         t.has_custom_time,
         u.name AS user_name,
         u.email AS user_email,
         MAX(rl.sent_at) AS last_sent_at,
         COUNT(rl.id) AS sent_count,
         MAX(CASE WHEN rl.slot_key = 'due-now' THEN 1 ELSE 0 END) AS due_now_sent
       FROM tasks t
       JOIN users u ON u.id = t.user_id
       LEFT JOIN reminder_log rl ON rl.task_id = t.id
       WHERE t.done = FALSE AND t.task_date = ?
       GROUP BY t.id, t.user_id, t.text, t.due_at, t.has_custom_time, u.name, u.email`,
      [today]
    );

    // Group eligible reminders by user so each user receives at most one combined email per run
    const byUser = new Map();

    for (const task of rows) {
      const decision = evaluateTaskReminder(task, nowMs);
      if (!decision) continue;

      if (!byUser.has(task.user_id)) {
        byUser.set(task.user_id, {
          userName: task.user_name,
          userEmail: task.user_email,
          items: [],
        });
      }

      byUser.get(task.user_id).items.push({
        taskId: task.id,
        text: task.text,
        slotKey: decision.slotKey,
        isDueNow: decision.isDueNow,
        diffMs: decision.diffMs,
      });
    }

    for (const batch of byUser.values()) {
      const claimedItems = [];

      // Claim reminder slots in reminder_log first so duplicates are impossible
      for (const item of batch.items) {
        const [insertRes] = await pool.execute(
          'INSERT IGNORE INTO reminder_log (task_id, slot_key, sent_at) VALUES (?, ?, ?)',
          [item.taskId, item.slotKey, nowIST]
        );
        if (insertRes.affectedRows > 0) {
          claimedItems.push(item);
        }
      }

      if (claimedItems.length === 0) continue;

      try {
        await sendReminderEmail({
          toEmail: batch.userEmail,
          userName: batch.userName,
          items: claimedItems,
        });
      } catch (err) {
        console.error(`Failed sending reminder email to ${batch.userEmail}:`, err.message);
        // Release claimed slots if SMTP failed so the next run can retry
        for (const item of claimedItems) {
          await pool.execute(
            'DELETE FROM reminder_log WHERE task_id = ? AND slot_key = ?',
            [item.taskId, item.slotKey]
          );
        }
      }
    }
  } catch (err) {
    console.error('Reminder scheduler error:', err.message);
  } finally {
    isRunning = false;
  }
}

module.exports = {
  evaluateTaskReminder,
  processReminders,
};
