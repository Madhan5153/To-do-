const nodemailer = require('nodemailer');
const { formatDurationLong, formatDurationShort } = require('./time');

// Escapes HTML characters so user-entered task text or names stay plain text in emails
function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getSenderAddress() {
  return process.env.GMAIL_USER || 'madhanlogu5@gmail.com';
}

function createTransporter() {
  const user = getSenderAddress();
  const pass = process.env.GMAIL_APP_PASSWORD;

  if (!user || !pass) {
    throw new Error('GMAIL_USER or GMAIL_APP_PASSWORD is not configured in .env');
  }

  return nodemailer.createTransport({
    host: 'smtp.gmail.com',
    port: 465,
    secure: true,
    auth: { user, pass },
  });
}

// Formats a single reminder line, e.g. "Submit report, 2 hours 30 minutes left"
function formatItemText(item) {
  if (item.isDueNow) {
    return `${item.text}, due now`;
  }
  return `${item.text}, ${formatDurationLong(item.diffMs)}`;
}

// Sends one combined notebook-themed reminder email for all due tasks of a user
async function sendReminderEmail({ toEmail, userName, items }) {
  const transporter = createTransporter();
  const sender = getSenderAddress();

  let subject;
  if (items.length === 1) {
    const first = items[0];
    subject = first.isDueNow
      ? `Reminder: ${first.text} is due now`
      : `Reminder: ${first.text} is due in ${formatDurationShort(first.diffMs)}`;
  } else {
    subject = `Reminder: ${items.length} tasks need your attention today`;
  }

  const plainLines = [
    `Hello ${userName},`,
    '',
    'Here is a gentle check-in from your Daily Notebook:',
    '',
    ...items.map((item) => `- ${formatItemText(item)}`),
    '',
    'Take them one page at a time.',
    'Daily Notebook',
  ];

  const listItemsHtml = items
    .map((item) => {
      const remaining = item.isDueNow ? 'due now' : formatDurationLong(item.diffMs);
      return `
        <li style="padding: 10px 0; border-bottom: 1px solid #e7dfd1;">
          <strong style="color: #2B2622; font-size: 15px;">${escapeHtml(item.text)}</strong>
          <div style="color: #A93F29; font-size: 13px; margin-top: 3px;">${escapeHtml(remaining)}</div>
        </li>`;
    })
    .join('');

  const html = `
    <div style="background-color: #F6F1E7; padding: 32px 16px; font-family: Georgia, 'Times New Roman', serif; color: #2B2622;">
      <div style="max-width: 520px; margin: 0 auto; background-color: #FAF7F0; border: 1px solid #E5DDD0; border-radius: 8px; padding: 28px 26px; box-shadow: 4px 6px 0 rgba(43, 38, 34, 0.06);">
        <h1 style="margin: 0 0 6px 0; font-size: 24px; font-weight: 600; color: #2B2622;">Daily Notebook</h1>
        <div style="width: 72px; height: 3px; background-color: #C8553D; border-radius: 2px; margin-bottom: 20px;"></div>
        <p style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 15px; line-height: 1.5; margin: 0 0 16px 0;">
          Hello ${escapeHtml(userName)}, here is a gentle check-in for your remaining tasks:
        </p>
        <ul style="list-style: none; padding: 0; margin: 0 0 20px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;">
          ${listItemsHtml}
        </ul>
        <p style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; color: #6E655D; margin: 0;">
          Once you check a task off in Daily Notebook, reminders for it stop automatically.
        </p>
      </div>
    </div>
  `;

  await transporter.sendMail({
    from: `Daily Notebook <${sender}>`,
    to: toEmail,
    subject,
    text: plainLines.join('\n'),
    html,
  });
}

// Sends a test email to confirm SMTP credentials work
async function sendTestEmail({ toEmail, userName }) {
  const transporter = createTransporter();
  const sender = getSenderAddress();

  const text = [
    `Hello ${userName},`,
    '',
    'Your Daily Notebook email reminders are connected and working properly.',
    '',
    'Daily Notebook',
  ].join('\n');

  const html = `
    <div style="background-color: #F6F1E7; padding: 32px 16px; font-family: Georgia, 'Times New Roman', serif; color: #2B2622;">
      <div style="max-width: 520px; margin: 0 auto; background-color: #FAF7F0; border: 1px solid #E5DDD0; border-radius: 8px; padding: 28px 26px;">
        <h1 style="margin: 0 0 6px 0; font-size: 24px; color: #2B2622;">Daily Notebook</h1>
        <div style="width: 72px; height: 3px; background-color: #C8553D; border-radius: 2px; margin-bottom: 20px;"></div>
        <p style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 15px; line-height: 1.5; margin: 0;">
          Hello ${escapeHtml(userName)}, your email reminders are connected and working properly.
        </p>
      </div>
    </div>
  `;

  await transporter.sendMail({
    from: `Daily Notebook <${sender}>`,
    to: toEmail,
    subject: 'Daily Notebook: Test reminder email',
    text,
    html,
  });
}

module.exports = {
  sendReminderEmail,
  sendTestEmail,
};
