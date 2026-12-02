/**
 * Popup controller for Plumbing Maintenance Reminder.
 * Uses safe DOM creation (textContent) and chrome.tabs.create for external website links.
 */

import { PLUMBING_TIPS, RECOMMENDED_TEMPLATES, classifyReminders } from '../utils/reminders.js';
import {
  addReminder,
  completeReminder,
  deleteReminder,
  ensureStorageInitialized,
  getReminders,
  getSettings,
  seedRecommendedSchedule,
  snoozeReminder,
  updateReminder
} from '../utils/storage.js';
import {
  CATEGORY_MAP,
  OFFICIAL_WEBSITE,
  RECURRENCE_MAP,
  formatDateInput,
  formatDisplayDateTime,
  formatRelativeDue,
  formatTimeInput,
  validateReminderInput
} from '../utils/validation.js';

const state = {
  activeTab: 'upcoming',
  categoryFilter: 'all',
  reminders: [],
  settings: null,
  editingId: null,
  confirmDeleteId: null
};

const els = {
  statUpcoming: document.getElementById('statUpcoming'),
  statOverdue: document.getElementById('statOverdue'),
  statOverdueCard: document.getElementById('statOverdueCard'),
  statCompleted: document.getElementById('statCompleted'),
  tabButtons: Array.from(document.querySelectorAll('.tab-btn')),
  jumpStatButtons: Array.from(document.querySelectorAll('[data-jump-tab]')),
  filterBar: document.getElementById('filterBar'),
  categoryFilter: document.getElementById('categoryFilter'),
  loadPresetBtn: document.getElementById('loadPresetBtn'),
  toastBanner: document.getElementById('toastBanner'),
  listContainer: document.getElementById('listContainer'),
  openAddBtn: document.getElementById('openAddBtn'),
  openOptionsBtn: document.getElementById('openOptionsBtn'),
  visitWebsiteBtn: document.getElementById('visitWebsiteBtn'),
  formModal: document.getElementById('formModal'),
  formModalTitle: document.getElementById('formModalTitle'),
  closeModalBtn: document.getElementById('closeModalBtn'),
  cancelModalBtn: document.getElementById('cancelModalBtn'),
  reminderForm: document.getElementById('reminderForm'),
  quickPresetsRow: document.getElementById('quickPresetsRow'),
  presetChips: document.getElementById('presetChips'),
  reminderIdInput: document.getElementById('reminderIdInput'),
  titleInput: document.getElementById('titleInput'),
  categoryInput: document.getElementById('categoryInput'),
  priorityInput: document.getElementById('priorityInput'),
  dateInput: document.getElementById('dateInput'),
  timeInput: document.getElementById('timeInput'),
  recurrenceInput: document.getElementById('recurrenceInput'),
  notesInput: document.getElementById('notesInput'),
  titleError: document.getElementById('titleError'),
  dateTimeError: document.getElementById('dateTimeError'),
  notesError: document.getElementById('notesError'),
  formError: document.getElementById('formError')
};

let toastTimer = null;

function showToast(message, isError = false) {
  clearTimeout(toastTimer);
  els.toastBanner.textContent = message;
  els.toastBanner.classList.toggle('toast-error', isError);
  els.toastBanner.hidden = false;
  toastTimer = setTimeout(() => {
    els.toastBanner.hidden = true;
  }, 3200);
}

/**
 * Notifies the MV3 service worker to reconcile chrome.alarms and toolbar badge.
 */
async function syncBackgroundAlarms() {
  if (!globalThis.chrome?.runtime?.sendMessage) return;
  try {
    await globalThis.chrome.runtime.sendMessage({ type: 'PMR_SYNC_ALARMS' });
  } catch {
    // Service worker may spin up automatically on next event; storage.onChanged also triggers sync
  }
}

/**
 * Opens the official Plumbing Brownsville website using chrome.tabs.create inside extension context.
 */
function openOfficialWebsite(event) {
  if (event) event.preventDefault();
  if (globalThis.chrome?.tabs?.create) {
    globalThis.chrome.tabs.create({ url: OFFICIAL_WEBSITE });
  } else {
    window.open(OFFICIAL_WEBSITE, '_blank', 'noopener,noreferrer');
  }
}

