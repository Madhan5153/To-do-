// Ensure Node.js and all date operations run in Asia/Kolkata
process.env.TZ = 'Asia/Kolkata';

require('dotenv').config();

const path = require('path');
const express = require('express');
const cron = require('node-cron');

const pool = require('./src/db');
const { router: authRouter, requireAuth } = require('./src/auth');
const tasksRouter = require('./src/tasks');
const { rollForwardAllRoutines } = require('./src/routines');
const { processReminders } = require('./src/reminders');
const { sendTestEmail } = require('./src/mailer');
const { IST_TIMEZONE } = require('./src/time');

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());

const allowedOrigin = 'https://madhan5153.github.io';

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', allowedOrigin);
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }

  next();
});

app.use(express.static(path.join(__dirname, 'public')));

// API routes
app.use('/api/auth', authRouter);
app.use('/api/tasks', tasksRouter);

// Health check
app.get('/api/health', async (req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ ok: true, timezone: IST_TIMEZONE });
  } catch (err) {
    return res.status(500).json({ ok: false, error: err.message });
  }
});

// Send a test reminder email to the currently logged-in user
app.get('/api/test-email', requireAuth, async (req, res) => {
  try {
    await sendTestEmail({
      toEmail: req.user.email,
      userName: req.user.name,
    });
    return res.json({ ok: true, message: `Test email sent to ${req.user.email}.` });
  } catch (err) {
    console.error('Test email error:', err.message);
    return res.status(500).json({
      ok: false,
      error: 'Could not send test email. Check GMAIL_USER and GMAIL_APP_PASSWORD in .env.',
    });
  }
});

// Start scheduled background jobs (IST)
function startSchedulers() {
  // Maintain a rolling 30-day window of routine tasks every night at 00:05 IST
  cron.schedule(
    '5 0 * * *',
    () => {
      rollForwardAllRoutines().catch((err) => {
        console.error('Routine roll-forward error:', err.message);
      });
    },
    { timezone: IST_TIMEZONE }
  );

  // Check for due reminders every 5 minutes in IST
  cron.schedule(
    '*/5 * * * *',
    () => {
      processReminders().catch((err) => {
        console.error('Reminder cron error:', err.message);
      });
    },
    { timezone: IST_TIMEZONE }
  );
}

if (require.main === module) {
  app.listen(PORT, async () => {
    console.log(`Daily Notebook running at http://localhost:${PORT} (${IST_TIMEZONE})`);
    startSchedulers();

    try {
      await rollForwardAllRoutines();
    } catch (err) {
      console.error('Initial routine sync skipped (database may not be ready yet):', err.message);
    }
  });
}

module.exports = { app, startSchedulers };
