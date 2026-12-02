/**
 * Persistent storage manager backed by chrome.storage.local.
 * Serializes write operations within a context to prevent race conditions.
 */

import {
  RECOMMENDED_TEMPLATES,
  buildReminderRecord,
  computeNextDueAt,
  computeTemplateDueAt
} from './reminders.js';
import { validateImportedData, validateReminderInput } from './validation.js';

export const STORAGE_KEYS = Object.freeze({
  REMINDERS: 'pmr_reminders',
  SETTINGS: 'pmr_settings',
  META: 'pmr_meta'
});

export const DEFAULT_SETTINGS = Object.freeze({
  notificationsEnabled: true,
  notifyOnOverdueStartup: true,
  badgeEnabled: true,
  defaultReminderTime: '09:00'
});

let lockChain = Promise.resolve();

/**
 * Runs an async operation sequentially inside an in-context promise mutex.
 * @template T
 * @param {() => Promise<T>} fn
 * @returns {Promise<T>}
 */
export function withStorageLock(fn) {
  const next = lockChain.then(fn, fn);
  lockChain = next.catch(() => {});
  return next;
}

function getStorageArea() {
  if (!globalThis.chrome?.storage?.local) {
    throw new Error('chrome.storage.local is not available in this environment.');
  }
  return globalThis.chrome.storage.local;
}

async function storageGet(keys) {
  return getStorageArea().get(keys);
}

async function storageSet(items) {
  return getStorageArea().set(items);
}

/**
 * Ensures storage keys exist on initial install without overwriting existing data.
 * @returns {Promise<void>}
 */
export async function ensureStorageInitialized() {
  return withStorageLock(async () => {
    const data = await storageGet([
      STORAGE_KEYS.REMINDERS,
      STORAGE_KEYS.SETTINGS,
      STORAGE_KEYS.META
    ]);

    const updates = {};
    if (!Array.isArray(data[STORAGE_KEYS.REMINDERS])) {
      updates[STORAGE_KEYS.REMINDERS] = [];
    }
    if (!data[STORAGE_KEYS.SETTINGS] || typeof data[STORAGE_KEYS.SETTINGS] !== 'object') {
      updates[STORAGE_KEYS.SETTINGS] = { ...DEFAULT_SETTINGS };
    }
    if (!data[STORAGE_KEYS.META] || typeof data[STORAGE_KEYS.META] !== 'object') {
      updates[STORAGE_KEYS.META] = {
        initializedAt: Date.now(),
        schemaVersion: 1
      };
    }

    if (Object.keys(updates).length > 0) {
      await storageSet(updates);
    }
  });
}

/**
 * Reads extension settings merged with defaults.
 * @returns {Promise<object>}
 */
export async function getSettings() {
  const data = await storageGet([STORAGE_KEYS.SETTINGS]);
  const stored = data[STORAGE_KEYS.SETTINGS];
  return {
    ...DEFAULT_SETTINGS,
    ...(stored && typeof stored === 'object' ? stored : {})
  };
}

/**
 * Updates extension settings cleanly.
 * @param {object} partial
 * @returns {Promise<object>}
 */
export async function saveSettings(partial) {
  return withStorageLock(async () => {
    const current = await getSettings();
    const candidateTime =
      typeof partial?.defaultReminderTime === 'string' &&
      /^\d{2}:\d{2}$/.test(partial.defaultReminderTime)
        ? partial.defaultReminderTime
        : current.defaultReminderTime;

    const next = {
      notificationsEnabled:
        typeof partial?.notificationsEnabled === 'boolean'
          ? partial.notificationsEnabled
          : current.notificationsEnabled,
      notifyOnOverdueStartup:
        typeof partial?.notifyOnOverdueStartup === 'boolean'
          ? partial.notifyOnOverdueStartup
          : current.notifyOnOverdueStartup,
      badgeEnabled:
        typeof partial?.badgeEnabled === 'boolean' ? partial.badgeEnabled : current.badgeEnabled,
      defaultReminderTime: candidateTime
    };

    await storageSet({ [STORAGE_KEYS.SETTINGS]: next });
    return next;
  });
}

/**
 * Reads all reminders from chrome.storage.local.
 * @returns {Promise<Array>}
 */
export async function getReminders() {
  const data = await storageGet([STORAGE_KEYS.REMINDERS]);
  const list = data[STORAGE_KEYS.REMINDERS];
  return Array.isArray(list) ? list : [];
}