function setActiveTab(tabName) {
  state.activeTab = tabName;
  state.confirmDeleteId = null;

  for (const btn of els.tabButtons) {
    const isSelected = btn.dataset.tab === tabName;
    btn.classList.toggle('active', isSelected);
    btn.setAttribute('aria-selected', String(isSelected));
  }

  els.filterBar.hidden = tabName === 'tips';
  render();
}

function clearFormErrors() {
  for (const errEl of [els.titleError, els.dateTimeError, els.notesError, els.formError]) {
    errEl.textContent = '';
    errEl.hidden = true;
  }
}

function openAddModal(prefill = null) {
  state.editingId = null;
  clearFormErrors();
  els.formModalTitle.textContent = 'New Maintenance Reminder';
  els.quickPresetsRow.hidden = false;
  els.reminderIdInput.value = '';

  const defaultTime = state.settings?.defaultReminderTime || '09:00';
  const defaultDue = new Date();
  defaultDue.setDate(defaultDue.getDate() + 1);
  const [hh, mm] = defaultTime.split(':');
  defaultDue.setHours(Number(hh) || 9, Number(mm) || 0, 0, 0);

  els.titleInput.value = prefill?.title || '';
  els.categoryInput.value = prefill?.category || 'water_heater';
  els.priorityInput.value = prefill?.priority || 'normal';
  els.recurrenceInput.value = prefill?.recurrence || 'none';
  els.notesInput.value = prefill?.notes || '';
  els.dateInput.value = formatDateInput(defaultDue.getTime());
  els.timeInput.value = formatTimeInput(defaultDue.getTime());

  els.formModal.hidden = false;
  els.titleInput.focus();
}

function openEditModal(reminder, options = {}) {
  state.editingId = reminder.id;
  clearFormErrors();
  els.formModalTitle.textContent = options.reschedule
    ? 'Reschedule Reminder'
    : 'Edit Maintenance Reminder';
  els.quickPresetsRow.hidden = true;
  els.reminderIdInput.value = reminder.id;

  const targetDue =
    options.reschedule || reminder.status === 'completed'
      ? Date.now() + 24 * 60 * 60 * 1000
      : reminder.dueAt;

  els.titleInput.value = reminder.title;
  els.categoryInput.value = reminder.category;
  els.priorityInput.value = reminder.priority;
  els.recurrenceInput.value = reminder.recurrence;
  els.notesInput.value = reminder.notes || '';
  els.dateInput.value = formatDateInput(targetDue);
  els.timeInput.value = formatTimeInput(targetDue);

  els.formModal.hidden = false;
  els.titleInput.focus();
}

function closeModal() {
  els.formModal.hidden = true;
  state.editingId = null;
  clearFormErrors();
}

function createBadge(text, className) {
  const span = document.createElement('span');
  span.className = `badge ${className}`;
  span.textContent = text;
  return span;
}

function createActionButton(label, className, onClick) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `action-btn ${className}`.trim();
  btn.textContent = label;
  btn.addEventListener('click', onClick);
  return btn;
}

