# Plumbing Maintenance Reminder

A clean, local-first Chrome Extension (Manifest V3) by **[Plumbing Brownsville](https://www.theplumbingbrownsville.com/)** that helps homeowners schedule and track essential household plumbing maintenance without accounts, tracking, or cloud dependencies.

- **Official Website:** [Visit Plumbing Brownsville](https://www.theplumbingbrownsville.com/)
- **Manifest Version:** 3
- **Permissions:** `storage`, `alarms`, `notifications`

---

## Features

- **Plumbing Maintenance Categories:**
  - Water Heater Maintenance (tank flushing, anode rod, TPR valve checks)
  - Drain Cleaning (P-traps, strainers, enzymatic care)
  - Leak Inspection (under-sink supply lines, shutoff valves, water meter checks)
  - Faucet & Fixture Maintenance (aerators, showerheads, washers)
  - Toilet Maintenance (flapper, fill valve, dye leak tests)
  - Custom Household Reminders
- **Upcoming, Overdue & Completed Dashboards:** Color-coded status views, category filtering, relative due indicators, and toolbar overdue badge counter.
- **Persistent Chrome Alarms & Desktop Notifications:** Uses `chrome.alarms` and `chrome.notifications` with duplicate notification prevention, service worker restart recovery, and quick notification actions (**Mark Completed** / **Snooze 1 Day**).
- **Recurring Schedules:** Supports one-time, monthly, quarterly (3-month), biannual (6-month), and annual reminders—completing a recurring task automatically schedules the next due date.
- **Built-In Plumbing Tips & Starter Schedule:** One-click recommended maintenance schedule and actionable tips inside the extension.
- **Local JSON Backup:** Export and import reminders locally from the Options page.
- **Works 100% Independently:** All reminders and preferences stay in `chrome.storage.local`. Visiting the website is completely optional.

---

## Project Structure

```text
plumbing-maintenance-reminder/
├── index.html                  # Project landing page
├── manifest.json               # Chrome Manifest V3 configuration
├── README.md
├── .gitignore
├── src/
│   ├── popup/
│   │   ├── popup.html          # Extension popup UI
│   │   ├── popup.css           # Blue & white theme styles
│   │   └── popup.js            # Popup controller & safe DOM rendering
│   ├── background/
│   │   └── service-worker.js   # Persistent alarms, recovery & notifications
│   ├── options/
│   │   ├── options.html        # Settings, backup & About Plumbing Brownsville
│   │   ├── options.css
│   │   └── options.js
│   ├── utils/
│   │   ├── storage.js          # Serialized chrome.storage.local operations
│   │   ├── reminders.js        # Classification, recurrence, presets & tips
│   │   └── validation.js       # Input, date/time & backup schema validation
│   └── assets/
│       └── icons/              # 16x16, 32x32, 48x48, 128x128 PNG icons
├── docs/
│   ├── privacy-policy.md
│   ├── store-listing.md
│   └── testing-checklist.md
├── scripts/                    # Icon generator, ZIP packager & verification scripts
├── tests/                      # Automated Node.js test suite
└── release/                    # Production ZIP output directory
```

---

## Permissions Justification

This extension requests only the minimum permissions needed to function:

| Permission | Purpose |
| :--- | :--- |
| `storage` | Stores reminders and user preferences locally in `chrome.storage.local`. |
| `alarms` | Schedules persistent reminder alerts that survive service worker sleep and browser restarts. |
| `notifications` | Displays desktop notifications when a scheduled plumbing task becomes due. |

No host permissions, analytics, ads, remote scripts, or tracking libraries are used.

---

## Local Development & Unpacked Installation

1. Clone or open this repository locally.
2. Open Google Chrome and navigate to `chrome://extensions/`.
3. Enable **Developer mode** (top-right toggle).
4. Click **Load unpacked** and select the root repository directory (`plumbing-maintenance-reminder`).
5. Pin **Plumbing Maintenance Reminder** to your Chrome toolbar and click its icon to open the popup.

---

## Running Tests & Building the Release ZIP

Requires Node.js (v20+):

```bash
node --test tests/*.test.mjs
node scripts/build-zip.mjs
```

The production package is written to `release/plumbing-maintenance-reminder-v1.0.0.zip` with `manifest.json` at the archive root and development files excluded.

---

## Documentation & Support

- [Privacy Policy](docs/privacy-policy.md)
- [Chrome Web Store Listing](docs/store-listing.md)
- [QA Testing Checklist](docs/testing-checklist.md)
- [Official Plumbing Website](https://www.theplumbingbrownsville.com/)
