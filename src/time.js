// Helper functions for Asia/Kolkata (IST) dates and countdown formatting

const IST_TIMEZONE = 'Asia/Kolkata';

// Returns current date/time parts in Asia/Kolkata regardless of server OS timezone
function getISTParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = part.value;
    }
  }

  // Some runtimes format midnight as "24" when hour12 is false
  const hour = parts.hour === '24' ? '00' : parts.hour;

  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour,
    minute: parts.minute,
    second: parts.second,
  };
}

// Returns today's date in IST as "YYYY-MM-DD"
function getTodayIST(date = new Date()) {
  const p = getISTParts(date);
  return `${p.year}-${p.month}-${p.day}`;
}

// Returns current IST datetime as "YYYY-MM-DD HH:mm:ss"
function getNowISTString(date = new Date()) {
  const p = getISTParts(date);
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}

// Adds N calendar days to a "YYYY-MM-DD" string without timezone drift
function addDaysToDateString(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

// Parses a MySQL IST datetime string ("YYYY-MM-DD HH:mm:ss") into UTC epoch ms
function parseISTDateTimeMs(dateTimeStr) {
  const normalized = String(dateTimeStr).trim().replace(' ', 'T');
  return Date.parse(`${normalized}+05:30`);
}

// Converts a MySQL IST datetime string into an ISO-8601 string with +05:30 offset
function toISTIsoString(dateTimeStr) {
  const normalized = String(dateTimeStr).trim().replace(' ', 'T');
  return `${normalized}+05:30`;
}

// Builds dueAt ("YYYY-MM-DD HH:mm:ss"), hasCustomTime, and dueTime ("HH:mm:ss" | null)
function buildDueAt(taskDate, timeStr) {
  const cleanTime = typeof timeStr === 'string' ? timeStr.trim() : '';
  if (cleanTime) {
    const [hh, mm] = cleanTime.split(':');
    const paddedTime = `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}:00`;
    return {
      dueAt: `${taskDate} ${paddedTime}`,
      hasCustomTime: true,
      dueTime: paddedTime,
    };
  }

  return {
    dueAt: `${taskDate} 23:59:00`,
    hasCustomTime: false,
    dueTime: null,
  };
}

// Formats remaining milliseconds into human text like "2 hours 30 minutes"
function formatDurationLong(diffMs) {
  const totalMinutes = Math.max(0, Math.round(diffMs / 60000));
  if (totalMinutes === 0) return 'due now';

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const parts = [];

  if (hours > 0) {
    parts.push(`${hours} ${hours === 1 ? 'hour' : 'hours'}`);
  }
  if (minutes > 0) {
    parts.push(`${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`);
  }

  return `${parts.join(' ')} left`;
}

// Formats remaining milliseconds into short subject form like "2h 30m"
function formatDurationShort(diffMs) {
  const totalMinutes = Math.max(0, Math.round(diffMs / 60000));
  if (totalMinutes === 0) return 'now';

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  if (hours > 0 && minutes > 0) return `${hours}h ${minutes}m`;
  if (hours > 0) return `${hours}h`;
  return `${minutes}m`;
}

module.exports = {
  IST_TIMEZONE,
  getTodayIST,
  getNowISTString,
  addDaysToDateString,
  parseISTDateTimeMs,
  toISTIsoString,
  buildDueAt,
  formatDurationLong,
  formatDurationShort,
};
