# Accessibility

Calo was audited against WCAG 2.2 level AA across the flows a student goes
through to sign in and sync: sign-in, connecting Google Calendar (OAuth),
connecting Canvas (pairing code, access token, feed URL), the dashboard's
sync status, and the extension popup. The Apple and Notion Calendar pages were
checked too. Every finding below is fixed; none is left as accepted.

## Method

**Automated.** axe-core 4.14.1 through `@axe-core/playwright`, with the tags
`wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and `wcag22aa`, on every screen in
each of its states:

| Screen | States |
| --- | --- |
| Sign-in | signed out, error from Google |
| Dashboard | never synced, loading, synced, syncing, sync failed, failed to load |
| Canvas | not connected, pairing code shown, token refused, connected |
| Google Calendar | not connected, connected, error from the OAuth callback, needs reconnecting |
| Apple, Notion Calendar | feed URL shown, Google not connected |
| Extension popup | unpaired, pairing error, paired and synced, unpaired by another extension |

States the API can't easily be put in (loading, server errors, a dead Google
token) come from holding or answering its requests in the test. No axe rule is
disabled.

**Manual.** A checklist, worked through in Chromium with Playwright scripts
that tab through each page and measure what they find: keyboard-only use,
visible focus (2.4.7), focus not obscured (2.4.11), focus after navigation and
after errors and actions (2.4.3), target size (2.5.8, with the spacing
exception), contrast of text and of input borders (1.4.3, 1.4.11, ratios from
the WCAG relative-luminance formula), labels and ARIA, status messages
(4.1.3), page titles (2.4.2) and reflow at 320 CSS pixels (1.4.10).

**Not covered.** No screen reader (VoiceOver, NVDA) was run against the app;
announcements were checked by the live-region markup, not by listening.

## Findings

| # | Criterion | Page | Issue | Fix | Commit |
| --- | --- | --- | --- | --- | --- |
| 1 | 1.4.3 Contrast (Minimum) | Sign-in | The note under the sign-in button was gray-400 on white, 2.54:1 (axe). | gray-500, 4.83:1. | 3d275a8 |
| 2 | 1.4.3 Contrast (Minimum) | Dashboard | "Not connected" and the Students, Courses and Syncs labels were gray-400 on white, 2.54:1 (axe). | gray-500, 4.83:1. | 3d275a8 |
| 3 | 1.4.3 Contrast (Minimum) | Canvas | The pairing code's expiry time was gray-400 on white, 2.54:1 (axe). | gray-500, 4.83:1. | 3d275a8 |
| 4 | 1.4.3 Contrast (Minimum) | Extension popup | The last-sync line was #9ca3af on white, 2.54:1 (axe). | #6b7280, 4.83:1. | 3d275a8 |
| 5 | 1.4.11 Non-text Contrast | Canvas, Apple, extension popup | Text inputs' borders, their only visible edge, were gray-300 on white, 1.47:1. | gray-500 borders, 4.83:1. | 3d275a8 |
| 6 | 2.1.1 Keyboard | Dashboard | The exact time of the last sync was only in a `title` tooltip on a non-focusable element, so only a mouse could show it. | Shown as text after the relative time. | 95f3603 |
| 7 | 2.4.3 Focus Order | Every page | Moving between pages left focus on the nav link, and nothing told a screen reader the page had changed. | Focus moves to the new page's heading. | 26b97a9 |
| 8 | 2.4.3 Focus Order | Dashboard, Canvas, extension popup | Sync now, Connect and Pair were disabled while busy; Chrome moves focus off a disabled button to the page, so a keyboard user lost their place on every sync. | Marked `aria-disabled` and ignore clicks while busy, so they keep focus. | 26b97a9 |
| 9 | 2.4.3 Focus Order | Apple Calendar | "Make my feed URL" disappears once used, dropping focus to the page. | Focus moves to the new feed URL field. | 26b97a9 |
| 10 | 2.4.3 Focus Order | Canvas, Google Calendar | Disconnect disappears once used, dropping focus to the page. | Focus moves to the connection status that replaces it. | 26b97a9 |
| 11 | 2.4.3 Focus Order | Extension popup | Pairing hides the pairing form and unpairing hides the sync section, with focus inside, dropping it to the page. | Focus moves to the first control of the section shown. | 26b97a9 |
| 12 | 2.4.2 Page Titled | Every page | Every page was titled "Calo". | Each page sets its own, e.g. "Canvas · Calo". | 26b97a9 |
| 13 | 4.1.2 Name, Role, Value | Apple Calendar | The feed URL field had no label (axe). | A visible "Feed URL" label. | bd80e84 |
| 14 | 1.3.1 Info and Relationships | Every page | The current page in the nav was shown only by colour and underline. | `aria-current="page"` on its link. | bd80e84 |
| 15 | 3.3.1 Error Identification | Canvas | An error after a refused token or feed URL wasn't tied to its field. | `aria-invalid` and `aria-describedby` on the field. | bd80e84 |
| 16 | 4.1.3 Status Messages | Dashboard | A sync's result or error appeared without being announced. | The sync status is a `status` region; errors are `alert`s. | c910cef |
| 17 | 4.1.3 Status Messages | Canvas | A new pairing code, its copy confirmation and connect errors appeared silently. | A `status` region announces the code is ready (without reading it out) and the copy; errors are `alert`s. | c910cef |
| 18 | 4.1.3 Status Messages | Apple Calendar | "Copied" was only a change of the button's label. | A `status` region says it was copied. | c910cef |
| 19 | 4.1.3 Status Messages | Extension popup | Pairing and sync errors, and the last-sync line, changed silently. | The message is an `alert`; the last-sync line is `aria-live="polite"`. | c910cef |
| 20 | 1.4.10 Reflow | Every page | At 320 pixels the nav scrolled sideways in its own strip, hiding the Apple and Notion links. | The nav wraps. | 95f3603 |

The audit recorded 20 findings across seven categories: contrast 5 (1 to 5), keyboard navigation 1 (6), focus management
5 (7 to 11), ARIA labelling 3 (13 to 15), status messages 4 (16 to 19), page
titles 1 (12), reflow 1 (20).

## Checked, nothing found

- **2.4.7 Focus Visible.** Every tab stop shows the browser's focus outline.
- **2.4.11 Focus Not Obscured.** Nothing is sticky or overlaid, so nothing can
  cover the focused element.
- **2.5.8 Target Size (Minimum).** The only targets under 24 by 24 pixels are
  "Sign out" and the dashboard's Manage and Connect links (about 52 by 20).
  Each is at least 22 pixels from its centre to the nearest other target, so
  a 24-pixel circle around it touches nothing, which meets the spacing
  exception.
- **2.1.2 No Keyboard Trap**, and tab order: every control is reachable in
  reading order, and nothing traps focus. Confirmations use the browser's own
  dialog.
- **3.3.2 Labels or Instructions.** Every other input has a visible label.

## Keeping it fixed

`pnpm e2e` runs `e2e/accessibility.spec.ts` and the popup checks in
`e2e/extension.spec.ts`: axe must find no violations in any of the states
above, and the focus, title, live-region and 320-pixel fixes are checked
directly. Run against the code from before the audit, 8 of those 15 tests fail.
