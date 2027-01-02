import type { Adapter } from "next-auth/adapters";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getAuthRouteDecision,
  getSessionUserId,
  getTokenUserId,
  guardSignUps,
} from "./auth-policy";

describe("auth route policy", () => {
  it("redirects signed-in users away from login", () => {
    expect(
      getAuthRouteDecision("/login", true, "http://localhost:3000/login"),
    ).toEqual({
      kind: "redirect",
      destination: "/home",
    });
  });

  it("redirects signed-out users from protected pages to login", () => {
    expect(
      getAuthRouteDecision("/home", false, "http://localhost:3000/home"),
    ).toEqual({
      kind: "redirect",
      destination:
        "http://localhost:3000/login?callbackUrl=http%3A%2F%2Flocalhost%3A3000%2Fhome",
    });
  });

  it("returns API unauthorized for signed-out protected APIs", () => {
    expect(
      getAuthRouteDecision(
        "/api/v1/profile",
        false,
        "http://localhost:3000/api/recommendations",
      ),
    ).toEqual({
      kind: "api-unauthorized",
    });
  });

  it("allows public and signed-in protected routes", () => {
    expect(getAuthRouteDecision("/", false, "http://localhost:3000/")).toEqual({
      kind: "allow",
    });
    expect(
      getAuthRouteDecision("/profile", true, "http://localhost:3000/profile"),
    ).toEqual({ kind: "allow" });
  });
});

describe("auth session policy", () => {
  it("reads user ids from Auth.js user and token objects", () => {
    expect(getTokenUserId({ id: "user_1" })).toBe("user_1");
    expect(getTokenUserId({})).toBeNull();
    expect(getSessionUserId({ id: "user_1" })).toBe("user_1");
    expect(getSessionUserId({ id: 123 })).toBeNull();
  });
});

// The whole sign-in, through Auth.js itself, is in auth.test.ts.
describe("the guard around making an account (TB-ACC-03)", () => {
  afterEach(() => vi.unstubAllEnvs());

  const user = (email: string) => ({
    id: "user-1",
    email,
    emailVerified: null,
  });
  const account = {
    userId: "user-1",
    provider: "google",
    providerAccountId: "1",
    type: "oidc" as const,
  };
  function guarded(email: string) {
    const adapter = {
      getUser: vi.fn(async () => user(email)),
      createUser: vi.fn(async (made) => made),
      linkAccount: vi.fn(async (linked) => linked),
    } satisfies Adapter;
    return { adapter, guard: guardSignUps(adapter) };
  }

  it("lets nothing through for an address that is not allowed, and does not name it", async () => {
    vi.stubEnv("SIGN_UPS", "closed");
    vi.stubEnv("SIGN_UP_ALLOWED_EMAILS", "friend@example.com");
    const { adapter, guard } = guarded("stranger@example.com");

    for (const attempt of [
      guard.createUser!(user("stranger@example.com")),
      guard.linkAccount!(account),
    ]) {
      const error = await Promise.resolve(attempt).catch((e: unknown) => e);
      expect(String(error)).toMatch(/Sign-ups are closed/);
      expect(String(error)).not.toContain("@");
    }
    expect(adapter.createUser).not.toHaveBeenCalled();
    expect(adapter.linkAccount).not.toHaveBeenCalled();
  });

  it("lets an allowed address through, and everyone while open", async () => {
    vi.stubEnv("SIGN_UPS", "closed");
    vi.stubEnv("SIGN_UP_ALLOWED_EMAILS", "friend@example.com");
    const friend = guarded("friend@example.com");
    await friend.guard.createUser!(user("friend@example.com"));
    await friend.guard.linkAccount!(account);
    expect(friend.adapter.createUser).toHaveBeenCalledTimes(1);
    expect(friend.adapter.linkAccount).toHaveBeenCalledTimes(1);

    vi.stubEnv("SIGN_UPS", "open");
    const anyone = guarded("stranger@example.com");
    await anyone.guard.createUser!(user("stranger@example.com"));
    await anyone.guard.linkAccount!(account);
    expect(anyone.adapter.linkAccount).toHaveBeenCalledWith(account);
    expect(anyone.adapter.getUser).not.toHaveBeenCalled();
  });
});
