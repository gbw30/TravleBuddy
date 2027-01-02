import { describe, expect, it } from "vitest";

import { inOrder } from "./in-order";

/** A request that answers when it is told to. */
function held<T>() {
  let answer!: (value: T) => void;
  let fail!: (reason: Error) => void;
  const promise = new Promise<T>((resolve, reject) => {
    answer = resolve;
    fail = reject;
  });
  return { promise, answer, fail };
}
const soon = () => new Promise((go) => setTimeout(go));

describe("changes", () => {
  it("sends the two taps of a double click once (TB-SYS-05)", async () => {
    const order = inOrder();
    const request = held<string>();
    let sent = 0;
    const tap = () =>
      order.change(() => {
        sent += 1;
        return request.promise;
      });
    const first = tap();
    expect(await tap()).toBeNull();
    request.answer("picked");
    expect(await first).toBe("picked");
    expect(sent).toBe(1);
    await tap();
    expect(sent).toBe(2);
  });

  it("sends a different change after the one that is running, and not twice", async () => {
    const order = inOrder();
    const first = held<string>();
    const sent: string[] = [];
    const ask = (what: string, answer: Promise<string>) =>
      order.change(() => {
        sent.push(what);
        return answer;
      }, what);
    const museum = ask("museum", first.promise);
    const castle = ask("castle", Promise.resolve("castle gone"));
    expect(await ask("castle", Promise.resolve("again"))).toBeNull();
    expect(await ask("museum", Promise.resolve("again"))).toBeNull();
    const park = ask("park", Promise.resolve("park gone"));
    await soon();
    expect(sent).toEqual(["museum"]);
    first.answer("museum gone");
    expect(await Promise.all([museum, castle, park])).toEqual([
      "museum gone",
      "castle gone",
      "park gone",
    ]);
    expect(sent).toEqual(["museum", "castle", "park"]);
  });

  it("lets the next one through after one that failed", async () => {
    const order = inOrder();
    await expect(
      order.change(() => Promise.reject(new Error("no network"))),
    ).rejects.toThrow("no network");
    expect(await order.change(async () => "saved")).toBe("saved");
  });
});

describe("reads", () => {
  it("drops an answer once a newer read has begun", async () => {
    const order = inOrder();
    const old = held<string>();
    const first = order.read(() => old.promise);
    expect(await order.read(async () => "new")).toBe("new");
    old.answer("old");
    expect(await first).toBeNull();
  });

  it("asks again when a change was sent meanwhile, and only after it (TB-SYS-07)", async () => {
    const order = inOrder();
    const slow = held<string>();
    const change = held<string>();
    const answers = [slow.promise, Promise.resolve("after the change")];
    let asked = 0;
    const read = order.read(() => answers[asked++]);
    await soon();
    const changed = order.change(() => change.promise);
    slow.answer("before the change");
    await soon();
    expect(asked).toBe(1);
    change.answer("saved");
    expect(await changed).toBe("saved");
    expect(await read).toBe("after the change");
    expect(asked).toBe(2);
  });

  it("waits for a change that is running before it asks", async () => {
    const order = inOrder();
    const change = held<string>();
    let asked = 0;
    void order.change(() => change.promise);
    const read = order.read(async () => ++asked);
    await soon();
    expect(asked).toBe(0);
    change.answer("saved");
    expect(await read).toBe(1);
  });
});
