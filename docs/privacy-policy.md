# Privacy Policy — Plumbing Maintenance Reminder

**Effective Date:** December 2, 2026  
**Brand / Publisher Reference:** Plumbing Brownsville  
**Official Business Website:** [https://www.theplumbingbrownsville.com/](https://www.theplumbingbrownsville.com/)

---

## 1. Overview

**Plumbing Maintenance Reminder** is a standalone Chrome extension built to help homeowners track routine household plumbing maintenance (such as water heater flushes, drain cleaning, leak inspections, faucet care, and toilet checks). Your privacy is respected by design: the extension operates completely locally on your device.

## 2. Information We Do Not Collect

Plumbing Maintenance Reminder **does not collect, transmit, sell, or share** any personal or usage data. Specifically:

- No names, email addresses, phone numbers, or home addresses are collected.
- No browsing history, visited URLs, or page contents are read or transmitted.
- No analytics, telemetry, crash reporting beacons, or advertising trackers are included.
- No remote servers or third-party APIs are contacted by the extension.

## 3. Local Storage (`chrome.storage.local`)

All reminder titles, categories, scheduled dates/times, notes, completion status, and notification preferences you create are stored exclusively inside your browser via Chrome's `chrome.storage.local` API.

- Data remains on your local device unless you manually export a JSON backup file from the Options page.
- Uninstalling the extension removes its local storage according to Chrome's standard extension lifecycle.

## 4. Permissions Usage

The extension requests only three minimal permissions in `manifest.json`:

1. **`storage`** — Saves your reminders and extension preferences locally.
2. **`alarms`** — Schedules local reminder timers via `chrome.alarms` so alerts fire reliably across browser sessions.
3. **`notifications`** — Displays local Chrome desktop notifications when a plumbing reminder becomes due.

## 5. External Links

The extension includes optional links (such as the **"Visit Plumbing Brownsville"** button in the popup and the **About** section in Settings) that open the official website at [https://www.theplumbingbrownsville.com/](https://www.theplumbingbrownsville.com/) in a new browser tab when clicked by the user. Clicking external links is entirely optional; the extension functions fully offline and independently. Once you visit an external website, that website's own privacy practices apply.

## 6. Children's Privacy

Because this extension collects no personal information from any user, it does not knowingly collect data from children under 13.

## 7. Changes to This Policy

If future updates change how data is stored or handled, this Privacy Policy will be updated alongside the extension release notes in the repository and Chrome Web Store listing.

## 8. Contact Reference

For questions regarding this extension or Plumbing Brownsville services, please visit our official contact page via:  
**Website:** [https://www.theplumbingbrownsville.com/](https://www.theplumbingbrownsville.com/)