function buildReminderCard(reminder, tabType, now) {
  const card = document.createElement('article');
  card.className = 'card';
  if (tabType === 'overdue') card.classList.add('card-overdue');
  if (tabType === 'completed') card.classList.add('card-completed');

  const top = document.createElement('div');
  top.className = 'card-top';

  const badgeRow = document.createElement('div');
  badgeRow.className = 'badge-row';

  const catLabel = CATEGORY_MAP[reminder.category]?.shortLabel || 'Custom';
  badgeRow.appendChild(createBadge(catLabel, 'badge-category'));

  if (reminder.priority === 'high') {
    badgeRow.appendChild(createBadge('High Priority', 'badge-high'));
  }

  if (reminder.recurrence && reminder.recurrence !== 'none') {
    const recLabel = RECURRENCE_MAP[reminder.recurrence]?.label || reminder.recurrence;
    badgeRow.appendChild(createBadge(recLabel, 'badge-repeat'));
  }

  if (tabType === 'overdue') {
    badgeRow.appendChild(createBadge('Overdue', 'badge-overdue'));
  } else if (tabType === 'completed') {
    badgeRow.appendChild(createBadge('Completed', 'badge-done'));
  }

  top.appendChild(badgeRow);
  card.appendChild(top);

  const titleEl = document.createElement('h3');
  titleEl.className = 'card-title';
  titleEl.textContent = reminder.title;
  card.appendChild(titleEl);

  if (reminder.notes) {
    const notesEl = document.createElement('p');
    notesEl.className = 'card-notes';
    notesEl.textContent = reminder.notes;
    card.appendChild(notesEl);
  }

  const meta = document.createElement('div');
  meta.className = 'card-meta';

  const dateText = document.createElement('span');
  dateText.textContent =
    tabType === 'completed'
      ? `Done: ${formatDisplayDateTime(reminder.completedAt || reminder.updatedAt)}`
      : formatDisplayDateTime(reminder.dueAt);

  const relText = document.createElement('span');
  relText.className = 'card-relative';
  relText.textContent =
    tabType === 'completed' ? '' : formatRelativeDue(reminder.dueAt, now);

  meta.append(dateText, relText);
  card.appendChild(meta);

  const actions = document.createElement('div');
  actions.className = 'card-actions';

  if (tabType !== 'completed') {
    actions.appendChild(
      createActionButton('Mark Done', 'action-btn-done', () => handleComplete(reminder.id))
    );
    actions.appendChild(
      createActionButton('Snooze 1d', '', () => handleSnooze(reminder.id))
    );
    actions.appendChild(
      createActionButton('Edit', '', () => openEditModal(reminder))
    );
  } else {
    actions.appendChild(
      createActionButton('Reschedule', '', () => openEditModal(reminder, { reschedule: true }))
    );
  }

  const isConfirming = state.confirmDeleteId === reminder.id;
  actions.appendChild(
    createActionButton(
      isConfirming ? 'Confirm Delete' : 'Delete',
      `action-btn-danger ${isConfirming ? 'confirming' : ''}`,
      () => handleDelete(reminder.id)
    )
  );

  card.appendChild(actions);
  return card;
}

function buildTipCard(tip) {
  const card = document.createElement('article');
  card.className = 'card';

  const top = document.createElement('div');
  top.className = 'card-top';
  const badgeRow = document.createElement('div');
  badgeRow.className = 'badge-row';
  const catLabel = CATEGORY_MAP[tip.category]?.shortLabel || 'Plumbing';
  badgeRow.appendChild(createBadge(catLabel, 'badge-category'));
  badgeRow.appendChild(
    createBadge(RECURRENCE_MAP[tip.suggestedRecurrence]?.label || 'Routine', 'badge-repeat')
  );
  top.appendChild(badgeRow);
  card.appendChild(top);

  const titleEl = document.createElement('h3');
  titleEl.className = 'card-title';
  titleEl.textContent = tip.title;
  card.appendChild(titleEl);

  const bodyEl = document.createElement('p');
  bodyEl.className = 'card-notes';
  bodyEl.textContent = tip.summary;
  card.appendChild(bodyEl);

  const actions = document.createElement('div');
  actions.className = 'card-actions';
  actions.appendChild(
    createActionButton('+ Schedule This Task', 'action-btn-done', () => {
      openAddModal({
        title: tip.suggestedTitle,
        category: tip.category,
        recurrence: tip.suggestedRecurrence,
        priority: 'normal',
        notes: tip.summary
      });
    })
  );
  card.appendChild(actions);

  return card;
}

