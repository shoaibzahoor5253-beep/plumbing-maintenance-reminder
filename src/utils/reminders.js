/**
 * Plumbing reminder domain helpers, recommended templates, and maintenance tips.
 */

import { generateReminderId } from './validation.js';

/**
 * Recommended household plumbing maintenance templates across all core categories.
 */
export const RECOMMENDED_TEMPLATES = Object.freeze([
  {
    title: 'Flush Water Heater Tank & Test TPR Valve',
    category: 'water_heater',
    offsetDays: 30,
    recurrence: 'biannual',
    priority: 'high',
    notes: 'Drain sediment from the tank bottom, check anode rod condition, and test the temperature-pressure relief valve.'
  },
  {
    title: 'Clean Sink & Shower Drains (Enzymatic Care)',
    category: 'drain',
    offsetDays: 7,
    recurrence: 'monthly',
    priority: 'normal',
    notes: 'Clear hair traps and P-traps, flush with warm water, and use a pipe-safe enzymatic cleaner.'
  },
  {
    title: 'Inspect Under-Sink Supply Lines & Shutoff Valves',
    category: 'leak',
    offsetDays: 14,
    recurrence: 'quarterly',
    priority: 'high',
    notes: 'Check kitchen, bathroom, and laundry hoses for moisture, corrosion, or slow drips. Exercise angle stops.'
  },
  {
    title: 'Descale Faucet Aerators & Showerheads',
    category: 'faucet',
    offsetDays: 21,
    recurrence: 'quarterly',
    priority: 'normal',
    notes: 'Unscrew aerators, soak in white vinegar to clear mineral buildup, and inspect washers for wear.'
  },
  {
    title: 'Test Toilet Flapper & Check Tank Components',
    category: 'toilet',
    offsetDays: 10,
    recurrence: 'quarterly',
    priority: 'normal',
    notes: 'Add food coloring to the tank for 15 minutes to catch silent flapper leaks and inspect the fill valve.'
  }
]);

/**
 * General household plumbing maintenance tips displayed in the Tips view and Options page.
 */
export const PLUMBING_TIPS = Object.freeze([
  {
    id: 'tip-water-heater',
    category: 'water_heater',
    title: 'Flush Sediment Every 6–12 Months',
    summary:
      'Sediment buildup at the bottom of a tank water heater reduces heating efficiency and accelerates tank corrosion. Flushing 2–3 gallons twice a year helps extend tank life.',
    suggestedTitle: 'Flush Water Heater Sediment',
    suggestedRecurrence: 'biannual'
  },
  {
    id: 'tip-drains',
    category: 'drain',
    title: 'Skip Harsh Chemical Drain Cleaners',
    summary:
      'Caustic chemical cleaners can corrode older metal pipes and damage rubber seals. Use mesh drain strainers, a plastic hair snake, or enzymatic drain treatments instead.',
    suggestedTitle: 'Clean Bathroom & Kitchen Drains',
    suggestedRecurrence: 'monthly'
  },
  {
    id: 'tip-leaks',
    category: 'leak',
    title: 'Run a 15-Minute Water Meter Leak Check',
    summary:
      'Turn off all faucets and appliances, note your water meter dial, and recheck after 15 minutes. Movement indicates a hidden leak in pipes, irrigation, or toilets.',
    suggestedTitle: 'Perform Water Meter Leak Check',
    suggestedRecurrence: 'quarterly'
  },
  {
    id: 'tip-faucets',
    category: 'faucet',
    title: 'Clean Aerators to Restore Water Pressure',
    summary:
      'Low faucet flow is often caused by mineral scale trapped in the aerator screen. Soaking the aerator in diluted white vinegar for 20 minutes restores smooth flow.',
    suggestedTitle: 'Descale Kitchen & Bath Aerators',
    suggestedRecurrence: 'quarterly'
  },
  {
    id: 'tip-toilets',
    category: 'toilet',
    title: 'Catch Silent Toilet Leaks with the Dye Test',
    summary:
      'A worn flapper can waste hundreds of gallons monthly without visible puddles. Drop a few drops of food coloring into the tank; color in the bowl after 15 minutes means replace the flapper.',
    suggestedTitle: 'Run Toilet Tank Dye Leak Test',
    suggestedRecurrence: 'quarterly'
  },
  {
    id: 'tip-shutoff',
    category: 'custom',
    title: 'Know & Exercise Your Main Water Shutoff Valve',
    summary:
      'Label your main shutoff valve so everyone in the household can find it in an emergency, and turn it off and back on twice a year so it never seizes.',
    suggestedTitle: 'Test & Exercise Main Water Shutoff Valve',
    suggestedRecurrence: 'biannual'
  }
]);

