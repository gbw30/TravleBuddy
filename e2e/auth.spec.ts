import { expect, test } from "@playwright/test";
import { attackerStatePath, fixtureManifest, ownerStatePath } from "./support";

test.describe("unauthenticated authorization", () => {
  test("@critical protected pages redirect to login", async ({ page }) => {
    await page.goto("/home");
    await expect(page).toHaveURL(/\/login\?callbackUrl=/);
    // Shown whether sign-ups are open or closed.
    await expect(
      page.getByRole("button", { name: "Sign in with Google" }),
    ).toBeVisible();
  });

  test("@critical protected APIs return 401", async ({ request }) => {
    const response = await request.get("/api/v1/profile");
    expect(response.status()).toBe(401);
  });
});

test.describe("owner authorization", () => {
  test.use({ storageState: ownerStatePath });

  test("@critical signed session reaches Home and an owned trip", async ({
    page,
  }) => {
    const manifest = await fixtureManifest();
    await page.goto("/home");
    await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    const response = await page.goto(`/trips/${manifest.ownerTripId}`);
    expect(response?.status()).toBe(200);
    await expect(
      page.getByRole("heading", { name: new RegExp(manifest.runId, "i") }),
    ).toBeVisible();
  });
});

test.describe("cross-user authorization", () => {
  test.use({ storageState: attackerStatePath });

  test("@critical another user cannot infer an owned trip", async ({
    page,
  }) => {
    const manifest = await fixtureManifest();
    const response = await page.goto(`/trips/${manifest.ownerTripId}`);

    expect(response?.status()).toBe(404);
    await expect(page.getByText(new RegExp(manifest.runId, "i"))).toHaveCount(
      0,
    );
  });
});