function buildEmptyState(tabName) {
  const box = document.createElement('div');
  box.className = 'empty-state';

  const iconWrap = document.createElement('div');
  iconWrap.className = 'empty-icon';
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', '22');
  svg.setAttribute('height', '22');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  if (tabName === 'overdue') {
    path.setAttribute('d', 'M22 11.08V12a10 10 0 1 1-5.93-9.14');
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polyline');
    poly.setAttribute('points', '22 4 12 14.01 9 11.01');
    svg.append(path, poly);
  } else {
    path.setAttribute('d', 'M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z');
    svg.appendChild(path);
  }
  iconWrap.appendChild(svg);
  box.appendChild(iconWrap);

  const heading = document.createElement('h3');
  const desc = document.createElement('p');

  if (tabName === 'upcoming') {
    heading.textContent =
      state.categoryFilter === 'all'
        ? 'No upcoming plumbing reminders'
        : 'No upcoming tasks in this category';
    desc.textContent =
      'Stay ahead of leaks, sediment buildup, and costly repairs by scheduling routine checks.';
  } else if (tabName === 'overdue') {
    heading.textContent = 'All caught up!';
    desc.textContent = 'You have zero overdue plumbing maintenance reminders right now.';
  } else {
    heading.textContent = 'No completed tasks yet';
    desc.textContent = 'Completed maintenance tasks will be logged here for your home records.';
  }

  box.append(heading, desc);

  if (tabName === 'upcoming') {
    const actions = document.createElement('div');
    actions.className = 'empty-actions';

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-primary';
    addBtn.textContent = '+ Add Reminder';
    addBtn.addEventListener('click', () => openAddModal());

    const seedBtn = document.createElement('button');
    seedBtn.type = 'button';
    seedBtn.className = 'btn btn-secondary';
    seedBtn.textContent = 'Load Starter Schedule';
    seedBtn.addEventListener('click', handleLoadStarterSchedule);

    actions.append(addBtn, seedBtn);
    box.appendChild(actions);
  }

  return box;
}

function render() {
  const now = Date.now();
  const classified = classifyReminders(state.reminders, now);

  els.statUpcoming.textContent = String(classified.counts.upcoming);
  els.statOverdue.textContent = String(classified.counts.overdue);
  els.statCompleted.textContent = String(classified.counts.completed);
  els.statOverdueCard.classList.toggle('has-overdue', classified.counts.overdue > 0);

  els.listContainer.replaceChildren();

  if (state.activeTab === 'tips') {
    for (const tip of PLUMBING_TIPS) {
      els.listContainer.appendChild(buildTipCard(tip));
    }
    return;
  }

  const rawList = classified[state.activeTab] || [];
  const filtered =
    state.categoryFilter === 'all'
      ? rawList
      : rawList.filter((item) => item.category === state.categoryFilter);

  if (filtered.length === 0) {
    els.listContainer.appendChild(buildEmptyState(state.activeTab));
    return;
  }

  for (const item of filtered) {
    els.listContainer.appendChild(buildReminderCard(item, state.activeTab, now));
  }
}

async function refreshData() {
  const [reminders, settings] = await Promise.all([getReminders(), getSettings()]);
  state.reminders = reminders;
  state.settings = settings;
  render();
}

async function handleComplete(id) {
  try {
    const { nextReminder } = await completeReminder(id);
    await syncBackgroundAlarms();
    await refreshData();
    if (nextReminder) {
      showToast(`Completed! Next task scheduled for ${formatDisplayDateTime(nextReminder.dueAt)}.`);
    } else {
      showToast('Reminder marked as completed.');
    }
  } catch (err) {
    showToast(err.message || 'Could not complete reminder.', true);
  }
}

async function handleSnooze(id) {
  try {
    const updated = await snoozeReminder(id, 1440);
    await syncBackgroundAlarms();
    await refreshData();
    showToast(`Snoozed until ${formatDisplayDateTime(updated.dueAt)}.`);
  } catch (err) {
    showToast(err.message || 'Could not snooze reminder.', true);
  }
}

async function handleDelete(id) {
  if (state.confirmDeleteId !== id) {
    state.confirmDeleteId = id;
    render();
    return;
  }

  try {
    await deleteReminder(id);
    state.confirmDeleteId = null;
    await syncBackgroundAlarms();
    await refreshData();
    showToast('Reminder deleted.');
  } catch (err) {
    showToast(err.message || 'Could not delete reminder.', true);
  }
}

