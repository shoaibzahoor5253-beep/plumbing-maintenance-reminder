/**
 * Validation, formatting, and domain constants for Plumbing Maintenance Reminder.
 */

export const OFFICIAL_WEBSITE = 'https://www.theplumbingbrownsville.com/';

export const CATEGORIES = Object.freeze([
  {
    id: 'water_heater',
    label: 'Water Heater',
    shortLabel: 'Water Heater',
    description: 'Tank flushing, anode rod inspection, temperature & pressure relief valve checks.'
  },
  {
    id: 'drain',
    label: 'Drain Cleaning',
    shortLabel: 'Drains',
    description: 'P-trap cleaning, sink & shower strainer clearing, enzymatic drain care.'
  },
  {
    id: 'leak',
    label: 'Leak Inspection',
    shortLabel: 'Leaks',
    description: 'Under-sink supply lines, shutoff valves, water meter & hose checks.'
  },
  {
    id: 'faucet',
    label: 'Faucet & Fixture',
    shortLabel: 'Faucets',
    description: 'Aerator descaling, showerhead cleaning, cartridge & washer checks.'
  },
  {
    id: 'toilet',
    label: 'Toilet Maintenance',
    shortLabel: 'Toilets',
    description: 'Flapper inspection, dye leak test, fill valve & base seal checks.'
  },
  {
    id: 'custom',
    label: 'Custom Maintenance',
    shortLabel: 'Custom',
    description: 'Sump pump, outdoor hose bib, main shutoff valve, or custom household tasks.'
  }
]);

export const CATEGORY_MAP = Object.freeze(
  Object.fromEntries(CATEGORIES.map((cat) => [cat.id, cat]))
);

export const RECURRENCE_OPTIONS = Object.freeze([
  { id: 'none', label: 'One-time' },
  { id: 'monthly', label: 'Monthly' },
  { id: 'quarterly', label: 'Every 3 months' },
  { id: 'biannual', label: 'Every 6 months' },
  { id: 'annual', label: 'Yearly' }
]);

export const RECURRENCE_MAP = Object.freeze(
  Object.fromEntries(RECURRENCE_OPTIONS.map((opt) => [opt.id, opt]))
);

export const PRIORITY_OPTIONS = Object.freeze([
  { id: 'normal', label: 'Normal' },
  { id: 'high', label: 'High Priority' }
]);

export const MAX_TITLE_LENGTH = 100;
export const MAX_NOTES_LENGTH = 500;

/**
 * Generates a unique reminder identifier.
 * @returns {string}
 */
export function generateReminderId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `rem_${globalThis.crypto.randomUUID()}`;
  }
  const timePart = Date.now().toString(36);
  const randPart = Math.random().toString(36).slice(2, 10);
  return `rem_${timePart}_${randPart}`;
}

/**
 * Parses local date (`YYYY-MM-DD`) and time (`HH:MM`) strings into an epoch timestamp.
 * Rejects invalid calendar dates such as 2026-02-30.
 * @param {string} dateStr
 * @param {string} timeStr
 * @returns {{ valid: boolean, timestamp?: number, error?: string }}
 */
export function parseLocalDateTime(dateStr, timeStr) {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') {
    return { valid: false, error: 'Date and time are required.' };
  }

  const cleanDate = dateStr.trim();
  const cleanTime = timeStr.trim();

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanDate);
  if (!dateMatch) {
    return { valid: false, error: 'Enter a valid date in YYYY-MM-DD format.' };
  }

  const timeMatch = /^(\d{2}):(\d{2})$/.exec(cleanTime);
  if (!timeMatch) {
    return { valid: false, error: 'Enter a valid time in HH:MM format.' };
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);

  if (month < 1 || month > 12) {
    return { valid: false, error: 'Month must be between 01 and 12.' };
  }
  if (day < 1 || day > 31) {
    return { valid: false, error: 'Day must be between 01 and 31.' };
  }
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return { valid: false, error: 'Time must be between 00:00 and 23:59.' };
  }

  const constructed = new Date(year, month - 1, day, hours, minutes, 0, 0);
  if (
    Number.isNaN(constructed.getTime()) ||
    constructed.getFullYear() !== year ||
    constructed.getMonth() !== month - 1 ||
    constructed.getDate() !== day ||
    constructed.getHours() !== hours ||
    constructed.getMinutes() !== minutes
  ) {
    return { valid: false, error: 'The selected calendar date is invalid.' };
  }

  return { valid: true, timestamp: constructed.getTime() };
}

