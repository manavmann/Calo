import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono } from "hono";
import { deleteCookie, getCookie } from "hono/cookie";
import { secureHeaders } from "hono/secure-headers";
import { auth } from "./auth.ts";
import { canvasConnection } from "./canvas-connection.ts";
import { dashboard } from "./dashboard.ts";
import { extension } from "./extension.ts";
import { feed, feedUrl } from "./feed.ts";
import { googleConnection } from "./google-connection.ts";
import { loginLink } from "./login-link.ts";
import { startScheduler } from "./scheduler.ts";
import {
  invalidateSession,
  requireSession,
  SESSION_COOKIE,
  SESSION_COOKIE_OPTIONS,
} from "./session.ts";

const app = new Hono();

// On every response. The CSP allows only Calo's own scripts, styles and
// requests, since the built app has nothing inline and talks only to its own
// origin, and nothing may frame it. no-referrer keeps sign-in links and feed
// URLs, both credentials in a path, out of Referer headers.
app.use(
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'"],
      imgSrc: ["'self'", "data:"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'self'"],
      frameAncestors: ["'none'"],
    },
    referrerPolicy: "no-referrer",
  }),
);

app.get("/api/me", requireSession, (c) => {
  const user = c.get("user");
  return c.json({ id: user.id, email: user.email });
});

// Not behind requireSession, so an expired cookie still gets cleared.
app.post("/api/logout", async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await invalidateSession(token);
  }
  deleteCookie(c, SESSION_COOKIE, SESSION_COOKIE_OPTIONS);
  return c.body(null, 204);
});

app.route("/api/auth", auth);
app.route("/api/login", loginLink);
app.route("/api/dashboard", dashboard);
app.route("/api/canvas/connection", canvasConnection);
app.route("/api/extension", extension);
app.route("/api/google", googleConnection);
app.route("/api/feed", feedUrl);
app.route("/f", feed);

// In production the API serves the built web app as well, so the two share an
// origin there just as Vite's proxy makes them share one in development. Any
// other path gets the app's index.html, for its client-side routes; /api and
// /f keep their plain 404s, so a bad feed URL never answers with a web page.
const webDist = fileURLToPath(new URL("../../web/dist", import.meta.url));
if (existsSync(webDist)) {
  app.use("/*", serveStatic({ root: webDist }));
  app.get("/*", async (c, next) => {
    if (/^\/(api|f)(\/|$)/.test(c.req.path)) return next();
    return serveStatic({ root: webDist, path: "index.html" })(c, next);
  });
}

serve({ fetch: app.fetch, port: Number(process.env.PORT ?? 3000) }, (info) => {
  console.log(`API listening on http://localhost:${info.port}`);
});
startScheduler();
