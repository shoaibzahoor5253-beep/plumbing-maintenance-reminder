import assert from 'node:assert/strict';
import test from 'node:test';
import {
  generateReminderId,
  parseLocalDateTime,
  validateImportedData,
  validateReminderInput
} from '../src/utils/validation.js';

test('generateReminderId produces unique IDs', () => {
  const ids = new Set();
  for (let i = 0; i < 500; i++) {
    const id = generateReminderId();
    assert.match(id, /^rem_/);
    ids.add(id);
  }
  assert.equal(ids.size, 500);
});

test('parseLocalDateTime accepts valid dates and rejects impossible calendar dates', () => {
  const ok = parseLocalDateTime('2026-12-15', '09:30');
  assert.equal(ok.valid, true);
  assert.equal(typeof ok.timestamp, 'number');

  const febInvalid = parseLocalDateTime('2026-02-30', '09:30');
  assert.equal(febInvalid.valid, false);

  const monthInvalid = parseLocalDateTime('2026-13-01', '09:30');
  assert.equal(monthInvalid.valid, false);

  const timeInvalid = parseLocalDateTime('2026-12-15', '25:99');
  assert.equal(timeInvalid.valid, false);
});

test('validateReminderInput enforces required title, future dueAt, and length limits', () => {
  const now = new Date(2026, 11, 2, 12, 0, 0, 0).getTime();

  const missingTitle = validateReminderInput(
    { title: '   ', category: 'drain', date: '2026-12-03', time: '09:00' },
    { allowPast: false, now }
  );
  assert.equal(missingTitle.valid, false);
  assert.ok(missingTitle.errors.title);

  const pastDue = validateReminderInput(
    { title: 'Flush water heater', category: 'water_heater', date: '2026-12-01', time: '09:00' },
    { allowPast: false, now }
  );
  assert.equal(pastDue.valid, false);
  assert.ok(pastDue.errors.dateTime);

  const pastAllowedOnEdit = validateReminderInput(
    { title: 'Flush water heater', category: 'water_heater', date: '2026-12-01', time: '09:00' },
    { allowPast: true, now }
  );
  assert.equal(pastAllowedOnEdit.valid, true);

  const tooLongNotes = validateReminderInput(
    {
      title: 'Inspect shutoff valve',
      category: 'leak',
      date: '2026-12-05',
      time: '10:00',
      notes: 'x'.repeat(501)
    },
    { allowPast: false, now }
  );
  assert.equal(tooLongNotes.valid, false);
  assert.ok(tooLongNotes.errors.notes);

  const valid = validateReminderInput(
    {
      title: '  Inspect under-sink lines  ',
      category: 'leak',
      date: '2026-12-05',
      time: '10:00',
      recurrence: 'quarterly',
      priority: 'high',
      notes: '  Check kitchen and guest bath  '
    },
    { allowPast: false, now }
  );
  assert.equal(valid.valid, true);
  assert.equal(valid.value.title, 'Inspect under-sink lines');
  assert.equal(valid.value.notes, 'Check kitchen and guest bath');
});

test('validateImportedData validates JSON backup structure and deduplicates IDs', () => {
  const badJson = validateImportedData('{bad json');
  assert.equal(badJson.valid, false);

  const missingArray = validateImportedData({ settings: {} });
  assert.equal(missingArray.valid, false);

  const duplicateIds = validateImportedData({
    reminders: [
      {
        id: 'rem_dup',
        title: 'Task 1',
        category: 'drain',
        dueAt: Date.now() + 60000,
        recurrence: 'none',
        priority: 'normal'
      },
      {
        id: 'rem_dup',
        title: 'Task 2',
        category: 'toilet',
        dueAt: Date.now() + 120000,
        recurrence: 'monthly',
        priority: 'high'
      }
    ],
    settings: {
      notificationsEnabled: false,
      defaultReminderTime: '08:15'
    }
  });

  assert.equal(duplicateIds.valid, true);
  assert.equal(duplicateIds.reminders.length, 2);
  assert.notEqual(duplicateIds.reminders[0].id, duplicateIds.reminders[1].id);
  assert.equal(duplicateIds.settings.notificationsEnabled, false);
  assert.equal(duplicateIds.settings.defaultReminderTime, '08:15');
});
