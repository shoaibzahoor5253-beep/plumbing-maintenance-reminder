# QA Testing Checklist — Plumbing Maintenance Reminder

## 1. Automated Verification (Node.js Test Suite)
- [ ] `manifest.json` parses cleanly as valid JSON with `manifest_version: 3`.
- [ ] All referenced icons (`16`, `32`, `48`, `128`), `default_popup`, `options_ui.page`, and `background.service_worker` exist on disk.
- [ ] Permissions list contains strictly `["storage", "alarms", "notifications"]` with zero host permissions.
- [ ] Validation module accepts valid inputs and rejects empty titles, >100-char titles, invalid calendar dates (e.g., `2026-02-30`), invalid times, >500-char notes, and past timestamps for new reminders.
- [ ] Reminder classification accurately separates `upcoming`, `overdue`, and `completed` items and sorts them properly.
- [ ] Recurring completion (`monthly`, `quarterly`, `biannual`, `annual`) marks current task completed and schedules next valid future occurrence.
- [ ] Service worker `reconcileAlarms()` creates alarms for active future reminders, clears stale/completed alarms, recovers missed overdue alerts on startup, and prevents duplicate notifications for the same `dueAt`.
- [ ] Official website URL `https://www.theplumbingbrownsville.com/` is present and exact in `index.html`, `README.md`, `src/popup/popup.html`, `src/options/options.html`, `docs/store-listing.md`, and `docs/privacy-policy.md`.
- [ ] Release ZIP contains `manifest.json` at root, all `src/` runtime assets, and excludes `.git`, `tests/`, `scripts/`, `docs/`, and `node_modules/`.

## 2. Manual Chrome Browser QA (`chrome://extensions/` → Load unpacked)
- [ ] Load root directory in Chrome Developer Mode with zero manifest or service worker errors.
- [ ] Open popup: verify Blue & White layout renders cleanly without horizontal overflow or console errors.
- [ ] Verify empty states appear cleanly on `Upcoming`, `Overdue`, and `Completed` tabs when no reminders exist.
- [ ] Click **Load Starter Schedule** and verify 5 plumbing tasks appear across Water Heater, Drain, Leak, Faucet, and Toilet categories.
- [ ] Add a custom reminder due in 1–2 minutes; inspect service worker alarms (`chrome.alarms.getAll`) and confirm `pmr_reminder_<id>` is registered.
- [ ] Edit the reminder title, category, and notes; confirm changes persist after closing and reopening the popup.
- [ ] Wait for scheduled alarm (or test notification from Options page) and verify Chrome desktop notification displays with **Mark Completed** and **Snooze 1 Day** buttons.
- [ ] Click **Mark Done** on a recurring reminder and verify it moves to `Completed` while a new active occurrence appears in `Upcoming`.
- [ ] Test inline **Delete** → **Confirm Delete** flow and verify reminder + alarm are removed.
- [ ] Restart Chrome while an active reminder is past due (`notifyOnOverdueStartup` enabled) and confirm startup recovery notifies once without duplicating.
- [ ] Click **Visit Plumbing Brownsville** in popup and verify `https://www.theplumbingbrownsville.com/` opens in a new tab via `chrome.tabs.create`.
- [ ] Open Options page: verify settings toggle persistence, JSON backup export/import, About links (`target="_blank" rel="noopener noreferrer"`), and zero console errors.
