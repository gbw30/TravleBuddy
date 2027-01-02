import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Locator, type Page } from "@playwright/test";

import { sampleTrip } from "../src/features/prototype/sample-trip";

// Walkthrough of the design-review prototype under /prototype. It uses sample
// data only: no sign-in, no database. Untagged on purpose, so QA runs that
// select @critical or @nightly tests do not pick it up.

const routes = [
  "/prototype",
  "/prototype/new",
  "/prototype/trip",
  "/prototype/trip?photos=off",
  "/prototype/quick-plan",
  "/prototype/profile",
];
const firstSet = sampleTrip.proposals["d2-morning"][0].map(
  (id) => sampleTrip.places[id].name,
);
const postcards = (page: Page) => page.locator('[data-qa="postcard"]');
const itinerary = (page: Page) => page.locator('[data-qa="live-itinerary"]');

async function openTrip(page: Page, query = "") {
  await page.goto(`/prototype/trip${query}`);
  await page
    .locator('[data-qa="prototype-workspace"][data-ready="true"]')
    .waitFor();
}

/** On a phone the itinerary sits behind a toggle; on a wide screen it is always shown. */
async function showItinerary(page: Page) {
  const toggle = page.locator('[data-qa="itinerary-toggle"]');
  if (
    (await toggle.isVisible()) &&
    (await toggle.getAttribute("aria-expanded")) !== "true"
  ) {
    await toggle.click();
  }
}

async function pickFirst(page: Page) {
  await postcards(page).first().getByRole("button", { name: "Pick" }).click();
  await expect(itinerary(page)).toContainText(firstSet[0]);
}

async function noSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
}

/** A scene of the landing page, by its headline. */
const scene = (page: Page, headline: RegExp) =>
  page.getByRole("region", { name: headline });

async function openStory(page: Page) {
  await page.goto("/");
  await page.locator("[data-running]").waitFor();
}

/** Scrolls until a scene of the landing page has played, or as far as `part` of it. */
const playOut = (target: Locator, part = 1) =>
  target.evaluate((el, part) => {
    const { top, height } = el.getBoundingClientRect();
    const half = innerHeight / 2;
    scrollBy(0, top - half + part * (height - half));
  }, part);

/** The landing page on a phone where a tap gives a button no focus, as in Safari. */
async function openStoryByTouch(page: Page) {
  await page.setViewportSize({ width: 390, height: 664 });
  await openStory(page);
  await page.evaluate(() =>
    addEventListener("mousedown", (event) => event.preventDefault()),
  );
}

const nextFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => done())),
      ),
  );

/** The sides of the landing page's cards that cut their own text off. */
const cutCards = (page: Page) =>
  postcards(page)
    .locator("button > span > span")
    .evaluateAll((sides) =>
      sides
        .filter((side) => side.scrollHeight > side.clientHeight + 1)
        .map((side) => side.textContent),
    );

/** The middle of `inner` comes to rest inside `outer`. */
async function expectInside(inner: Locator, outer: Locator) {
  await expect
    .poll(async () => {
      const [a, b] = await Promise.all([
        inner.boundingBox(),
        outer.boundingBox(),
      ]);
      if (!a || !b) return "not drawn";
      const x = a.x + a.width / 2;
      const y = a.y + a.height / 2;
      return x > b.x && x < b.x + b.width && y > b.y && y < b.y + b.height;
    })
    .toBe(true);
}

/** Whether a control is on screen, fully opaque, and not under anything else. */
function showsWhole(el: Element) {
  const { left, right, top, bottom } = el.getBoundingClientRect();
  let opacity = 1;
  for (let up: Element | null = el; up; up = up.parentElement)
    opacity *= Number(getComputedStyle(up).opacity);
  const onTop = document.elementFromPoint(
    (left + right) / 2,
    (top + bottom) / 2,
  );
  return (
    top >= 0 && bottom <= innerHeight && opacity === 1 && el.contains(onTop)
  );
}