async function handleLoadStarterSchedule() {
  try {
    const { added, skipped } = await seedRecommendedSchedule();
    await syncBackgroundAlarms();
    await refreshData();
    if (added.length > 0) {
      showToast(`Added ${added.length} recommended plumbing reminders.`);
    } else {
      showToast(`Starter schedule already active (${skipped} already present).`);
    }
  } catch (err) {
    showToast(err.message || 'Could not load starter schedule.', true);
  }
}

async function handleFormSubmit(event) {
  event.preventDefault();
  clearFormErrors();

  const payload = {
    title: els.titleInput.value,
    category: els.categoryInput.value,
    priority: els.priorityInput.value,
    date: els.dateInput.value,
    time: els.timeInput.value,
    recurrence: els.recurrenceInput.value,
    notes: els.notesInput.value
  };

  const isEditing = Boolean(state.editingId);
  const existing = isEditing ? state.reminders.find((r) => r.id === state.editingId) : null;
  const allowPast = isEditing && existing?.dueAt <= Date.now();

  const check = validateReminderInput(payload, { allowPast });
  if (!check.valid) {
    if (check.errors.title) {
      els.titleError.textContent = check.errors.title;
      els.titleError.hidden = false;
    }
    if (check.errors.dateTime) {
      els.dateTimeError.textContent = check.errors.dateTime;
      els.dateTimeError.hidden = false;
    }
    if (check.errors.notes) {
      els.notesError.textContent = check.errors.notes;
      els.notesError.hidden = false;
    }
    if (check.errors.form || check.errors.category || check.errors.recurrence || check.errors.priority) {
      els.formError.textContent =
        check.errors.form || check.errors.category || check.errors.recurrence || check.errors.priority;
      els.formError.hidden = false;
    }
    return;
  }

  try {
    if (isEditing) {
      await updateReminder(state.editingId, check.value, { allowPast: true });
      showToast('Reminder updated.');
    } else {
      await addReminder(check.value, { allowPast: false });
      showToast('Reminder scheduled.');
    }
    closeModal();
    await syncBackgroundAlarms();
    await refreshData();
  } catch (err) {
    els.formError.textContent = err.message || 'Failed to save reminder.';
    els.formError.hidden = false;
  }
}

function renderPresetChips() {
  els.presetChips.replaceChildren();
  for (const tpl of RECOMMENDED_TEMPLATES) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'preset-chip';
    chip.textContent = CATEGORY_MAP[tpl.category]?.shortLabel || tpl.category;
    chip.title = tpl.title;
    chip.addEventListener('click', () => {
      els.titleInput.value = tpl.title;
      els.categoryInput.value = tpl.category;
      els.priorityInput.value = tpl.priority;
      els.recurrenceInput.value = tpl.recurrence;
      els.notesInput.value = tpl.notes;
      clearFormErrors();
    });
    els.presetChips.appendChild(chip);
  }
}

function bindEvents() {
  for (const btn of els.tabButtons) {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
  }

  for (const btn of els.jumpStatButtons) {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.jumpTab));
  }

  els.categoryFilter.addEventListener('change', (e) => {
    state.categoryFilter = e.target.value;
    render();
  });

  els.loadPresetBtn.addEventListener('click', handleLoadStarterSchedule);
  els.openAddBtn.addEventListener('click', () => openAddModal());
  els.closeModalBtn.addEventListener('click', closeModal);
  els.cancelModalBtn.addEventListener('click', closeModal);
  els.reminderForm.addEventListener('submit', handleFormSubmit);

  els.formModal.addEventListener('click', (e) => {
    if (e.target === els.formModal) closeModal();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !els.formModal.hidden) {
      closeModal();
    }
  });

  els.openOptionsBtn.addEventListener('click', () => {
    if (globalThis.chrome?.runtime?.openOptionsPage) {
      globalThis.chrome.runtime.openOptionsPage();
    } else {
      window.open('../options/options.html', '_blank', 'noopener,noreferrer');
    }
  });

  els.visitWebsiteBtn.addEventListener('click', openOfficialWebsite);
}

async function init() {
  renderPresetChips();
  bindEvents();
  try {
    await ensureStorageInitialized();
    await refreshData();
  } catch (err) {
    showToast(err.message || 'Unable to load reminders from local storage.', true);
  }
}

init();
