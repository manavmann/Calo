# Chrome Web Store listing

What goes into the Chrome Web Store developer dashboard for the extension.

**Package:** built for the deployed Calo with

```sh
CALO_ORIGIN=https://caloapi-production.up.railway.app pnpm --filter @calo/extension package
```

which writes `apps/extension/calo-extension-<version>.zip`. The version is
`apps/extension/package.json`'s; raise it for each new upload.

## Store listing

**Name:** Calo

**Summary** (the manifest description, 132 characters at most):
Syncs your SFU Canvas deadlines to Calo, for Google, Apple and Notion Calendar.

**Description:**

Calo puts your SFU Canvas deadlines and events on the calendar you already
use: Google Calendar, Apple Calendar or Notion Calendar.

This extension is how Calo reads Canvas. Sign in to Calo, make a pairing code
on its Canvas page, and paste it here. The extension finds your Canvas
calendar feed while you're signed in to Canvas, reads it in your browser
every hour, and sends Calo just the deadlines and events. Your Canvas login
and your feed's private URL never leave your browser.

- Assignments (quizzes and graded discussions included) and course events, linked back to Canvas
- Changes and removals on Canvas show up on your calendar too
- Sync now whenever you want, from the toolbar

**Category:** Productivity > Tools

**Language:** English

**Store icon:** `apps/extension/icons/128.png`.

**Screenshots** (1280x800): `docs/store/popup-1280x800.png` (the popup,
paired, with a sample account) and `docs/store/dashboard-1280x800.png` (the
dashboard of the sample student from `pnpm seed`).

## Distribution

**Visibility:** Unlisted. The extension installs from its store link, which
Calo's Canvas page and README can share, and doesn't appear in search.

## Privacy

**Single purpose:** Reads the student's Canvas calendar feed and sends its
deadlines and events to their Calo account, so Calo can put them on their
calendars.

**Permission justifications:**

- `storage`: keeps the device token from pairing, the Canvas feed URL, the
  paired account's email and the last sync result in the browser.
- `alarms`: runs the hourly sync.
- Host permission `https://canvas.sfu.ca/*`: reads the student's profile once,
  with their Canvas session, to find their calendar feed URL, then downloads
  that feed on each sync.

**Remote code:** No. Everything the extension runs is in the package.

**Data usage:** Website content (the Canvas calendar's deadlines and events).
The developer certifies that this data is not sold to third parties, not used
or transferred for purposes unrelated to the single purpose, and not used or
transferred to determine creditworthiness or for lending.

**Privacy policy URL:**
<https://caloapi-production.up.railway.app/privacy>
