# Deploying

Calo runs as one service, the API serving the built web app on the same
origin, plus PostgreSQL. The `Dockerfile` builds it; `railway.json` tells
Railway to use it and to check `/` for health. On start the container applies
any new migrations (`db:migrate`), then starts the API.

## Railway

1. Create a project with a **PostgreSQL** database and a service from this
   GitHub repository. Railway builds it with the `Dockerfile`.
2. Give the service a public domain (Settings > Networking), e.g.
   `https://calo-production.up.railway.app`.
3. Set the service's variables:

   | Variable | Value |
   | --- | --- |
   | `DATABASE_URL` | A reference to the database's `DATABASE_URL` |
   | `ENCRYPTION_KEY` | A new key, never the one from a development `.env`: `node -e "console.log(crypto.randomBytes(32).toString('hex'))"` |
   | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | The OAuth client (see [Google setup](google-setup.md)) |
   | `APP_ORIGIN` | The public domain, with `https://` and no trailing slash |

   Railway sets `PORT` itself.
4. In the Google Cloud console, add both redirect URIs on the new origin to
   the OAuth client: `<APP_ORIGIN>/api/auth/google/callback` and
   `<APP_ORIGIN>/api/google/callback`.

Losing `ENCRYPTION_KEY` makes every stored Canvas and Google token unreadable,
so keep it in Railway's variables and nowhere else.

## The extension for this origin

```sh
CALO_ORIGIN=<APP_ORIGIN> pnpm --filter @calo/extension package
```

builds the Chrome Web Store zip pointing at the deployed Calo (see
[the store listing](chrome-web-store.md)).
