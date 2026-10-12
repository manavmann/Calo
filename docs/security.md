# Security

What Calo protects, from whom, and how. File references are to the code
that does it.

## What's worth protecting

| Asset | Why it matters | Where it lives |
| --- | --- | --- |
| Canvas access tokens | Read the student's whole Canvas account. | `canvas_connections.secret`, encrypted |
| Canvas feed URLs | Anyone with the URL can read the student's calendar. | `canvas_connections.secret`, encrypted (server pulls); `chrome.storage.local` only (extension) |
| Google refresh tokens | Manage the Calo calendar in the student's Google account. | `google_connections.refresh_token`, encrypted |
| Session, feed, device tokens; pairing and login codes | Each lets its holder act as the student in some way. | Hashed only (the feed token is also kept encrypted, to show again) |
| Deadlines and events | The student's schedule. | `synced_events` |

## Threats and what stops them

### A copy of the database gets out

A leaked backup, or a database view on a screen share.

- **Secrets Calo has to use again are encrypted** with AES-256-GCM
  (`apps/api/src/encryption.ts`): a fresh random 12-byte IV for every value,
  and a 16-byte authentication tag whose length is pinned when decrypting, so
  a shortened, easier-to-forge tag is refused. The student's user id is
  authenticated alongside as additional data (AAD) without being stored in
  the value: a ciphertext copied into another student's row doesn't decrypt.
- **Tokens Calo only compares are hashed**, never stored: sessions, feed
  tokens, extension device tokens, pairing codes and sign-in links
  (`hashToken` in `session.ts`). Each is 256 random bits, so a fast SHA-256 is
  enough; there's nothing to brute-force.
- **The key** is `ENCRYPTION_KEY`, 32 bytes as hex, from the environment and
  never in the repo. The API refuses to start without a well-formed one. The
  example env file leaves it blank, and `pnpm dev` generates one per machine.

### A token goes somewhere it shouldn't

- **Canvas tokens only ever go to canvas.sfu.ca.** The origin is a constant,
  not a parameter, and every request is checked against it, including each
  page Canvas's `Link` header points to. Redirects are refused, since `fetch`
  would follow one off-site (`canvasGet` in `packages/core/src/canvas.ts`).
  Google's endpoints are constants for the same reason (`google.ts`).
- **A feed URL must be the student's own canvas.sfu.ca feed**, parsed rather
  than string-matched, so `https://canvas.sfu.ca@evil.example/` is refused
  (`canvasFeedUrl`).
- **Nothing secret is logged or echoed.** Errors from Canvas and Google
  become fixed messages; an access token with characters a header can't hold
  is refused before Node could quote it in an error; connection status never
  reads the secret column.

### Someone abuses OAuth

- **Least privilege.** Sign-in asks for `openid email` only and keeps the
  Google account id and email address (`auth.ts`). Connecting Google
  Calendar is a separate grant of `calendar.app.created`, which lets Calo
  manage only the calendar it created, not see or change any other
  (`google-connection.ts`). If the student unticks it on Google's consent
  screen, nothing is stored.
- **State and PKCE** on both round trips (`oauth-state.ts`): the state and
  verifier live in an httpOnly, Secure, SameSite=Lax cookie scoped to the
  callback path for 10 minutes. A callback with the wrong state is refused
  without contacting Google, which stops login and connection CSRF; a stolen
  code is useless without the verifier.
- **ID tokens are checked**: audience, issuer and expiry, and an email Google
  hasn't verified is refused, because sign-in links an existing account by
  email. The token comes straight from Google's token endpoint over TLS,
  which OpenID Connect accepts in place of a signature check.
- **Redirect URIs come from configuration** (`APP_ORIGIN`), never the
  request's Host header.

### A request forged from another site

The session cookie is httpOnly, Secure and SameSite=Lax, so other sites'
POSTs and fetches don't carry it. The only GETs that change anything are the
two OAuth callbacks, which check state, and one-time sign-in links, which
only a process with database access can make (`login-link.ts`). Sessions last
30 days and are deleted on sign-out.

### The browser extension

- **Pairing.** The student makes a pairing code while signed in. It's 256 bits,
  stored hashed, lasts 10 minutes and works once: redeeming it deletes it, so
  of two requests with the same code only one succeeds. It's traded for a
  device token that goes straight into the extension and never appears on
  screen. Pairing again, or connecting Canvas another way, makes the old
  device token stop working (`extension.ts`). The extension shows which
  account it's paired with, so a student talked into pasting someone else's
  code can see it.
- **The feed URL and Canvas cookies stay in the browser.** The extension finds
  the feed URL from the student's Canvas profile with their session (the only
  request that carries Canvas cookies), keeps it in `chrome.storage.local`,
  fetches the feed without cookies, parses it there, and sends Calo only the
  events. Its only host permission is `https://canvas.sfu.ca/*`. The
  end-to-end test checks that no request to Calo carries the feed URL or a
  cookie (`e2e/extension.spec.ts`).
- **CORS** is open on the two endpoints the extension calls, `/pair` and
  `/ingest`, and nowhere else. Neither reads cookies, and credentials are
  never allowed, so a web page calling them can do nothing a direct request
  couldn't.

### A bad or stolen device token

The ingest endpoint treats the extension as untrusted (`extension.ts`):

- **Every field is checked** and each event rebuilt from exactly the fields an
  event has: the id's format and that it matches the kind, a kind the feed
  can produce, string lengths, UTC dates, and a link on canvas.sfu.ca, so a
  leaked token can't put links to other sites on a student's calendar.
  Duplicate ids are refused; arrays don't pass as objects.
- **Size is capped**: 2 MB per body and 2000 events.
- **The window is checked.** Sync deletes whatever is missing from inside the
  window a pull covers, so a client choosing its own window could clear any
  span of a student's calendar. The window must be the feed's own (30 days
  back to 366 ahead) and start within two days of where the server's clock
  would put it.
- **It answers with counts only.** A device token can put a student's events
  in, but can't read anything back out.

### Someone holding or guessing a feed URL

`/f/<token>.ics` is the only credential a calendar app can send. The token is
256 random bits and looked up by its hash; an unknown, replaced or malformed
token gets the app's ordinary 404, not a 401, so probing learns nothing and
calendar apps don't prompt for a password. Making a new URL stops the old one
at once. The feed is served from the database only, so polling never reaches
Canvas with the student's token (`feed.ts`).

## Limits

- **No rate limiting.** Every credential is 256 random bits, so guessing isn't
  a threat; a flood of requests is left to whatever runs in front of the API.
- **Feed tokens are in URL paths**, so anything that logs request paths logs
  working feed URLs.
- **One API instance.** The scheduler and the per-student push queue are
  in-process (see [architecture](architecture.md)).
- **No self-serve account deletion yet.** Disconnecting Canvas or Google
  removes those connections; deleting an account is by request (see the
  [privacy policy](privacy.md)).
- **The dev scripts** (`pnpm sample`, `dev:session`, `bench:sync`) can sign in as
  anyone, so they refuse to run against a database that isn't on localhost.
