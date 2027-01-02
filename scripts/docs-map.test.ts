import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { posix } from "node:path";

import { describe, expect, it } from "vitest";

// The documentation has one entry, docs/README.md, and is found from there.

const ENTRY = "docs/README.md";
const MAX_STEPS = 2;

// New files count before they are committed.
const files = execFileSync(
  "git",
  ["ls-files", "--cached", "--others", "--exclude-standard"],
  { encoding: "utf8", maxBuffer: 1 << 26 },
)
  .split("\n")
  .filter((file) => /\.(md|html)$/.test(file) && existsSync(file));
const markdown = files.filter((file) => file.endsWith(".md"));

const withoutCode = (text: string) => text.replace(/```[\s\S]*?```/g, "");

/** The links of a page to files of this repository: path and heading. */
function links(file: string) {
  const text = withoutCode(readFileSync(file, "utf8")).replace(
    /`[^`\n]*`/g,
    "",
  );
  return [...text.matchAll(/\]\(<?([^)\s>]+)>?(?:\s+"[^"]*")?\)/g)]
    .map(([, link]) => link!)
    .filter((link) => !/^[a-z]+:/i.test(link))
    .map((link) => {
      const [path, heading] = link.split("#");
      return {
        link,
        target: path
          ? posix.normalize(posix.join(posix.dirname(file), path))
          : file,
        heading,
      };
    });
}

/** The addresses of a page's headings, as GitHub makes them. */
const headings = (file: string) =>
  new Set(
    [
      ...withoutCode(readFileSync(file, "utf8")).matchAll(/^#{1,6}\s+(.+)$/gm),
    ].map(([, heading]) =>
      heading!
        .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
        .trim()
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, "")
        .replace(/\s/g, "-"),
    ),
  );

describe("the documentation", () => {
  it("has no dead link", () => {
    const dead = markdown.flatMap((file) =>
      links(file)
        .filter(
          ({ target, heading }) =>
            !existsSync(target) ||
            (heading &&
              target.endsWith(".md") &&
              !headings(target).has(heading)),
        )
        .map(({ link }) => `${file}: ${link}`),
    );
    expect(dead).toEqual([]);
  });

  it("has an index in every folder", () => {
    const folders = new Set(
      files
        .filter((file) => file.startsWith("docs/"))
        .map((file) => posix.dirname(file)),
    );
    expect(
      [...folders].filter((folder) => !existsSync(`${folder}/README.md`)),
    ).toEqual([]);
  });

  it(`leads from ${ENTRY} to every document in at most ${MAX_STEPS} steps`, () => {
    const steps = new Map([[ENTRY, 0]]);
    for (let step = 1; step <= MAX_STEPS; step++) {
      for (const [file, at] of [...steps]) {
        if (at !== step - 1 || !file.endsWith(".md") || !existsSync(file)) {
          continue;
        }
        for (const { target } of links(file)) {
          if (!steps.has(target)) steps.set(target, step);
        }
      }
    }
    expect(files.filter((file) => !steps.has(file))).toEqual([]);
  });
});
