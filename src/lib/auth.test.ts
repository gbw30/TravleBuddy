import { Auth, setEnvDefaults, skipCSRFCheck } from "@auth/core";
import type { NextAuthConfig } from "next-auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createQaStorageState } from "../../qa/runtime/session";

// Auth.js itself runs here, with the app's own configuration, callback and
// Prisma adapter. Only Google's answers and the database are stand-ins.
type Row = Record<string, unknown>;
const store = vi.hoisted(() => ({
  users: [] as Record<string, unknown>[],
  accounts: [] as Record<string, unknown>[],
  sessions: [] as Record<string, unknown>[],
}));
/** Which lookup of an account fails, counted from 1; 0 for none. */
const outage = vi.hoisted(() => ({ at: 0, lookups: 0 }));

vi.mock("next-auth", async () => ({
  default: () => ({}),
  AuthError: (await import("@auth/core/errors")).AuthError,
}));
vi.mock("@/lib/db", () => {
  const matches = (row: Row, where: Row) =>
    Object.entries(where).every(([key, value]) => row[key] === value);
  const create =
    (rows: Row[], prefix: string) =>
    async ({ data }: { data: Row }) => {
      const row = { id: `${prefix}-${rows.length + 1}`, ...data };
      rows.push(row);
      return row;
    };
  return {
    db: {
      user: {
        create: create(store.users, "user"),
        findUnique: async ({ where }: { where: Row }) =>
          store.users.find((row) => matches(row, where)) ?? null,
        upsert: async (ask: { where: Row; create: Row }) => {
          const found = store.users.find((row) => matches(row, ask.where));
          if (found) return found;
          store.users.push(ask.create);
          return ask.create;
        },
      },
      account: {
        create: create(store.accounts, "account"),
        findUnique: async ({
          where,
        }: {
          where: { provider_providerAccountId: Row };
        }) => {
          if (++outage.lookups === outage.at) throw new Error("database away");
          const account = store.accounts.find((row) =>
            matches(row, where.provider_providerAccountId),
          );
          return account
            ? {
                ...account,
                user: store.users.find((row) => row.id === account.userId),
              }
            : null;
        },
      },
      session: { create: create(store.sessions, "session") },
    },
  };
});

const site = "https://site.example";
const google = "https://accounts.google.com";
type Person = { sub: string; email: string; email_verified: unknown };
const stranger: Person = {
  sub: "google-1",
  email: "stranger@example.com",
  email_verified: true,
};

const part = (value: unknown) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

/** Google's side of a sign-in, answering for one person. */
function googleAnswers(person: Person) {
  const fetch = vi.fn(async (input: unknown) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url.includes(".well-known")) {
      return Response.json({
        issuer: google,
        authorization_endpoint: `${google}/auth`,
        token_endpoint: `${google}/token`,
        userinfo_endpoint: `${google}/userinfo`,
        code_challenge_methods_supported: ["S256"],
      });
    }
    if (url !== `${google}/token`) throw new Error(`Unexpected call: ${url}`);
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      iss: google,
      aud: "google-client-id",
      iat: now,
      exp: now + 600,
      name: "A Person",
      ...person,
    };
    return Response.json({
      access_token: "access",
      token_type: "bearer",
      expires_in: 600,
      id_token: `${part({ alg: "RS256" })}.${part(claims)}.c2ln`,
    });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

async function loadConfig(variables: Record<string, string> = {}) {
  vi.resetModules();
  for (const [key, value] of Object.entries({
    DATABASE_URL: "postgresql://user:pass@example.com:5432/app",
    AUTH_SECRET: "a".repeat(32),
    AUTH_GOOGLE_ID: "google-client-id",
    AUTH_GOOGLE_SECRET: "google-client-secret",
    ...variables,
  })) {
    vi.stubEnv(key, value);
  }
  const { authConfig } = await import("./auth");
  const config: NextAuthConfig = { ...authConfig, basePath: "/api/auth" };
  setEnvDefaults(process.env, config, true);
  return config;
}

const jar = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

async function begin(config: NextAuthConfig, origin = site, cookie = "") {
  const response = await Auth(
    new Request(`${origin}/api/auth/signin/google`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", cookie },
      body: new URLSearchParams({ callbackUrl: `${origin}/home` }),
    }),
    { ...config, skipCSRFCheck },
  );
  const sentTo = new URL(response.headers.get("Location")!);
  return { cookie: jar(response), sentTo };
}

