-- Daily Notebook MySQL Schema
-- Run this once to create the database and tables.

CREATE DATABASE IF NOT EXISTS daily_notebook
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE daily_notebook;

-- Registered users
CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Daily repeating task templates
CREATE TABLE IF NOT EXISTS routines (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  text VARCHAR(500) NOT NULL,
  due_time TIME NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  start_date DATE NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_routines_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE
);

-- Individual tasks for specific dates
CREATE TABLE IF NOT EXISTS tasks (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  text VARCHAR(500) NOT NULL,
  due_at DATETIME NOT NULL,
  has_custom_time BOOLEAN NOT NULL DEFAULT FALSE,
  task_date DATE NOT NULL,
  done BOOLEAN NOT NULL DEFAULT FALSE,
  routine_id INT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_tasks_user
    FOREIGN KEY (user_id) REFERENCES users(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_tasks_routine
    FOREIGN KEY (routine_id) REFERENCES routines(id)
    ON DELETE SET NULL,
  -- Prevents a routine from creating duplicate tasks on the same date
  UNIQUE KEY uniq_routine_date (routine_id, task_date),
  INDEX idx_tasks_user_date (user_id, task_date),
  INDEX idx_tasks_due_done (done, due_at)
);

-- Tracks sent email reminders so the same reminder slot is never emailed twice
CREATE TABLE IF NOT EXISTS reminder_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  task_id INT NOT NULL,
  slot_key VARCHAR(64) NOT NULL,
  sent_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reminder_task
    FOREIGN KEY (task_id) REFERENCES tasks(id)
    ON DELETE CASCADE,
  UNIQUE KEY uniq_task_slot (task_id, slot_key)
);
