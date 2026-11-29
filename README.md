# Daily Notebook

A warm, paper-inspired task manager built for **InternCircle Project 02 (Fullstack Web Development)**. Daily Notebook works both as an instant guest app using `localStorage` and as a fullstack MySQL + Express app with user accounts, daily repeating routines, task deadlines, and Gmail email reminders in `Asia/Kolkata` (IST).

## Features

- **Core Task Management**: Add tasks by clicking **Add** or pressing **Enter**, inline empty-input validation (no `alert()`), complete/undo with animated checkmarks, delete tasks, filter (**All** / **Active** / **Done**), live remaining counter, and **Clear completed**.
- **Accounts & Security**: Registration and login with email validation, 8+ character passwords hashed via `bcrypt`, `httpOnly` HMAC-signed session cookies, parameterized SQL queries, and rate-limited login requests.
- **Guest Mode & Live Server Support**: Works completely offline/frontend-only with `localStorage` (showing a subtle login banner) and syncs to MySQL when logged in.
- **Daily Routines**: Check **Repeat every day** to generate independent task copies for today plus the next 30 days. A nightly `00:05` IST cron job rolls the 30-day window forward without duplicates. Deleting a routine offers **Only this day** or **This and all future days**.
- **Task Deadlines**: Optional end time (`Due 5:30 PM`), or end-of-day default (`23:59`, shown as `Due by end of day`), with subtle terracotta **Overdue** labels.
- **Email Reminders (IST)**: Automated Gmail SMTP reminders every 5 minutes, grouping multiple due tasks for a user into a single email and tracking sent slots in `reminder_log` to prevent duplicates.

## Setup

1. **Install Node.js and MySQL**
   - Node.js 18+ and MySQL 8.0+.

2. **Create the MySQL Database**
   Run `schema.sql` against your MySQL server:
   ```bash
   mysql -u root -p < schema.sql
   ```

3. **Configure Environment Variables**
   Copy `.env.example` to `.env` and fill in your credentials:
   ```bash
   cp .env.example .env
   ```
   Fill in `SESSION_SECRET`, `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `GMAIL_USER`, and `GMAIL_APP_PASSWORD`.

4. **Create a Gmail App Password**
   - Enable **2-Step Verification** on your Google Account (`madhanlogu5@gmail.com`).
   - Open **Google Account -> Security -> App passwords**, create a new app password (e.g., named `Daily Notebook`), and paste the 16-character password into `GMAIL_APP_PASSWORD` in `.env`. Never use your regular Gmail password or commit `.env`.

5. **Install Dependencies and Start**
   ```bash
   npm install
   npm start
   ```
   Open `http://localhost:3000` in your browser.
   *(For frontend-only guest mode, you can also open `public/index.html` directly with VS Code Live Server.)*

## How Data Is Saved and Loaded

- **Single State Array**: All tasks in the UI live in one array `let tasks = []`, where each item has `{ id, text, done, dueAt, hasCustomTime, date, routineId }`. Every change updates `tasks`, calls `save()`, and calls `render()` to rebuild the list cleanly using `textContent`.
- **Saving (`localStorage`)**: `save()` serializes the array with `JSON.stringify(tasks)` and writes it to `localStorage.setItem('tasks', ...)`.
- **Loading (`localStorage`)**: On startup, `load()` reads `localStorage.getItem('tasks')` and runs `JSON.parse(...)` inside a `try/catch` block. If storage is empty, invalid, or corrupted (such as `"{bad"`), `load()` safely falls back to `[]` so the page never breaks.
- **Logged-in Sync (MySQL)**: When authenticated, `syncFromServer()` fetches `/api/tasks` from MySQL (the source of truth), updates `tasks`, refreshes the `localStorage` offline cache via `save()`, and re-renders.

## How Reminders Work

A `node-cron` job runs every 5 minutes in the `Asia/Kolkata` timezone and evaluates only **undone** tasks scheduled for today:

- **Task with a custom end time (`has_custom_time = true`)**:
  - Sends an hourly reminder showing the task name and remaining time (e.g., `Submit report, 2 hours 30 minutes left`).
  - Sends a final `"due now"` email when the deadline arrives.
  - Stops once the task is marked done, deleted, or the deadline has passed.
- **Task without a custom time (`has_custom_time = false`, due `23:59`)**:
  - Sends a reminder every **2 hours** until `23:59`.
  - Stops once the task is marked done, deleted, or the day ends.
- **Batching & Deduplication**: If a user has multiple tasks due in the same 5-minute run, they are combined into **one** email. Every sent reminder slot is recorded in `reminder_log` with `UNIQUE(task_id, slot_key)` so no reminder is ever sent twice.
- **Test Email**: While logged in, click **Send test email** in the header (or visit `GET /api/test-email`) to verify Gmail SMTP delivery.

## Deployment Note

Email reminders and MySQL authentication require the **Node.js backend** (`server.js`) to be running continuously—for example on **Render** or **Railway**—with all `.env` variables configured in your host's environment dashboard. A static host alone (like GitHub Pages or Netlify static hosting) can only serve the frontend guest mode and cannot run `node-cron` or send Gmail SMTP emails.
