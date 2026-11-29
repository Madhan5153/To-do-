// Daily Notebook — Frontend Application
// Core state lives in a single array: `tasks`
// Each task object has shape:
// { id, text, done, dueAt, hasCustomTime, date, routineId }

const STORAGE_KEY = 'tasks';
const IST_TIMEZONE = 'Asia/Kolkata';

const EMPTY_MESSAGES = {
  all: 'Nothing here yet. Enjoy the quiet.',
  active: 'All caught up. Nothing left to do.',
  done: 'Nothing finished yet. Take your time.',
};

// Single source of UI task state
let tasks = [];

// Lightweight view selectors (which day/filter is currently open)
let currentFilter = 'all';
let selectedDate = getTodayIST();
let currentUser = null;
let pendingDeleteId = null;
let guestIdCounter = 0;

// DOM references
const guestBannerEl = document.getElementById('guest-banner');
const accountActionsEl = document.getElementById('account-actions');
const userBadgeEl = document.getElementById('user-badge');
const logoutBtn = document.getElementById('logout-btn');
const greetingTextEl = document.getElementById('greeting-text');
const todayDateEl = document.getElementById('today-date');
const statusToastEl = document.getElementById('status-toast');

const addFormEl = document.getElementById('add-form');
const taskInputEl = document.getElementById('task-input');
const taskHourEl = document.getElementById('task-hour');
const taskMinuteEl = document.getElementById('task-minute');
const taskAmPmEl = document.getElementById('task-ampm');
const taskRepeatEl = document.getElementById('task-repeat');
const addBtnEl = document.getElementById('add-btn');
const formErrorEl = document.getElementById('form-error');

const dayButtons = document.querySelectorAll('.day-btn');
const datePickerEl = document.getElementById('date-picker');
const filterButtons = document.querySelectorAll('.filter-tab');
const progressFillEl = document.getElementById('progress-fill');

const taskListEl = document.getElementById('task-list');
const emptyStateEl = document.getElementById('empty-state');
const taskCounterEl = document.getElementById('task-counter');
const clearCompletedBtn = document.getElementById('clear-completed-btn');

// --- Date & Time Helpers (Asia/Kolkata, regular 12-hour AM/PM) ---

function getTodayIST() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: IST_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
}

function getCurrentHourIST() {
  const hourStr = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST_TIMEZONE,
    hour: '2-digit',
    hour12: false,
  }).format(new Date());
  return Number(hourStr) % 24;
}

function addDays(dateStr, days) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  const year = utc.getUTCFullYear();
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function formatDateHeading(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: IST_TIMEZONE,
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(utcDate);
}

// Converts the 12-hour AM/PM dropdowns into "HH:mm" (24-hour) or "" when unset
function getSelectedTime24h() {
  const hourVal = taskHourEl ? taskHourEl.value : '';
  if (!hourVal) return '';

  let hour = Number(hourVal);
  const minute = taskMinuteEl ? taskMinuteEl.value : '00';
  const ampm = taskAmPmEl ? taskAmPmEl.value : 'PM';

  if (ampm === 'AM') {
    if (hour === 12) hour = 0;
  } else {
    if (hour !== 12) hour += 12;
  }

  return `${String(hour).padStart(2, '0')}:${minute}`;
}

function resetTimePicker() {
  if (taskHourEl) taskHourEl.value = '';
  if (taskMinuteEl) taskMinuteEl.value = '00';
  if (taskAmPmEl) taskAmPmEl.value = 'PM';
}

function buildGuestDueAt(dateStr, timeStr) {
  if (timeStr) {
    return `${dateStr}T${timeStr}:00+05:30`;
  }
  return `${dateStr}T23:59:00+05:30`;
}

// Always displays regular 12-hour time with AM or PM (e.g. "Due 5:30 PM")
function formatDueLabel(task) {
  if (!task.hasCustomTime) {
    return 'Due by end of day';
  }
  const dueDate = new Date(task.dueAt);
  if (Number.isNaN(dueDate.getTime())) {
    return 'Due by end of day';
  }
  const formattedTime = new Intl.DateTimeFormat('en-US', {
    timeZone: IST_TIMEZONE,
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(dueDate);
  return `Due ${formattedTime}`;
}

function isTaskOverdue(task) {
  if (task.done) return false;
  const dueMs = Date.parse(task.dueAt);
  if (Number.isNaN(dueMs)) return false;
  return Date.now() > dueMs;
}

function createUniqueGuestId(prefix = 't') {
  guestIdCounter += 1;
  return `${prefix}-${Date.now()}-${guestIdCounter}-${Math.random().toString(36).slice(2, 6)}`;
}

// --- Storage Helpers ---

// Saves the tasks array into localStorage as JSON
function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch (err) {
    console.error('Could not save tasks to localStorage:', err);
  }
}

// Safely loads tasks from localStorage, falling back to [] if missing or corrupted
function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      tasks = [];
      return;
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      tasks = [];
      return;
    }
    const fallbackToday = getTodayIST();
    tasks = parsed
      .filter((item) => item && typeof item.text === 'string')
      .map((item) => ({
        id: item.id,
        text: item.text,
        done: Boolean(item.done),
        dueAt: item.dueAt || buildGuestDueAt(item.date || fallbackToday, ''),
        hasCustomTime: Boolean(item.hasCustomTime),
        date: item.date || fallbackToday,
        routineId: item.routineId ?? null,
      }));
  } catch {
    tasks = [];
  }
}

