/**
 * MV3 Background Service Worker for Plumbing Maintenance Reminder.
 * Handles persistent chrome.alarms scheduling, browser restart recovery,
 * duplicate-safe desktop notifications, badge counts, and notification actions.
 */

import { classifyReminders } from '../utils/reminders.js';
import {
  STORAGE_KEYS,
  completeReminder,
  ensureStorageInitialized,
  getReminders,
  getSettings,
  markReminderNotified,
  snoozeReminder
} from '../utils/storage.js';
import { CATEGORY_MAP, formatDisplayDateTime } from '../utils/validation.js';

export const ALARM_PREFIX = 'pmr_reminder_';
export const RECONCILE_ALARM_NAME = 'pmr_reconcile';
export const RECONCILE_PERIOD_MINUTES = 15;
export const NOTIF_PREFIX = 'pmr_notif::';

let workerQueue = Promise.resolve();

/**
 * Serializes background sync/notification operations to prevent duplicate alerts.
 * @template T
 * @param {() => Promise<T>} task
 * @returns {Promise<T>}
 */
function enqueueTask(task) {
  const next = workerQueue.then(task, task);
  workerQueue = next.catch(() => {});
  return next;
}

/**
 * Extracts reminder ID from a notification ID formatted as `pmr_notif::<id>::<dueAt>`.
 * @param {string} notificationId
 * @returns {string|null}
 */
export function parseNotificationReminderId(notificationId) {
  if (typeof notificationId !== 'string' || !notificationId.startsWith(NOTIF_PREFIX)) {
    return null;
  }
  const rest = notificationId.slice(NOTIF_PREFIX.length);
  const sepIdx = rest.lastIndexOf('::');
  if (sepIdx <= 0) return null;
  return rest.slice(0, sepIdx);
}

/**
 * Updates the extension toolbar badge with the overdue reminder count.
 * @param {Array} reminders
 * @param {object} settings
 * @param {number} [now=Date.now()]
 */
export async function updateBadge(reminders, settings, now = Date.now()) {
  if (!globalThis.chrome?.action?.setBadgeText) return;
  try {
    if (!settings.badgeEnabled) {
      await globalThis.chrome.action.setBadgeText({ text: '' });
      return;
    }
    const { counts } = classifyReminders(reminders, now);
    const text = counts.overdue > 0 ? (counts.overdue > 99 ? '99+' : String(counts.overdue)) : '';
    await globalThis.chrome.action.setBadgeText({ text });
    if (text && globalThis.chrome.action.setBadgeBackgroundColor) {
      await globalThis.chrome.action.setBadgeBackgroundColor({ color: '#DC2626' });
    }
  } catch (err) {
    console.warn('[PMR] Failed to update action badge:', err);
  }
}

/**
 * Fires a Chrome desktop notification for a reminder exactly once per dueAt timestamp.
 * @param {object} reminder
 * @param {{ isCatchUp?: boolean, settings?: object, now?: number }} [options]
 * @returns {Promise<boolean>} True if a notification was created
 */
export async function triggerReminderNotification(reminder, options = {}) {
  const now = options.now ?? Date.now();
  const settings = options.settings ?? (await getSettings());

  if (!settings.notificationsEnabled) {
    return false;
  }

  // Atomically claim notification right for this reminder + dueAt before displaying
  const claim = await markReminderNotified(reminder.id, reminder.dueAt, now);
  if (!claim.marked) {
    return false;
  }

  if (!globalThis.chrome?.notifications?.create) {
    return false;
  }

  const category = CATEGORY_MAP[reminder.category]?.label || 'Plumbing Maintenance';
  const notificationId = `${NOTIF_PREFIX}${reminder.id}::${reminder.dueAt}`;
  const iconUrl = globalThis.chrome.runtime?.getURL
    ? globalThis.chrome.runtime.getURL('src/assets/icons/icon128.png')
    : 'src/assets/icons/icon128.png';

  const statusLine = options.isCatchUp
    ? `${category} (Overdue since ${formatDisplayDateTime(reminder.dueAt)})`
    : `${category} • Scheduled for ${formatDisplayDateTime(reminder.dueAt)}`;

  const message = reminder.notes
    ? `${statusLine}\n${reminder.notes}`
    : `${statusLine}\nOpen Plumbing Maintenance Reminder to manage this task.`;

  try {
    await globalThis.chrome.notifications.create(notificationId, {
      type: 'basic',
      iconUrl,
      title: reminder.title,
      message,
      contextMessage: 'Plumbing Maintenance Reminder',
      priority: reminder.priority === 'high' ? 2 : 1,
      buttons: [{ title: 'Mark Completed' }, { title: 'Snooze 1 Day' }]
    });
    return true;
  } catch (err) {
    console.error('[PMR] Failed to create notification:', err);
    return false;
  }
}

