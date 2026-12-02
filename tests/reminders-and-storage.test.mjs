import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import { classifyReminders, computeNextDueAt } from '../src/utils/reminders.js';
import {
  STORAGE_KEYS,
  addReminder,
  clearCompletedReminders,
  completeReminder,
  deleteReminder,
  ensureStorageInitialized,
  exportBackupData,
  getReminders,
  getSettings,
  importBackupData,
  markReminderNotified,
  saveSettings,
  seedRecommendedSchedule,
  snoozeReminder,
  updateReminder
} from '../src/utils/storage.js';

function createMemoryChromeStorage() {
  const store = new Map();
  return {
    storage: {
      local: {
        async get(keys) {
          const list = Array.isArray(keys) ? keys : [keys];
          const out = {};
          for (const k of list) {
            if (store.has(k)) out[k] = structuredClone(store.get(k));
          }
          return out;
        },
        async set(obj) {
          for (const [k, v] of Object.entries(obj)) {
            store.set(k, structuredClone(v));
          }
        }
      }
    }
  };
}

beforeEach(() => {
  globalThis.chrome = createMemoryChromeStorage();
});

test('CRUD lifecycle, classification, and recurrence completion work reliably', async () => {
  await ensureStorageInitialized();
  const baseNow = new Date(2026, 11, 2, 10, 0, 0, 0).getTime();

  const added = await addReminder(
    {
      title: 'Flush Water Heater',
      category: 'water_heater',
      dueAt: baseNow + 3600_000,
      recurrence: 'biannual',
      priority: 'high',
      notes: 'Garage unit'
    },
    { now: baseNow }
  );
  assert.ok(added.id.startsWith('rem_'));

  const updated = await updateReminder(
    added.id,
    {
      title: 'Flush Tankless Water Heater',
      dueAt: baseNow + 7200_000
    },
    { now: baseNow + 1000 }
  );
  assert.equal(updated.title, 'Flush Tankless Water Heater');

  const { completed, nextReminder } = await completeReminder(added.id, baseNow + 7300_000);
  assert.equal(completed.status, 'completed');
  assert.ok(nextReminder);
  assert.equal(nextReminder.status, 'active');
  assert.ok(nextReminder.dueAt > baseNow + 7300_000);

  const all = await getReminders();
  const classified = classifyReminders(all, baseNow + 7300_000);
  assert.equal(classified.counts.completed, 1);
  assert.equal(classified.counts.upcoming, 1);

  const deleted = await deleteReminder(nextReminder.id);
  assert.equal(deleted, true);

  const cleared = await clearCompletedReminders();
  assert.equal(cleared, 1);
  assert.equal((await getReminders()).length, 0);
});

test('computeNextDueAt clamps month-end dates properly', () => {
  const jan31 = new Date(2026, 0, 31, 9, 15, 0, 0).getTime();
  const next = computeNextDueAt(jan31, 'monthly', jan31 + 1000);
  const nextDate = new Date(next);
  assert.equal(nextDate.getFullYear(), 2026);
  assert.equal(nextDate.getMonth(), 1); // Feb
  assert.equal(nextDate.getDate(), 28);
  assert.equal(nextDate.getHours(), 9);
  assert.equal(nextDate.getMinutes(), 15);
});

test('markReminderNotified prevents duplicate notification claims and snooze resets markers', async () => {
  await ensureStorageInitialized();
  const now = Date.now();
  const item = await addReminder(
    {
      title: 'Check under-sink valve',
      category: 'leak',
      dueAt: now + 60_000,
      recurrence: 'none',
      priority: 'normal'
    },
    { now }
  );

  const [claim1, claim2] = await Promise.all([
    markReminderNotified(item.id, item.dueAt, now + 61_000),
    markReminderNotified(item.id, item.dueAt, now + 61_000)
  ]);

  assert.equal(claim1.marked, true);
  assert.equal(claim2.marked, false);

  const snoozed = await snoozeReminder(item.id, 1440, now + 62_000);
  assert.equal(snoozed.notifiedAt, null);
  assert.equal(snoozed.notifiedForDueAt, null);
  assert.ok(snoozed.dueAt > item.dueAt);
});

test('seedRecommendedSchedule populates 5 plumbing categories without duplicating on rerun', async () => {
  await ensureStorageInitialized();
  const first = await seedRecommendedSchedule();
  assert.equal(first.added.length, 5);

  const second = await seedRecommendedSchedule();
  assert.equal(second.added.length, 0);
  assert.equal(second.skipped, 5);
});

test('settings persistence and export/import backup round-trip cleanly', async () => {
  await ensureStorageInitialized();
  await saveSettings({ notificationsEnabled: false, defaultReminderTime: '07:45' });
  const settings = await getSettings();
  assert.equal(settings.notificationsEnabled, false);
  assert.equal(settings.defaultReminderTime, '07:45');

  const now = Date.now();
  await addReminder(
    {
      title: 'Clean shower drain',
      category: 'drain',
      dueAt: now + 86400_000,
      recurrence: 'monthly',
      priority: 'normal'
    },
    { now }
  );

  const exported = await exportBackupData();
  globalThis.chrome = createMemoryChromeStorage();
  const imported = await importBackupData(JSON.stringify(exported));
  assert.equal(imported.count, 1);

  const restoredReminders = await getReminders();
  assert.equal(restoredReminders[0].title, 'Clean shower drain');
  const rawStored = await globalThis.chrome.storage.local.get([STORAGE_KEYS.SETTINGS]);
  assert.equal(rawStored[STORAGE_KEYS.SETTINGS].defaultReminderTime, '07:45');
});
