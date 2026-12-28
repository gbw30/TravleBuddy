import { randomUUID } from "node:crypto";

import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { fixtureManifest, ownerStatePath } from "./support";

test.describe("critical authenticated journeys", () => {
  test.use({ storageState: ownerStatePath });

  test("@critical starts a trip, renames it, and keeps it after reload", async ({
    page,
  }) => {
    const title = `QA browser trip ${process.env.QA_RUN_ID}`;
    await page.goto("/trips/new");
    await page.getByRole("button", { name: "Start planning together" }).click();

    await expect(page).toHaveURL(/\/trips\/(?!new$)[^/]+$/);
    await expect(page.getByRole("heading", { name: "New trip" })).toBeVisible();
    await page
      .getByRole("button", { name: "More actions for New trip" })
      .click();
    await page.getByRole("button", { name: /^Rename/ }).click();
    await page.getByLabel("New name").fill(title);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
  });

  test("@critical the trip page shows the plan, the facts and what is decided", async ({
    page,
  }) => {
    const manifest = await fixtureManifest();
    const response = await page.goto(`/trips/${manifest.ownerTripId}`);
    expect(response?.status()).toBe(200);

    await expect(page.locator('[data-qa="trip-workspace"]')).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Trip facts" }),
    ).toBeVisible();
    await expect(page.locator('[data-qa="commitments"]')).toBeVisible();
  });

  test("@critical saving the facts keeps the conversation's answers", async ({
    page,
  }) => {
    // A new trip with a city and dates, so "Who is travelling?" is asked next.
    // The owner's trips go with the QA fixtures when the run is cleaned up.
    await page.goto("/trips/new");
    await page.getByRole("button", { name: "Start planning together" }).click();
    await expect(page).toHaveURL(/\/trips\/(?!new$)[^/]+$/);
    // The page's own facts editor sets no city, so the setup uses its route.
    const trip = `/api/v1/trips/${new URL(page.url()).pathname.split("/").pop()}`;
    const found = await page.request.get("/api/v1/places/cities?q=Lisbon");
    const lisbon = (await found.json()).cities.find(
      (city: { name: string }) => city.name === "Lisbon",
    );
    const brief = await (await page.request.get(`${trip}/brief`)).json();
    const saved = await page.request.patch(trip, {
      data: {
        action: "facts",
        facts: {
          cities: [{ city: lisbon, nights: null }],
          startDate: "2027-04-01",
          endDate: "2027-04-05",
        },
        operationId: randomUUID(),
        expectedRevision: brief.brief.revision,
      },
    });
    expect(saved.ok()).toBe(true);
    await page.reload();

    const waiting = page.getByRole("group", { name: "Who is travelling?" });
    await expect(waiting).toBeVisible();

    // The conversation sets the travellers after the page has loaded.
    await waiting
      .getByRole("button", { name: "Two adults and a child" })
      .click();
    await expect(waiting).toBeHidden();

    // The page reads the trip again; a save before that would be refused.
    await page.waitForLoadState("networkidle");

    // The traveller then saves the facts with something else changed.
    const opener = page.getByRole("button", { name: "Trip facts" });
    const dialog = page.getByRole("dialog", { name: "Trip facts" });
    await opener.click();
    await dialog.getByLabel("What is the trip for?").fill("Celebration");
    await dialog.getByRole("button", { name: "Save changes" }).click();
    await expect(dialog).toBeHidden();

    await page.reload();
    await opener.click();
    await expect(dialog.getByLabel("What is the trip for?")).toHaveValue(
      "Celebration",
    );
    await expect(dialog.getByText("2 adults")).toBeVisible();
    await expect(dialog.getByText("1 child")).toBeVisible();
    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(
      page.getByRole("group", { name: "Who is travelling?" }),
    ).toBeHidden();
  });

  test("@nightly critical pages have no serious accessibility violations", async ({
    page,
  }) => {
    await page.goto("/home");
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    const blocking = results.violations.filter((violation) =>
      ["serious", "critical"].includes(violation.impact ?? ""),
    );

    expect(blocking).toEqual([]);
  });

  test("@nightly mobile-width pages do not overflow horizontally", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/home");
    const dimensions = await page.evaluate(() => ({
      clientWidth: document.documentElement.clientWidth,
      scrollWidth: document.documentElement.scrollWidth,
    }));

    expect(dimensions.scrollWidth).toBeLessThanOrEqual(
      dimensions.clientWidth + 1,
    );
  });
});
