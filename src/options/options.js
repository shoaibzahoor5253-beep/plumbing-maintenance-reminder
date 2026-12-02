/**
 * Options page controller for Plumbing Maintenance Reminder.
 */

import { PLUMBING_TIPS, classifyReminders } from '../utils/reminders.js';
import {
  clearCompletedReminders,
  ensureStorageInitialized,
  exportBackupData,
  getReminders,
  getSettings,
  importBackupData,
  saveSettings,
  seedRecommendedSchedule
} from '../utils/storage.js';
import { CATEGORY_MAP } from '../utils/validation.js';

const els = {
  statusMessage: document.getElementById('statusMessage'),
  settingsForm: document.getElementById('settingsForm'),
  notificationsEnabledInput: document.getElementById('notificationsEnabledInput'),
  notifyOnOverdueStartupInput: document.getElementById('notifyOnOverdueStartupInput'),
  badgeEnabledInput: document.getElementById('badgeEnabledInput'),
  defaultReminderTimeInput: document.getElementById('defaultReminderTimeInput'),
  testNotificationBtn: document.getElementById('testNotificationBtn'),
  optUpcoming: document.getElementById('optUpcoming'),
  optOverdue: document.getElementById('optOverdue'),
  optCompleted: document.getElementById('optCompleted'),
  seedScheduleBtn: document.getElementById('seedScheduleBtn'),
  exportBackupBtn: document.getElementById('exportBackupBtn'),
  importBackupInput: document.getElementById('importBackupInput'),
  clearCompletedBtn: document.getElementById('clearCompletedBtn'),
  tipsGrid: document.getElementById('tipsGrid')
};

let statusTimer = null;

function showStatus(text, isError = false) {
  clearTimeout(statusTimer);
  els.statusMessage.textContent = text;
  els.statusMessage.classList.toggle('error', isError);
  els.statusMessage.hidden = false;
  statusTimer = setTimeout(() => {
    els.statusMessage.hidden = true;
  }, 4000);
}

async function syncAlarms() {
  if (!globalThis.chrome?.runtime?.sendMessage) return;
  try {
    await globalThis.chrome.runtime.sendMessage({ type: 'PMR_SYNC_ALARMS' });
  } catch {
    // Background worker syncs via storage.onChanged if dormant
  }
}

function renderTips() {
  els.tipsGrid.replaceChildren();
  for (const tip of PLUMBING_TIPS) {
    const card = document.createElement('article');
    card.className = 'tip-card';

    const cat = document.createElement('span');
    cat.className = 'tip-cat';
    cat.textContent = CATEGORY_MAP[tip.category]?.label || 'Plumbing';

    const h3 = document.createElement('h3');
    h3.textContent = tip.title;

    const p = document.createElement('p');
    p.textContent = tip.summary;

    card.append(cat, h3, p);
    els.tipsGrid.appendChild(card);
  }
}

async function refreshSummary() {
  const reminders = await getReminders();
  const { counts } = classifyReminders(reminders);
  els.optUpcoming.textContent = String(counts.upcoming);
  els.optOverdue.textContent = String(counts.overdue);
  els.optCompleted.textContent = String(counts.completed);
}

async function loadSettingsForm() {
  const settings = await getSettings();
  els.notificationsEnabledInput.checked = settings.notificationsEnabled;
  els.notifyOnOverdueStartupInput.checked = settings.notifyOnOverdueStartup;
  els.badgeEnabledInput.checked = settings.badgeEnabled;
  els.defaultReminderTimeInput.value = settings.defaultReminderTime || '09:00';
}

async function handleSaveSettings(event) {
  event.preventDefault();
  try {
    await saveSettings({
      notificationsEnabled: els.notificationsEnabledInput.checked,
      notifyOnOverdueStartup: els.notifyOnOverdueStartupInput.checked,
      badgeEnabled: els.badgeEnabledInput.checked,
      defaultReminderTime: els.defaultReminderTimeInput.value || '09:00'
    });
    await syncAlarms();
    showStatus('Preferences saved.');
  } catch (err) {
    showStatus(err.message || 'Could not save preferences.', true);
  }
}

async function handleTestNotification() {
  if (!globalThis.chrome?.runtime?.sendMessage) {
    showStatus('Desktop notifications require the Chrome Extension runtime.', true);
    return;
  }
  try {
    const res = await globalThis.chrome.runtime.sendMessage({ type: 'PMR_TEST_NOTIFICATION' });
    if (res?.ok) {
      showStatus('Test notification sent.');
    } else {
      showStatus(res?.error || 'Could not display test notification.', true);
    }
  } catch (err) {
    showStatus(err.message || 'Notification test failed.', true);
  }
}

async function handleSeedSchedule() {
  try {
    const { added } = await seedRecommendedSchedule();
    await syncAlarms();
    await refreshSummary();
    showStatus(
      added.length > 0
        ? `Added ${added.length} recommended plumbing reminders.`
        : 'Recommended plumbing tasks are already active.'
    );
  } catch (err) {
    showStatus(err.message || 'Could not load starter schedule.', true);
  }
}

async function handleExportBackup() {
  try {
    const data = await exportBackupData();
    const json = JSON.stringify(data, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `plumbing-reminders-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showStatus('Reminders backup exported.');
  } catch (err) {
    showStatus(err.message || 'Backup export failed.', true);
  }
}

async function handleImportBackup(event) {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;

  try {
    const text = await file.text();
    const { count } = await importBackupData(text);
    await syncAlarms();
    await Promise.all([loadSettingsForm(), refreshSummary()]);
    showStatus(`Imported ${count} reminder${count === 1 ? '' : 's'} successfully.`);
  } catch (err) {
    showStatus(err.message || 'Import failed. Please check the JSON file.', true);
  }
}

async function handleClearCompleted() {
  try {
    const removed = await clearCompletedReminders();
    await refreshSummary();
    showStatus(
      removed > 0
        ? `Cleared ${removed} completed reminder${removed === 1 ? '' : 's'}.`
        : 'No completed reminders to clear.'
    );
  } catch (err) {
    showStatus(err.message || 'Could not clear completed reminders.', true);
  }
}

async function init() {
  renderTips();
  els.settingsForm.addEventListener('submit', handleSaveSettings);
  els.testNotificationBtn.addEventListener('click', handleTestNotification);
  els.seedScheduleBtn.addEventListener('click', handleSeedSchedule);
  els.exportBackupBtn.addEventListener('click', handleExportBackup);
  els.importBackupInput.addEventListener('change', handleImportBackup);
  els.clearCompletedBtn.addEventListener('click', handleClearCompleted);

  try {
    await ensureStorageInitialized();
    await Promise.all([loadSettingsForm(), refreshSummary()]);
  } catch (err) {
    showStatus(err.message || 'Failed to load extension data.', true);
  }
}

init();