/**
 * Persists the full reminders list.
 * @param {Array} reminders
 * @returns {Promise<Array>}
 */
async function writeReminders(reminders) {
  await storageSet({ [STORAGE_KEYS.REMINDERS]: reminders });
  return reminders;
}

/**
 * Validates and adds a new reminder.
 * @param {object} input
 * @param {{ allowPast?: boolean, now?: number }} [options]
 * @returns {Promise<object>}
 */
export async function addReminder(input, options = {}) {
  const now = options.now ?? Date.now();
  const validation = validateReminderInput(input, { allowPast: options.allowPast ?? false, now });
  if (!validation.valid) {
    const message = Object.values(validation.errors)[0] || 'Invalid reminder input.';
    const error = new Error(message);
    error.validationErrors = validation.errors;
    throw error;
  }

  return withStorageLock(async () => {
    const reminders = await getReminders();
    const record = buildReminderRecord(validation.value, null, now);
    reminders.push(record);
    await writeReminders(reminders);
    return record;
  });
}

/**
 * Validates and updates an existing reminder by ID.
 * @param {string} id
 * @param {object} patch
 * @param {{ allowPast?: boolean, now?: number }} [options]
 * @returns {Promise<object>}
 */
export async function updateReminder(id, patch, options = {}) {
  if (typeof id !== 'string' || !id) {
    throw new Error('Reminder ID is required.');
  }

  const now = options.now ?? Date.now();
  return withStorageLock(async () => {
    const reminders = await getReminders();
    const index = reminders.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('Reminder not found.');
    }

    const existing = reminders[index];
    const mergedInput = {
      title: patch.title ?? existing.title,
      category: patch.category ?? existing.category,
      recurrence: patch.recurrence ?? existing.recurrence,
      priority: patch.priority ?? existing.priority,
      notes: patch.notes ?? existing.notes,
      ...(patch.date !== undefined || patch.time !== undefined
        ? { date: patch.date, time: patch.time }
        : { dueAt: patch.dueAt ?? existing.dueAt })
    };

    const validation = validateReminderInput(mergedInput, {
      allowPast: options.allowPast ?? true,
      now
    });

    if (!validation.valid) {
      const message = Object.values(validation.errors)[0] || 'Invalid reminder update.';
      const error = new Error(message);
      error.validationErrors = validation.errors;
      throw error;
    }

    const updated = buildReminderRecord(validation.value, existing, now);
    reminders[index] = updated;
    await writeReminders(reminders);
    return updated;
  });
}

/**
 * Deletes a reminder by ID.
 * @param {string} id
 * @returns {Promise<boolean>}
 */
export async function deleteReminder(id) {
  return withStorageLock(async () => {
    const reminders = await getReminders();
    const next = reminders.filter((item) => item.id !== id);
    if (next.length === reminders.length) {
      return false;
    }
    await writeReminders(next);
    return true;
  });
}

/**
 * Marks a reminder as completed. If recurring, also schedules the next active occurrence.
 * @param {string} id
 * @param {number} [now=Date.now()]
 * @returns {Promise<{ completed: object, nextReminder: object|null }>}
 */
export async function completeReminder(id, now = Date.now()) {
  return withStorageLock(async () => {
    const reminders = await getReminders();
    const index = reminders.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('Reminder not found.');
    }

    const existing = reminders[index];
    if (existing.status === 'completed') {
      return { completed: existing, nextReminder: null };
    }

    const completed = {
      ...existing,
      status: 'completed',
      completedAt: now,
      updatedAt: now
    };
    reminders[index] = completed;

    let nextReminder = null;
    if (existing.recurrence && existing.recurrence !== 'none') {
      const nextDueAt = computeNextDueAt(existing.dueAt, existing.recurrence, now);
      if (nextDueAt) {
        nextReminder = buildReminderRecord(
          {
            title: existing.title,
            category: existing.category,
            dueAt: nextDueAt,
            recurrence: existing.recurrence,
            priority: existing.priority,
            notes: existing.notes
          },
          null,
          now
        );
        reminders.push(nextReminder);
      }
    }

    await writeReminders(reminders);
    return { completed, nextReminder };
  });
}

/**
 * Snoozes an active reminder forward by the given number of minutes from max(now, dueAt).
 * Resets notification markers so the snoozed reminder triggers a fresh alert.
 * @param {string} id
 * @param {number} [minutes=1440]
 * @param {number} [now=Date.now()]
 * @returns {Promise<object>}
 */