// --- Header & Selector Updates ---

function updateHeaderUI() {
  const hour = getCurrentHourIST();
  let greeting = 'Good evening';
  if (hour < 12) {
    greeting = 'Good morning';
  } else if (hour < 17) {
    greeting = 'Good afternoon';
  }

  greetingTextEl.textContent = currentUser ? `${greeting}, ${currentUser.name}` : greeting;
  todayDateEl.textContent = formatDateHeading(selectedDate);

  guestBannerEl.hidden = Boolean(currentUser);
  accountActionsEl.hidden = !currentUser;
  if (userBadgeEl) {
    userBadgeEl.textContent = currentUser ? currentUser.email : '';
  }
}

function updateSelectorUI() {
  const today = getTodayIST();
  const tomorrow = addDays(today, 1);

  dayButtons.forEach((btn) => {
    const target = btn.dataset.day === 'today' ? today : tomorrow;
    btn.classList.toggle('is-active', selectedDate === target);
  });

  datePickerEl.value = selectedDate;

  filterButtons.forEach((btn) => {
    const active = btn.dataset.filter === currentFilter;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-pressed', String(active));
  });
}

// --- Main Render Function (rebuilds the list from `tasks`) ---

function render() {
  updateHeaderUI();
  updateSelectorUI();

  // Filter tasks for the currently selected day
  const dayTasks = tasks.filter((t) => t.date === selectedDate);
  const remainingCount = dayTasks.filter((t) => !t.done).length;
  const completedCount = dayTasks.length - remainingCount;

  // Update quiet daily completion bar
  if (progressFillEl) {
    const percent = dayTasks.length === 0 ? 0 : Math.round((completedCount / dayTasks.length) * 100);
    progressFillEl.style.width = `${percent}%`;
  }

  // Apply active filter tab
  const visibleTasks = dayTasks.filter((t) => {
    if (currentFilter === 'active') return !t.done;
    if (currentFilter === 'done') return t.done;
    return true;
  });

  // Rebuild the <ul> from scratch using safe DOM nodes and textContent only
  taskListEl.textContent = '';

  for (const task of visibleTasks) {
    const li = document.createElement('li');
    li.className = 'task-item';
    if (task.done) li.classList.add('is-done');

    const mainRow = document.createElement('div');
    mainRow.className = 'task-main-row';

    // Animated custom checkbox button
    const checkBtn = document.createElement('button');
    checkBtn.type = 'button';
    checkBtn.className = 'task-check-btn';
    checkBtn.dataset.action = 'toggle';
    checkBtn.dataset.id = String(task.id);
    checkBtn.setAttribute('role', 'checkbox');
    checkBtn.setAttribute('aria-checked', String(task.done));
    checkBtn.setAttribute(
      'aria-label',
      task.done ? `Mark "${task.text}" as not done` : `Mark "${task.text}" as done`
    );

    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 16 16');
    svg.setAttribute('aria-hidden', 'true');
    svg.classList.add('task-check-svg');

    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', 'M3.2 8.4L6.6 11.8L12.8 4.4');
    path.classList.add('task-check-path');
    svg.appendChild(path);
    checkBtn.appendChild(svg);

    // Task text + metadata
    const body = document.createElement('div');
    body.className = 'task-body';

    const textSpan = document.createElement('span');
    textSpan.className = 'task-text';
    textSpan.textContent = task.text;

    const meta = document.createElement('div');
    meta.className = 'task-meta';

    const dueSpan = document.createElement('span');
    dueSpan.textContent = formatDueLabel(task);
    meta.appendChild(dueSpan);

    if (task.routineId !== null && task.routineId !== undefined) {
      const dailyTag = document.createElement('span');
      dailyTag.className = 'tag-daily';
      dailyTag.textContent = 'daily';
      meta.appendChild(dailyTag);
    }

    if (isTaskOverdue(task)) {
      const overdueTag = document.createElement('span');
      overdueTag.className = 'tag-overdue';
      overdueTag.textContent = 'Overdue';
      meta.appendChild(overdueTag);
    }

    body.appendChild(textSpan);
    body.appendChild(meta);

    // Delete button
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'task-delete-btn';
    deleteBtn.dataset.action = 'delete';
    deleteBtn.dataset.id = String(task.id);
    deleteBtn.setAttribute('aria-label', `Delete "${task.text}"`);
    deleteBtn.textContent = '×';

    mainRow.appendChild(checkBtn);
    mainRow.appendChild(body);
    mainRow.appendChild(deleteBtn);
    li.appendChild(mainRow);

    // Inline delete choice when deleting a routine task
    if (String(pendingDeleteId) === String(task.id) && task.routineId !== null) {
      const prompt = document.createElement('div');
      prompt.className = 'routine-delete-prompt';

      const promptLabel = document.createElement('span');
      promptLabel.textContent = 'Delete daily task:';

      const onlyThisBtn = document.createElement('button');
      onlyThisBtn.type = 'button';
      onlyThisBtn.className = 'routine-choice-btn';
      onlyThisBtn.dataset.action = 'delete-one';
      onlyThisBtn.dataset.id = String(task.id);
      onlyThisBtn.textContent = 'Only this day';

      const futureBtn = document.createElement('button');
      futureBtn.type = 'button';
      futureBtn.className = 'routine-choice-btn is-danger';
      futureBtn.dataset.action = 'delete-all';
      futureBtn.dataset.id = String(task.id);
      futureBtn.textContent = 'This and all future days';

      const cancelBtn = document.createElement('button');
      cancelBtn.type = 'button';
      cancelBtn.className = 'routine-choice-btn';
      cancelBtn.dataset.action = 'cancel-delete';
      cancelBtn.dataset.id = String(task.id);
      cancelBtn.textContent = 'Cancel';

      prompt.appendChild(promptLabel);
      prompt.appendChild(onlyThisBtn);
      prompt.appendChild(futureBtn);
      prompt.appendChild(cancelBtn);
      li.appendChild(prompt);
    }

    taskListEl.appendChild(li);
  }

  // Empty state copy per active filter
  if (visibleTasks.length === 0) {
    emptyStateEl.textContent = EMPTY_MESSAGES[currentFilter] || EMPTY_MESSAGES.all;
    emptyStateEl.hidden = false;
  } else {
    emptyStateEl.hidden = true;
  }

  // Live remaining counter
  const unit = remainingCount === 1 ? 'thing' : 'things';
  taskCounterEl.textContent = `${remainingCount} ${unit} left`;

  // Disable Clear completed when nothing is completed on this day
  clearCompletedBtn.disabled = completedCount === 0;
}

