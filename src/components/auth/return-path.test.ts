import { describe, expect, it } from "vitest";
import { returnPath } from "./return-path";

describe("returnPath", () => {
  it("keeps the page the visitor came from", () => {
    expect(returnPath("http://localhost:3000/trips/a?tab=1")).toBe(
      "/trips/a?tab=1",
    );
    expect(returnPath("/profile")).toBe("/profile");
  });

  it("never leaves the site", () => {
    expect(returnPath("https://evil.example/x")).toBe("/x");
    expect(returnPath("//evil.example")).toBe("/");
    expect(returnPath("/\\evil.example")).toBe("/");
    expect(returnPath("http://a//evil.example")).toBe("/home");
    expect(returnPath("javascript:alert(1)")).toBe("/home");
    expect(returnPath("http://[")).toBe("/home");
  });

  it("falls back to Home without one", () => {
    expect(returnPath(undefined)).toBe("/home");
    expect(returnPath(["/a", "/b"])).toBe("/home");
  });
});