test.describe("prototype walkthrough", () => {
  test("walks from Home to a picked card", async ({ page }) => {
    await page.goto("/prototype");
    await page.getByRole("link", { name: "New trip" }).click();
    await page.getByRole("radio", { name: /Plan it together/ }).click();
    await page.getByRole("link", { name: "Start planning together" }).click();
    await page
      .locator('[data-qa="prototype-workspace"][data-ready="true"]')
      .waitFor();

    const card = postcards(page).first();
    const flip = card.getByRole("button", { name: /Flip card/ });
    await flip.focus();
    await page.keyboard.press("Enter");
    await expect(flip).toHaveAttribute("aria-pressed", "true");
    // The back is announced only once the card is flipped.
    await expect(card.locator('[aria-live="polite"]')).toContainText(
      "Why it suits you",
    );

    await pickFirst(page);
  });

  test("asks for others with a reason", async ({ page }) => {
    await openTrip(page);
    await page.getByRole("button", { name: "Show me others" }).click();
    await page.getByRole("button", { name: "Too far" }).click();
    await page.getByRole("button", { name: "Show new places" }).click();

    await expect(page.getByText(/Noted: too far/)).toBeVisible();
    for (const name of firstSet) {
      await expect(postcards(page).filter({ hasText: name })).toHaveCount(0);
    }
  });

  test("says so when a slot runs out of places", async ({ page }) => {
    await openTrip(page);
    const sets = sampleTrip.proposals["d2-morning"].length;
    for (let i = 0; i < sets; i += 1) {
      await page.getByRole("button", { name: "Show me others" }).click();
      await page.getByRole("button", { name: "Show new places" }).click();
    }
    await expect(postcards(page)).toHaveCount(0);
    await expect(
      page.getByText("I have no more places for this slot."),
    ).toBeVisible();
  });

  test("moves an item by keyboard, flags it, and undoes", async ({ page }) => {
    await openTrip(page);
    await pickFirst(page);
    await showItinerary(page);

    const flag = sampleTrip.moveFlags["senso-ji@d1-dinner"];
    await page
      .getByRole("button", { name: `Options for ${firstSet[0]}` })
      .press("Enter");
    const move = page.getByLabel(`Move ${firstSet[0]} to…`);
    await move.focus();
    const steps = await move
      .locator("option")
      .evaluateAll(
        (options, label) =>
          options.findIndex((option) => option.textContent === label),
        "Day 1 · 19:30 Dinner",
      );
    for (let i = 0; i < steps; i += 1) await page.keyboard.press("ArrowDown");

    // Arrowing through the list must not move anything by itself.
    await expect(move).toBeFocused();
    await expect(itinerary(page).getByText(flag)).toHaveCount(0);

    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(itinerary(page).getByText(flag)).toBeVisible();

    await page.getByRole("button", { name: "Undo" }).click();
    await expect(itinerary(page).getByText(flag)).toHaveCount(0);
  });

  test("a pick animates without errors", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(message.text());
    });
    await openTrip(page);
    await pickFirst(page);
    // An aborted view transition rejects a moment after the pick lands.
    await page.waitForTimeout(700);
    expect(errors).toEqual([]);
  });

  test("the agent's italic is a real italic face", async ({ page }) => {
    await openTrip(page);
    const italic = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts].some(
        (face) =>
          /besley/i.test(face.family) &&
          face.style === "italic" &&
          face.status === "loaded",
      );
    });
    expect(italic).toBe(true);
  });

  test("booked items cannot be moved or removed", async ({ page }) => {
    await openTrip(page);
    const booked = itinerary(page)
      .locator("li")
      .filter({ has: page.locator('[data-qa="ticket-stub"]') })
      .first();
    await expect(booked).toHaveCount(1);
    // Hidden ones count too: a booked row can sit in a folded day.
    const hidden = { includeHidden: true };
    await expect(booked.getByRole("combobox", hidden)).toHaveCount(0);
    await expect(
      booked.getByRole("button", { ...hidden, name: /Options for|Remove/ }),
    ).toHaveCount(0);
  });

  for (const look of ["enlarged", "overlay"]) {
    test(`closer look (${look}) traps focus and closes on Escape and Close`, async ({
      page,
    }) => {
      await openTrip(page, `?look=${look}`);
      const opener = postcards(page)
        .first()
        .getByRole("button", { name: "Closer look" });
      await opener.focus();
      await page.keyboard.press("Enter");

      const dialog = page.getByRole("dialog");
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole("button", { name: "Close" })).toBeFocused();

      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
      await expect(opener).toBeFocused();

      await page.keyboard.press("Enter");
      await dialog.getByRole("button", { name: "Close" }).click();
      await expect(dialog).toBeHidden();
    });
  }

  test("profile budget switches currency", async ({ page }) => {
    await page.goto("/prototype/profile");
    const currency = page.getByLabel("Currency for your daily budget");
    test.skip(await currency.isDisabled(), "exchange rates unavailable");
    const budget = page.getByRole("heading", { name: /^About .+ a day$/ });
    // Retried because a choice made before the page hydrates is lost.
    await expect(async () => {
      await currency.selectOption("USD");
      await expect(budget).toHaveText(/^About \$\d+ a day$/, { timeout: 1000 });
    }).toPass();
  });

  test("keeps picks after a reload", async ({ page }) => {
    await openTrip(page);
    await pickFirst(page);
    await page.reload();
    await page
      .locator('[data-qa="prototype-workspace"][data-ready="true"]')
      .waitFor();
    await expect(itinerary(page)).toContainText(firstSet[0]);
  });

  test("picking works without view transitions", async ({ page }) => {
    await page.addInitScript(() => {
      delete (Document.prototype as { startViewTransition?: unknown })
        .startViewTransition;
    });
    await openTrip(page);
    expect(await page.evaluate(() => "startViewTransition" in document)).toBe(
      false,
    );
    await pickFirst(page);
  });

  test("picking works with reduced motion", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openTrip(page);
    await pickFirst(page);
  });

  test("Quick plan builds from step 1 alone", async ({ page }) => {
    await page.goto("/prototype/quick-plan");
    await page.locator('[data-qa="trip-brief"][data-ready="true"]').waitFor();
    await page.getByLabel("City 1", { exact: true }).fill("Tokyo");
    await page.getByLabel("Nights in city 1").fill("3");
    await page.getByLabel("Start date").fill("2027-05-10");
    await page.getByLabel("Travellers").fill("1");
    const next = page.getByRole("button", { name: "Next", exact: true });
    for (let step = 2; step <= 5; step += 1) {
      await next.click();
      await expect(page.locator('[data-qa="brief-progress"]')).toContainText(
        `Step ${step} of 5`,
      );
    }
    await page.getByRole("button", { name: "Build my trip" }).click();

    await expect(page).toHaveURL(/built=1/, { timeout: 15_000 });
    await expect(
      page.getByRole("heading", { name: "What I assumed" }),
    ).toBeVisible();
  });

  test("every page says it is a sample and leads to sign-in by keyboard", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 700 });
    for (const route of routes) {
      await page.goto(route);
      await expect(page.getByRole("note")).toContainText(
        "A sample trip. Nothing here is saved.",
      );
      const signIn = page.getByRole("link", {
        name: "Plan your own trip",
      });
      await expect(signIn).toHaveAttribute("href", "/login");
      expect((await signIn.boundingBox())!.height).toBeGreaterThanOrEqual(24);
      // The strip comes before the header, so it is the first Tab stop.
      await page.keyboard.press("Tab");
      await expect(signIn).toBeFocused();
    }
  });

  test("no page scrolls sideways and long names wrap", async ({ page }) => {
    for (const route of routes) {
      await page.goto(route);
      await noSidewaysScroll(page);
    }

    const longName = Object.values(sampleTrip.places).find(
      (place) => place.name.length >= 45,
    )!.name;
    await openTrip(page);
    await showItinerary(page);
    await itinerary(page)
      .locator("summary")
      .filter({ hasText: "Day 3" })
      .click();
    await page
      .getByRole("button", { name: "Choose Day 3 · 14:30 Afternoon" })
      .click();
    await page.getByRole("button", { name: "Show me others" }).click();
    await page.getByRole("button", { name: "Show new places" }).click();

    const card = postcards(page).filter({ hasText: longName });
    await expect(card).toHaveCount(1);
    expect(await card.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
    await noSidewaysScroll(page);
  });

  test("has no serious accessibility violations", async ({ page }) => {
    for (const route of routes) {
      await page.goto(route);
      await page.getByRole("navigation", { name: "Main" }).waitFor();
      const results = await new AxeBuilder({ page })
        .exclude("nextjs-portal")
        .analyze();
      const serious = results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${route}: ${v.id} (${v.nodes.length})`);
      expect(serious).toEqual([]);
    }
  });
});

// The pages anyone can open without signing in.
test.describe("public pages", () => {
  for (const route of ["/", "/login", "/questions"]) {
    test(`${route} fits a phone and has no serious accessibility violations`, async ({
      page,
    }) => {
      // Sections rise in one after another; axe must not read them half faded.
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const width of [390, 320]) {
        await page.setViewportSize({ width, height: 700 });
        await page.goto(route);
        await noSidewaysScroll(page);
      }
      await page.getByRole("heading", { level: 1 }).waitFor();
      const results = await new AxeBuilder({ page })
        .exclude("nextjs-portal")
        .analyze();
      const serious = results.violations
        .filter((v) => v.impact === "serious" || v.impact === "critical")
        .map((v) => `${route}: ${v.id} (${v.nodes.length})`);
      expect(serious).toEqual([]);
    });
  }

  test("the landing page's samples work by keyboard", async ({ page }) => {
    await page.goto("/");

    const chip = page
      .getByRole("group", { name: "How packed should the days be?" })
      .getByRole("button", { name: "Packed" });
    // Retried because a press made before the page hydrates is lost.
    await expect(async () => {
      await chip.press("Enter");
      await expect(chip).toHaveAttribute("aria-pressed", "true", {
        timeout: 1000,
      });
    }).toPass();

    const card = postcards(page).first();
    const flip = card.getByRole("button", { name: /Flip card/ });
    const front = card.locator("button > span > span").first();
    const back = card.getByText("You like slow mornings").first();
    // Reached by keyboard, a card has been turned to its reason. The far side
    // is hidden outright: not every browser hides a turned back.
    await expect(flip).toHaveAttribute("aria-pressed", "false");
    await flip.focus();
    await expect(flip).toHaveAttribute("aria-pressed", "true");
    await expect(front).toBeHidden();
    await expect(back).toBeVisible();
    await flip.press("Enter");
    await expect(flip).toHaveAttribute("aria-pressed", "false");
    await expect(front).toBeVisible();
    await expect(back).toBeHidden();
    // Turned again, its reason is read out.
    await flip.press("Enter");
    await expect(card.getByText("Why it suits you: You like")).toHaveAttribute(
      "aria-live",
      "polite",
    );

    const remove = page.getByRole("button", { name: "Remove Vegetarian" });
    await remove.press("Enter");
    await expect(remove).toHaveCount(0);
    // The pressed button is gone, so the focus moves on and the change is said.
    const putBack = page.getByRole("button", {
      name: "Put the sample entries back",
    });
    await expect(putBack).toBeFocused();
    await expect(page.getByText("Vegetarian removed.")).toHaveAttribute(
      "aria-live",
      "polite",
    );
    await putBack.press("Enter");
    await expect(
      page.getByRole("list", { name: "Sample profile entries" }),
    ).toBeFocused();
    await expect(remove).toBeVisible();
  });

  test("the landing page plays its story as you scroll", async ({ page }) => {
    await openStory(page);

    const balanced = page.getByRole("button", { name: "Balanced" });
    await expect(balanced).toHaveAttribute("aria-pressed", "false");
    await playOut(scene(page, /It asks first/));
    await expect(balanced).toHaveAttribute("aria-pressed", "true");

    // The third place is picked, and its photo lands in the morning it is for.
    const slot = page.locator('[data-qa="landing-slot"]');
    const places = scene(page, /Up to three places/);
    await playOut(places, 0.6);
    await expect(slot).toMatchAriaSnapshot("- text: /10:00 Choosing now$/");
    await playOut(places);
    await expectInside(page.locator("[data-fly-to]"), slot);
    await expect(slot).toMatchAriaSnapshot("- text: /10:00 Nezu Shrine, /");

    // The plane that left the ticket at the top comes down on the runway.
    await playOut(scene(page, /Start with the city/));
    await expectInside(
      page.locator('[data-part="plane"]'),
      page.locator('[data-part="runway"]'),
    );
    await noSidewaysScroll(page);
  });

  test("the landing page's story leaves the reader's own answer alone", async ({
    page,
  }) => {
    await openStory(page);
    const asks = scene(page, /It asks first/);
    const packed = asks.getByRole("button", { name: "Packed" });

    await packed.press("Enter");
    await playOut(asks);
    await expect(packed).toHaveAttribute("aria-pressed", "true");
    await expect(asks.getByRole("img", { name: /packed/i })).toBeVisible();
    // Every letter is drawn four times, on the halves of its flap.
    await expect
      .poll(() =>
        asks.locator('[data-part="pace-row"] b').evaluateAll((letters) =>
          letters
            .filter((_, i) => i % 4 === 0)
            .map((letter) => letter.textContent)
            .join("")
            .trim(),
        ),
      )
      .toBe("PACKED");
    await expect(
      asks.getByRole("button", { name: "Balanced" }),
    ).toHaveAttribute("aria-pressed", "false");
  });

  // A scene fades its parts in as it plays, so a control can hold the focus
  // before it can be seen. Focus has to play the scene to where it shows.
  test("a landing-page control reached by keyboard is in view", async ({
    page,
  }) => {
    await openStory(page);
    await page.getByRole("link", { name: "See a sample trip" }).first().focus();
    for (const name of [
      "Relaxed",
      "Balanced",
      "Packed",
      /^Senso-ji Temple/,
      /^Tokyo National Museum/,
      /^Nezu Shrine/,
      "Remove Vegetarian",
      "Remove Relaxed pace",
    ]) {
      await page.keyboard.press("Tab");
      const control = page.getByRole("button", { name, exact: true });
      await expect(control).toBeFocused();
      await expect
        .poll(() => control.evaluate(showsWhole), { message: String(name) })
        .toBe(true);
    }
  });

  // A browser gives the focus back to the control that had it when its window
  // is used again. The reader has not moved.
  test("coming back to the window leaves the landing page where it was", async ({
    page,
  }) => {
    await openStory(page);
    const [relaxed, balanced, remove] = [
      "Relaxed",
      "Balanced",
      "Remove Relaxed pace",
    ].map((name) => page.getByRole("button", { name, exact: true }));
    await relaxed.focus();
    await expect.poll(() => relaxed.evaluate(showsWhole)).toBe(true);
    await playOut(scene(page, /It remembers/));
    await expect.poll(() => remove.evaluate(showsWhole)).toBe(true);

    const before = await page.evaluate(() => scrollY);
    await relaxed.evaluate((el) => {
      dispatchEvent(new Event("blur"));
      el.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    });
    await nextFrames(page);
    expect(await page.evaluate(() => scrollY)).toBe(before);

    // Moving on by keyboard is a move.
    await page.keyboard.press("Tab");
    await expect(balanced).toBeFocused();
    await expect.poll(() => balanced.evaluate(showsWhole)).toBe(true);
  });

  // The scenes are as tall as the window makes them, so turning a phone or
  // zooming moves everything under the reader.
  test("the landing page keeps the reader's place when the window changes", async ({
    page,
  }) => {
    await openStory(page);
    const memory = scene(page, /It remembers/);
    const remove = page.getByRole("button", { name: "Remove Relaxed pace" });
    await playOut(memory, 0.8);
    await expect.poll(() => remove.evaluate(showsWhole)).toBe(true);
    const inTheMiddle = () =>
      memory.evaluate((el) => {
        const { top, bottom } = el.getBoundingClientRect();
        return top < innerHeight / 2 && bottom > innerHeight / 2;
      });
    for (const [width, height] of [
      [390, 844],
      [844, 390],
      [1280, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await nextFrames(page);
      expect(await inTheMiddle(), `${width} by ${height}`).toBe(true);
    }
    for (const reducedMotion of ["reduce", "no-preference"] as const) {
      await page.emulateMedia({ reducedMotion });
      await nextFrames(page);
      await expect.poll(inTheMiddle, reducedMotion).toBe(true);
    }
  });

  test("the landing page's cards answer to taps on a phone", async ({
    page,
  }) => {
    await openStoryByTouch(page);
    const places = scene(page, /Up to three places/);
    const card = (i: number) => postcards(page).nth(i).getByRole("button");

    await playOut(places, 0.6);
    for (const i of [0, 1, 2]) {
      await expect.poll(() => card(i).evaluate(showsWhole)).toBe(true);
      await expect(card(i)).toHaveAttribute("aria-pressed", "true");
      await card(i).click();
      await expect(card(i)).toHaveAttribute("aria-pressed", "false");
    }
  });

  test("a tap on the landing page's memories does not move the page", async ({
    page,
  }) => {
    await openStoryByTouch(page);
    const remove = page.getByRole("button", { name: "Remove Relaxed pace" });
    await playOut(scene(page, /It remembers/));
    await expect.poll(() => remove.evaluate(showsWhole)).toBe(true);
    await page.evaluate(() => scrollBy(0, 120));

    const before = await page.evaluate(() => scrollY);
    // Not `remove.click()`, which may scroll the page before it taps.
    const { x, y, width, height } = (await remove.boundingBox())!;
    await page.mouse.click(x + width / 2, y + height / 2);
    await expect(
      page.getByRole("button", { name: "Put the sample entries back" }),
    ).toBeFocused();
    await nextFrames(page);
    expect(await page.evaluate(() => scrollY)).toBe(before);
  });

  test("the sun crosses the landing page's sample day", async ({ page }) => {
    await openStory(page);
    const days = scene(page, /Days you can/);
    const sun = () =>
      page.locator('[data-qa="landing-sun"]').evaluate((el) => {
        const { left, right } = el.getBoundingClientRect();
        return (left + right) / 2 / innerWidth;
      });
    await playOut(days, 0.4);
    await expect.poll(sun).toBeLessThan(0.5);
    await playOut(days, 0.85);
    await expect.poll(sun).toBeGreaterThan(0.5);
  });

  // Movement that goes on by itself for more than five seconds needs a way to
  // stop it (WCAG 2.2.2), so clouds and lights rest when the reader does.
  test("the landing page comes to rest while nobody scrolls", async ({
    page,
  }) => {
    await openStory(page);
    const moving = () =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(({ playState }) => playState === "running").length,
      );
    expect(await moving()).toBeGreaterThan(0);
    await expect.poll(moving, { timeout: 8000 }).toBe(0);
    await page.evaluate(() => scrollBy(0, 200));
    await expect.poll(moving).toBeGreaterThan(0);
  });

  for (const [name, media] of [
    ["with reduced motion", { reducedMotion: "reduce" }],
    ["on paper", { media: "print" }],
  ] as const)
    test(`the landing page stands still, finished, ${name}`, async ({
      page,
    }) => {
      await openStory(page);
      // Firefox lets a fade that is under way run on when a page goes to paper.
      await page.waitForFunction(
        () =>
          !document.getAnimations().some((one) => one instanceof CSSTransition),
      );
      // Asked for while the story plays, it takes effect at once.
      await page.emulateMedia(media);
      await expect(page.locator("[data-running]")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: "Balanced" }),
      ).toHaveAttribute("aria-pressed", "true");
      // Nothing waits for the scroll or moves: a colour may still fade.
      const waiting = await page
        .locator("main")
        .evaluate((main) =>
          [...main.querySelectorAll("*")]
            .filter(
              (el) =>
                el.checkVisibility() &&
                (getComputedStyle(el).opacity !== "1" ||
                  el
                    .getAnimations()
                    .some((one) => !(one instanceof CSSTransition))),
            )
            .map((el) => el.outerHTML.slice(0, 80)),
        );
      expect(waiting).toEqual([]);
    });

  test("fonts that arrive late leave a landing page that stands still alone", async ({
    page,
  }) => {
    let arrive = () => {};
    const arrived = new Promise<void>((done) => (arrive = done));
    await page.route(/\.woff2/, async (route) => {
      await arrived;
      await route.continue();
    });
    await page.goto("/", { waitUntil: "commit" });
    await page.locator("[data-running]").waitFor();
    // The story has drawn itself and waits for the reader.
    await page.locator("[data-resting]").waitFor();
    // Too low for a scene to play in.
    await page.setViewportSize({ width: 1280, height: 560 });
    await expect(page.locator("[data-running]")).toHaveCount(0);
    arrive();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    await nextFrames(page);
    await expect(page.locator("[data-on]:not([data-lit])")).toHaveCount(0);
  });

  test("the landing page's sample day is all there when its script is not", async ({
    page,
  }) => {
    await page.route(/\/_next\/.*\.js/, (route) => route.abort());
    await page.goto("/");
    const day = page.getByRole("list", { name: "Sample day" });
    for (const stop of await day.getByRole("listitem").all()) {
      await stop.scrollIntoViewIfNeeded();
      expect(await stop.evaluate(showsWhole)).toBe(true);
    }
  });

  test("the landing page's answers look like buttons in forced colours", async ({
    page,
    browserName,
  }) => {
    test.skip(browserName === "webkit", "Safari has no forced colours");
    await page.emulateMedia({
      forcedColors: "active",
      reducedMotion: "reduce",
    });
    await page.goto("/");
    const [chosen, other] = await Promise.all(
      ["Balanced", "Relaxed"].map((name) =>
        page.getByRole("button", { name, exact: true }).evaluate((chip) => {
          const { backgroundColor, outlineStyle } = getComputedStyle(chip);
          return { backgroundColor, outlineStyle };
        }),
      ),
    );
    expect(other.outlineStyle).toBe("solid");
    expect(chosen.backgroundColor).not.toBe(other.backgroundColor);
  });

  // Scenes are drawn to fit the window, so the smallest ones they play in must
  // not shrink the type, cut a scene off, push it under the header, or leave it
  // half faded in.
  for (const [name, width, height] of [
    ["the smallest phone", 352, 600],
    ["the smallest wide window", 768, 600],
    ["a small laptop", 1366, 620],
  ] as const)
    test(`the landing page stays readable and whole on ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openStory(page);
      const small = await page.locator("main").evaluate((main) => {
        const words = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
        const found: string[] = [];
        while (words.nextNode()) {
          const { parentElement: el, textContent } = words.currentNode;
          if (!el || !textContent?.trim() || !el.checkVisibility()) continue;
          if (parseFloat(getComputedStyle(el).fontSize) < 12)
            found.push(textContent);
        }
        return found;
      });
      expect(small).toEqual([]);
      expect(await cutCards(page)).toEqual([]);

      for (const played of await page.locator('[data-scene="pinned"]').all()) {
        // Two of the places drop out of the picture at the very end.
        await playOut(played, 0.82);
        const cut = () =>
          played.evaluate((el) => {
            const under = Math.max(
              ...[...document.querySelectorAll("header a")].map(
                (link) => link.getBoundingClientRect().bottom,
              ),
            );
            return [
              ...el.querySelectorAll(
                "h2, h2 span, p, li, button, [role='img']",
              ),
            ]
              .filter((part) => {
                const { top, bottom } = part.getBoundingClientRect();
                return (
                  part.checkVisibility() &&
                  !part.closest(".sr-only") &&
                  (top < under ||
                    bottom > innerHeight ||
                    getComputedStyle(part).opacity !== "1")
                );
              })
              .map((part) => part.textContent);
          });
        await expect.poll(cut).toEqual([]);
      }
    });

  // A reader may widen the spacing of all text (WCAG 1.4.12), and a translated
  // page has longer lines: what no longer fits a scene has to scroll by.
  for (const [name, width, height] of [
    ["a small laptop", 1366, 620],
    ["a phone", 390, 664],
  ] as const)
    test(`the landing page cuts nothing off with wider text spacing on ${name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await openStory(page);
      await page.addStyleTag({
        content: `* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
          p { margin-bottom: 2em !important; }`,
      });
      const sample = page
        .getByRole("main")
        .getByRole("link", { name: "See a sample trip" })
        .first();
      await sample.focus();
      // The page scrolls to it on the next frame.
      await nextFrames(page);
      await expect.poll(() => sample.evaluate(showsWhole)).toBe(true);
      expect(await cutCards(page)).toEqual([]);
      for (const played of await page.locator('[data-scene="pinned"]').all()) {
        await playOut(played, 0.82);
        await expect
          .poll(() =>
            played.evaluate((el) =>
              [...el.querySelectorAll("p, li, button")]
                .filter(
                  (part) =>
                    part.checkVisibility() &&
                    part.getBoundingClientRect().bottom > innerHeight,
                )
                .map((part) => part.textContent),
            ),
          )
          .toEqual([]);
      }
    });

  test("sign-in is reached by keyboard", async ({ page }) => {
    await page.goto("/login");
    // The wordmark is the first stop, the Google button the next.
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(
      page.getByRole("button", { name: "Sign in with Google" }),
    ).toBeFocused();
  });
});