// --- API Helpers ---


const API_BASE = 'https://to-do-k51w.onrender.com';

async function apiRequest(url, options = {}) {
  const res = await fetch(`${API_BASE}${url}`, {
    credentials: 'include',
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new Error('NO_BACKEND');
  }

  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'Request failed');
    err.status = res.status;
    throw err;
  }
  return data;
}


async function syncFromServer() {
  try {
    const meData = await apiRequest('/api/auth/me', { method: 'GET' });
    currentUser = meData.user;

    const tasksData = await apiRequest('/api/tasks', { method: 'GET' });
    tasks = tasksData.tasks;
    save();
    render();
  } catch (err) {
    // 401 or static server (Live Server) means guest mode using localStorage
    if (err.status === 401 || err.message === 'NO_BACKEND') {
      currentUser = null;
      render();
      return;
    }
    // Network offline while cached: keep localStorage offline cache intact
    console.warn('Could not sync with server, showing cached tasks:', err.message);
  }
}

// --- Task Actions ---

async function handleAddTask(event) {
  event.preventDefault();
  formErrorEl.textContent = '';

  const text = taskInputEl.value.trim();
  const time = getSelectedTime24h();
  const repeatDaily = taskRepeatEl.checked;

  if (!text) {
    formErrorEl.textContent = 'Please write a task before adding.';
    taskInputEl.focus();
    return;
  }

  if (currentUser) {
    addBtnEl.disabled = true;
    try {
      const data = await apiRequest('/api/tasks', {
        method: 'POST',
        body: JSON.stringify({
          text,
          date: selectedDate,
          time,
          repeatDaily,
        }),
      });
      tasks.push(...data.tasks);
      save();
      pendingDeleteId = null;
      taskInputEl.value = '';
      resetTimePicker();
      taskRepeatEl.checked = false;
      render();
    } catch (err) {
      formErrorEl.textContent = err.message;
    } finally {
      addBtnEl.disabled = false;
    }
    return;
  }

  // Guest mode (localStorage)
  if (repeatDaily) {
    const routineId = createUniqueGuestId('routine');
    const todayWindowEnd = addDays(getTodayIST(), 30);
    const startWindowEnd = addDays(selectedDate, 30);
    const endDate = startWindowEnd > todayWindowEnd ? startWindowEnd : todayWindowEnd;

    let cursor = selectedDate;
    while (cursor <= endDate) {
      tasks.push({
        id: createUniqueGuestId('task'),
        text,
        done: false,
        dueAt: buildGuestDueAt(cursor, time),
        hasCustomTime: Boolean(time),
        date: cursor,
        routineId,
      });
      cursor = addDays(cursor, 1);
    }
  } else {
    tasks.push({
      id: createUniqueGuestId('task'),
      text,
      done: false,
      dueAt: buildGuestDueAt(selectedDate, time),
      hasCustomTime: Boolean(time),
      date: selectedDate,
      routineId: null,
    });
  }

  save();
  pendingDeleteId = null;
  taskInputEl.value = '';
  resetTimePicker();
  taskRepeatEl.checked = false;
  render();
}

