import { afterEach, describe, expect, it, vi } from "vitest";

const validEnv = {
  DATABASE_URL: "postgresql://user:pass@example.com:5432/app?sslmode=require",
  DIRECT_URL: "postgresql://user:pass@example.com:5432/app?sslmode=require",
  AUTH_SECRET: "a".repeat(32),
  AUTH_GOOGLE_ID: "google-client-id",
  AUTH_GOOGLE_SECRET: "google-client-secret",
};

describe("server environment validation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function loadValidator() {
    vi.resetModules();

    for (const [key, value] of Object.entries(validEnv)) {
      vi.stubEnv(key, value);
    }

    const { validateServerEnv } = await import("./env");
    return validateServerEnv;
  }

  it("does not require AUTH_URL because Auth.js can infer the deployment host", async () => {
    const validateServerEnv = await loadValidator();

    expect(validateServerEnv(validEnv)).toMatchObject({
      AUTH_URL: undefined,
      DATABASE_URL: validEnv.DATABASE_URL,
    });
  });

  it("accepts an explicit Auth.js redirect proxy URL for preview OAuth flows", async () => {
    const validateServerEnv = await loadValidator();

    expect(
      validateServerEnv({
        ...validEnv,
        AUTH_REDIRECT_PROXY_URL: "https://travlebuddy.example.com/api/auth",
      }),
    ).toMatchObject({
      AUTH_REDIRECT_PROXY_URL: "https://travlebuddy.example.com/api/auth",
    });
  });

  it("accepts documented legacy aliases while returning Auth.js names", async () => {
    const validateServerEnv = await loadValidator();

    expect(
      validateServerEnv({
        DATABASE_URL: validEnv.DATABASE_URL,
        NEXTAUTH_SECRET: validEnv.AUTH_SECRET,
        NEXTAUTH_URL: "http://127.0.0.1:3000",
        GOOGLE_CLIENT_ID: validEnv.AUTH_GOOGLE_ID,
        GOOGLE_CLIENT_SECRET: validEnv.AUTH_GOOGLE_SECRET,
      }),
    ).toMatchObject({
      AUTH_SECRET: validEnv.AUTH_SECRET,
      AUTH_URL: "http://127.0.0.1:3000",
      AUTH_GOOGLE_ID: validEnv.AUTH_GOOGLE_ID,
      AUTH_GOOGLE_SECRET: validEnv.AUTH_GOOGLE_SECRET,
    });
  });

  it("names missing startup requirements without exposing supplied values", async () => {
    const validateServerEnv = await loadValidator();
    const secret = "do-not-print-this-oauth-secret";

    expect(() =>
      validateServerEnv({
        DATABASE_URL: validEnv.DATABASE_URL,
        AUTH_SECRET: validEnv.AUTH_SECRET,
        AUTH_GOOGLE_SECRET: secret,
      }),
    ).toThrow(/AUTH_GOOGLE_ID/);

    try {
      validateServerEnv({
        DATABASE_URL: validEnv.DATABASE_URL,
        AUTH_SECRET: validEnv.AUTH_SECRET,
        AUTH_GOOGLE_SECRET: secret,
      });
    } catch (error) {
      expect(String(error)).not.toContain(secret);
    }
  });

  it("validates database-only runtime configuration without Auth.js", async () => {
    const { validateDatabaseEnv } = await import("./env");

    expect(
      validateDatabaseEnv({
        DATABASE_URL: validEnv.DATABASE_URL,
      }),
    ).toEqual({
      DATABASE_URL: validEnv.DATABASE_URL,
      DIRECT_URL: undefined,
    });
  });
});

describe("development sign-in switch", () => {
  it("is on only in development with the flag set to 1", async () => {
    const { isDevLoginEnabled } = await import("./env");

    expect(
      isDevLoginEnabled({ NODE_ENV: "development", AUTH_DEV_LOGIN: "1" }),
    ).toBe(true);
    expect(isDevLoginEnabled({ NODE_ENV: "development" })).toBe(false);
    expect(
      isDevLoginEnabled({ NODE_ENV: "development", AUTH_DEV_LOGIN: "true" }),
    ).toBe(false);
  });

  it("can never be switched on outside development", async () => {
    const { isDevLoginEnabled } = await import("./env");

    for (const NODE_ENV of ["production", "test", undefined]) {
      expect(isDevLoginEnabled({ NODE_ENV, AUTH_DEV_LOGIN: "1" })).toBe(false);
    }
  });

  it("stays off on Vercel even if NODE_ENV is mis-set to development", async () => {
    const { isDevLoginEnabled } = await import("./env");

    expect(
      isDevLoginEnabled({
        NODE_ENV: "development",
        AUTH_DEV_LOGIN: "1",
        VERCEL: "1",
      }),
    ).toBe(false);
  });
});

describe("sign-ups switch (TB-ACC-03)", () => {
  it("keeps production closed unless it says open", async () => {
    const { areSignUpsOpen } = await import("./env");
    const on = (SIGN_UPS?: string) =>
      areSignUpsOpen({ VERCEL_ENV: "production", SIGN_UPS });

    for (const value of [undefined, "", "closed", "true", "1", "opne"]) {
      expect(on(value)).toBe(false);
    }
    expect(on("open")).toBe(true);
    expect(on(" Open ")).toBe(true);
  });

  it("counts a production build without VERCEL_ENV as production", async () => {
    const { areSignUpsOpen } = await import("./env");
    const built = { NODE_ENV: "production" };

    for (const VERCEL_ENV of [undefined, ""]) {
      expect(areSignUpsOpen({ ...built, VERCEL_ENV })).toBe(false);
      expect(areSignUpsOpen({ ...built, VERCEL_ENV, SIGN_UPS: "open" })).toBe(
        true,
      );
    }
    // A preview is a production build too, but says what it is.
    for (const VERCEL_ENV of ["preview", "development"]) {
      expect(areSignUpsOpen({ ...built, VERCEL_ENV })).toBe(true);
    }
    for (const NODE_ENV of ["development", "test"]) {
      expect(areSignUpsOpen({ NODE_ENV })).toBe(true);
    }
  });

  it("keeps everywhere else open unless it says closed", async () => {
    const { areSignUpsOpen } = await import("./env");

    for (const VERCEL_ENV of [undefined, "preview", "development"]) {
      for (const SIGN_UPS of [undefined, "", "open", "anything"]) {
        expect(areSignUpsOpen({ VERCEL_ENV, SIGN_UPS })).toBe(true);
      }
      expect(areSignUpsOpen({ VERCEL_ENV, SIGN_UPS: "closed" })).toBe(false);
    }
  });

  it("matches an allowed address whole, without regard to case and spaces", async () => {
    const { isSignUpAllowed } = await import("./env");
    const source = {
      SIGN_UP_ALLOWED_EMAILS: " One@Example.com,,two@example.com ",
    };

    expect(isSignUpAllowed(" one@example.COM ", source)).toBe(true);
    expect(isSignUpAllowed("two@example.com", source)).toBe(true);
    for (const email of ["example.com", "xtwo@example.com", "", undefined]) {
      expect(isSignUpAllowed(email, source)).toBe(false);
    }
    expect(isSignUpAllowed("one@example.com", {})).toBe(false);
  });
});