/** A whole sign-in through Google, and where it leaves the visitor. */
async function signInAs(person: Person, config: NextAuthConfig, session = "") {
  googleAnswers(person);
  const { cookie } = await begin(config, site, session);
  const response = await Auth(
    new Request(`${site}/api/auth/callback/google?code=code`, {
      headers: { cookie: [cookie, session].filter(Boolean).join("; ") },
    }),
    config,
  );
  return {
    location: response.headers.get("Location"),
    cookie: jar(response),
    signedIn: /session-token=[^;]/.test(jar(response)),
  };
}

const rows = () => [
  store.users.length,
  store.accounts.length,
  store.sessions.length,
];
const refused = `${site}/login?error=AccessDenied`;
const closed = { VERCEL_ENV: "production" };

let logged: string[];
beforeEach(() => {
  vi.unstubAllEnvs();
  for (const name of [
    "VERCEL",
    "VERCEL_ENV",
    "SIGN_UPS",
    "SIGN_UP_ALLOWED_EMAILS",
    "AUTH_URL",
    "NEXTAUTH_URL",
    "AUTH_REDIRECT_PROXY_URL",
    "AUTH_DEV_LOGIN",
  ]) {
    vi.stubEnv(name, undefined);
  }
  for (const table of Object.values(store)) table.length = 0;
  Object.assign(outage, { at: 0, lookups: 0 });
  logged = [];
  for (const name of ["error", "warn", "log"] as const) {
    vi.spyOn(console, name).mockImplementation((...parts) => {
      logged.push(parts.map(String).join(" "));
    });
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("signing in while sign-ups are open", () => {
  it("makes an account, as it always did, and keeps Auth.js's own error page", async () => {
    const config = await loadConfig();
    const answer = await signInAs(stranger, config);
    expect(answer).toMatchObject({ location: `${site}/home`, signedIn: true });
    expect(rows()).toEqual([1, 1, 0]);
    expect(config.pages).toEqual({ signIn: "/login" });
  });
});

describe("signing in while production is closed (TB-ACC-03)", () => {
  it("sends a stranger back to the login page and writes nothing", async () => {
    const answer = await signInAs(stranger, await loadConfig(closed));
    expect(answer).toMatchObject({ location: refused, signedIn: false });
    expect(rows()).toEqual([0, 0, 0]);
    expect(logged.join()).not.toContain("stranger@");
  });

  it("lets an account that already exists in, without a new row", async () => {
    await signInAs(stranger, await loadConfig());
    const answer = await signInAs(stranger, await loadConfig(closed));
    expect(answer).toMatchObject({ location: `${site}/home`, signedIn: true });
    expect(rows()).toEqual([1, 1, 0]);
  });

  it("lets an allowed address make an account, whatever its case and spaces", async () => {
    const config = await loadConfig({
      ...closed,
      SIGN_UP_ALLOWED_EMAILS: "other@example.com ,  Friend@Example.com ",
    });
    const friend = { ...stranger, email: "FRIEND@example.com" };
    expect((await signInAs(friend, config)).signedIn).toBe(true);
    expect(rows()).toEqual([1, 1, 0]);
  });

  it.each([false, "true", undefined])(
    "refuses an allowed address that Google has not verified (%s)",
    async (email_verified) => {
      const config = await loadConfig({
        ...closed,
        SIGN_UP_ALLOWED_EMAILS: stranger.email,
      });
      const answer = await signInAs({ ...stranger, email_verified }, config);
      expect(answer).toMatchObject({ location: refused, signedIn: false });
      expect(rows()).toEqual([0, 0, 0]);
    },
  );

  // Auth.js looks the account up itself, and then the first guard does.
  it.each([1, 2])(
    "calls a failed lookup a failure, not a refusal (lookup %i)",
    async (at) => {
      await signInAs(stranger, await loadConfig());
      const config = await loadConfig(closed);
      Object.assign(outage, { at, lookups: 0 });
      const answer = await signInAs(stranger, config);
      expect(outage.lookups).toBe(at);
      expect(answer).toMatchObject({
        location: `${site}/login?error=Configuration`,
        signedIn: false,
      });
      expect(rows()).toEqual([1, 1, 0]);
      expect(logged.join()).not.toContain("stranger@");
    },
  );

  it("does not link a stranger's Google account to somebody signed in", async () => {
    const { cookie } = await signInAs(stranger, await loadConfig());
    const second = { ...stranger, sub: "google-2", email: "two@example.com" };
    const answer = await signInAs(second, await loadConfig(closed), cookie);
    expect(answer.location).toBe(refused);
    expect(rows()).toEqual([1, 1, 0]);
  });

  it("makes no account even when the first guard lets a stranger through", async () => {
    const config = await loadConfig(closed);
    config.callbacks = { ...config.callbacks, signIn: () => true };
    const answer = await signInAs(stranger, config);
    expect(answer).toMatchObject({
      location: `${site}/login?error=Configuration`,
      signedIn: false,
    });
    expect(rows()).toEqual([0, 0, 0]);
    expect(logged.join()).toContain("Sign-ups are closed");
    expect(logged.join()).not.toContain("stranger@");
  });

  it("links no account behind the first guard either", async () => {
    const { cookie } = await signInAs(stranger, await loadConfig());
    const config = await loadConfig(closed);
    config.callbacks = { ...config.callbacks, signIn: () => true };
    const second = { ...stranger, sub: "google-2", email: "two@example.com" };
    const answer = await signInAs(second, config, cookie);
    expect(answer.location).toBe(`${site}/login?error=Configuration`);
    expect(rows()).toEqual([1, 1, 0]);
  });

  it.each(["other", "dev-login"])(
    "refuses a sign-in from another provider (%s)",
    async (provider) => {
      const config = await loadConfig({
        ...closed,
        SIGN_UP_ALLOWED_EMAILS: stranger.email,
      });
      expect(
        await config.callbacks!.signIn!({
          user: { email: stranger.email },
          account: { provider, providerAccountId: "1", type: "oauth" },
          profile: { email: stranger.email, email_verified: true },
        }),
      ).toBe(false);
    },
  );
});

describe("the development sign-in", () => {
  it.each(["open", "closed"])("works while sign-ups are %s", async (state) => {
    const config = await loadConfig({
      NODE_ENV: "development",
      AUTH_DEV_LOGIN: "1",
      SIGN_UPS: state,
    });
    const response = await Auth(
      new Request(`${site}/api/auth/callback/dev-login`, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ callbackUrl: `${site}/home` }),
      }),
      { ...config, skipCSRFCheck },
    );
    expect(response.headers.get("Location")).toBe(`${site}/home`);
    expect(jar(response)).toContain("session-token=");
  });
});