async function toggleTask(taskId) {
  const target = tasks.find((t) => String(t.id) === String(taskId));
  if (!target) return;

  const nextDone = !target.done;
  target.done = nextDone;
  pendingDeleteId = null;
  save();
  render();

  if (currentUser) {
    try {
      await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PATCH',
        body: JSON.stringify({ done: nextDone }),
      });
    } catch (err) {
      // Revert if server update failed
      target.done = !nextDone;
      save();
      render();
      statusToastEl.textContent = err.message;
    }
  }
}

async function deleteTask(taskId, scope) {
  const target = tasks.find((t) => String(t.id) === String(taskId));
  if (!target) return;

  pendingDeleteId = null;

  if (currentUser) {
    try {
      const query = scope === 'all-future' ? '?scope=all-future' : '';
      await apiRequest(`/api/tasks/${encodeURIComponent(taskId)}${query}`, {
        method: 'DELETE',
      });
    } catch (err) {
      statusToastEl.textContent = err.message;
      return;
    }
  }

  if (scope === 'all-future' && target.routineId !== null) {
    tasks = tasks.filter(
      (t) => !(t.routineId === target.routineId && t.date >= target.date)
    );
  } else {
    tasks = tasks.filter((t) => String(t.id) !== String(taskId));
  }

  save();
  render();
}

async function clearCompletedForDay() {
  if (currentUser) {
    try {
      await apiRequest(`/api/tasks/completed?date=${encodeURIComponent(selectedDate)}`, {
        method: 'DELETE',
      });
    } catch (err) {
      statusToastEl.textContent = err.message;
      return;
    }
  }

  tasks = tasks.filter((t) => !(t.date === selectedDate && t.done));
  pendingDeleteId = null;
  save();
  render();
}

// --- Event Listeners ---

addFormEl.addEventListener('submit', handleAddTask);

taskInputEl.addEventListener('input', () => {
  if (formErrorEl.textContent) {
    formErrorEl.textContent = '';
  }
});

// Event delegation: single click listener on <ul> reading data-action and data-id
taskListEl.addEventListener('click', (event) => {
  const actionEl = event.target.closest('[data-action]');
  if (!actionEl) return;

  const action = actionEl.dataset.action;
  const id = actionEl.dataset.id;

  if (action === 'toggle') {
    toggleTask(id);
  } else if (action === 'delete') {
    const task = tasks.find((t) => String(t.id) === String(id));
    if (task && task.routineId !== null && task.routineId !== undefined) {
      pendingDeleteId = id;
      render();
    } else {
      deleteTask(id, 'single');
    }
  } else if (action === 'delete-one') {
    deleteTask(id, 'single');
  } else if (action === 'delete-all') {
    deleteTask(id, 'all-future');
  } else if (action === 'cancel-delete') {
    pendingDeleteId = null;
    render();
  }
});

// Day selector controls
dayButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    const today = getTodayIST();
    selectedDate = btn.dataset.day === 'today' ? today : addDays(today, 1);
    pendingDeleteId = null;
    render();
  });
});

datePickerEl.addEventListener('change', () => {
  if (datePickerEl.value) {
    selectedDate = datePickerEl.value;
    pendingDeleteId = null;
    render();
  }
});

// Filter tabs
filterButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    currentFilter = btn.dataset.filter;
    pendingDeleteId = null;
    render();
  });
});

clearCompletedBtn.addEventListener('click', clearCompletedForDay);

// Logout button
logoutBtn.addEventListener('click', async () => {
  try {
    await apiRequest('/api/auth/logout', { method: 'POST' });
  } catch {
    // Proceed cleanly even if network fails
  }
  currentUser = null;
  tasks = [];
  localStorage.removeItem(STORAGE_KEY);
  statusToastEl.textContent = '';
  render();
});

// --- Startup ---
load();
render();
syncFromServer();
