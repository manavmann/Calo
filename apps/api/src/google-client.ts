import type { GoogleClient } from "@calo/core";

const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, APP_ORIGIN } = process.env;
if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !APP_ORIGIN) {
  throw new Error("GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and APP_ORIGIN must be set. See the README.");
}
// Just scheme, host and port, so the redirect URIs below come out exactly as
// they're registered with Google.
if (URL.parse(APP_ORIGIN)?.origin !== APP_ORIGIN) {
  throw new Error(`APP_ORIGIN must be an origin like http://localhost:5173, not ${APP_ORIGIN}.`);
}

// The redirect URIs are built from configuration rather than the request's
// Host header: Google only accepts the exact URIs registered for the client,
// and Host is whatever the browser or a proxy in front of the API sent.

/** Connects Google Calendar (google-connection.ts). */
export const googleClient: GoogleClient = {
  id: GOOGLE_CLIENT_ID,
  secret: GOOGLE_CLIENT_SECRET,
  redirectUri: `${APP_ORIGIN}/api/google/callback`,
};

/** Signs in with Google (auth.ts). The same client, with its own redirect URI. */
export const googleSignInClient: GoogleClient = {
  ...googleClient,
  redirectUri: `${APP_ORIGIN}/api/auth/google/callback`,
};
