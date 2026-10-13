import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  // Random rather than sequential: ids reach the browser, and shouldn't reveal
  // how many users there are or in what order they signed up.
  id: uuid("id").primaryKey().defaultRandom(),
  /** Lowercased on write. Kept in step with the Google account on each sign-in. */
  email: text("email").notNull().unique(),
  /**
   * The Google account's stable id (the ID token's `sub`). Sign-in looks users
   * up by this, since an account's email can change. Null for users made by
   * the local dev scripts until they sign in with Google.
   */
  googleSub: text("google_sub").unique(),
  /**
   * Made by `pnpm seed` to show what Calo looks like with a class's worth of
   * students. Counted in the dashboard's totals, which say how many are samples.
   */
  isSample: boolean("is_sample").notNull().default(false),
  // Nothing reads this yet, but a signup time can't be backfilled truthfully later.
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  /** SHA-256 of the token in the cookie, never the token itself. */
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const canvasMethod = pgEnum("canvas_method", ["token", "feed", "extension"]);

// One per user, so connecting again replaces it, whatever the method: they
// all hold the same deadlines, and sync reads from one place. Two at once
// would fight, since the feed and the planner give some items different ids.
export const canvasConnections = pgTable(
  "canvas_connections",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    method: canvasMethod("method").notNull(),
    /**
     * The access token or feed URL, encrypted (see encryption.ts), that sync
     * pulls from Canvas with. One column for both, so a row can't have both.
     */
    secret: text("secret"),
    /**
     * SHA-256 of the extension's device token, never the token itself. The
     * server never pulls for the extension: the extension posts with this
     * token instead (see extension.ts).
     */
    deviceTokenHash: text("device_token_hash").unique(),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
  },
  // Exactly one credential per row, the one its method uses: a secret to pull
  // with, or a device token hash to check posts against.
  (t) => [
    check(
      "canvas_connections_one_credential",
      sql`(${t.method} = 'extension') = (${t.secret} is null) and (${t.method} = 'extension') = (${t.deviceTokenHash} is not null)`,
    ),
  ],
);

// One per user, made when the student asks to pair the extension (see
// extension.ts). Asking again replaces it, and pairing deletes it, so a code
// works once. Only the hash is stored: unlike a feed URL, a code never has to
// be shown again.
export const pairingCodes = pgTable("pairing_codes", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** SHA-256 of the code. Pairing looks the code up by it. */
  codeHash: text("code_hash").notNull().unique(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

// One-time sign-in links made by the local dev scripts (see login-link.ts).
// Only the hash is stored, like a pairing code.
export const loginCodes = pgTable("login_codes", {
  /** SHA-256 of the code in the link. */
  codeHash: text("code_hash").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const eventKind = pgEnum("event_kind", ["assignment", "quiz", "discussion", "event"]);

// The last version sync saw of each of a user's Canvas items (see sync.ts).
// Sync never deletes a row: an item gone from Canvas gets deleted_at, so the
// outputs can tell it's gone and remove it from the student's calendar.
export const syncedEvents = pgTable(
  "synced_events",
  {
    // References users, not canvas_connections: disconnecting shouldn't drop
    // the record of what was sent to the student's calendar.
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /** CaloEvent.id, e.g. "quiz-4821". Unique per user, not overall. */
    eventId: text("event_id").notNull(),
    kind: eventKind("kind").notNull(),
    title: text("title").notNull(),
    course: text("course").notNull(),
    url: text("url").notNull(),
    // Named like Canvas's own columns; END on its own is reserved in SQL.
    start: timestamp("start_at", { withTimezone: true }).notNull(),
    end: timestamp("end_at", { withTimezone: true }),
    allDay: boolean("all_day").notNull(),
    /** contentHash() of the event as last synced. */
    contentHash: text("content_hash").notNull(),
    /**
     * contentHash() of the version last written to the student's Google
     * calendar, or null if it isn't there. Where it differs from what should
     * be there, the next push has work to do (see google-push.ts).
     */
    googleHash: text("google_hash"),
    /** When sync found the item gone from Canvas. Null while it's live. */
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.userId, t.eventId] })],
);

// One per user. Connecting again replaces the token but keeps calendar_id, so
// reconnecting the same Google account carries on with the same calendar.
export const googleConnections = pgTable("google_connections", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /**
   * The OAuth refresh token, encrypted (see encryption.ts). Access tokens
   * aren't stored: each push gets a new one.
   */
  refreshToken: text("refresh_token").notNull(),
  /** The student's Calo calendar in Google. Null until the first push makes it. */
  calendarId: text("calendar_id"),
  /** When Google stopped accepting the refresh token. Null while it works. */
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
});

// One per user, made when the student asks for a feed URL (see feed.ts).
// Asking again replaces it, which is how a leaked URL gets shut off.
export const feeds = pgTable("feeds", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** SHA-256 of the token in the feed URL. Feed requests are looked up by it. */
  tokenHash: text("token_hash").notNull().unique(),
  /**
   * The same token, encrypted (see encryption.ts), so the student can be shown
   * their URL again. The hash can't be used for that, and this can't be looked
   * up by, since each encryption comes out different.
   */
  token: text("token").notNull(),
});

export const syncSource = pgEnum("sync_source", ["manual", "extension", "scheduled"]);

// One row per sync, kept for the dashboard: when the last one ran, how it
// went, and how many there have been.
export const syncRuns = pgTable(
  "sync_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    source: syncSource("source").notNull(),
    finishedAt: timestamp("finished_at", { withTimezone: true }).notNull().defaultNow(),
    durationMs: integer("duration_ms").notNull(),
    added: integer("added").notNull(),
    changed: integer("changed").notNull(),
    deleted: integer("deleted").notNull(),
    /** What the student is told went wrong, or null if it worked. Never an upstream error's text. */
    error: text("error"),
  },
  (t) => [index("sync_runs_user_finished").on(t.userId, t.finishedAt)],
);

export type User = typeof users.$inferSelect;
