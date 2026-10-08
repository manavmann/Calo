import { defineConfig } from "drizzle-kit";

// drizzle-kit doesn't read .env on its own; Node's built-in loader does.
process.loadEnvFile();

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema.ts",
  // Generated from schema.ts with db:generate, and applied in production with
  // db:migrate. Development keeps using db:push.
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL! },
});
