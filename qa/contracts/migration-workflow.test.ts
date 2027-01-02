import { existsSync, readdirSync, readFileSync } from "node:fs";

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

// The PostgreSQL step of the QA gate named a test that was deleted in November
// 2026 and went on passing, because it ran nothing.
it("names only test files that exist", () => {
  const folder = ".github/workflows";
  const named = readdirSync(folder).flatMap((file) =>
    [
      ...readFileSync(`${folder}/${file}`, "utf8").matchAll(
        /[\w./-]+\.(?:test|spec)\.tsx?/g,
      ),
    ].map(([path]) => path),
  );
  expect(named).toContain("prisma/trip-lock.integration.test.ts");
  expect(named.filter((path) => !existsSync(path))).toEqual([]);

  // Without its switch a database test skips itself, and the step passes too.
  for (const file of readdirSync(folder)) {
    const steps = readFileSync(`${folder}/${file}`, "utf8").split(/^ {6}- /m);
    for (const step of steps.filter((text) => text.includes(".integration.")))
      expect(step).toMatch(/^ +DATABASE_TESTS: "on"$/m);
  }
});
