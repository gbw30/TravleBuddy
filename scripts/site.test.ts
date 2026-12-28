import { expect, it } from "vitest";

import { limited, type Answer } from "./site";

it("keeps to its limit, goes in order, and gives a failed request's place on", async () => {
  const started: string[] = [];
  const ends = new Map<string, (fails?: boolean) => void>();
  const call = limited((_method, path) => {
    started.push(path);
    return new Promise<Answer>((resolve, reject) =>
      ends.set(path, (fails) =>
        fails ? reject(new Error(path)) : resolve({ status: 200, json: path }),
      ),
    );
  }, 2);

  const [a, b, c, d] = ["a", "b", "c", "d"].map((path) => call("get", path));
  expect(started).toEqual(["a", "b"]);

  ends.get("a")!(true);
  await expect(a).rejects.toThrow("a");
  expect(started).toEqual(["a", "b", "c"]);

  ends.get("b")!();
  await b;
  ends.get("c")!();
  expect((await c).json).toBe("c");
  ends.get("d")!();
  expect((await d).json).toBe("d");
  expect(started).toEqual(["a", "b", "c", "d"]);
});
