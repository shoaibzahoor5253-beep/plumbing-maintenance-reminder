# Chrome Web Store Listing Guide — Plumbing Maintenance Reminder

Use the exact metadata and submission instructions below when publishing to the Chrome Web Store Developer Dashboard.

---

## 1. Store Listing Metadata

- **Extension Name:** `Plumbing Maintenance Reminder`
- **Short Description (127 / 132 characters max):**
  `Schedule household water heater, drain, leak, faucet, and toilet maintenance reminders with private local alerts.`
- **Category:** `Tools` (or `Productivity` depending on available dashboard taxonomy)
- **Language:** `English`
- **Official Homepage URL (configure in Chrome Web Store Developer Dashboard):**
  `https://www.theplumbingbrownsville.com/`

### Relevant Keywords (for listing copy & search relevance)
- plumbing maintenance reminder
- water heater flush reminder
- household plumbing checklist
- drain cleaning schedule
- leak inspection tracker
- faucet and toilet maintenance
- home maintenance alerts

---

## 2. Detailed Description

```text
Keep your home's plumbing running smoothly and catch small issues before they turn into expensive repairs.

Plumbing Maintenance Reminder by Plumbing Brownsville is a lightweight, 100% local Chrome extension designed to help homeowners stay ahead of routine plumbing care—without sign-ups, cloud tracking, or subscriptions.

KEY FEATURES
• Dedicated Plumbing Categories: Organize tasks for Water Heaters, Drain Cleaning, Leak Inspections, Faucets & Fixtures, Toilets, or Custom Household Maintenance.
• Upcoming, Overdue & Completed Dashboards: Instantly see what is due next, spot overdue inspections with a toolbar badge counter, and keep a log of completed work.
• Reliable Desktop Notifications: Powered by Chrome Alarms (chrome.alarms) and Chrome Notifications (chrome.notifications) with browser-restart recovery and duplicate-alert prevention.
• Actionable Notification Buttons: Mark a task completed or snooze it for 1 day right from your desktop notification.
• Recurring Schedules: Set one-time, monthly, every 3 months, every 6 months, or yearly intervals. Completing a recurring task automatically schedules the next occurrence.
• One-Click Starter Schedule & Plumbing Tips: Populate a recommended homeowner plumbing checklist in one click or browse preventive tips inside the popup.
• Local JSON Backup: Export and restore your reminders anytime from the Settings page.

PRIVATE & INDEPENDENT
• All reminders and settings are stored locally using chrome.storage.local.
• Zero analytics, zero ads, zero external scripts, and zero personal data collection.
• Works completely offline and independently—optional links to visit Plumbing Brownsville (https://www.theplumbingbrownsville.com/) are included for homeowners seeking professional plumbing information.
```

---

## 3. Permission Justifications (Privacy Tab in Developer Dashboard)

- **Single Purpose Description:**
  `Helps users schedule, organize, and receive local desktop notifications for household plumbing maintenance tasks.`

- **`storage`:**
  `Used exclusively to store the user's plumbing maintenance reminders and notification preferences locally via chrome.storage.local.`

- **`alarms`:**
  `Used to schedule persistent reminder timers via chrome.alarms so maintenance alerts trigger accurately even after the service worker goes idle or Chrome restarts.`

- **`notifications`:**
  `Used to display local desktop notifications when scheduled plumbing maintenance reminders become due, with optional Mark Completed and Snooze actions.`

- **Remote Code:**
  `No, I am not using Remote code.` (All JavaScript, HTML, CSS, and SVG assets are bundled inside the extension package.)

- **Data Usage Certification:**
  Certify that the extension does **not** collect or transmit user data. Link the published Privacy Policy (`docs/privacy-policy.md`).

---

## 4. Visual Assets & Screenshot Requirements

Prepare these assets before submitting:

- **Store Icon:** `128x128` PNG (`src/assets/icons/icon128.png` is included).
- **Screenshots (1 to 5 required):** `1280x800` or `640x400` PNG/JPEG (24-bit, no alpha transparency):
  1. Popup Upcoming Dashboard showing categorized reminders (Water Heater, Drain, Leak).
  2. Add/Edit Reminder modal with quick-fill chips and recurrence options.
  3. Overdue alert state + Tips tab view.
  4. Settings & About Plumbing Brownsville options page (`src/options/options.html`).
- **Small Promo Tile (optional):** `440x280` PNG/JPEG matching the blue-and-white visual theme.

---

## 5. Exact Chrome Web Store Submission Steps

1. Run the automated verification suite and build the clean production ZIP:
   ```bash
   node --test tests/*.test.mjs
   node scripts/build-zip.mjs
   ```
2. Verify `release/plumbing-maintenance-reminder-v1.0.0.zip` contains `manifest.json` at its root and loads cleanly via `chrome://extensions/` → **Load unpacked**.
3. Sign in to the [Chrome Web Store Developer Dashboard](https://chrome.google.com/webstore/devconsole).
4. Click **New Item** and upload `release/plumbing-maintenance-reminder-v1.0.0.zip`.
5. Complete the **Store Listing** tab:
   - Paste the Short Description and Detailed Description above.
   - Select the Category (`Tools` / `Productivity`) and Language (`English`).
   - Upload the `128x128` icon and `1280x800` / `640x400` screenshots.
   - Set **Homepage URL** to `https://www.theplumbingbrownsville.com/`.
6. Complete the **Privacy Practices** tab:
   - Enter the Single Purpose Description and exact permission justifications for `storage`, `alarms`, and `notifications`.
   - Confirm **No remote code** and zero personal data collection.
   - Provide the hosted URL to your Privacy Policy (sourced from `docs/privacy-policy.md`).
7. Save draft, verify preview, and click **Submit for Review**.
