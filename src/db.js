const mysql = require('mysql2/promise');

// Shared MySQL connection pool configured for Asia/Kolkata (+05:30).
// dateStrings: true keeps DATE and DATETIME as exact strings without JS timezone shifts.
const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'daily_notebook',
  waitForConnections: true,
  connectionLimit: 10,
  timezone: '+05:30',
  dateStrings: true,
});

module.exports = pool;
