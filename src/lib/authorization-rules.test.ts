import { describe, expect, it } from "vitest";
import { accountEmail, buildTripOwnerWhere } from "./authorization-rules";

describe("authorization rules", () => {
  it("builds trip ownership queries with both trip id and user id", () => {
    expect(buildTripOwnerWhere("user_1", "trip_1")).toEqual({
      id: "trip_1",
      userId: "user_1",
    });
  });
});

describe("an account's address", () => {
  const client = (row: object | null) => {
    const asked: unknown[] = [];
    return {
      asked,
      client: {
        user: {
          findUnique: async (query: unknown) => {
            asked.push(query);
            return row;
          },
        },
      } as never,
    };
  };

  it("is read for that account alone, and nothing else with it", async () => {
    const { client: db, asked } = client({ email: "ana@example.com" });
    expect(await accountEmail(db, "user_1")).toBe("ana@example.com");
    expect(asked).toEqual([
      { where: { id: "user_1" }, select: { email: true } },
    ]);
  });

  it("is null when the account has none, or is gone", async () => {
    expect(await accountEmail(client({ email: null }).client, "u")).toBeNull();
    expect(await accountEmail(client(null).client, "u")).toBeNull();
  });
});