/**
 * Reconciles chrome.alarms with persisted reminders, recovers missed alerts after restart,
 * and updates the toolbar badge.
 * @param {number} [now=Date.now()]
 * @param {{ isStartup?: boolean }} [options]
 * @returns {Promise<{ scheduled: number, cleared: number, notified: number }>}
 */
export async function reconcileAlarms(now = Date.now(), options = {}) {
  return enqueueTask(async () => {
    await ensureStorageInitialized();
    const [reminders, settings] = await Promise.all([getReminders(), getSettings()]);

    await updateBadge(reminders, settings, now);

    if (!globalThis.chrome?.alarms) {
      return { scheduled: 0, cleared: 0, notified: 0 };
    }

    // Ensure periodic reconciliation alarm exists
    const existingAlarms = await globalThis.chrome.alarms.getAll();
    const hasReconcileAlarm = existingAlarms.some((a) => a.name === RECONCILE_ALARM_NAME);
    if (!hasReconcileAlarm) {
      await globalThis.chrome.alarms.create(RECONCILE_ALARM_NAME, {
        periodInMinutes: RECONCILE_PERIOD_MINUTES
      });
    }

    const activeFutureMap = new Map();
    const dueUnnotified = [];

    for (const reminder of reminders) {
      if (reminder.status !== 'active') continue;
      if (reminder.dueAt > now) {
        activeFutureMap.set(`${ALARM_PREFIX}${reminder.id}`, reminder);
      } else if (reminder.notifiedForDueAt !== reminder.dueAt) {
        dueUnnotified.push(reminder);
      }
    }

    let cleared = 0;
    const existingAlarmMap = new Map();
    for (const alarm of existingAlarms) {
      if (!alarm.name.startsWith(ALARM_PREFIX)) continue;
      const target = activeFutureMap.get(alarm.name);
      if (!target || Math.abs(alarm.scheduledTime - target.dueAt) > 1000) {
        await globalThis.chrome.alarms.clear(alarm.name);
        cleared++;
      } else {
        existingAlarmMap.set(alarm.name, alarm);
      }
    }

    let scheduled = 0;
    for (const [alarmName, reminder] of activeFutureMap.entries()) {
      if (!existingAlarmMap.has(alarmName)) {
        await globalThis.chrome.alarms.create(alarmName, { when: reminder.dueAt });
        scheduled++;
      }
    }

    let notified = 0;
    for (const overdueReminder of dueUnnotified) {
      const elapsedMs = now - overdueReminder.dueAt;
      const isRecentWindow = elapsedMs <= 2 * 60 * 1000;
      const shouldNotifyCatchUp =
        isRecentWindow || !options.isStartup || settings.notifyOnOverdueStartup;

      if (shouldNotifyCatchUp) {
        const sent = await triggerReminderNotification(overdueReminder, {
          isCatchUp: elapsedMs > 60 * 1000,
          settings,
          now
        });
        if (sent) notified++;
      }
    }

    return { scheduled, cleared, notified };
  });
}

/**
 * Handles an individual chrome.alarms.onAlarm event.
 * @param {{ name: string }} alarm
 * @param {number} [now=Date.now()]
 */
export async function handleAlarm(alarm, now = Date.now()) {
  if (!alarm || typeof alarm.name !== 'string') return;

  if (alarm.name === RECONCILE_ALARM_NAME) {
    await reconcileAlarms(now);
    return;
  }

  if (!alarm.name.startsWith(ALARM_PREFIX)) return;
  const reminderId = alarm.name.slice(ALARM_PREFIX.length);

  await enqueueTask(async () => {
    const [reminders, settings] = await Promise.all([getReminders(), getSettings()]);
    const reminder = reminders.find((r) => r.id === reminderId);

    if (reminder && reminder.status === 'active') {
      await triggerReminderNotification(reminder, {
        isCatchUp: now - reminder.dueAt > 60 * 1000,
        settings,
        now
      });
    }

    const latestReminders = await getReminders();
    await updateBadge(latestReminders, settings, now);
  });
}