export async function snoozeReminder(id, minutes = 1440, now = Date.now()) {
  const safeMinutes = Number.isFinite(minutes) && minutes > 0 ? minutes : 1440;
  return withStorageLock(async () => {
    const reminders = await getReminders();
    const index = reminders.findIndex((item) => item.id === id);
    if (index === -1) {
      throw new Error('Reminder not found.');
    }

    const existing = reminders[index];
    const baseTime = Math.max(now, existing.dueAt);
    const nextDueAt = baseTime + safeMinutes * 60 * 1000;

    const updated = {
      ...existing,
      status: 'active',
      dueAt: nextDueAt,
      completedAt: null,
      notifiedAt: null,
      notifiedForDueAt: null,
      updatedAt: now
    };
    reminders[index] = updated;
    await writeReminders(reminders);
    return updated;
  });
}

/**
 * Atomically marks a reminder as notified for its current `dueAt` timestamp.
 * Prevents duplicate notifications across alarm events and startup reconciliation.
 * @param {string} id
 * @param {number} expectedDueAt
 * @param {number} [notifiedAt=Date.now()]
 * @returns {Promise<{ marked: boolean, reminder: object|null }>}
 */
export async function markReminderNotified(id, expectedDueAt, notifiedAt = Date.now()) {
  return withStorageLock(async () => {
    const reminders = await getReminders();
    const index = reminders.findIndex((item) => item.id === id);
    if (index === -1) {
      return { marked: false, reminder: null };
    }

    const item = reminders[index];
    if (
      item.status !== 'active' ||
      item.dueAt !== expectedDueAt ||
      item.notifiedForDueAt === expectedDueAt
    ) {
      return { marked: false, reminder: item };
    }

    const updated = {
      ...item,
      notifiedAt,
      notifiedForDueAt: expectedDueAt
    };
    reminders[index] = updated;
    await writeReminders(reminders);
    return { marked: true, reminder: updated };
  });
}

/**
 * Removes all completed reminders.
 * @returns {Promise<number>} Count of deleted reminders
 */
export async function clearCompletedReminders() {
  return withStorageLock(async () => {
    const reminders = await getReminders();
    const remaining = reminders.filter((item) => item.status !== 'completed');
    const removedCount = reminders.length - remaining.length;
    if (removedCount > 0) {
      await writeReminders(remaining);
    }
    return removedCount;
  });
}

/**
 * Adds recommended household plumbing maintenance reminders (skipping active duplicates by title).
 * @param {number} [now=Date.now()]
 * @returns {Promise<{ added: Array, skipped: number }>}
 */
export async function seedRecommendedSchedule(now = Date.now()) {
  return withStorageLock(async () => {
    const [reminders, settings] = await Promise.all([getReminders(), getSettings()]);
    const activeTitles = new Set(
      reminders
        .filter((r) => r.status === 'active')
        .map((r) => r.title.trim().toLowerCase())
    );

    const added = [];
    let skipped = 0;

    for (const template of RECOMMENDED_TEMPLATES) {
      if (activeTitles.has(template.title.toLowerCase())) {
        skipped++;
        continue;
      }
      const dueAt = computeTemplateDueAt(template.offsetDays, settings.defaultReminderTime, now);
      const record = buildReminderRecord(
        {
          title: template.title,
          category: template.category,
          dueAt,
          recurrence: template.recurrence,
          priority: template.priority,
          notes: template.notes
        },
        null,
        now
      );
      reminders.push(record);
      added.push(record);
    }

    if (added.length > 0) {
      await writeReminders(reminders);
    }

    return { added, skipped };
  });
}

/**
 * Exports reminders and settings for local JSON backup.
 * @returns {Promise<object>}
 */
export async function exportBackupData() {
  const [reminders, settings] = await Promise.all([getReminders(), getSettings()]);
  return {
    app: 'Plumbing Maintenance Reminder',
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    reminders,
    settings
  };
}

/**
 * Validates and imports reminders (and optional settings) from a JSON backup.
 * @param {string|object} payload
 * @returns {Promise<{ count: number }>}
 */
export async function importBackupData(payload) {
  const validated = validateImportedData(payload);
  if (!validated.valid) {
    throw new Error(validated.error || 'Invalid backup file.');
  }

  return withStorageLock(async () => {
    const updates = {
      [STORAGE_KEYS.REMINDERS]: validated.reminders
    };
    if (validated.settings) {
      updates[STORAGE_KEYS.SETTINGS] = validated.settings;
    }
    await storageSet(updates);
    return { count: validated.reminders.length };
  });
}
