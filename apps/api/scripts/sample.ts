// Fills the database with sample students, courses and deadlines, then prints
// a link that signs in as the first student, so the app can be tried without
// Canvas or Google:
//   pnpm sample                              one student, five courses
//   pnpm sample --students 40 --courses 12   more of both
// Running it again replaces the sample students' deadlines with fresh ones.
// Operates on a local database unless run with --allow-remote-database.
import { parseArgs } from "node:util";
import type { CaloEvent } from "@calo/core";
import { eq, isNull, sql } from "drizzle-orm";
import { db } from "../src/db.ts";
import { createLoginLink } from "../src/login-link.ts";
import { syncedEvents, users } from "../src/schema.ts";
import { toRow } from "../src/sync.ts";
import { APP_ORIGIN, assertLocalDatabase } from "./local-database.ts";

if (!process.argv.includes("--allow-remote-database")) {
  assertLocalDatabase();
}

// Real SFU computing courses, so the sample calendar reads like a real one.
const CATALOG: [code: string, title: string][] = [
  ["CMPT 120", "Introduction to Computing Science and Programming I"],
  ["CMPT 125", "Introduction to Computing Science and Programming II"],
  ["CMPT 130", "Introduction to Computer Programming I"],
  ["CMPT 135", "Introduction to Computer Programming II"],
  ["CMPT 201", "Systems Programming"],
  ["CMPT 210", "Probability and Computing"],
  ["CMPT 213", "Object Oriented Design in Java"],
  ["CMPT 225", "Data Structures and Programming"],
  ["CMPT 263", "Introduction to Human-Centred Computing"],
  ["CMPT 272", "Web I - Client-side Development"],
  ["CMPT 276", "Introduction to Software Engineering"],
  ["CMPT 295", "Introduction to Computer Systems"],
  ["CMPT 300", "Operating Systems I"],
  ["CMPT 307", "Data Structures and Algorithms"],
  ["CMPT 353", "Computational Data Science"],
  ["CMPT 354", "Database Systems I"],
  ["CMPT 361", "Introduction to Visual Computing"],
  ["CMPT 362", "Mobile Applications Programming and Design"],
  ["CMPT 365", "Multimedia Systems"],
  ["CMPT 371", "Data Communications and Networking"],
  ["CMPT 373", "Software Development Methods"],
  ["CMPT 379", "Principles of Compiler Design"],
  ["CMPT 383", "Comparative Programming Languages"],
  ["CMPT 405", "Design and Analysis of Computing Algorithms"],
  ["CMPT 431", "Distributed Systems"],
  ["CMPT 433", "Embedded Systems"],
  ["CMPT 454", "Database Systems II"],
  ["CMPT 470", "Web-based Information Systems"],
  ["CMPT 471", "Networking II"],
  ["CMPT 473", "Software Testing, Reliability and Security"],
  ["CMPT 477", "Introduction to Formal Verification"],
  ["MACM 101", "Discrete Mathematics I"],
  ["MACM 201", "Discrete Mathematics II"],
  ["MACM 316", "Numerical Analysis I"],
];

// A term's worth of work per course, as days from today. Each course is
// shifted a little so deadlines don't all land on the same days.
const COURSE_WORK: { kind: CaloEvent["kind"]; title: string; day: number; time: string; hours?: number }[] = [
  { kind: "assignment", title: "Assignment 1", day: -9, time: "23:59" },
  { kind: "quiz", title: "Quiz 1", day: -2, time: "23:59" },
  { kind: "assignment", title: "Assignment 2", day: 5, time: "23:59" },
  { kind: "quiz", title: "Quiz 2", day: 12, time: "23:59" },
  { kind: "assignment", title: "Assignment 3", day: 19, time: "23:59" },
  { kind: "event", title: "Midterm Exam", day: 22, time: "18:30", hours: 2 },
  { kind: "discussion", title: "Project Proposal Discussion", day: 26, time: "17:00" },
  { kind: "assignment", title: "Assignment 4", day: 33, time: "23:59" },
  { kind: "event", title: "Final Exam", day: 60, time: "08:30", hours: 3 },
];

// Where each kind lives on Canvas, for the item's link.
const CANVAS_PATHS: Record<CaloEvent["kind"], string> = {
  assignment: "assignments",
  quiz: "quizzes",
  discussion: "discussion_topics",
  event: "calendar_events",
};

// First and last names for the sample SFU cohort.
const FIRST_NAMES = [
  "Mira", "Ethan", "Mei", "Arjun", "Sofia", "Daniel", "Hana", "Lucas", "Aisha", "Ryan",
  "Jasmine", "Kevin", "Simran", "Noah", "Chloe", "Jason", "Leila", "Marcus", "Yuki", "Gurpreet",
  "Olivia", "Amir", "Grace", "Tyler", "Nadia", "Brandon", "Elena", "Harjot", "Isabel", "Owen",
  "Priya", "Avery", "Anika", "Caleb", "Irene", "Mateo", "Dara", "Nolan", "Zara", "Kai",
];
const LAST_NAMES = [
  "Fraser", "Patel", "Kim", "Wong", "Gill", "Martin", "Singh", "Tremblay",
  "Li", "Dhaliwal", "Park", "Wilson", "Huang", "Grewal", "Brown", "Tanaka", "Ahmed",
  "Lam", "Zhang", "Sidhu", "Campbell", "Ho", "Leung", "Thompson", "Rossi", "Bains", "Lee",
  "Basra", "Chiu", "Pham", "Mackenzie", "Kaur", "Ortiz", "Ibrahim",
];