/**
 * Classifies reminders into upcoming, overdue, and completed lists with consistent sorting.
 * @param {Array} reminders
 * @param {number} [now=Date.now()]
 * @returns {{ upcoming: Array, overdue: Array, completed: Array, counts: { upcoming: number, overdue: number, completed: number, total: number } }}
 */
export function classifyReminders(reminders = [], now = Date.now()) {
  const upcoming = [];
  const overdue = [];
  const completed = [];

  for (const item of reminders) {
    if (!item || typeof item !== 'object') continue;
    if (item.status === 'completed') {
      completed.push(item);
    } else if (item.dueAt <= now) {
      overdue.push(item);
    } else {
      upcoming.push(item);
    }
  }

  upcoming.sort((a, b) => a.dueAt - b.dueAt);
  overdue.sort((a, b) => a.dueAt - b.dueAt);
  completed.sort((a, b) => (b.completedAt || b.updatedAt) - (a.completedAt || a.updatedAt));

  return {
    upcoming,
    overdue,
    completed,
    counts: {
      upcoming: upcoming.length,
      overdue: overdue.length,
      completed: completed.length,
      total: upcoming.length + overdue.length + completed.length
    }
  };
}

/**
 * Adds calendar months cleanly (clamping end-of-month days, e.g., Jan 31 + 1 month -> Feb 28).
 * @param {number} timestamp
 * @param {number} months
 * @returns {number}
 */
function addCalendarMonths(timestamp, months) {
  const date = new Date(timestamp);
  const originalDay = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();

  date.setDate(1);
  date.setMonth(date.getMonth() + months);
  const lastDayOfTargetMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(originalDay, lastDayOfTargetMonth));
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
}

/**
 * Computes the next due timestamp for recurring reminders.
 * Ensures the returned timestamp is strictly in the future relative to `now`.
 * @param {number} currentDueAt
 * @param {string} recurrence
 * @param {number} [now=Date.now()]
 * @returns {number|null}
 */
export function computeNextDueAt(currentDueAt, recurrence, now = Date.now()) {
  const monthStepMap = {
    monthly: 1,
    quarterly: 3,
    biannual: 6,
    annual: 12
  };
  const step = monthStepMap[recurrence];
  if (!step) return null;

  let next = addCalendarMonths(currentDueAt, step);
  let guard = 0;
  while (next <= now && guard < 120) {
    next = addCalendarMonths(next, step);
    guard++;
  }
  return next;
}

/**
 * Builds a normalized reminder record from validated input.
 * @param {object} validated
 * @param {object|null} [existing=null]
 * @param {number} [now=Date.now()]
 * @returns {object}
 */
export function buildReminderRecord(validated, existing = null, now = Date.now()) {
  if (!existing) {
    return {
      id: generateReminderId(),
      title: validated.title,
      category: validated.category,
      dueAt: validated.dueAt,
      recurrence: validated.recurrence,
      priority: validated.priority,
      notes: validated.notes || '',
      status: 'active',
      completedAt: null,
      notifiedAt: null,
      notifiedForDueAt: null,
      createdAt: now,
      updatedAt: now
    };
  }

  const dueChanged = existing.dueAt !== validated.dueAt;
  return {
    ...existing,
    title: validated.title,
    category: validated.category,
    dueAt: validated.dueAt,
    recurrence: validated.recurrence,
    priority: validated.priority,
    notes: validated.notes || '',
    status: 'active',
    completedAt: null,
    notifiedAt: dueChanged ? null : existing.notifiedAt,
    notifiedForDueAt: dueChanged ? null : existing.notifiedForDueAt,
    updatedAt: now
  };
}

/**
 * Computes a local future timestamp `offsetDays` from `now` at the user's default HH:MM.
 * @param {number} offsetDays
 * @param {string} [defaultTime='09:00']
 * @param {number} [now=Date.now()]
 * @returns {number}
 */
export function computeTemplateDueAt(offsetDays, defaultTime = '09:00', now = Date.now()) {
  const [hStr, mStr] = (defaultTime || '09:00').split(':');
  const hours = Number.isFinite(Number(hStr)) ? Number(hStr) : 9;
  const minutes = Number.isFinite(Number(mStr)) ? Number(mStr) : 0;

  const target = new Date(now);
  target.setDate(target.getDate() + offsetDays);
  target.setHours(hours, minutes, 0, 0);

  if (target.getTime() <= now) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}
