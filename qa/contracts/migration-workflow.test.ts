import { readdirSync, readFileSync } from "node:fs";

import { expect, it } from "vitest";

// The protected workflow asks for the last migration of the repository. Its
// default is typed by hand, and stood at a migration of August 2026 until
// January 2027: a new migration moves it.
it("offers the newest migration as the head to migrate QA to", () => {
  const newest = readdirSync("prisma/migrations", { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map(({ name }) => name)
    .sort()
    .at(-1);
  const workflow = readFileSync(".github/workflows/qa-migrations.yml", "utf8");
  const input = workflow.slice(workflow.indexOf("migration_head:"));
  expect(/default: (\S+)/.exec(input)?.[1]).toBe(newest);
});
