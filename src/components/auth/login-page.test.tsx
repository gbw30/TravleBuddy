import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import LoginPage from "@/app/(auth)/login/page";
import { signIn } from "@/lib/auth";

import { SignInButton } from "./auth-buttons";

vi.mock("@/lib/auth", () => ({
  auth: async () => null,
  signIn: vi.fn(),
  signOut: vi.fn(),
}));

const show = async (query: Record<string, string> = {}) =>
  renderToStaticMarkup(
    await LoginPage({ searchParams: Promise.resolve(query) }),
  );

beforeEach(() => {
  vi.stubEnv("SIGN_UPS", undefined);
  vi.stubEnv("VERCEL_ENV", undefined);
});
afterEach(() => vi.unstubAllEnvs());

describe("the login page", () => {
  it("offers Google while sign-ups are open", async () => {
    const html = await show();
    expect(html).toMatch(/<h1[^>]*>Sign in<\/h1>/);
    expect(html).toContain("Sign in with Google");
    expect(html).not.toContain("isn’t open yet");
    // Nothing on the page looks like a trip of the visitor's own.
    expect(html).toContain("Where to?");
    expect(html).not.toContain("Tokyo");
    expect(await show({ error: "AccessDenied" })).toContain('role="alert"');
  });

  it("says production isn't open yet, what can be done, and keeps a way in", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("SIGN_UP_ALLOWED_EMAILS", "friend@example.com");
    const html = await show();
    expect(html).toMatch(/<h1[^>]*>TravleBuddy isn’t open yet<\/h1>/);
    expect(html).toContain('href="/prototype"');
    expect(html).toContain("Go to the front page");
    // The tag is about the trip that the main button opens, and says so.
    expect(html).toContain("<p>10–12 May 2027</p><p>A sample trip</p>");
    expect(html.indexOf("See a sample trip")).toBeLessThan(
      html.indexOf("Sign in with Google"),
    );
    expect(html).toContain("Sign in with Google");
    expect(html).not.toContain("friend@example.com");
  });

  it("lets a visitor choose the Google account only while closed", async () => {
    const press = () => SignInButton({ redirectTo: "/trips" }).props.action();
    await press();
    expect(signIn).toHaveBeenLastCalledWith(
      "google",
      { redirectTo: "/trips" },
      undefined,
    );
    vi.stubEnv("VERCEL_ENV", "production");
    await press();
    expect(signIn).toHaveBeenLastCalledWith(
      "google",
      { redirectTo: "/trips" },
      { prompt: "select_account" },
    );
  });

  it("shows a refused visitor that same page, and a real failure as one", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    const refused = await show({ error: "AccessDenied" });
    expect(refused).toContain("TravleBuddy isn’t open yet");
    expect(refused).toMatch(/role="status"[^>]*>That Google account has no/);
    expect(refused).not.toContain("Sign-in did not finish");
    expect(await show()).not.toContain("That Google account");
    expect(await show({ error: "Configuration" })).toContain(
      "Sign-in did not finish. Try again.",
    );
  });
});
