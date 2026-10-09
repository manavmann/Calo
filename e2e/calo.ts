import { execFileSync } from "node:child_process";
import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { API, API_ENV } from "./env.ts";

/** Signs the page's browser in to Calo as a new student, with the dev script's link. Returns their email. */
export async function signIn(page: Page, name = "student"): Promise<string> {
  const email = `${name}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@sfu.ca`;
  const output = execFileSync(process.execPath, ["apps/api/scripts/dev-session.ts", email], {
    env: { ...process.env, ...API_ENV },
  }).toString();
  await page.goto(output.match(/http\S+/)![0]);
  return email;
}

// WCAG 2.0, 2.1 and 2.2, levels A and AA.
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

/** axe's WCAG violations on the page as it is now, one line per element. */
export async function axeViolations(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  return violations.flatMap((violation) =>
    violation.nodes.map((node) => `${violation.id}: ${node.target.join(" ")}`),
  );
}

export { API };