describe("the team's own test travellers (TB-ACC-03)", () => {
  // The QA runs put their travellers into the QA database and make their
  // sessions themselves (qa/runtime): no sign-up is asked for.
  it.each(["open", "closed"])(
    "are signed in on the QA preview while sign-ups are %s",
    async (state) => {
      const config = await loadConfig({
        VERCEL_ENV: "preview",
        SIGN_UPS: state,
      });
      const { cookies } = await createQaStorageState({
        baseUrl: new URL(site),
        secret: "a".repeat(32),
        user: { id: "qa-owner", name: "QA Owner", email: "owner@qa.example" },
      });
      const read = async (cookie: string) =>
        (
          await Auth(
            new Request(`${site}/api/auth/session`, { headers: { cookie } }),
            config,
          )
        ).json();
      const [{ name, value }] = cookies;
      expect(await read(`${name}=${value}`)).toMatchObject({
        user: { id: "qa-owner" },
      });
      expect(await read("")).toBeNull();
      // A stranger is still turned away when it is closed.
      const { signedIn } = await signInAs(stranger, config);
      expect(signedIn).toBe(state === "open");
    },
  );
});

describe("a preview that signs in through production's address", () => {
  const preview = "https://preview.example";
  const proxy = { AUTH_REDIRECT_PROXY_URL: `${site}/api/auth` };

  it("is only passed on by a closed production, and decides for itself", async () => {
    const previewConfig = await loadConfig({ ...proxy, VERCEL_ENV: "preview" });
    googleAnswers(stranger);
    const { cookie, sentTo } = await begin(previewConfig, preview);
    expect(sentTo.searchParams.get("redirect_uri")).toBe(
      `${site}/api/auth/callback/google`,
    );

    // Google answers production's address, without the preview's cookies.
    const production = await loadConfig({ ...proxy, ...closed });
    const signIn = vi.fn(production.callbacks!.signIn!);
    production.callbacks = { ...production.callbacks, signIn };
    const asked = googleAnswers(stranger);
    const query = new URLSearchParams({
      code: "code",
      state: sentTo.searchParams.get("state")!,
    });
    const passedOn = await Auth(
      new Request(`${site}/api/auth/callback/google?${query}`),
      production,
    );
    const next = passedOn.headers.get("Location")!;
    expect(next).toBe(`${preview}/api/auth/callback/google?${query}`);
    expect(asked).not.toHaveBeenCalled();
    expect(signIn).not.toHaveBeenCalled();
    expect(rows()).toEqual([0, 0, 0]);

    vi.stubEnv("VERCEL_ENV", "preview");
    const response = await Auth(
      new Request(next, { headers: { cookie } }),
      previewConfig,
    );
    expect(response.headers.get("Location")).toBe(`${preview}/home`);
    expect(rows()).toEqual([1, 1, 0]);
  });
});