const COURSES_PER_STUDENT = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

const { values } = parseArgs({
  options: {
    students: { type: "string", default: "1" },
    courses: { type: "string", default: "5" },
    "allow-remote-database": { type: "boolean", default: false },
  },
});
const studentCount = Number(values.students);
const courseCount = Number(values.courses);
const maxStudents = FIRST_NAMES.length * LAST_NAMES.length;
if (!Number.isInteger(studentCount) || studentCount < 1 || studentCount > maxStudents) {
  usage(`--students must be a whole number from 1 to ${maxStudents}.`);
}
if (!Number.isInteger(courseCount) || courseCount < 1 || courseCount > CATALOG.length) {
  usage(`--courses must be a whole number from 1 to ${CATALOG.length}.`);
}

const today = Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate());
const perStudent = Math.min(COURSES_PER_STUDENT, courseCount);
let firstUserId = "";
let eventCount = 0;

for (let s = 0; s < studentCount; s++) {
  const account = sampleAccount(s);
  const [user] = await db
    .insert(users)
    .values(account)
    .onConflictDoUpdate({
      target: users.email,
      set: { name: sql`coalesce(${users.name}, ${account.name})` },
      setWhere: isNull(users.googleSub),
    })
    .returning();
  if (!user) throw new Error(`Sample address is already registered with Google: ${account.email}`);
  if (s === 0) firstUserId = user.id;

  // Consecutive blocks of the catalog, wrapping around, so every course gets
  // students once there are enough of them.
  const events: CaloEvent[] = [];
  for (let k = 0; k < perStudent; k++) {
    const c = (s * perStudent + k) % courseCount;
    events.push(...courseEvents(c));
  }
  await db.transaction(async (tx) => {
    await tx.delete(syncedEvents).where(eq(syncedEvents.userId, user.id));
    await tx.insert(syncedEvents).values(events.map((event) => toRow(user.id, event)));
  });
  eventCount += events.length;
}

const link = await createLoginLink(firstUserId, APP_ORIGIN);
await db.$client.end();

console.log(`Created ${studentCount} sample student(s) across ${courseCount} course(s), ${eventCount} deadlines and events.

Open this link to sign in as ${sampleAccount(0).email}. It works once, within 10 minutes:

  ${link}`);

function courseEvents(c: number): CaloEvent[] {
  const [code, title] = CATALOG[c]!;
  const canvasCourseId = 90000 + c;
  return COURSE_WORK.map((work, n) => {
    const start = vancouverTime(today + (work.day + (c % 4)) * DAY_MS, work.time);
    const id = canvasCourseId * 100 + n;
    const path = CANVAS_PATHS[work.kind];
    return {
      id: `${work.kind}-${id}`,
      kind: work.kind,
      title: work.title,
      course: `${code} D100 ${title}`,
      url: `https://canvas.sfu.ca/courses/${canvasCourseId}/${path}/${id}`,
      start: start.toISOString(),
      end: work.hours ? new Date(start.getTime() + work.hours * 3600_000).toISOString() : null,
      allDay: false,
    };
  });
}

// "23:59" on the given day in Vancouver, as a UTC instant. The offset is looked
// up for that day, so deadlines either side of a DST change stay at 11:59 PM.
function vancouverTime(dayUtcMidnight: number, time: string): Date {
  const [hours, minutes] = time.split(":").map(Number) as [number, number];
  const offset = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Vancouver",
    timeZoneName: "longOffset",
  })
    .formatToParts(new Date(dayUtcMidnight + 12 * 3600_000))
    .find((part) => part.type === "timeZoneName")!.value; // e.g. "GMT-08:00"
  const offsetHours = Number(offset.slice(3, 6));
  return new Date(dayUtcMidnight + (hours - offsetHours) * 3600_000 + minutes * 60_000);
}

// Use every first name per pass and stagger the surname offsets between halves
// of the pool. Each pair occurs once before both pools are exhausted.
function sampleAccount(index: number) {
  const firstIndex = index % FIRST_NAMES.length;
  const pass = Math.floor(index / FIRST_NAMES.length);
  const offset = Math.floor(pass / 2) + (pass % 2) * Math.ceil(LAST_NAMES.length / 2);
  const first = FIRST_NAMES[firstIndex]!;
  const last = LAST_NAMES[(firstIndex + offset) % LAST_NAMES.length]!;
  return {
    email: `${first}.${last}@sfu.ca`.toLowerCase(),
    name: `${first} ${last}`,
  };
}

function usage(message: string): never {
  console.error(`${message}\nUsage: pnpm sample [--students N] [--courses N] [--allow-remote-database]`);
  process.exit(1);
}
