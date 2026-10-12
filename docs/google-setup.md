# Google setup

Calo uses one Google OAuth client for two separate grants:

- **Sign in with Google** asks for `openid email` only. Calo keeps the
  account's id and email address, and nothing else from Google.
- **Connect Google Calendar**, from the Google Calendar page, asks for
  `calendar.app.created`. Calo writes to a calendar it creates in the
  student's account, and can't see or change their other calendars.

To set up a client for local development, in the
[Google Cloud console](https://console.cloud.google.com/):

1. Create a project, and enable the **Google Calendar API** for it
   (APIs & Services > Library).
2. Under **Google Auth Platform**, set up the app with audience **External**.
   Under **Audience**, add the Google accounts you'll sign in with as test
   users. Under **Data Access**, add the scopes `openid`,
   `.../auth/userinfo.email` and
   `https://www.googleapis.com/auth/calendar.app.created`.
3. Under **Clients**, create a **Web application** client with these
   authorized redirect URIs, and put its ID and secret in `apps/api/.env`:
   - `http://localhost:5173/api/auth/google/callback`
   - `http://localhost:5173/api/google/callback`

Both URIs come from `APP_ORIGIN` in `.env`; a deployed instance registers the
same two paths on its own origin. Without a client, sign in with the link
from `pnpm sample` or `dev:session` instead.

While the app's publishing status is **Testing**, only its test users can
sign in or connect, and Google expires calendar refresh tokens after 7 days.
The Google Calendar page then asks to reconnect.
