// Prints the totals the dashboard shows, straight from the database:
//   pnpm stats
import { totals } from "../src/dashboard.ts";
import { db } from "../src/db.ts";

const { students, courses, syncs } = await totals();
await db.$client.end();
console.log(`Students: ${students}\nCourses:  ${courses}\nSyncs:    ${syncs}`);