/**
 * Formats an epoch timestamp to `YYYY-MM-DD` in local time.
 * @param {number} timestamp
 * @returns {string}
 */
export function formatDateInput(timestamp) {
  const date = new Date(timestamp);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats an epoch timestamp to `HH:MM` in local time.
 * @param {number} timestamp
 * @returns {string}
 */
export function formatTimeInput(timestamp) {
  const date = new Date(timestamp);
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${hours}:${minutes}`;
}

/**
 * Formats a timestamp for display in UI cards and notifications.
 * @param {number} timestamp
 * @returns {string}
 */
export function formatDisplayDateTime(timestamp) {
  if (!Number.isFinite(timestamp)) {
    return 'Invalid date';
  }
  const date = new Date(timestamp);
  try {
    const datePart = date.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
    const timePart = date.toLocaleTimeString(undefined, {
      hour: 'numeric',
      minute: '2-digit'
    });
    return `${datePart} • ${timePart}`;
  } catch {
    return `${formatDateInput(timestamp)} ${formatTimeInput(timestamp)}`;
  }
}

/**
 * Returns a human-friendly relative time phrase (e.g., "in 2 days", "3 hours overdue").
 * @param {number} dueAt
 * @param {number} [now=Date.now()]
 * @returns {string}
 */
export function formatRelativeDue(dueAt, now = Date.now()) {
  const diffMs = dueAt - now;
  const absMs = Math.abs(diffMs);
  const minutes = Math.round(absMs / 60000);
  const hours = Math.round(absMs / 3600000);
  const days = Math.round(absMs / 86400000);

  let span;
  if (minutes < 1) {
    span = 'less than a minute';
  } else if (minutes < 60) {
    span = `${minutes} min${minutes === 1 ? '' : 's'}`;
  } else if (hours < 48) {
    span = `${hours} hr${hours === 1 ? '' : 's'}`;
  } else {
    span = `${days} day${days === 1 ? '' : 's'}`;
  }

  return diffMs >= 0 ? `Due in ${span}` : `Overdue by ${span}`;
}

/**
 * Validates and normalizes user input for creating or editing a reminder.
 * Accepts either `dueAt` (number) or `date` + `time` strings.
 * @param {object} input
 * @param {{ allowPast?: boolean, now?: number }} [options]
 * @returns {{ valid: boolean, errors: Record<string, string>, value?: object }}
 */
export function validateReminderInput(input, options = {}) {
  const { allowPast = false, now = Date.now() } = options;
  const errors = {};

  if (!input || typeof input !== 'object') {
    return { valid: false, errors: { form: 'Invalid reminder payload.' } };
  }

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!title) {
    errors.title = 'Reminder title is required.';
  } else if (title.length > MAX_TITLE_LENGTH) {
    errors.title = `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`;
  }

  const category = typeof input.category === 'string' ? input.category.trim() : 'custom';
  if (!CATEGORY_MAP[category]) {
    errors.category = 'Select a valid plumbing maintenance category.';
  }

  const recurrence = typeof input.recurrence === 'string' ? input.recurrence.trim() : 'none';
  if (!RECURRENCE_MAP[recurrence]) {
    errors.recurrence = 'Select a valid repeat schedule.';
  }

  const priority = typeof input.priority === 'string' ? input.priority.trim() : 'normal';
  if (priority !== 'normal' && priority !== 'high') {
    errors.priority = 'Select a valid priority level.';
  }

  const notes = typeof input.notes === 'string' ? input.notes.trim() : '';
  if (notes.length > MAX_NOTES_LENGTH) {
    errors.notes = `Notes must be ${MAX_NOTES_LENGTH} characters or fewer.`;
  }

  let dueAt = null;
  if (typeof input.dueAt === 'number' && Number.isFinite(input.dueAt)) {
    dueAt = Math.trunc(input.dueAt);
  } else if (input.date !== undefined || input.time !== undefined) {
    const parsed = parseLocalDateTime(input.date ?? '', input.time ?? '');
    if (!parsed.valid) {
      errors.dateTime = parsed.error;
    } else {
      dueAt = parsed.timestamp;
    }
  } else {
    errors.dateTime = 'Due date and time are required.';
  }

  if (dueAt !== null) {
    if (!Number.isFinite(dueAt) || dueAt <= 0) {
      errors.dateTime = 'Due date and time must be valid.';
    } else if (!allowPast && dueAt <= now) {
      errors.dateTime = 'Please choose a future date and time.';
    }
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: {},
    value: {
      title,
      category,
      dueAt,
      recurrence,
      priority,
      notes
    }
  };
}

/**
 * Validates and sanitizes an imported backup object or JSON string.
 * @param {string|object} payload
 * @returns {{ valid: boolean, error?: string, reminders?: Array, settings?: object }}
 */
export function validateImportedData(payload) {
  let parsed = payload;
  if (typeof payload === 'string') {
    try {
      parsed = JSON.parse(payload);
    } catch {
      return { valid: false, error: 'Backup file is not valid JSON.' };
    }
  }

  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.reminders)) {
    return { valid: false, error: 'Backup JSON must include a "reminders" array.' };
  }

  if (parsed.reminders.length > 500) {
    return { valid: false, error: 'Backup exceeds the maximum of 500 reminders.' };
  }

  const sanitizedReminders = [];
  const seenIds = new Set();

  for (let i = 0; i < parsed.reminders.length; i++) {
    const raw = parsed.reminders[i];
    if (!raw || typeof raw !== 'object') {
      return { valid: false, error: `Reminder entry #${i + 1} is invalid.` };
    }

    const check = validateReminderInput(
      {
        title: raw.title,
        category: raw.category || 'custom',
        dueAt: Number(raw.dueAt),
        recurrence: raw.recurrence || 'none',
        priority: raw.priority || 'normal',
        notes: typeof raw.notes === 'string' ? raw.notes : ''
      },
      { allowPast: true }
    );

    if (!check.valid) {
      const firstErr = Object.values(check.errors)[0] || 'Invalid reminder fields.';
      return { valid: false, error: `Reminder #${i + 1}: ${firstErr}` };
    }

    let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim() : generateReminderId();
    if (seenIds.has(id)) {
      id = generateReminderId();
    }
    seenIds.add(id);

    const status = raw.status === 'completed' ? 'completed' : 'active';
    const createdAt = Number.isFinite(raw.createdAt) ? Math.trunc(raw.createdAt) : Date.now();
    const updatedAt = Number.isFinite(raw.updatedAt) ? Math.trunc(raw.updatedAt) : createdAt;
    const completedAt =
      status === 'completed' && Number.isFinite(raw.completedAt)
        ? Math.trunc(raw.completedAt)
        : status === 'completed'
          ? updatedAt
          : null;

    sanitizedReminders.push({
      id,
      ...check.value,
      status,
      completedAt,
      notifiedAt: Number.isFinite(raw.notifiedAt) ? Math.trunc(raw.notifiedAt) : null,
      notifiedForDueAt: Number.isFinite(raw.notifiedForDueAt)
        ? Math.trunc(raw.notifiedForDueAt)
        : null,
      createdAt,
      updatedAt
    });
  }

  let sanitizedSettings;
  if (parsed.settings && typeof parsed.settings === 'object') {
    const s = parsed.settings;
    const defaultTime =
      typeof s.defaultReminderTime === 'string' && /^\d{2}:\d{2}$/.test(s.defaultReminderTime)
        ? s.defaultReminderTime
        : '09:00';
    sanitizedSettings = {
      notificationsEnabled:
        typeof s.notificationsEnabled === 'boolean' ? s.notificationsEnabled : true,
      notifyOnOverdueStartup:
        typeof s.notifyOnOverdueStartup === 'boolean' ? s.notifyOnOverdueStartup : true,
      badgeEnabled: typeof s.badgeEnabled === 'boolean' ? s.badgeEnabled : true,
      defaultReminderTime: defaultTime
    };
  }

  return {
    valid: true,
    reminders: sanitizedReminders,
    settings: sanitizedSettings
  };
}
