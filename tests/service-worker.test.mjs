import assert from 'node:assert/strict';
import test, { beforeEach } from 'node:test';
import {
  ALARM_PREFIX,
  RECONCILE_ALARM_NAME,
  handleAlarm,
  handleNotificationButtonClick,
  reconcileAlarms
} from '../src/background/service-worker.js';
import { addReminder, ensureStorageInitialized, getReminders } from '../src/utils/storage.js';

function createChromeMock() {
  const store = new Map();
  const alarms = new Map();
  const notifications = [];
  const clearedNotifications = [];
  let badgeText = '';

  return {
    _notifications: notifications,
    _clearedNotifications: clearedNotifications,
    _alarms: alarms,
    _getBadgeText: () => badgeText,
    runtime: {
      getURL: (p) => `chrome-extension://test-id/${p}`
    },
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
    },
    alarms: {
      async getAll() {
        return Array.from(alarms.values()).map((a) => ({ ...a }));
      },
      async create(name, info) {
        alarms.set(name, {
          name,
          scheduledTime: info.when ?? Date.now() + (info.periodInMinutes || 1) * 60_000,
          periodInMinutes: info.periodInMinutes
        });
      },
      async clear(name) {
        return alarms.delete(name);
      }
    },
    notifications: {
      async create(id, options) {
        notifications.push({ id, options });
        return id;
      },
      async clear(id) {
        clearedNotifications.push(id);
        return true;
      }
    },
    action: {
      async setBadgeText({ text }) {
        badgeText = text;
      },
      async setBadgeBackgroundColor() {}
    }
  };
}

let chromeMock;

beforeEach(() => {
  chromeMock = createChromeMock();
  globalThis.chrome = chromeMock;
});

test('reconcileAlarms schedules future reminders, clears stale alarms, and sets overdue badge', async () => {
  await ensureStorageInitialized();
  const now = new Date(2026, 11, 2, 12, 0, 0, 0).getTime();

  const future = await addReminder(
    {
      title: 'Flush water heater',
      category: 'water_heater',
      dueAt: now + 3600_000,
      recurrence: 'biannual',
      priority: 'high'
    },
    { now }
  );

  // Add an already-stale alarm for a non-existent reminder
  await chromeMock.alarms.create(`${ALARM_PREFIX}deleted_id`, { when: now + 5000 });

  const res = await reconcileAlarms(now);
  assert.equal(res.scheduled, 1);
  assert.equal(res.cleared, 1);
  assert.ok(chromeMock._alarms.has(RECONCILE_ALARM_NAME));
  assert.ok(chromeMock._alarms.has(`${ALARM_PREFIX}${future.id}`));
  assert.equal(chromeMock._getBadgeText(), '');
});

test('handleAlarm fires notification once and prevents duplicate notifications', async () => {
  await ensureStorageInitialized();
  const now = new Date(2026, 11, 2, 12, 0, 0, 0).getTime();

  const task = await addReminder(
    {
      title: 'Test toilet flapper',
      category: 'toilet',
      dueAt: now + 10_000,
      recurrence: 'none',
      priority: 'normal'
    },
    { now }
  );

  // Trigger concurrently when due
  const dueNow = task.dueAt + 1000;
  await Promise.all([
    handleAlarm({ name: `${ALARM_PREFIX}${task.id}` }, dueNow),
    handleAlarm({ name: `${ALARM_PREFIX}${task.id}` }, dueNow)
  ]);

  assert.equal(chromeMock._notifications.length, 1);
  assert.equal(chromeMock._notifications[0].options.title, 'Test toilet flapper');
  assert.equal(chromeMock._getBadgeText(), '1');
});

test('startup recovery catches missed overdue reminders once and action buttons complete or snooze', async () => {
  await ensureStorageInitialized();
  const now = new Date(2026, 11, 2, 12, 0, 0, 0).getTime();

  const task = await addReminder(
    {
      title: 'Clean kitchen drain',
      category: 'drain',
      dueAt: now + 5_000,
      recurrence: 'monthly',
      priority: 'normal'
    },
    { now }
  );

  // Simulate Chrome restarting 2 hours after due time
  const restartTime = now + 2 * 3600_000;
  const recovery1 = await reconcileAlarms(restartTime, { isStartup: true });
  assert.equal(recovery1.notified, 1);
  assert.equal(chromeMock._notifications.length, 1);
  assert.equal(chromeMock._getBadgeText(), '1');

  // Second reconciliation must NOT notify again
  const recovery2 = await reconcileAlarms(restartTime + 60_000, { isStartup: true });
  assert.equal(recovery2.notified, 0);
  assert.equal(chromeMock._notifications.length, 1);

  // Click notification button 1 ("Snooze 1 Day")
  const notifId = chromeMock._notifications[0].id;
  await handleNotificationButtonClick(notifId, 1);
  assert.ok(chromeMock._clearedNotifications.includes(notifId));

  const afterSnooze = (await getReminders()).find((r) => r.id === task.id);
  assert.ok(afterSnooze.dueAt > restartTime);
  assert.equal(afterSnooze.notifiedForDueAt, null);

  // Click notification button 0 ("Mark Completed")
  await handleNotificationButtonClick(notifId, 0);
  const allAfterComplete = await getReminders();
  assert.equal(allAfterComplete.filter((r) => r.status === 'completed').length, 1);
  assert.equal(allAfterComplete.filter((r) => r.status === 'active').length, 1); // monthly next occurrence
});