/**
 * Handles notification action button clicks ("Mark Completed" or "Snooze 1 Day").
 * @param {string} notificationId
 * @param {number} buttonIndex
 */
export async function handleNotificationButtonClick(notificationId, buttonIndex) {
  const reminderId = parseNotificationReminderId(notificationId);
  if (!reminderId) return;

  try {
    if (buttonIndex === 0) {
      await completeReminder(reminderId);
    } else if (buttonIndex === 1) {
      await snoozeReminder(reminderId, 1440);
    }
    if (globalThis.chrome?.notifications?.clear) {
      await globalThis.chrome.notifications.clear(notificationId);
    }
    await reconcileAlarms();
  } catch (err) {
    console.error('[PMR] Failed to handle notification button click:', err);
  }
}

/**
 * Registers Chrome extension lifecycle and event listeners.
 */
export function registerServiceWorkerListeners() {
  if (!globalThis.chrome?.runtime) return;

  globalThis.chrome.runtime.onInstalled.addListener(() => {
    reconcileAlarms(Date.now(), { isStartup: false }).catch((err) => {
      console.error('[PMR] onInstalled reconciliation failed:', err);
    });
  });

  globalThis.chrome.runtime.onStartup.addListener(() => {
    reconcileAlarms(Date.now(), { isStartup: true }).catch((err) => {
      console.error('[PMR] onStartup reconciliation failed:', err);
    });
  });

  if (globalThis.chrome.alarms?.onAlarm) {
    globalThis.chrome.alarms.onAlarm.addListener((alarm) => {
      handleAlarm(alarm).catch((err) => {
        console.error('[PMR] Alarm handler failed:', err);
      });
    });
  }

  if (globalThis.chrome.notifications?.onButtonClicked) {
    globalThis.chrome.notifications.onButtonClicked.addListener((notificationId, buttonIndex) => {
      handleNotificationButtonClick(notificationId, buttonIndex).catch((err) => {
        console.error('[PMR] Notification button handler failed:', err);
      });
    });
  }

  if (globalThis.chrome.notifications?.onClicked) {
    globalThis.chrome.notifications.onClicked.addListener((notificationId) => {
      if (globalThis.chrome.notifications?.clear) {
        globalThis.chrome.notifications.clear(notificationId).catch(() => {});
      }
      if (globalThis.chrome.runtime?.openOptionsPage) {
        globalThis.chrome.runtime.openOptionsPage().catch(() => {});
      }
    });
  }

  if (globalThis.chrome.storage?.onChanged) {
    globalThis.chrome.storage.onChanged.addListener((changes, areaName) => {
      if (
        areaName === 'local' &&
        (changes[STORAGE_KEYS.REMINDERS] || changes[STORAGE_KEYS.SETTINGS])
      ) {
        reconcileAlarms(Date.now(), { isStartup: false }).catch((err) => {
          console.error('[PMR] Storage change reconciliation failed:', err);
        });
      }
    });
  }

  globalThis.chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    if (message.type === 'PMR_SYNC_ALARMS') {
      reconcileAlarms(Date.now(), { isStartup: false })
        .then((stats) => sendResponse({ ok: true, ...stats }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    if (message.type === 'PMR_TEST_NOTIFICATION') {
      const iconUrl = globalThis.chrome.runtime.getURL('src/assets/icons/icon128.png');
      globalThis.chrome.notifications
        .create(`pmr_test_${Date.now()}`, {
          type: 'basic',
          iconUrl,
          title: 'Plumbing Maintenance Reminder',
          message: 'Desktop notifications are enabled and working properly.',
          priority: 1
        })
        .then(() => sendResponse({ ok: true }))
        .catch((err) => sendResponse({ ok: false, error: err.message }));
      return true;
    }

    return false;
  });
}

// Auto-register listeners when running inside the Chrome Extension service worker context
if (globalThis.chrome?.runtime?.id) {
  registerServiceWorkerListeners();
}
