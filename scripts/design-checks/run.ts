import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import {
  chromium,
  firefox,
  webkit,
  type Browser,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

import { isMeal } from "@/features/itinerary/contracts";
import type { City } from "@/features/places/contracts";
import type { PlanSnapshot } from "@/use-cases/plan-snapshot";

import { signedIn, type Call } from "../site";
import { isMovement, onlyColourDiffers, type Look } from "./rules";

// Walks every real screen in each browser and checks the design
// requirements a machine can check (TB-DSN-01 to TB-DSN-07): keyboard,
// phone width, contrast, colour alone, motion, and text for screen readers.
//
//   npm run quality:design -- http://localhost:3100
//
// It needs a local server started with FAIR_USE_LIMITS=off, PLACE_PROVIDER_MODE=mock, AI_MODE=off
// and the development sign-in. It signs in as the development user, resets
// that user's profile, and deletes the trips it makes (seven per browser).

const base = process.argv[2] ?? "http://localhost:3100";
const out = process.argv[3] ?? "docs/quality/design-checks.md";
const DESKTOP = { width: 1280, height: 900 };
const PHONE = { width: 390, height: 844 };
const NARROW = { width: 320, height: 700 };
const BROWSERS = { Chromium: chromium, Firefox: firefox, WebKit: webkit };
const AXE_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

// tsx names the functions it compiles; a page does not know that helper.
// The counters record each flight of a picked card to its slot (M1) and
// each postmark pressed onto a row (M2).
const INIT = `
  window.__name = (fn) => fn;
  window.__fly = 0;
  window.__landing = null;
  window.__stamps = 0;
  // Next's development badge is not the product, and in Firefox Tab cannot leave it.
  new MutationObserver(() => {
    document.querySelectorAll("nextjs-portal").forEach((node) => node.remove());
  }).observe(document, { childList: true, subtree: true });
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...args) {
    if (this.dataset && this.dataset.qa === "pick-flyer") {
      window.__fly += 1;
      const { top, bottom } = this.getBoundingClientRect();
      window.__landing = { top, bottom };
    }
    return animate.apply(this, args);
  };
  new MutationObserver((changes) => {
    for (const change of changes) {
      for (const node of change.addedNodes) {
        if (
          node.nodeType === 1 &&
          (node.matches('[data-qa="picked-stamp"]') ||
            node.querySelector('[data-qa="picked-stamp"]'))
        ) {
          window.__stamps += 1;
        }
      }
    }
  }).observe(document, { childList: true, subtree: true });
`;

type Row = {
  screen: string;
  check: string;
  requirement: string;
  ok: boolean;
  detail: string;
};
type Data = {
  guided: string;
  quick: string;
  built: string;
  kyoto: string;
  drawer: string;
  /** A guided trip waiting on "when", and one of two cities on "nights". */
  askingWhen: string;
  askingNights: string;
  /** Started and left empty: Home folds it into its drafts line. */
  draft: string;
};
type Screen = {
  name: string;
  path: string;
  cards?: boolean;
  /** What the screen must show, by what it is and a selector for it. */
  shows?: [string, string][];
};

const row = (
  screen: string,
  check: string,
  requirement: string,
  problems: string[],
  fine: string,
): Row => ({
  screen,
  check,
  requirement,
  ok: problems.length === 0,
  detail:
    problems.length === 0
      ? fine
      : [...new Set(problems)].slice(0, 6).join("; ") +
        (new Set(problems).size > 6
          ? `; and ${new Set(problems).size - 6} more`
          : ""),
});

async function open(page: Page, path: string) {
  await page.goto(`${base}${path}`, { waitUntil: "load" });
  await page
    .waitForLoadState("networkidle", { timeout: 20_000 })
    .catch(() => undefined);
}

/**
 * Opens every folded day of the itinerary, as a traveller does by clicking
 * its line (3A): only the current day is open when the trip page loads.
 */
async function unfoldDays(page: Page) {
  const folded = page.locator(
    '[data-qa="live-itinerary"] section[aria-label^="Day "] > details:not([open]) > summary',
  );
  for (let left = await folded.count(); left > 0; left -= 1) {
    await folded.first().click();
  }
}

/** Opens a place's row options, where its Details, Swap, Move, Length and Remove wait. */
async function openRowTools(page: Page, name: string) {
  const tools = page.getByRole("button", { name: `Options for ${name}` });
  if ((await tools.first().getAttribute("aria-expanded")) !== "true") {
    await tools.first().click();
  }
}

/** Opens the trip at a slot that has cards to show: the first, or the last. */
async function showCards(page: Page, call: Call, tripId: string, last = false) {
  const plan: PlanSnapshot = (await call("get", `/trips/${tripId}/plan`)).json
    .plan;
  // A meal slot, breakfast too, shows no cards until the food question is
  // answered (the plan says `holding: "food"`), so only other slots are tried.
  const slots = plan.view.days.flatMap((day) =>
    day.entries.flatMap((entry) =>
      entry.type === "open" && !isMeal(entry.kind) ? [entry.slotId] : [],
    ),
  );
  if (last) slots.reverse();
  for (const slotId of slots) {
    await open(page, `/trips/${tripId}?slot=${slotId}`);
    const shown = await page
      .getByRole("button", { name: /Flip card/ })
      .first()
      .waitFor({ timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    if (shown) return true;
  }
  return false;
}

// ---- What a page is asked. Each of these runs inside the browser. ----

const CONTROLS =
  "a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=slider], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=menuitem]";

/** Every control a person can see, numbered, and anything clickable that is not a control. */
const scanControls = (selector: string) => {
  const visible = (el: Element) => {
    const box = el.getBoundingClientRect();
    return (
      box.width > 0 &&
      box.height > 0 &&
      // False inside a closed <details>, whose content keeps its size.
      (el.checkVisibility?.({ visibilityProperty: true }) ?? true) &&
      !el.closest("[aria-hidden='true'], [inert]")
    );
  };
  const say = (el: Element) =>
    `${el.tagName.toLowerCase()} “${(el.getAttribute("aria-label") || el.textContent?.trim() || (el as HTMLInputElement).labels?.[0]?.textContent?.trim() || el.getAttribute("placeholder") || el.getAttribute("type") || "").trim().replace(/\s+/g, " ").slice(0, 40)}”`;
  const controls = [...document.querySelectorAll<HTMLElement>(selector)].filter(
    (el) => visible(el) && !el.matches(":disabled"),
  );
  controls.forEach((el, index) => (el.dataset.kb = String(index)));
  const clickOnly = [...document.querySelectorAll<HTMLElement>("body *")]
    .filter(
      (el) =>
        getComputedStyle(el).cursor === "pointer" &&
        visible(el) &&
        !el.closest(selector) &&
        !el.closest("label") &&
        (!el.parentElement ||
          getComputedStyle(el.parentElement).cursor !== "pointer"),
    )
    .map(say);
  return {
    controls: controls.map((el, index) => ({
      kb: String(index),
      say: say(el),
      group:
        el instanceof HTMLInputElement && el.type === "radio"
          ? `radio:${el.name}`
          : null,
      off: el.tabIndex < 0,
      box: el.getBoundingClientRect().toJSON() as {
        width: number;
        height: number;
      },
      inline: getComputedStyle(el).display === "inline",
      native:
        el instanceof HTMLInputElement &&
        (el.type === "checkbox" || el.type === "radio"),
    })),
    clickOnly,
  };
};

/**
 * Where keyboard focus is, and whether a person can see it there: the
 * browser's own ring, or an outline, a solid shadow ring or a border that
 * reaches 3:1 against what lies behind it (WCAG 1.4.11). A faint glow does
 * not count. Runs in the page, so its helpers are inside it.
 */
const focusNow = () => {
  const el = document.activeElement as HTMLElement | null;
  if (!el || el === document.body) return null;
  const style = getComputedStyle(el);
  // Any computed colour (rgb, oklab, color-mix…) as [r, g, b, a], read back
  // from a one-pixel canvas; anything unreadable is transparent.
  const pen = Object.assign(document.createElement("canvas"), {
    width: 1,
    height: 1,
  }).getContext("2d", { willReadFrequently: true })!;
  const rgba = (color: string): number[] => {
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = "rgba(0, 0, 0, 0)";
    pen.fillStyle = color;
    pen.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = (top: number[], below: number[]) => [
    ...[0, 1, 2].map((i) => top[i] * top[3] + below[i] * (1 - top[3])),
    1,
  ];
  // The colour behind an element: its ancestors' backgrounds, laid on white.
  const behind = (from: Element | null) => {
    const layers: number[][] = [];
    for (let at = from; at; at = at.parentElement) {
      const layer = rgba(getComputedStyle(at).backgroundColor);
      if (layer[3] > 0) layers.push(layer);
      if (layer[3] >= 1) break;
    }
    return layers.reduceRight(
      (below, layer) => over(layer, below),
      [255, 255, 255, 1],
    );
  };
  const luminance = (color: number[]) => {
    const [r, g, b] = color
      .slice(0, 3)
      .map((v) =>
        v / 255 <= 0.04045
          ? v / 255 / 12.92
          : ((v / 255 + 0.055) / 1.055) ** 2.4,
      );
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const outside = behind(el.parentElement);
  const inside = over(rgba(style.backgroundColor), outside);
  const shows = (color: string, against: number[]) => {
    const seen = rgba(color);
    if (seen[3] === 0) return false;
    const [light, dark] = [
      luminance(over(seen, against)),
      luminance(against),
    ].sort((a, b) => b - a);
    return (light + 0.05) / (dark + 0.05) >= 3;
  };
  // Each shadow of the list, split at the commas outside a colour's brackets.
  const shadows: string[] = [];
  if (style.boxShadow !== "none") {
    let depth = 0;
    let start = 0;
    for (let i = 0; i < style.boxShadow.length; i += 1) {
      const ch = style.boxShadow[i];
      if (ch === "(") depth += 1;
      else if (ch === ")") depth -= 1;
      else if (ch === "," && depth === 0) {
        shadows.push(style.boxShadow.slice(start, i));
        start = i + 1;
      }
    }
    shadows.push(style.boxShadow.slice(start));
  }
  const solidShadow = shadows.some((one) => {
    const color =
      one.match(/[a-z-]+\([^)]*\)|#[0-9a-f]{3,8}\b/i)?.[0] ?? "transparent";
    const lengths = (one.replace(color, "").match(/-?[\d.]+px/g) ?? []).map(
      parseFloat,
    );
    // A ring is drawn by the spread, the fourth length; a blur alone is a glow.
    return (
      (lengths[3] ?? 0) >= 1 &&
      shows(color, /\binset\b/.test(one) ? inside : outside)
    );
  });
  const border = ["top", "right", "bottom", "left"].some(
    (side) =>
      parseFloat(style.getPropertyValue(`border-${side}-width`)) >= 1 &&
      style.getPropertyValue(`border-${side}-style`) !== "none" &&
      shows(style.getPropertyValue(`border-${side}-color`), outside),
  );
  return {
    kb: el.dataset.kb ?? null,
    ring:
      style.outlineStyle === "auto" ||
      (style.outlineStyle !== "none" &&
        parseFloat(style.outlineWidth) > 0 &&
        shows(style.outlineColor, outside)) ||
      solidShadow ||
      border ||
      // The last Tab stop of a date or time field is the browser's own
      // picker button, which draws its own ring inside the field.
      (el instanceof HTMLInputElement &&
        ["date", "time"].includes(el.type) &&
        !el.matches(":focus-visible")),
    say: `${el.tagName.toLowerCase()} “${(el.getAttribute("aria-label") || el.textContent?.trim() || (el as HTMLInputElement).labels?.[0]?.textContent?.trim() || el.getAttribute("placeholder") || el.getAttribute("type") || "").trim().replace(/\s+/g, " ").slice(0, 40)}”`,
  };
};

/** Pictures, stamps, ticket stubs and cards without text for a screen reader. */
const scanText = () => {
  const problems: string[] = [];
  const hidden = (el: Element) => !!el.closest("[aria-hidden='true']");
  for (const image of document.querySelectorAll("img")) {
    if (!image.hasAttribute("alt")) problems.push("an image has no alt text");
  }
  for (const picture of document.querySelectorAll("[role=img]")) {
    if (
      !(picture.getAttribute("aria-label") ?? "").trim() &&
      !hidden(picture)
    ) {
      problems.push("a picture has no spoken name");
    }
  }
  for (const icon of document.querySelectorAll("svg")) {
    const named =
      icon.getAttribute("aria-label") ||
      icon.querySelector("title") ||
      icon.closest("[aria-label]") ||
      (icon.closest("button, a")?.textContent ?? "").trim();
    if (!hidden(icon) && !named) {
      problems.push("an icon is neither named nor hidden from screen readers");
    }
  }
  const stubs = [...document.querySelectorAll("[data-qa='ticket-stub']")];
  for (const stub of stubs) {
    if (!(stub.textContent ?? "").trim() || hidden(stub)) {
      problems.push("a ticket stub has no text for a screen reader");
    }
  }
  const cards = [...document.querySelectorAll("[data-qa='postcard']")];
  for (const card of cards) {
    const flip = card.querySelector("button[aria-pressed]");
    if (!(flip?.getAttribute("aria-label") ?? "").trim()) {
      problems.push("a card's flip button has no name");
    }
    if (!card.querySelector("[aria-live]")) {
      problems.push("a card's back is not announced when it flips");
    }
  }
  const stamps = [
    ...document.querySelectorAll("[role=img][aria-label]"),
  ].filter((el) => /day \d+/i.test(el.getAttribute("aria-label") ?? ""));
  return {
    problems,
    cards: cards.length,
    stubs: stubs.length,
    stamps: stamps.length,
  };
};

/** The page colour and the type of the signed-in screens. */
const scanLook = () => {
  const probe = document.createElement("span");
  probe.style.backgroundColor = "var(--color-page)";
  document.body.append(probe);
  const paper = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const grounds = [
    ...document.querySelectorAll(".keepsake-paper"),
    document.body,
  ].map((el) => getComputedStyle(el).backgroundColor);
  const heading = document.querySelector("h1, h2");
  return {
    paper,
    ground: grounds.find((colour) => colour !== "rgba(0, 0, 0, 0)") ?? "none",
    heading: heading ? getComputedStyle(heading).fontFamily : "",
  };
};

/** A chosen control and one that is not chosen, from each group that has both. */
const scanChoices = () => {
  // "#rrggbb" of a computed colour; nothing for one that cannot be seen.
  const hex = (colour: string) => {
    const [red, green, blue, alpha = 1] = (colour.match(/[\d.]+/g) ?? []).map(
      Number,
    );
    return !colour.startsWith("rgb") || alpha === 0
      ? ""
      : `#${[red, green, blue].map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;
  };
  // The colour behind an element: its own, or the nearest one behind it.
  const ground = (el: Element | null): string =>
    !el
      ? ""
      : hex(getComputedStyle(el).backgroundColor) || ground(el.parentElement);
  const look = (el: Element) => {
    const style = getComputedStyle(el);
    const drawn = (pseudo: string) => {
      const content = getComputedStyle(el, pseudo).content;
      return content !== "none" && content !== "normal" ? 1 : 0;
    };
    return {
      weight: style.fontWeight,
      decoration: style.textDecorationLine,
      border: [
        [style.borderTopWidth, style.borderTopStyle, style.borderTopColor],
        [
          style.borderBottomWidth,
          style.borderBottomStyle,
          style.borderBottomColor,
        ],
      ]
        .map(([width, line, colour]) =>
          line === "none" || hex(colour) === "" ? "none" : `${width} ${line}`,
        )
        .join(" / "),
      ground: ground(el),
      ink: hex(style.color),
      outline: `${style.outlineStyle} ${style.outlineWidth}`,
      shadow: style.boxShadow.replace(/rgba?\([^)]*\)|#[0-9a-f]+/gi, "c"),
      marks:
        el.querySelectorAll("svg, img").length +
        drawn("::before") +
        drawn("::after"),
    };
  };
  const pairs: { name: string; chosen: Look; other: Look }[] = [];
  for (const attribute of [
    "aria-pressed",
    "aria-checked",
    "aria-selected",
    "aria-current",
  ]) {
    const groups = new Map<Element, Element[]>();
    for (const el of document.querySelectorAll(`[${attribute}]`)) {
      const group =
        el.closest("nav, [role=group], [role=radiogroup], fieldset, ul") ??
        el.parentElement;
      if (group) groups.set(group, [...(groups.get(group) ?? []), el]);
    }
    for (const members of groups.values()) {
      const on = (el: Element) =>
        !["false", null].includes(el.getAttribute(attribute));
      const chosen = members.find(on);
      const other =
        members.find((el) => !on(el)) ??
        (chosen?.tagName === "A"
          ? [...(chosen.closest("nav")?.querySelectorAll("a") ?? [])].find(
              (el) => el !== chosen,
            )
          : undefined);
      if (chosen && other) {
        pairs.push({
          name: `${(chosen.getAttribute("aria-label") ?? chosen.textContent ?? "").trim().slice(0, 30)} (${attribute})`,
          chosen: look(chosen),
          other: look(other),
        });
      }
    }
  }
  return pairs;
};

/** Sideways scrolling, and what causes it. */
const scanWidth = () => {
  const width = document.documentElement.clientWidth;
  const scroll = document.documentElement.scrollWidth;
  const wide =
    scroll <= width + 1
      ? []
      : [...document.querySelectorAll<HTMLElement>("body *")]
          .filter((el) => el.getBoundingClientRect().right > width + 1)
          .slice(0, 3)
          .map(
            (el) =>
              `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} reaches ${Math.round(el.getBoundingClientRect().right)} px`,
          );
  return { width, scroll, wide };
};

/** Animations and transitions running at this moment. */
const running = () =>
  document
    .getAnimations()
    .filter((animation) => animation.playState === "running")
    .map((animation) => {
      const effect = animation.effect as KeyframeEffect | null;
      const target = effect?.target;
      return {
        properties:
          "transitionProperty" in animation
            ? [String(animation.transitionProperty)]
            : (effect?.getKeyframes().flatMap((frame) => Object.keys(frame)) ??
              []),
        target: target
          ? `${target.tagName.toLowerCase()}${target.getAttribute("data-qa") ? `[${target.getAttribute("data-qa")}]` : ""}${effect?.pseudoElement ?? ""}`
          : "the page",
      };
    });

// ---- The checks of one screen ----

async function axeRows(page: Page, screen: string, at: string): Promise<Row[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(AXE_TAGS)
    .analyze();
  const say = (list: typeof violations) =>
    list.map(
      (item) =>
        `${item.id} on ${item.nodes.length}: ${String(item.nodes[0]?.target[0]).slice(0, 70)}`,
    );
  const contrast = violations.filter((item) => item.id === "color-contrast");
  const rest = violations.filter((item) => item.id !== "color-contrast");
  return [
    row(
      screen,
      `Text contrast is AA (axe, ${at})`,
      "TB-DSN-06",
      say(contrast),
      "no contrast violation",
    ),
    row(
      screen,
      `Names, roles and structure (axe, ${at})`,
      "TB-DSN-07",
      say(rest),
      "no violation",
    ),
  ];
}

async function keyboardRow(page: Page, screen: string): Promise<Row> {
  const { controls, clickOnly } = await page.evaluate(scanControls, CONTROLS);
  const reached = new Set<string>();
  const noRing: string[] = [];
  await page.evaluate(() =>
    (document.activeElement as HTMLElement | null)?.blur(),
  );
  const presses = Math.min(controls.length + 20, 260);
  // Headless Firefox does not wrap Tab from the last control round to the
  // first, so what a sweep begun mid-page has not reached is walked back to
  // with Shift+Tab.
  for (let press = 0; press < presses * 2; press += 1) {
    if (
      press === presses &&
      controls.every(
        (item) =>
          reached.has(item.kb) ||
          controls.some(
            (other) =>
              other.group === item.group && item.group && reached.has(other.kb),
          ),
      )
    )
      break;
    await page.keyboard.press(press < presses ? "Tab" : "Shift+Tab");
    const at = await page.evaluate(focusNow);
    if (!at || at.say.startsWith("nextjs-portal")) continue;
    if (at.kb) reached.add(at.kb);
    if (at.ring) continue;
    // A ring that fades in is not there in the first instant: look again.
    let ring = false;
    for (let look = 0; look < 5 && !ring; look += 1) {
      await page.waitForTimeout(200);
      ring = (await page.evaluate(focusNow))?.ring ?? false;
    }
    if (!ring) noRing.push(`no visible focus on ${at.say}`);
  }
  const groups = new Set(
    controls.filter((item) => reached.has(item.kb)).map((item) => item.group),
  );
  const missed = controls
    .filter(
      (item) =>
        !reached.has(item.kb) && !(item.group && groups.has(item.group)),
    )
    .map((item) => `Tab does not reach ${item.say}`);
  return row(
    screen,
    "Tab reaches every control, focus shows, nothing is click-only",
    "TB-DSN-05",
    [
      ...missed,
      ...noRing,
      ...clickOnly.map((item) => `${item} is clickable but not a control`),
    ],
    `${controls.length} controls, each reached by Tab with focus showing`,
  );
}

async function screenRows(
  page: Page,
  screen: Screen,
  call: Call,
  data: Data,
): Promise<Row[]> {
  if (screen.cards) await showCards(page, call, data.guided);
  else await open(page, screen.path);
  const rows = await axeRows(page, screen.name, "desktop");
  if (screen.shows) {
    const missing: string[] = [];
    for (const [what, selector] of screen.shows) {
      if ((await page.locator(selector).count()) === 0) missing.push(what);
    }
    rows.push(
      row(
        screen.name,
        "The question waits with its answer slip",
        "TB-AGT-01",
        missing.map((what) => `no ${what}`),
        screen.shows.map(([what]) => what).join(" and "),
      ),
    );
  }

  const text = await page.evaluate(scanText);
  rows.push(
    row(
      screen.name,
      "Pictures, stamps, ticket stubs and cards have text for screen readers",
      "TB-DSN-07",
      [
        ...text.problems,
        ...(screen.cards && text.cards === 0
          ? ["no card on the page to check"]
          : []),
        ...(screen.cards && text.stubs === 0
          ? ["no ticket stub on the page to check"]
          : []),
        ...(screen.cards && text.stamps === 0
          ? ["no day stamp on the page to check"]
          : []),
      ],
      screen.cards
        ? `${text.cards} cards, ${text.stubs} ticket stubs and ${text.stamps} day stamps, each with text`
        : "every picture and icon is named or hidden",
    ),
  );

  const look = await page.evaluate(scanLook);
  rows.push(
    row(
      screen.name,
      "The page colour and serif headings",
      "TB-DSN-01",
      [
        ...(look.ground === look.paper
          ? []
          : [
              `the background is ${look.ground}, not the page colour ${look.paper}`,
            ]),
        ...(/besley/i.test(look.heading)
          ? []
          : [`the heading is set in ${look.heading || "no heading found"}`]),
      ],
      "the page has its colour and its heading is in the serif",
    ),
  );

  const choices = await page.evaluate(scanChoices);
  rows.push(
    row(
      screen.name,
      "A chosen control differs by more than colour",
      "TB-DSN-06",
      choices
        .filter((pair) => onlyColourDiffers(pair.chosen, pair.other))
        .map(
          (pair) => `“${pair.name}” differs from the others by colour alone`,
        ),
      choices.length === 0
        ? "no chosen control on this screen"
        : `${choices.length} groups, each marked by more than colour`,
    ),
  );

  rows.push(await keyboardRow(page, screen.name));
  return rows;
}

async function phoneRows(
  page: Page,
  screen: Screen,
  call: Call,
  data: Data,
): Promise<Row[]> {
  if (screen.cards) await showCards(page, call, data.guided);
  else await open(page, screen.path);
  const rows = await axeRows(page, screen.name, "phone");
  const problems: string[] = [];
  for (const size of [PHONE, NARROW]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    const found = await page.evaluate(scanWidth);
    if (found.scroll > found.width + 1) {
      problems.push(
        `at ${size.width} px the page is ${found.scroll} px wide: ${found.wide.join(", ")}`,
      );
    }
  }
  rows.push(
    row(
      screen.name,
      "No sideways scrolling at 390 and 320 px",
      "TB-DSN-04",
      problems,
      "the page fits both widths",
    ),
  );

  await page.setViewportSize(PHONE);
  const { controls } = await page.evaluate(scanControls, CONTROLS);
  rows.push(
    row(
      screen.name,
      "Touch targets are at least 24 by 24 px",
      "TB-DSN-04",
      smallTargets(controls),
      `${controls.length} controls, none too small`,
    ),
  );
  if (screen.cards) rows.push(await phoneItineraryRow(page, screen.name));
  return rows;
}

/** On a phone the itinerary, with the pace of the days, is folded behind its bar. */
async function phoneItineraryRow(page: Page, screen: string): Promise<Row> {
  await page.locator("[data-qa='itinerary-toggle']").click();
  const problems: string[] = [];
  const pace = page.getByRole("button", { name: "Relaxed", exact: true });
  if (!(await pace.isVisible())) {
    problems.push("the opened itinerary shows no pace of the days");
  }
  for (const size of [NARROW, PHONE]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    const found = await page.evaluate(scanWidth);
    if (found.scroll > found.width + 1) {
      problems.push(
        `at ${size.width} px the page is ${found.scroll} px wide: ${found.wide.join(", ")}`,
      );
    }
    const { controls } = await page.evaluate(scanControls, CONTROLS);
    problems.push(...smallTargets(controls));
  }
  return row(
    screen,
    "The itinerary, opened from its bar, holds the pace and fits 390 and 320 px",
    "TB-DSN-04",
    problems,
    "no sideways scrolling and no control under 24 by 24 px",
  );
}

/** Controls under 24 by 24 px; a link in a line of text and a native box are let be. */
const smallTargets = (
  controls: ReturnType<typeof scanControls>["controls"],
): string[] =>
  controls
    .filter(
      (item) =>
        !item.inline &&
        !item.native &&
        item.box.width > 2 &&
        (item.box.width < 24 || item.box.height < 24),
    )
    .map(
      (item) =>
        `${item.say} is ${Math.round(item.box.width)} by ${Math.round(item.box.height)}`,
    );

/**
 * Actions folded behind a button or a line: Enter opens it, Tab reaches what
 * is inside, and the page still fits a phone with it open.
 */
async function foldedRows(
  page: Page,
  screen: string,
  path: string,
  what: string,
  opener: Locator,
  inside: ["button" | "link", RegExp][],
  escapes = false,
): Promise<Row[]> {
  const opens = `${what} opens with Enter, and Tab reaches what is inside`;
  const fits = `${what}, opened, fits 390 and 320 px`;
  await open(page, path);
  if ((await opener.count()) === 0) {
    return [
      row(screen, opens, "TB-DSN-05", [`${what} is not on the page`], ""),
    ];
  }
  await opener.first().focus();
  await page.keyboard.press("Enter");
  const problems: string[] = [];
  // The button's or the summary's parent holds what it opens.
  const box = opener.first().locator("..");
  for (const [role, name] of inside) {
    if (!(await box.getByRole(role, { name }).first().isVisible())) {
      problems.push(`Enter did not show the ${role} ${name.source}`);
    }
  }
  const walked = await keyboardRow(page, screen);
  if (!walked.ok) problems.push(walked.detail);
  // A menu closes when focus leaves it, as the Tab sweep just did; a details stays open.
  if ((await opener.first().getAttribute("aria-expanded")) === "false") {
    await opener.first().focus();
    await page.keyboard.press("Enter");
  }

  const phone: string[] = [];
  for (const size of [PHONE, NARROW]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    const found = await page.evaluate(scanWidth);
    if (found.scroll > found.width + 1) {
      phone.push(
        `at ${size.width} px the page is ${found.scroll} px wide: ${found.wide.join(", ")}`,
      );
    }
    const { controls } = await page.evaluate(scanControls, CONTROLS);
    phone.push(...smallTargets(controls));
  }
  await page.setViewportSize(DESKTOP);

  if (escapes) {
    await box.getByRole(inside[0][0], { name: inside[0][1] }).first().focus();
    await page.keyboard.press("Escape");
    if (
      !(await opener.first().evaluate((el) => el === document.activeElement)) ||
      (await opener.first().getAttribute("aria-expanded")) !== "false"
    ) {
      problems.push("Escape did not close it onto its button");
    }
  }
  return [
    row(screen, opens, "TB-DSN-05", problems, walked.detail),
    row(
      screen,
      fits,
      "TB-DSN-04",
      phone,
      "no sideways scrolling and no control under 24 by 24 px",
    ),
  ];
}

/** The trip's "More actions" menu, and Home's rows and drafts. */
async function foldedActions(page: Page, data: Data): Promise<Row[]> {
  const summary = (text: RegExp) =>
    page.locator("main summary").filter({ hasText: text });
  return [
    ...(await foldedRows(
      page,
      "Trip",
      `/trips/${data.guided}`,
      "The More actions menu",
      page.getByRole("button", { name: /^More actions for / }),
      [
        ["link", /^Open the trip brief$/],
        ["button", /^(Mark the plan as finished|Reopen the plan)$/],
        ["button", /^Rename /],
        ["button", /^Archive /],
        ["button", /^Delete /],
      ],
      true,
    )),
    ...(await foldedRows(
      page,
      "Home",
      "/home",
      "A trip row's More line",
      summary(/^More for /),
      [
        ["button", /^Rename /],
        ["button", /^Archive /],
        ["button", /^Delete /],
      ],
    )),
    ...(await foldedRows(
      page,
      "Home",
      "/home",
      "The drafts line",
      summary(/drafts? not started$/),
      [
        ["link", /^Draft \d+$/],
        ["button", /^Rename Draft \d+$/],
        ["button", /^Archive Draft \d+$/],
        ["button", /^Delete Draft \d+$/],
      ],
    )),
  ];
}

/**
 * Signing out asks first, in a dialog of the site's own. Sign out inside it is
 * never pressed, so the walk stays signed in.
 */
async function signOutDialog(page: Page): Promise<Row> {
  await open(page, "/home");
  const opener = page
    .locator("header")
    .getByRole("button", { name: "Sign out" });
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", {
    name: "Sign out of TravleBuddy?",
  });
  const problems: string[] = [];
  if (!(await dialog.isVisible())) {
    problems.push("Enter on Sign out opened no dialog");
  } else {
    const reached = new Set<string>();
    // Forwards, then back: headless Firefox does not wrap Tab inside a dialog.
    for (let press = 0; press < 8; press += 1) {
      await page.keyboard.press(press < 4 ? "Tab" : "Shift+Tab");
      const name = await page.evaluate(() =>
        document.activeElement?.closest("dialog[open]")
          ? (document.activeElement.textContent?.trim() ?? "")
          : "",
      );
      if (!name) continue;
      reached.add(name);
      let ring = false;
      for (let look = 0; look < 5 && !ring; look += 1) {
        await page.waitForTimeout(200);
        ring = (await page.evaluate(focusNow))?.ring ?? false;
      }
      if (!ring) problems.push(`no visible focus on “${name}”`);
    }
    for (const name of ["Sign out", "Stay"]) {
      if (!reached.has(name)) problems.push(`Tab did not reach “${name}”`);
    }
    for (const size of [PHONE, NARROW]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(250);
      const found = await page.evaluate(scanWidth);
      if (found.scroll > found.width + 1) {
        problems.push(
          `at ${size.width} px the page is ${found.scroll} px wide: ${found.wide.join(", ")}`,
        );
      }
      const { controls } = await page.evaluate(
        scanControls,
        "dialog[open] button",
      );
      problems.push(...smallTargets(controls));
    }
    await page.setViewportSize(DESKTOP);
    await page.keyboard.press("Escape");
    if (
      (await dialog.isVisible()) ||
      !(await opener.evaluate((el) => el === document.activeElement))
    ) {
      problems.push("Escape did not close the dialog onto Sign out");
    }
  }
  return row(
    "Sign out",
    "The sign-out question is walked with the keyboard, fits a phone and Escape keeps you signed in",
    "TB-DSN-05",
    problems,
    "Enter opens it, Tab reaches Sign out and Stay, and Escape returns to the header",
  );
}

/** The trip page with cards: what moves, with motion on or asked off. */
async function motionRows(
  context: BrowserContext,
  screens: Screen[],
  reduce: boolean,
  call: Call,
  data: Data,
): Promise<Row[]> {
  const page = await context.newPage();
  const seen: string[] = [];
  const sample = async (step: string) => {
    for (const wait of [30, 120]) {
      await page.waitForTimeout(wait);
      for (const item of await page.evaluate(running)) {
        if (isMovement(item.properties)) {
          seen.push(
            `${step}: ${item.target} (${item.properties.filter((name) => isMovement([name])).join(", ")})`,
          );
        }
      }
    }
  };
  if (reduce) {
    for (const screen of screens) {
      await page.goto(
        `${base}${screen.cards ? `/trips/${data.guided}` : screen.path}`,
        { waitUntil: "domcontentloaded" },
      );
      await sample(`loading ${screen.name}`);
    }
  }
  if (!(await showCards(page, call, data.guided))) {
    return [
      row(
        "Trip",
        "Motion",
        "TB-DSN-03",
        ["no cards were offered, so nothing could be checked"],
        "",
      ),
    ];
  }
  const slotId = new URL(page.url()).searchParams.get("slot") ?? "";
  const card = page.locator("[data-qa='postcard']").first();
  await card.hover();
  await sample("hovering a card");
  // Pointing at a card shows it in its slot, with what it means for the day (M2).
  const ghost = page.locator("[data-qa='pick-preview']");
  const previewed = await ghost
    .first()
    .waitFor({ timeout: 3_000 })
    .then(async () => (await ghost.first().innerText()).replace(/\s+/g, " "))
    .catch(() => null);
  const flip = card.getByRole("button", { name: /Flip card/ });
  const before = seen.length;
  await flip.click();
  await sample("flipping a card");
  const flipped = (await flip.getAttribute("aria-pressed")) === "true";
  const flipMoved = seen.length > before;
  await flip.click();
  await page.waitForTimeout(700);
  await card.getByRole("button", { name: /Closer look/ }).click();
  await sample("opening the closer look");
  // The dialog says what the preview in the slot says, for those who cannot point (TB-CRD-04).
  const lookedAt = (
    await page.locator("dialog[open] dl").first().innerText()
  ).replace(/\s+/g, " ");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  await card.getByRole("button", { name: /^Pick / }).click();
  // The place lands when the server has answered: watch until the card is gone.
  for (let watch = 0; watch < 40; watch += 1) {
    await sample("picking a card");
    if ((await flip.count()) === 0) break;
  }
  await sample("after the pick");
  // The motion is over once the postmark has gone. The row must then be the
  // row a fresh page draws for the same pick: nothing left behind.
  await page
    .waitForFunction(
      () => !document.querySelector("[data-qa='picked-stamp']"),
      undefined,
      { timeout: 5_000 },
    )
    .catch(() => undefined);
  await page.waitForTimeout(300);
  const pick = await page.evaluate(() => {
    const counts = window as unknown as { __fly: number; __stamps: number };
    return {
      flew: counts.__fly,
      stamped: counts.__stamps,
      left: document.querySelectorAll(
        "[data-qa='pick-flyer'], [data-qa='picked-stamp']",
      ).length,
    };
  });
  const landed = await rowHtml(page, slotId);
  // A fresh page of the trip, not of the slot: that would open it for a swap.
  await open(page, `/trips/${data.guided}`);
  const plain = await rowHtml(page, slotId);
  const far = reduce ? [] : [await farPick(page, call, data.guided)];
  await page.close();
  const same = row(
    "Trip",
    reduce
      ? "With less motion, the picked row ends as a plain pick's row"
      : "After the flight and the stamp, the picked row is a plain pick's row",
    reduce ? "TB-DSN-03" : "TB-DSN-02",
    [
      ...(landed === null ? [`no row for ${slotId} after the pick`] : []),
      ...(landed !== null && landed !== plain
        ? [
            `the row differs from a fresh page's: ${firstDifference(landed, plain ?? "")}`,
          ]
        : []),
      ...(pick.left > 0
        ? ["the flying copy or the postmark stayed on the page"]
        : []),
    ],
    "once the motion ends, the row is the one a fresh page draws, and the copy and the postmark are gone",
  );
  const previewRow = row(
    "Trip",
    "Pointing at a card previews it in its slot",
    "TB-DSN-02",
    previewed === null
      ? ["no preview appeared in the slot while a card was pointed at"]
      : / until \d\d:\d\d/.test(previewed)
        ? []
        : [`the preview did not say when the place ends: ${previewed}`],
    `a dashed preview in the slot: ${previewed}`,
  );
  const note = previewed?.split(/preview /i)[1] ?? "no preview";
  const lookRow = row(
    "Trip",
    "The closer look says what picking the card means for the day",
    "TB-CRD-04",
    /If you pick it Day \d+, \d\d:\d\d\./.test(lookedAt) &&
      lookedAt.includes(note)
      ? []
      : [`the closer look says: ${lookedAt}; the preview says: ${note}`],
    "the day, the start and the same words as the preview in the slot",
  );

  if (reduce) {
    return [
      row(
        "Trip",
        "Nothing moves when the device asks for less motion",
        "TB-DSN-03",
        [
          ...seen,
          ...(pick.flew > 0
            ? ["a copy of the picked card still flew to its slot"]
            : []),
        ],
        "loading each screen, hovering, flipping, the closer look and picking: no movement; the picked row and its postmark only fade in",
      ),
      same,
      previewRow,
      lookRow,
    ];
  }
  return [
    row(
      "Trip",
      "A card flips on click",
      "TB-DSN-02",
      [
        ...(flipped ? [] : ["the card did not report itself flipped"]),
        ...(flipMoved ? [] : ["the flip showed no movement"]),
      ],
      "the card turns over, and says so to screen readers",
    ),
    row(
      "Trip",
      "A picked card visibly moves to its slot",
      "TB-DSN-02",
      [
        ...(pick.flew > 0
          ? []
          : ["picking sent no copy of the card along its arc to the slot"]),
        ...(pick.stamped > 0 ? [] : ["no postmark was pressed onto the row"]),
      ],
      "a copy of the card flew along an arc to its slot, and a PICKED postmark pressed onto the row",
    ),
    same,
    previewRow,
    lookRow,
    ...far,
  ];
}

/**
 * Picks a card for the trip's last open slot, whose row lies below the
 * window: the copy must still show which way the card went, whole and inside
 * the window, and the page must keep its place. Until 2027-01-01 nothing flew
 * then, and whether the other check met such a row was chance.
 */
async function farPick(page: Page, call: Call, tripId: string): Promise<Row> {
  const problems: string[] = [];
  let detail = "";
  if (!(await showCards(page, call, tripId, true))) {
    problems.push("no cards were offered, so nothing could be picked");
  } else {
    const slotId = new URL(page.url()).searchParams.get("slot") ?? "";
    const pick = page
      .locator("[data-qa='postcard']")
      .first()
      .getByRole("button", { name: /^Pick / });
    await pick.scrollIntoViewIfNeeded();
    const before = await page.evaluate(() => window.scrollY);
    await pick.click();
    await page
      .locator("[data-qa='picked-stamp']")
      .first()
      .waitFor({ state: "attached", timeout: 15_000 })
      .catch(() => undefined);
    const seen = await page.evaluate((id) => {
      const counts = window as unknown as {
        __fly: number;
        __landing: { top: number; bottom: number } | null;
      };
      return {
        flew: counts.__fly,
        landing: counts.__landing,
        row: document
          .querySelector(`[data-slot="${id}"]`)
          ?.getBoundingClientRect().top,
        height: window.innerHeight,
        scroll: window.scrollY,
      };
    }, slotId);
    const { row: top, landing, height } = seen;
    if (top === undefined) problems.push(`no row for ${slotId}`);
    else if (top < height) {
      problems.push(
        `the row was ${Math.round(top)} px down a window of ${height}, so a row outside it was not tried`,
      );
    }
    if (seen.flew < 1 || !landing) problems.push("no copy of the card flew");
    else if (landing.top < 0 || landing.bottom > height) {
      problems.push("the copy landed outside the window");
    }
    if (Math.abs(seen.scroll - before) > 1) {
      problems.push("the page scrolled by itself");
    }
    detail = `the row was ${Math.round(top ?? 0)} px down a window of ${height}; the copy flew to ${Math.round(landing?.top ?? 0)} px, and the page kept its place`;
  }
  return row(
    "Trip",
    "A picked card flies toward a slot outside the window",
    "TB-DSN-02",
    problems,
    detail,
  );
}

/**
 * A row of the itinerary as markup, without the ids React gives it on each
 * render, or what only its server render writes: empty comments between two
 * texts, and `selected` on a menu's chosen option (the browser's render sets
 * the menu's value instead).
 */
async function rowHtml(page: Page, slotId: string): Promise<string | null> {
  return page.evaluate((slot) => {
    const item = document.querySelector(`[data-slot="${slot}"]`);
    if (!item) return null;
    const copy = item.cloneNode(true) as Element;
    for (const element of copy.querySelectorAll(
      "[id], [aria-controls], option[selected]",
    )) {
      element.removeAttribute("id");
      element.removeAttribute("aria-controls");
      element.removeAttribute("selected");
    }
    return copy.outerHTML.replace(/<!--.*?-->/g, "");
  }, slotId);
}

const firstDifference = (a: string, b: string) => {
  let at = 0;
  while (at < a.length && a[at] === b[at]) at += 1;
  return `“…${a.slice(Math.max(0, at - 30), at + 40)}…” against “…${b.slice(Math.max(0, at - 30), at + 40)}…”`;
};

/**
 * A place's row keeps its menus behind one button (TB-ITN-09); Enter opens
 * it, and Tab reaches each menu in turn.
 */
async function rowToolsByKeyboard(page: Page, name: string): Promise<Row> {
  const problems: string[] = [];
  await unfoldDays(page);
  const tools = page.getByRole("button", { name: `Options for ${name}` });
  await tools.first().focus();
  await page.keyboard.press("Enter");
  if ((await tools.first().getAttribute("aria-expanded")) !== "true") {
    problems.push(`Enter on “Options for ${name}” did not open them`);
  }
  const reached: string[] = [];
  for (let press = 0; press < 6; press += 1) {
    await page.keyboard.press("Tab");
    reached.push(
      await page.evaluate(
        () => document.activeElement?.getAttribute("aria-label") ?? "",
      ),
    );
  }
  for (const label of [
    `Details for ${name}`,
    `Swap ${name}`,
    `Move ${name} to…`,
    `Visit length for ${name}`,
    `Remove ${name}`,
  ]) {
    if (!reached.includes(label)) problems.push(`Tab did not reach “${label}”`);
  }
  await tools.first().focus();
  await page.keyboard.press("Enter");
  return row(
    "Trip",
    "A place's row menus open and are walked with the keyboard",
    "TB-ITN-09",
    problems,
    "Enter on the row's options opens them; Tab reaches Details, Swap, Move, Length and Remove",
  );
}

/** Three actions done with the keyboard alone: a card, a slider, a step. */
async function keyboardActions(
  page: Page,
  call: Call,
  data: Data,
): Promise<Row[]> {
  const rows: Row[] = [];

  const problems: string[] = [];
  if (await showCards(page, call, data.guided)) {
    const flip = page.getByRole("button", { name: /Flip card/ }).first();
    await flip.focus();
    await page.keyboard.press("Enter");
    if ((await flip.getAttribute("aria-pressed")) !== "true") {
      problems.push("Enter did not flip the card");
    }
    const pick = page.getByRole("button", { name: /^Pick / }).first();
    const name = ((await pick.getAttribute("aria-label")) ?? "").replace(
      /^Pick /,
      "",
    );
    await pick.focus();
    await page.keyboard.press("Enter");
    let landed = false;
    for (let attempt = 0; attempt < 20 && !landed; attempt += 1) {
      await page.waitForTimeout(500);
      const plan: PlanSnapshot = (
        await call("get", `/trips/${data.guided}/plan`)
      ).json.plan;
      landed = plan.view.days.some((day) =>
        day.entries.some(
          (entry) =>
            entry.type === "place" && plan.chosen[entry.placeId]?.name === name,
        ),
      );
    }
    if (!landed)
      problems.push(`Enter on “Pick ${name}” did not put it in the plan`);
    else rows.push(await rowToolsByKeyboard(page, name));
  } else {
    problems.push("no cards were offered, so nothing could be checked");
  }
  rows.push(
    row(
      "Trip",
      "A card is flipped and picked with the keyboard",
      "TB-DSN-05",
      problems,
      "Enter flips the card; Enter on Pick puts the place in the plan",
    ),
  );

  await open(page, "/profile");
  const slider = page.getByRole("slider", { name: "Pace" });
  const sliderProblems: string[] = [];
  if (await slider.isVisible().catch(() => false)) {
    const before = await slider.getAttribute("aria-valuetext");
    const atEnd =
      (await slider.inputValue()) === (await slider.getAttribute("max"));
    await slider.focus();
    await page.keyboard.press(atEnd ? "ArrowLeft" : "ArrowRight");
    await page.waitForTimeout(150);
    const soon = await slider.getAttribute("aria-valuetext");
    await page.waitForTimeout(2500);
    const after = await slider.getAttribute("aria-valuetext");
    if (soon === before)
      sliderProblems.push("the slider jumped back while its change was saved");
    if (after === before)
      sliderProblems.push(`the arrow key left the pace at “${before}”`);
    await page.keyboard.press(atEnd ? "ArrowRight" : "ArrowLeft");
    await page.waitForTimeout(2500);
  } else {
    sliderProblems.push("the Pace slider is not on the page");
  }
  rows.push(
    row(
      "Profile",
      "A slider is moved with the arrow keys",
      "TB-DSN-05",
      sliderProblems,
      "the arrow key changes the pace, and its spoken value",
    ),
  );

  await open(page, `/trips/${data.quick}/brief`);
  const step = async () =>
    (
      await page
        .getByText(/Step \d of 5/)
        .first()
        .textContent()
        .catch(() => null)
    )?.match(/\d/)?.[0] ?? null;
  const from = await step();
  const next = page.getByRole("button", { name: "Next", exact: true });
  const button = (await next.isVisible().catch(() => false))
    ? next
    : page.getByRole("button", { name: "Back", exact: true });
  const stepProblems: string[] = [];
  if (await button.isVisible().catch(() => false)) {
    await button.focus();
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1500);
    const to = await step();
    if (!from || !to || from === to)
      stepProblems.push(`Enter left the brief at step ${from ?? "?"}`);
  } else {
    stepProblems.push("the brief has no Next or Back button");
  }
  rows.push(
    row(
      "Brief",
      "The brief's steps are walked with the keyboard",
      "TB-DSN-05",
      stepProblems,
      "Enter on the step button moves to the next step",
    ),
  );
  return rows;
}

/** An allergy told after a place to eat was picked shows on its row, in words, at 320 px. */
async function ruleOnRow(page: Page, call: Call, data: Data): Promise<Row> {
  const problems: string[] = [];
  const told = (
    await call("post", "/profile/entries", { text: "Allergic to shellfish" })
  ).json.profile.entries.find(
    (entry: { topic: string }) => entry.topic === "allergies",
  );
  try {
    const plan: PlanSnapshot = (await call("get", `/trips/${data.kyoto}/plan`))
      .json.plan;
    const meal = plan.view.days
      .flatMap((day) => day.entries)
      .find((entry) => entry.type === "place" && isMeal(entry.kind));
    if (meal?.type !== "place") {
      problems.push("the plan has no meal picked");
    } else {
      await page.setViewportSize(NARROW);
      await open(page, `/trips/${data.kyoto}`);
      await page.locator("[data-qa='itinerary-toggle']").click();
      await unfoldDays(page);
      const said = page
        .locator(`[data-slot="${meal.slotId}"]`)
        .getByText(/Not confirmed for .*allergy\. Check with the venue\./);
      if (!(await said.isVisible())) {
        problems.push("the row does not say the allergy is not confirmed");
      }
      const found = await page.evaluate(scanWidth);
      if (found.scroll > found.width + 1) {
        problems.push(
          `the page is ${found.scroll} px wide: ${found.wide.join(", ")}`,
        );
      }
    }
  } finally {
    await page.setViewportSize(DESKTOP);
    if (told) await call("delete", `/profile/entries/${told.id}`);
  }
  return row(
    "Trip",
    "An allergy told after a place to eat was picked is on its row in the itinerary, at 320 px",
    "TB-MEM-05",
    problems,
    "the row says in words that it is not confirmed; no sideways scrolling",
  );
}

// ---- The trips the screens show ----

async function setUp(call: Call): Promise<Data> {
  await call("delete", "/profile");
  for (const text of ["Packed", "Museums and exhibitions"]) {
    await call("post", "/profile/entries", { text });
  }
  const city = async (name: string): Promise<City> => {
    const found: City[] = (await call("get", `/places/cities?q=${name}`)).json
      .cities;
    const match = found.find((item) => item.name === name);
    if (!match) throw new Error(`No sample city called ${name}`);
    return match;
  };
  const trip = async (planningMode: "GUIDED" | "QUICK", tickets: object[]) => {
    const id: string = (await call("post", "/trips", { tickets, planningMode }))
      .json.trip.id;
    let revision: number = (await call("get", `/trips/${id}/brief`)).json.brief
      .revision;
    const change = async (
      method: "post" | "put" | "patch",
      path: string,
      body: object,
    ) => {
      const answer = await call(method, `/trips/${id}${path}`, {
        ...body,
        operationId: randomUUID(),
        expectedRevision: revision,
      });
      if (answer.status >= 300) {
        throw new Error(
          `${method} ${path} answered ${answer.status} ${JSON.stringify(answer.json)}`,
        );
      }
      revision = answer.json.revision ?? revision;
      return answer.json;
    };
    return { id, change };
  };

  // Made first, so every other trip is newer and Home does not lead with it.
  const draft = await trip("GUIDED", []);

  // A trip planned in conversation: a ticket, a booking, answers, one pick.
  const guided = await trip("GUIDED", [
    {
      mode: "FLIGHT",
      from: "Osaka",
      to: "Tokyo",
      departDate: "2027-05-10",
      departTime: "07:10",
      arriveDate: "2027-05-10",
      arriveTime: "08:25",
      reference: "NH14",
    },
  ]);
  await guided.change("patch", "", {
    action: "facts",
    facts: {
      cities: [{ city: await city("Tokyo"), nights: null }],
      startDate: "2027-05-10",
      endDate: "2027-05-13",
      adults: 2,
      children: 0,
    },
  });
  await guided.change("post", "/commitments", {
    commitment: {
      kind: "RESERVATION",
      title: "Dinner at Den",
      date: "2027-05-11",
      startTime: "19:00",
      endTime: "21:00",
    },
  });
  const answers: Record<string, string[]> = {
    pace: ["relaxed"],
    food: ["vegetarian"],
    breakfast: ["suggest"],
    interests: ["markets"],
  };
  for (let turn = 0; turn < 40; turn += 1) {
    const waiting = (await call("get", `/trips/${guided.id}/conversation`)).json
      .conversation.waiting;
    if (!waiting) break;
    const values = answers[waiting.topic as string];
    await guided.change("post", "/conversation", {
      turn: values
        ? { type: "answer", topic: waiting.topic, values }
        : { type: "skip", topic: waiting.topic },
    });
  }
  const plan: PlanSnapshot = (await call("get", `/trips/${guided.id}/plan`))
    .json.plan;
  const slot = plan.view.days[1].entries.find(
    (entry) => entry.type === "open" && entry.kind === "morning",
  );
  if (slot && slot.type === "open") {
    const offered: PlanSnapshot = (
      await call("get", `/trips/${guided.id}/plan?slot=${slot.slotId}`)
    ).json.plan;
    const card = offered.proposal?.cards[0];
    if (card) {
      await guided.change("post", "/plan", {
        action: { type: "pick", slotId: slot.slotId, placeId: card.placeId },
      });
    }
  }

  // A trip to be built from a brief: only where and when.
  const quick = await trip("QUICK", []);
  await quick.change("put", "/brief", {
    facts: {
      cities: [{ city: await city("Lisbon"), nights: null }],
      startDate: "2027-07-10",
      endDate: "2027-07-12",
      adults: 2,
      children: 0,
    },
  });

  // The same kind of trip, built: its days first, the report beside them.
  const built = await trip("QUICK", []);
  await built.change("put", "/brief", {
    facts: {
      cities: [{ city: await city("Lisbon"), nights: null }],
      startDate: "2027-08-10",
      endDate: "2027-08-12",
      adults: 2,
      children: 0,
    },
  });
  // One day a request, and the last says that it is done.
  for (let start = true, done = false; !done; start = false) {
    const answer = await built.change("post", "/build", start ? { start } : {});
    done = answer.data?.done ?? true;
  }

  // A trip to Kyoto, which no sample traveller plans: the place the walk adds
  // by hand is saved for that city and stays out of their plans.
  const kyoto = await trip("QUICK", []);
  await kyoto.change("put", "/brief", {
    facts: {
      cities: [{ city: await city("Kyoto"), nights: null }],
      startDate: "2027-07-10",
      endDate: "2027-07-12",
      adults: 2,
      children: 0,
    },
  });
  // A trip of two cities for the trip facts drawer (F2): Tokyo and Kyoto,
  // two nights each, with the second day's places chosen. One night fewer
  // in Tokyo makes day 2 the day of the journey, so those picks leave.
  const drawer = await trip("GUIDED", []);
  await drawer.change("patch", "", {
    action: "facts",
    facts: {
      cities: [
        { city: await city("Tokyo"), nights: 2 },
        { city: await city("Kyoto"), nights: 2 },
      ],
      startDate: "2027-06-01",
      endDate: "2027-06-05",
      adults: 2,
      children: 0,
    },
  });
  const laid: PlanSnapshot = (await call("get", `/trips/${drawer.id}/plan`))
    .json.plan;
  for (const entry of laid.view.days[1].entries) {
    if (entry.type !== "open" || isMeal(entry.kind)) continue;
    const offered: PlanSnapshot = (
      await call("get", `/trips/${drawer.id}/plan?slot=${entry.slotId}`)
    ).json.plan;
    const card = offered.proposal?.cards[0];
    if (card) {
      await drawer.change("post", "/plan", {
        action: { type: "pick", slotId: entry.slotId, placeId: card.placeId },
      });
    }
  }
  // Two guided trips left waiting on a question, with its answer slip: one
  // with only its city (the dates calendar), one with two cities and its
  // dates (the nights strip).
  const askingWhen = await trip("GUIDED", []);
  await askingWhen.change("patch", "", {
    action: "facts",
    facts: { cities: [{ city: await city("Lisbon"), nights: null }] },
  });
  const askingNights = await trip("GUIDED", []);
  await askingNights.change("patch", "", {
    action: "facts",
    facts: {
      cities: [
        { city: await city("Lisbon"), nights: null },
        { city: await city("Sintra"), nights: null },
      ],
      startDate: "2027-09-01",
      endDate: "2027-09-07",
    },
  });
  return {
    guided: guided.id,
    quick: quick.id,
    built: built.id,
    kyoto: kyoto.id,
    drawer: drawer.id,
    askingWhen: askingWhen.id,
    askingNights: askingNights.id,
    draft: draft.id,
  };
}

/**
 * On a phone the itinerary is folded into its bar: a picked card flies to
 * the bar, and the postmark is pressed there, in sight (M1, finding 7).
 */
async function phonePick(
  context: BrowserContext,
  call: Call,
  data: Data,
): Promise<Row[]> {
  const page = await context.newPage();
  const problems: string[] = [];
  let detail = "";
  if (!(await showCards(page, call, data.guided))) {
    problems.push("no cards were offered, so nothing could be picked");
  } else {
    await page
      .locator("[data-qa='postcard']")
      .first()
      .getByRole("button", { name: /^Pick / })
      .tap();
    const pressed = await page
      .locator("[data-qa='picked-stamp']")
      .first()
      .waitFor({ state: "attached", timeout: 15_000 })
      .then(() => true)
      .catch(() => false);
    // Past the postmark's own motion, before it lifts.
    await page.waitForTimeout(1_200);
    const seen = await page.evaluate(() => {
      const box = (element: Element) => {
        const { top, bottom, left, right } = element.getBoundingClientRect();
        return { top, bottom, left, right };
      };
      const marks = [
        ...document.querySelectorAll<HTMLElement>("[data-qa='picked-stamp']"),
      ];
      const bar = document.querySelector(
        "[data-qa='itinerary-toggle']",
      )?.parentElement;
      return {
        count: marks.length,
        mark: marks[0] ? box(marks[0]) : null,
        bar: bar ? box(bar) : null,
        opacity: marks[0] ? Number(getComputedStyle(marks[0]).opacity) : 0,
        height: window.innerHeight,
        width: window.innerWidth,
        flew: (window as unknown as { __fly: number }).__fly,
      };
    });
    const { mark, bar } = seen;
    if (!pressed || !mark)
      problems.push("no postmark was pressed after the pick");
    else {
      if (seen.count !== 1) {
        problems.push(`${seen.count} postmarks were pressed, not one`);
      }
      if (!bar) problems.push("the folded itinerary has no bar");
      else if (
        mark.top < bar.top - 1 ||
        mark.bottom > bar.bottom + 1 ||
        mark.left < bar.left - 1 ||
        mark.right > bar.right + 1
      ) {
        problems.push(
          `the postmark (${Math.round(mark.top)}–${Math.round(mark.bottom)} px) is not inside the bar (${Math.round(bar.top)}–${Math.round(bar.bottom)} px), so the bar cuts it`,
        );
      }
      if (
        mark.bottom > seen.height ||
        mark.top < 0 ||
        mark.right > seen.width
      ) {
        problems.push("the postmark is off the screen");
      }
      if (seen.opacity < 0.5) problems.push("the postmark is not visible");
      detail = `postmark ${Math.round(mark.right - mark.left)} px wide inside the bar at ${Math.round(mark.top)}–${Math.round(mark.bottom)} px of ${seen.height}`;
    }
    if (seen.flew < 1) problems.push("no copy of the card flew to the bar");
  }
  await page.close();
  return [
    row(
      "Trip",
      "On a phone, the picked card flies to the folded itinerary's bar and is stamped there, in sight",
      "TB-DSN-02",
      problems,
      detail,
    ),
  ];
}

/**
 * The trip facts drawer (F2): it opens beside the title, reads correctly,
 * keeps the keyboard inside it, names the picks a change takes off their day
 * before the save, saves only that change, and says so in conversation.
 */
async function drawerWalk(page: Page, call: Call, data: Data): Promise<Row[]> {
  const trip = data.drawer;
  const facts = async () =>
    (await call("get", `/trips/${trip}/brief`)).json.brief.facts as {
      cities: { nights: number | null }[];
    };
  const before = await facts();
  // Each chosen slot and its place's name, before and after the save.
  const picks = async () => {
    const shown: PlanSnapshot = (await call("get", `/trips/${trip}/plan`)).json
      .plan;
    return new Map(
      shown.view.days.flatMap((day) =>
        day.entries.flatMap((entry) =>
          entry.type === "place"
            ? [[entry.slotId, shown.chosen[entry.placeId]?.name ?? ""] as const]
            : [],
        ),
      ),
    );
  };
  const picksBefore = await picks();
  await open(page, `/trips/${trip}`);
  const opener = page.getByRole("button", { name: "Trip facts" });
  await opener.click();
  const dialog = page.getByRole("dialog", { name: "Trip facts" });
  await dialog.waitFor();
  await page.waitForTimeout(400);
  const { violations } = await new AxeBuilder({ page })
    .include("dialog[open]")
    .withTags(AXE_TAGS)
    .analyze();

  const strayed: string[] = [];
  const names: string[] = [];
  // The calendar alone holds a button for each day of the month.
  // Forwards, then back: headless Firefox does not wrap Tab inside a dialog.
  for (let step = 0; step < 200; step += 1) {
    await page.keyboard.press(step < 100 ? "Tab" : "Shift+Tab");
    const where = await page.evaluate(() => {
      const active = document.activeElement;
      if (!active || active === document.body)
        return { inside: true, name: "" };
      return {
        inside: Boolean(active.closest("dialog[open]")),
        name:
          active.getAttribute("aria-label") ??
          (active.textContent ?? "").trim().slice(0, 40),
      };
    });
    if (!where.inside) strayed.push(where.name);
    else names.push(where.name);
  }
  // Save changes waits, disabled, until something is changed.
  const reached = [
    "Close",
    "One night fewer in Tokyo",
    "Next month",
    "One adult more",
    "Relaxed",
    "Cancel",
  ].filter((name) => !names.some((seen) => seen.startsWith(name)));

  const unfit: number[] = [];
  for (const size of [PHONE, NARROW]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(300);
    const fits = await page.evaluate(() => {
      const panel = document.querySelector(
        "dialog[open]",
      ) as HTMLElement | null;
      return panel
        ? panel.getBoundingClientRect().width <= window.innerWidth + 1 &&
            panel.scrollWidth <= panel.clientWidth + 1
        : false;
    });
    if (!fits) unfit.push(size.width);
  }
  await page.setViewportSize(DESKTOP);

  // Save waits while the picks are being named, and after a check that
  // failed (finding 1): the first check is held, then answered 429.
  const saveButton = dialog.getByRole("button", { name: "Save changes" });
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/plan/displaced", async (route) => {
    await held;
    await route.fulfill({
      status: 429,
      contentType: "application/json",
      headers: { "Retry-After": "30" },
      body: JSON.stringify({ error: "rate_limited" }),
    });
  });
  await dialog
    .getByRole("button", { name: "One night fewer in Tokyo" })
    .click();
  await dialog
    .getByText("Checking your days…")
    .waitFor({ timeout: 5_000 })
    .catch(() => undefined);
  await page.waitForTimeout(500);
  const disabledWhileNaming = await saveButton.isDisabled();
  release();
  const checkAgain = dialog.getByRole("button", { name: "Check again" });
  const offeredAgain = await checkAgain
    .waitFor({ timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  const disabledAfterFailure = await saveButton.isDisabled();
  const saidLimit =
    (await dialog
      .getByText("You have made a lot of requests in a short time.", {
        exact: false,
      })
      .count()) > 0;
  await page.unroute("**/plan/displaced");
  if (offeredAgain) await checkAgain.click();
  const leaving = dialog.getByText(/goes back to Saved for later/);
  const shown = await leaving
    .first()
    .waitFor({ timeout: 15_000 })
    .then(() => leaving.allInnerTexts())
    .catch(() => [] as string[]);
  const named = shown.flatMap(
    (line) => line.match(/^(.+), on [^,]+, goes back/)?.[1] ?? [],
  );
  // Saved by keyboard: Save changes waits until the picks are named.
  await dialog.getByRole("button", { name: "Save changes" }).focus();
  await page.keyboard.press("Enter");
  const closed = await dialog
    .waitFor({ state: "hidden", timeout: 20_000 })
    .then(() => true)
    .catch(() => false);

  const after = await facts();
  const withoutNights = (value: typeof before) =>
    JSON.stringify({
      ...value,
      cities: value.cities.map((entry) => ({ ...entry, nights: null })),
    });
  const plan: PlanSnapshot = (await call("get", `/trips/${trip}/plan`)).json
    .plan;
  const shelved = plan.view.shelf.flatMap(
    (item) => plan.chosen[item.placeId]?.name ?? [],
  );
  const picksAfter = await picks();
  // Every pick not named stays in its slot; nothing else is chosen.
  const kept = [...picksBefore].filter(([, name]) => !named.includes(name));
  const moved = [
    ...kept.flatMap(([slot, name]) =>
      picksAfter.get(slot) === name ? [] : [`${name} left ${slot}`],
    ),
    ...[...picksAfter].flatMap(([slot, name]) =>
      picksBefore.get(slot) === name ? [] : [`${name} is now in ${slot}`],
    ),
  ];
  const conversation = (await call("get", `/trips/${trip}/conversation`)).json
    .conversation as {
    messages: { from: string; body: { text?: string } }[];
    waiting: { topic: string } | null;
  };
  const list = (items: string[]) =>
    items.length < 2
      ? (items[0] ?? "")
      : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
  const expected = `You changed the nights in each city. I kept everything else you told me. ${list(named)} went back to Saved for later.`;
  // A proposal for the next slot may follow the line, so it is looked for.
  const said = conversation.messages.some(
    (message) => message.from === "agent" && message.body.text === expected,
  );
  const asked = conversation.waiting?.topic ?? null;

  await page.waitForLoadState("networkidle").catch(() => undefined);
  await opener.click();
  await dialog.waitFor();
  await page.keyboard.press("Escape");
  const escaped = await dialog
    .waitFor({ state: "hidden", timeout: 5_000 })
    .then(() => true)
    .catch(() => false);
  const back = await page.evaluate(
    () => document.activeElement?.textContent?.trim() ?? "",
  );

  return [
    row(
      "Trip facts",
      "Names, roles, structure and contrast (axe, the open drawer)",
      "TB-DSN-07",
      violations.map((item) => `${item.id}: ${item.help}`),
      "no violations inside the drawer",
    ),
    row(
      "Trip facts",
      "The drawer is walked with the keyboard, and Escape returns to its button",
      "TB-DSN-05",
      [
        ...strayed.map((name) => `Tab left the open drawer for “${name}”`),
        ...reached.map((name) => `Tab never reached “${name}”`),
        ...(escaped ? [] : ["Escape did not close the drawer"]),
        ...(back === "Trip facts"
          ? []
          : [
              `after Escape the focus was on “${back}”, not the Trip facts button`,
            ]),
      ],
      "Tab stays in the drawer and reaches Close, the nights, the calendar, who, the pace and Cancel; Escape closes it onto its button",
    ),
    row(
      "Trip facts",
      "The drawer fits a phone",
      "TB-DSN-04",
      unfit.map(
        (width) =>
          `at ${width} px the drawer is wider than the screen, or scrolls sideways`,
      ),
      "full width at 390 and 320 px, with nothing to scroll sideways",
    ),
    row(
      "Trip facts",
      "Save waits while the drawer names the picks, and after a check that failed",
      "TB-FAC-01",
      [
        ...(disabledWhileNaming
          ? []
          : ["Save changes could be pressed while the picks were being named"]),
        ...(offeredAgain ? [] : ["a failed check did not offer Check again"]),
        ...(saidLimit
          ? []
          : ["a check refused for too many requests did not say so"]),
        ...(disabledAfterFailure
          ? []
          : ["Save changes could be pressed after the check failed"]),
      ],
      "disabled while checking and after a failed check (answered 429 here, which the drawer names), with Check again; once checked again and named, the save goes through",
    ),
    row(
      "Trip facts",
      "Before saving, the drawer names the picks a change takes off their day; the save moves only those, and changes only that fact",
      "TB-FAC-01",
      [
        ...(named.length > 0
          ? []
          : [
              "the drawer named no pick that one night fewer in Tokyo takes off day 2",
            ]),
        ...(closed ? [] : ["the drawer did not close after Save changes"]),
        ...(after.cities.map((entry) => entry.nights).join() === "1,3"
          ? []
          : [
              `the nights are ${after.cities.map((entry) => entry.nights).join(", ")}, not 1, 3`,
            ]),
        ...(withoutNights(after) === withoutNights(before)
          ? []
          : ["a fact other than the nights changed"]),
        ...named.flatMap((name) =>
          shelved.includes(name) ? [] : [`${name} is not in Saved for later`],
        ),
        ...moved,
      ],
      `named and moved to Saved for later: ${named.join(", ")}; the other ${kept.length} picks kept their slots; only the nights changed; saved by keyboard`,
    ),
    row(
      "Trip facts",
      "The conversation says what changed in fixed words, and asks nothing again",
      "TB-AGT-03",
      [
        ...(said ? [] : [`no agent message said “${expected}”`]),
        ...(asked === "nights" || asked === "when"
          ? [`the conversation asks about ${asked} again`]
          : []),
      ],
      `“${expected}”`,
    ),
  ];
}

/** A place added by hand, opened in its closer look: the links to check it with. */
async function checkItYourself(
  page: Page,
  call: Call,
  data: Data,
): Promise<Row[]> {
  const problems: string[] = [];
  const name = "Walk Test Gallery";
  const plan: PlanSnapshot = (await call("get", `/trips/${data.kyoto}/plan`))
    .json.plan;
  const slot = plan.view.days
    .flatMap((day) => day.entries)
    .find((entry) => entry.type === "open" && entry.kind === "afternoon");
  if (slot?.type !== "open") {
    return [
      row(
        "Trip",
        "Check it yourself",
        "TB-TRU-02",
        ["the plan has no open afternoon to put a place of my own in"],
        "",
      ),
    ];
  }
  const added = await call("post", `/trips/${data.kyoto}/places`, {
    name,
    kind: "museum",
    slotId: slot.slotId,
  });
  const placeId: string = added.json.card.placeId;
  const revision: number = (await call("get", `/trips/${data.kyoto}/brief`))
    .json.brief.revision;
  await call("post", `/trips/${data.kyoto}/plan`, {
    operationId: randomUUID(),
    expectedRevision: revision,
    action: { type: "pick", slotId: slot.slotId, placeId },
  });

  await open(page, `/trips/${data.kyoto}`);
  await unfoldDays(page);
  await openRowTools(page, name);
  await page.getByRole("button", { name: `Details for ${name}` }).click();
  const dialog = page.getByRole("dialog");
  const facts = (await dialog.locator("dl").innerText()).replace(/\s+/g, " ");
  const placed = /In your day Day \d+, \d\d:\d\d\. \w+ until \d\d:\d\d/;
  const maps = dialog.getByRole("link", {
    name: `${name} on Google Maps, opens in a new tab`,
  });
  if ((await maps.count()) !== 1) {
    problems.push("the closer look has no Google Maps link");
  } else {
    const href = (await maps.getAttribute("href")) ?? "";
    if (!href.startsWith("https://www.google.com/maps/search/?api=1&query=")) {
      problems.push(`the Maps link goes to ${href}`);
    }
    if ((await maps.getAttribute("target")) !== "_blank") {
      problems.push("the Maps link does not open in a new tab");
    }
    // The links sit just before Close, which has focus when the dialog opens.
    // Walked backwards from Close: a forward Tab walk failed in Firefox.
    await dialog.getByRole("button", { name: "Close" }).focus();
    let reached = false;
    for (let press = 0; press < 6 && !reached; press += 1) {
      await page.keyboard.press("Shift+Tab");
      reached = await maps.evaluate((el) => el === document.activeElement);
    }
    if (!reached) problems.push("Tab does not reach the Maps link");
    else {
      let ring = false;
      for (let look = 0; look < 5 && !ring; look += 1) {
        await page.waitForTimeout(200);
        ring = (await page.evaluate(focusNow))?.ring ?? false;
      }
      if (!ring) problems.push("no visible focus on the Maps link");
    }
    const box = await maps.boundingBox();
    if (!box || box.width < 24 || box.height < 24) {
      problems.push(
        `the Maps link is ${Math.round(box?.width ?? 0)} by ${Math.round(box?.height ?? 0)}`,
      );
    }
  }
  if ((await dialog.getByText("Check it yourself").count()) !== 1) {
    problems.push("the closer look has no Check it yourself row");
  }
  if (
    (await dialog
      .getByText("Hours not known. Check before you go.")
      .count()) !== 1
  ) {
    problems.push("the doubt line is not under the hours");
  }
  for (const size of [PHONE, NARROW]) {
    await page.setViewportSize(size);
    await page.waitForTimeout(250);
    const found = await page.evaluate(scanWidth);
    if (found.scroll > found.width + 1) {
      problems.push(
        `at ${size.width} px the page is ${found.scroll} px wide: ${found.wide.join(", ")}`,
      );
    }
  }
  await page.setViewportSize(DESKTOP);
  await page.keyboard.press("Escape");
  return [
    row(
      "Trip",
      "A place of my own offers links to check it, reached by Tab, 24 px or more, no sideways scroll at 390 and 320 px",
      "TB-TRU-02",
      problems,
      "the closer look shows its doubt line and the Maps link, reached by Tab with focus showing",
    ),
    row(
      "Trip",
      "The closer look at a place in the plan says where it sits in the day",
      "TB-CRD-04",
      placed.test(facts) ? [] : [`it says: ${facts}`],
      "its day, its start and its end",
    ),
  ];
}

/**
 * A stay is added, its address looked up, the one found confirmed, and the
 * plan then shows the leg from the stay and the way back to it.
 */
async function stayAddress(page: Page, call: Call, data: Data): Promise<Row[]> {
  const problems: string[] = [];
  const plan = async (): Promise<PlanSnapshot> =>
    (await call("get", `/trips/${data.kyoto}/plan`)).json.plan;

  // Every slot of the second day is filled, so there is a leg from the stay
  // in the morning and the way back comes last, after the final place.
  const slots = (await plan()).view.days[1]?.entries.flatMap((entry) =>
    entry.type === "open" ? [entry.slotId] : [],
  );
  let picked = 0;
  for (const slotId of slots ?? []) {
    const offered: PlanSnapshot = (
      await call("get", `/trips/${data.kyoto}/plan?slot=${slotId}`)
    ).json.plan;
    const card =
      offered.proposal?.slotId === slotId && offered.proposal.cards[0];
    if (!card) continue;
    const revision: number = (await call("get", `/trips/${data.kyoto}/brief`))
      .json.brief.revision;
    await call("post", `/trips/${data.kyoto}/plan`, {
      operationId: randomUUID(),
      expectedRevision: revision,
      action: { type: "pick", slotId, placeId: card.placeId },
    });
    picked += 1;
  }
  if (picked === 0) {
    return [
      row(
        "Trip",
        "A stay's address",
        "TB-FIX-07",
        ["day 2 offers no card"],
        "",
      ),
    ];
  }

  await open(page, `/trips/${data.kyoto}`);
  const decided = page.locator('[data-qa="commitments"]');
  await decided.getByText("Add something already decided").click();
  await decided.getByLabel("What", { exact: true }).fill("Walk Test Hotel");
  await decided.getByLabel("Kind").selectOption("STAY");
  await decided.getByLabel("Date", { exact: true }).fill("2027-07-10");
  await decided.getByLabel("Ends on another day").fill("2027-07-12");
  const lookup = decided.getByRole("button", { name: "Look up address" });
  await decided.getByLabel("Address").fill("1 Walk Street");
  // The typed address goes in a POST body, never in a URL that logs keep.
  const searches: string[] = [];
  const watch = (request: { method(): string; url(): string }) => {
    if (request.url().includes("/api/v1/places/addresses")) {
      searches.push(`${request.method()} ${request.url()}`);
    }
  };
  page.on("request", watch);
  await lookup.click();
  const confirm = decided.getByRole("button", { name: /Confirm this address/ });
  await confirm.waitFor({ timeout: 10_000 }).catch(() => undefined);
  page.off("request", watch);
  if (
    !searches.some((search) => search.startsWith("POST ")) ||
    searches.some((search) => /walk/i.test(search))
  ) {
    problems.push(
      `the address search is not a POST with the address in its body: ${searches.join(", ")}`,
    );
  }
  const label = "Sample address, city centre";
  if ((await decided.getByText(label).count()) < 1) {
    problems.push("the address found is not shown");
  }
  if ((await confirm.count()) !== 1) {
    problems.push("the found address has no Confirm button");
  } else {
    // The lookup form fits the phone and the narrowest screen.
    for (const size of [PHONE, NARROW]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(250);
      const width = await page.evaluate(scanWidth);
      if (width.scroll > width.width + 1) {
        problems.push(
          `at ${size.width} px the page is ${width.scroll} px wide: ${width.wide.join(", ")}`,
        );
      }
    }
    await page.setViewportSize(DESKTOP);
    await confirm.focus();
    await page.keyboard.press("Enter");
    const confirmed = decided.getByText("Address confirmed: ");
    if ((await confirmed.count()) !== 1) {
      problems.push("the address was not confirmed");
    } else if (
      !(await confirmed.evaluate((el) => el === document.activeElement))
    ) {
      problems.push("focus is not on the confirmed address");
    }
    if ((await confirmed.count()) === 1) {
      // Removing it moves the focus to the address field; then it is confirmed again.
      await decided
        .getByRole("button", { name: "Remove address" })
        .press("Enter");
      const field = decided.getByLabel("Address");
      await field.waitFor({ timeout: 5_000 }).catch(() => undefined);
      const focused = () =>
        field
          .evaluate((el) => el === document.activeElement)
          .catch(() => false);
      if (!(await focused())) {
        await page.waitForTimeout(200);
        if (!(await focused())) {
          problems.push("focus is not on the address field once it is removed");
        }
      }
      await lookup.click();
      await confirm.waitFor({ timeout: 10_000 }).catch(() => undefined);
      await confirm.press("Enter");
      await confirmed.waitFor({ timeout: 5_000 }).catch(() => undefined);
    }
  }
  await decided.getByRole("button", { name: "Add", exact: true }).click();
  // The page refreshes itself after the change; the way back appears with it.
  await page
    .getByText(/^Back to Walk Test Hotel/)
    .first()
    .waitFor({ timeout: 15_000 })
    .catch(() => undefined);

  const after = await plan();
  const day2 = after.view.days[1].entries;
  const firstPlace = day2.find((entry) => entry.type === "place");
  const lastEntry = day2[day2.length - 1];
  const lastPlace = day2.filter((entry) => entry.type === "place").at(-1);
  if (firstPlace?.type !== "place" || !firstPlace.travelIn) {
    problems.push("the first place of day 2 has no leg from the stay");
  }
  if (
    lastEntry?.type !== "return" ||
    lastPlace?.type !== "place" ||
    lastEntry.start < lastPlace.start
  ) {
    problems.push("day 2 does not end with the way back, after its last place");
  }
  if ((await page.getByText(/^Back to Walk Test Hotel/).count()) < 1) {
    problems.push("the plan on the page shows no way back");
  }
  return [
    row(
      "Trip",
      "A stay is added, its address looked up and confirmed, and the plan shows the leg from it and the way back; the form fits 390 and 320 px",
      "TB-FIX-07",
      problems,
      "the found address is shown and confirmed with focus on the result; day 2 starts with a leg from the stay and a day ends with the way back",
    ),
  ];
}

/** The place added by hand is removed from its closer look, after a confirm step. */
async function removeOwnPlace(
  page: Page,
  call: Call,
  data: Data,
): Promise<Row[]> {
  const problems: string[] = [];
  const name = "Walk Test Gallery";
  await open(page, `/trips/${data.kyoto}`);
  await unfoldDays(page);
  await openRowTools(page, name);
  await page.getByRole("button", { name: `Details for ${name}` }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Remove this place" }).click();
  const sure = dialog.getByRole("button", { name: `Remove ${name}` });
  // The confirm step first asks which other trips hold the place.
  await sure.waitFor({ timeout: 10_000 }).catch(() => undefined);
  if ((await sure.count()) !== 1) {
    problems.push("removing asks for no confirmation");
  } else {
    await sure.click();
    await page
      .getByText(`${name} was removed.`)
      .waitFor({ timeout: 10_000 })
      .catch(() => undefined);
  }
  if ((await page.getByText(`${name} was removed.`).count()) < 1) {
    problems.push("the plan does not say the place was removed");
  }
  const plan: PlanSnapshot = (await call("get", `/trips/${data.kyoto}/plan`))
    .json.plan;
  if (Object.values(plan.chosen).some((card) => card.name === name)) {
    problems.push("the place is still in the plan");
  }
  return [
    row(
      "Trip",
      "A place of my own is removed from its closer look, after a confirm step, and the plan says so",
      "TB-CRD-13",
      problems,
      "the confirm step names the place, and the plan says it was removed",
    ),
  ];
}

/** A build asks for no further day once the traveller has left the page; its page goes on with it. */
async function buildStopsWhenLeft(page: Page, data: Data): Promise<Row> {
  const problems: string[] = [];
  let asked = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/build"))
      asked++;
  });
  await open(page, `/trips/${data.quick}`);
  const start = page.getByRole("button", { name: /^Build / }).first();
  if ((await start.count()) < 1) {
    problems.push("no build is offered, so nothing could be tried");
  } else {
    const first = page.waitForRequest((request) =>
      request.url().endsWith("/build"),
    );
    await start.click();
    await first;
    await page.getByRole("link", { name: "Home", exact: true }).first().click();
    await page.waitForURL("**/home");
    const before = asked;
    await page.waitForTimeout(6_000);
    if (asked > before) {
      problems.push(`${asked - before} more days were asked for after leaving`);
    }
  }
  // Once more, left while the page reads the day that was built.
  const plan = `**/trips/${data.quick}/plan**`;
  await page.route(plan, async (route) => {
    await new Promise((go) => setTimeout(go, 2_500));
    await route.continue().catch(() => undefined);
  });
  const built = page
    .waitForResponse((response) => response.url().endsWith("/build"))
    .then(
      () => true,
      () => false,
    );
  // Not `open`, which waits until the page is quiet: the build would be over.
  await page.goto(`${base}/trips/${data.quick}`, { waitUntil: "load" });
  if (await built) {
    await page.getByRole("link", { name: "Home", exact: true }).first().click();
    await page.waitForURL("**/home");
    const before = asked;
    await page.waitForTimeout(6_000);
    if (asked > before)
      problems.push("one more day is asked for after the plan was read");
  } else if (problems.length === 0) {
    problems.push("the build did not go on when its page was opened again");
  }
  await page.unroute(plan);
  return row(
    "Trip",
    "A build stops when its page is left",
    "TB-QPL-08",
    problems,
    "no further day is asked for from another page",
  );
}

/** On a built trip: to the cards and back, and the report away, without losing the days or what is being typed. */
async function finishedPlan(page: Page, data: Data): Promise<Row> {
  const problems: string[] = [];
  const title = page.locator('[data-qa="commitments"] input[name="title"]');
  const button = (name: string | RegExp) => page.getByRole("button", { name });
  const expectAll = async (when: string) => {
    const typed = await title.inputValue().catch(() => "");
    if (typed !== "Dinner at Den") {
      problems.push(`${when}, the booking being typed is gone`);
    }
    if ((await page.evaluate(() => document.activeElement?.tagName)) === "BODY")
      problems.push(`${when}, the focus is nowhere`);
    const headline = await page
      .locator("#plan-heading")
      .textContent({ timeout: 5_000 })
      .catch(() => null);
    if (!headline) problems.push(`${when}, the days are gone`);
    return headline;
  };
  await open(page, `/trips/${data.built}`);
  await page.locator('[data-qa="commitments"] summary').click();
  await title.fill("Dinner at Den");
  const options = button(/^Options for /).first();
  await options.click();
  await button(/^Swap /)
    .first()
    .click();
  await button("Back to your days").click();
  await page.waitForTimeout(400);
  await expectAll("after the cards");
  const gaps = await page.getByRole("button", { name: /^Choose/ }).count();
  await button("Hide this report").click();
  await page.waitForTimeout(400);
  const headline = await expectAll("with the report hidden");
  if (gaps > 0 && headline === "Every slot is filled") {
    problems.push(`it says "${headline}" over ${gaps} open slots`);
  }
  return row(
    "Trip, built",
    "The cards and back, and the report hidden, keep the days, the focus and a booking being typed",
    "TB-DSN-04",
    problems,
    "the days, the focus and the typed booking stay",
  );
}

/** One thing at a time: a double click picks once, and only what was saved is said to be noted. */
async function oneAtATime(page: Page, call: Call, data: Data): Promise<Row> {
  const problems: string[] = [];
  const path = `/trips/${data.kyoto}/plan`;
  const settled = () =>
    page.waitForLoadState("networkidle").catch(() => undefined);
  if (!(await showCards(page, call, data.kyoto))) {
    problems.push("no cards were offered, so nothing could be tried");
  } else {
    await settled();
    // Turned down while the site is away: nothing was noted.
    await page.route(`**${path}`, (route) =>
      route.request().method() === "POST"
        ? route.fulfill({ status: 500, json: { error: "unknown" } })
        : route.continue(),
    );
    await page.getByRole("button", { name: /Show me others/ }).click();
    const words = page.getByLabel("Or in your own words (optional)");
    await words.fill("Only museums");
    const send = page.getByRole("button", { name: "Show new places" });
    await send.click();
    await page.getByText("That did not work").waitFor();
    if ((await page.getByText(/^Noted: /).count()) > 0) {
      problems.push("it says Noted although nothing was saved");
    }
    if ((await words.count()) < 1 || (await words.inputValue()) === "") {
      problems.push("what was written is gone after the failure");
    }
    await page.unroute(`**${path}`);
    if ((await words.count()) > 0) {
      await send.click();
      await page
        .getByText("Noted: only museums")
        .waitFor()
        .catch(() => problems.push("the second try was not noted"));
      await settled();
    }
    let picks = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith(path)) picks++;
    });
    await page
      .getByRole("button", { name: /^Pick / })
      .first()
      .dblclick();
    await settled();
    if (picks !== 1) problems.push(`a double click sent ${picks} picks`);
    if ((await page.getByText("Swapping your").count()) > 0) {
      problems.push("the slot just filled is being swapped");
    }
    const said = await page
      .locator('[data-qa="trip-workspace"] [role="alert"]')
      .allInnerTexts();
    if (said.some((text) => text.trim() !== "")) {
      problems.push(`an error is shown: ${said.join(" ")}`);
    }
  }
  return row(
    "Trip",
    "A double click picks once, and a discard that was not saved is not said to be noted",
    "TB-SYS-05",
    problems,
    "one pick is sent and no error shown; the words stay after a failure and are noted once saved",
  );
}

/** What is typed and not yet kept is never dropped without a word: a ticket, wrong dates, a booking in the brief. */
async function typedIsKept(page: Page, data: Data): Promise<Row> {
  const problems: string[] = [];
  const button = (name: string | RegExp) =>
    page.getByRole("button", { name, exact: typeof name === "string" });
  const focused = () =>
    page.evaluate(() => document.activeElement?.getAttribute("name") ?? "");

  let started = 0;
  const count = (request: { method(): string; url(): string }) => {
    if (request.method() === "POST" && request.url().endsWith("/trips"))
      started++;
  };
  page.on("request", count);
  await open(page, "/trips/new");
  await button("Change").first().click();
  await page.locator('input[name="from"]').fill("Lisbon");
  await button(/^Start planning together|^Fill in the brief/)
    .first()
    .click();
  await page.waitForTimeout(500);
  if (started > 0) problems.push("a trip starts without its unfinished ticket");
  if ((await focused()) !== "to")
    problems.push("the ticket's missing field does not take the focus");
  page.off("request", count);

  const brief = `/trips/${data.quick}/brief`;
  const step = async () =>
    (await page.locator('[data-qa="brief-progress"]').innerText()).match(
      /\d/,
    )?.[0];
  await open(page, brief);
  while ((await step()) !== "1") {
    await button("Back").click();
    await page.waitForTimeout(800);
  }
  await page.locator('[data-field="last-day"]').fill("2027-07-01");
  for (const exit of ["Back to the trip", "Talk it through instead"]) {
    await button(exit).click();
    await page.waitForTimeout(800);
    if (!page.url().endsWith("/brief")) {
      problems.push(`"${exit}" leaves with an end before the start`);
      await open(page, brief);
    }
  }
  await open(page, brief);
  while ((await step()) !== "2") {
    await button((await step()) === "1" ? "Next" : "Back").click();
    await page.waitForTimeout(800);
  }
  await page.getByText("Add something already decided").click();
  const title = page.locator('[data-qa="commitments"] input[name="title"]');
  await title.fill("Flight home");
  await button("Next").click();
  await page.waitForTimeout(800);
  if ((await step()) !== "2") {
    problems.push("a booking typed in the brief is dropped without a word");
  } else {
    if ((await page.getByText("is not added yet").count()) !== 1)
      problems.push("it does not say that the booking is not added");
    if ((await title.inputValue()) !== "Flight home")
      problems.push("the booking typed in the brief is gone");
    await button("Next").click();
    await page.waitForTimeout(800);
    if ((await step()) !== "3") problems.push("a second Next does not go on");
  }
  return row(
    "Create and brief",
    "What is typed is not dropped without a word",
    "TB-STA-02, TB-QPL-04",
    problems,
    "an unfinished ticket, wrong dates and a booking not added each hold the page once and say so",
  );
}

/** Two changes one after another, the second while the first is being saved: both are made. */
async function secondChangeWaits(page: Page, data: Data): Promise<Row> {
  const problems: string[] = [];
  const path = `**/trips/${data.built}/plan`;
  let sent = 0;
  await open(page, `/trips/${data.built}`);
  await page.route(path, async (route) => {
    if (route.request().method() === "POST") {
      sent++;
      await new Promise((go) => setTimeout(go, 1_200));
    }
    await route.continue().catch(() => undefined);
  });
  const options = page.getByRole("button", { name: /^Options for / });
  const names = [0, 1].map(async (at) =>
    (await options.nth(at).getAttribute("aria-label"))!.replace(
      "Options for ",
      "",
    ),
  );
  const [first, second] = await Promise.all(names);
  for (const name of [first, second])
    await options
      .and(page.getByLabel(`Options for ${name}`))
      .first()
      .click();
  for (const name of [first, second])
    await page
      .getByRole("button", { name: `Remove ${name}` })
      .first()
      .click();
  for (const name of [first, second])
    await page
      .getByLabel(`Options for ${name}`, { exact: true })
      .waitFor({ state: "detached", timeout: 15_000 })
      .catch(() => problems.push(`${name} is still in the days`));
  if (sent !== 2) problems.push(`${sent} of the 2 changes were sent`);
  await page.unroute(path);
  return row(
    "Trip, built",
    "A change made while another is being saved is made too",
    "TB-SYS-07",
    problems,
    "two places removed within a second are both gone",
  );
}

/** Removing something decided asks first, also after a double click, and the way back removes nothing. */
async function asksToRemove(page: Page, data: Data): Promise<Row> {
  const problems: string[] = [];
  let sent = 0;
  const count = (request: { method(): string; url(): string }) => {
    if (request.method() === "DELETE" && request.url().includes("/commitments"))
      sent++;
  };
  page.on("request", count);
  await open(page, `/trips/${data.guided}`);
  const decided = page.locator('[data-qa="commitments"]');
  const remove = decided.locator("[data-remove]").first();
  await remove.dblclick();
  const question = decided.getByText(/^Remove .+\?/).first();
  if ((await question.count()) !== 1) problems.push("no question is asked");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  if (sent > 0) problems.push("it was removed without an answer");
  if ((await question.count()) > 0) problems.push("Escape leaves it open");
  if (!(await remove.evaluate((button) => button === document.activeElement))) {
    problems.push("the focus does not come back to Remove");
  }
  page.off("request", count);
  return row(
    "Trip",
    "Removing something decided asks first",
    "TB-FIX-01",
    problems,
    "a double click only asks; Escape removes nothing and the focus comes back",
  );
}

/** The trip changes in another tab: one pick is refused and says so, the next one saves. */
async function changedElsewhere(
  page: Page,
  call: Call,
  data: Data,
): Promise<Row> {
  const problems: string[] = [];
  if (!(await showCards(page, call, data.kyoto))) {
    problems.push("no cards were offered, so nothing could be picked");
  } else {
    await page.waitForLoadState("networkidle").catch(() => undefined);
    const revision: number = (await call("get", `/trips/${data.kyoto}/brief`))
      .json.brief.revision;
    await call("patch", `/trips/${data.kyoto}`, {
      operationId: randomUUID(),
      expectedRevision: revision,
      action: "facts",
      facts: { purpose: "Changed in another tab" },
    });
    const pick = async () => {
      const answer = page.waitForResponse(
        (response) =>
          response.url().endsWith(`/trips/${data.kyoto}/plan`) &&
          response.request().method() === "POST",
      );
      await page
        .getByRole("button", { name: /^Pick / })
        .first()
        .click();
      const status = (await answer).status();
      await page.waitForLoadState("networkidle").catch(() => undefined);
      return status;
    };
    const refused = await pick();
    if (refused !== 409) problems.push(`the stale pick answered ${refused}`);
    if (
      (await page.getByText("This trip changed somewhere else").count()) < 1
    ) {
      problems.push("the page does not say that the trip changed elsewhere");
    }
    const saved = await pick();
    if (saved !== 200) problems.push(`the next pick answered ${saved}`);
  }
  return row(
    "Trip",
    "After a change somewhere else the page says so, and the next pick saves without a reload",
    "TB-SYS-07",
    problems,
    "the first pick is refused with the reason, and the second one saves",
  );
}

/** A place is dragged onto an open slot; a fixed commitment cannot be dragged. */
async function dragMove(page: Page, call: Call, data: Data): Promise<Row[]> {
  const problems: string[] = [];
  const read = async (): Promise<PlanSnapshot> =>
    (await call("get", `/trips/${data.guided}/plan`)).json.plan;
  const plan = await read();
  const entries = plan.view.days.flatMap((day) => day.entries);
  const from = entries.findIndex((entry) => entry.type === "place");
  const to = entries.findIndex((entry) => entry.type === "open");
  const fixed = entries.findIndex((entry) => entry.type === "commitment");
  const source = entries[from];
  const target = entries[to];
  if (source?.type !== "place" || target?.type !== "open") {
    problems.push("the plan has no placed place and open slot to drag between");
  } else {
    await open(page, `/trips/${data.guided}`);
    await unfoldDays(page);
    const items = page.locator('section[aria-label^="Day "] ol > li');
    if ((await items.count()) !== entries.length) {
      problems.push("the page lists a different number of items than the plan");
    } else {
      const name = plan.chosen[source.placeId]?.name;
      // The row is pressed in its middle, as a traveller grabs it: its menus
      // wait behind its options button, out of the way of a drag.
      await items.nth(from).dragTo(items.nth(to));
      let moved = false;
      for (let attempt = 0; attempt < 20 && !moved; attempt += 1) {
        await page.waitForTimeout(500);
        moved = (await read()).view.days.some((day) =>
          day.entries.some(
            (entry) =>
              entry.type === "place" &&
              entry.slotId === target.slotId &&
              entry.placeId === source.placeId,
          ),
        );
      }
      if (!moved)
        problems.push(`dragging ${name} onto ${target.kind} did not move it`);
      if (
        fixed >= 0 &&
        (await items.nth(fixed).getAttribute("draggable")) === "true"
      ) {
        problems.push("the fixed commitment can be dragged");
      }
    }
  }
  return [
    row(
      "Trip",
      "A place is moved by drag",
      "TB-ITN-09",
      problems,
      "dragging a place onto an open slot moves it; a fixed item is not draggable",
    ),
  ];
}

async function walk(browser: Browser, admin: Call, data: Data): Promise<Row[]> {
  const screens: Screen[] = [
    { name: "Home", path: "/home" },
    { name: "Create", path: "/trips/new" },
    { name: "Trip", path: `/trips/${data.guided}`, cards: true },
    {
      name: "Trip, built",
      path: `/trips/${data.built}`,
      shows: [
        ["the days first", "#plan-heading:has-text('Your trip is built')"],
        ["the report", "#report-heading"],
      ],
    },
    { name: "Brief", path: `/trips/${data.quick}/brief` },
    { name: "Profile", path: "/profile" },
    { name: "Questions", path: "/questions" },
    {
      name: "Asking when",
      path: `/trips/${data.askingWhen}`,
      shows: [
        ["the question as the headline", "legend h2:has-text('When')"],
        ["the dates calendar", "button[aria-label='Next month']"],
      ],
    },
    {
      name: "Asking nights",
      path: `/trips/${data.askingNights}`,
      shows: [
        ["the question as the headline", "legend h2:has-text('nights')"],
        ["the nights strip", "[role=slider]"],
      ],
    },
  ];
  const rows: Row[] = [];
  const desktop = await signedIn(browser, base, { viewport: DESKTOP });
  await desktop.page.context().addInitScript(INIT);
  const storageState = await desktop.page.context().storageState();
  const context = async (options: Parameters<Browser["newContext"]>[0]) => {
    const made = await browser.newContext({ ...options, storageState });
    await made.addInitScript(INIT);
    return made;
  };

  for (const screen of screens) {
    rows.push(...(await screenRows(desktop.page, screen, admin, data)));
  }
  rows.push(...(await foldedActions(desktop.page, data)));
  rows.push(await signOutDialog(desktop.page));
  rows.push(...(await keyboardActions(desktop.page, admin, data)));
  rows.push(...(await dragMove(desktop.page, admin, data)));
  rows.push(...(await checkItYourself(desktop.page, admin, data)));
  rows.push(...(await stayAddress(desktop.page, admin, data)));
  // After the stay, whose check fills a day, meals included.
  rows.push(await ruleOnRow(desktop.page, admin, data));
  rows.push(...(await drawerWalk(desktop.page, admin, data)));

  const phone = await (await context({ viewport: PHONE })).newPage();
  for (const screen of screens) {
    rows.push(...(await phoneRows(phone, screen, admin, data)));
  }

  rows.push(
    ...(await motionRows(
      await context({ viewport: DESKTOP, reducedMotion: "reduce" }),
      screens,
      true,
      admin,
      data,
    )),
    ...(await motionRows(
      await context({ viewport: DESKTOP, reducedMotion: "no-preference" }),
      screens,
      false,
      admin,
      data,
    )),
  );
  rows.push(
    ...(await phonePick(
      await context({ viewport: PHONE, hasTouch: true }),
      admin,
      data,
    )),
  );
  // Last: the screens above may show the place.
  rows.push(...(await removeOwnPlace(desktop.page, admin, data)));
  rows.push(await oneAtATime(desktop.page, admin, data));
  rows.push(await asksToRemove(desktop.page, data));
  rows.push(await changedElsewhere(desktop.page, admin, data));
  rows.push(await finishedPlan(desktop.page, data));
  rows.push(await secondChangeWaits(desktop.page, data));
  rows.push(await typedIsKept(desktop.page, data));
  rows.push(await buildStopsWhenLeft(desktop.page, data));
  return rows;
}

async function main() {
  const only = process.env.DESIGN_BROWSERS?.split(",");
  const adminBrowser = await chromium.launch();
  const admin = (await signedIn(adminBrowser, base)).call;
  const summary: string[] = [];
  const sections: string[] = [];
  let failures = 0;
  try {
    for (const [name, type] of Object.entries(BROWSERS)) {
      if (only && !only.includes(name)) continue;
      let browser: Browser;
      try {
        // WebKit can be started through a script of one's own, for a
        // machine whose system libraries are unpacked in a private folder.
        browser = await type.launch(
          name === "WebKit" && process.env.WEBKIT_EXECUTABLE
            ? { executablePath: process.env.WEBKIT_EXECUTABLE }
            : undefined,
        );
      } catch (error) {
        const why = String(error).includes("missing dependencies")
          ? "this machine lacks the system libraries it needs (`sudo npx playwright install-deps webkit`)"
          : String(error).split("\n")[0];
        summary.push(`| ${name} | not run | ${why} |`);
        continue;
      }
      // Trips of its own for each browser: every walk picks three cards, and
      // one shared trip ran out of open slots before the third browser.
      let data: Data | null = null;
      try {
        data = await setUp(admin);
        const rows = await walk(browser, admin, data);
        const failed = rows.filter((item) => !item.ok);
        failures += failed.length;
        summary.push(
          `| ${name} ${browser.version()} | ${rows.length - failed.length} of ${rows.length} pass | ${failed.length === 0 ? "" : [...new Set(failed.map((item) => item.requirement))].sort().join(", ")} |`,
        );
        sections.push(
          [
            `## ${name}`,
            "",
            "| Screen | Check | Requirement | Result | What was found |",
            "| --- | --- | --- | --- | --- |",
            ...rows.map(
              (item) =>
                `| ${item.screen} | ${item.check} | ${item.requirement} | ${item.ok ? "pass" : "**FAIL**"} | ${item.detail.replace(/\|/g, "\\|")} |`,
            ),
            "",
          ].join("\n"),
        );
      } finally {
        await browser.close();
        if (data) {
          await admin("delete", `/trips/${data.guided}`);
          await admin("delete", `/trips/${data.quick}`);
          await admin("delete", `/trips/${data.built}`);
          await admin("delete", `/trips/${data.kyoto}`);
          await admin("delete", `/trips/${data.drawer}`);
          await admin("delete", `/trips/${data.askingWhen}`);
          await admin("delete", `/trips/${data.askingNights}`);
          await admin("delete", `/trips/${data.draft}`);
        }
      }
    }
  } finally {
    await admin("delete", "/profile");
    await adminBrowser.close();
  }

  const document = [
    "# Design checks on the real screens",
    "",
    "Status: evidence",
    "Authority: What the design walk found. Written by `npm run quality:design`; do not edit by hand.",
    "Related: [requirements](../requirements.md) TB-DSN-01 to TB-DSN-07, TB-ITN-09",
    "",
    "Every real screen (Home, Create, a trip with cards, the brief, Profile) is opened in each browser at desktop and phone width, with motion on and asked off, signed in as the development user against the sample places.",
    "",
    "A machine cannot judge whether the screens look like a keepsake, or whether a phone is pleasant to use. Those stay the developer's.",
    "",
    "| Browser | Checks | Requirements with a failed check |",
    "| --- | --- | --- |",
    ...summary,
    "",
    ...sections,
  ].join("\n");
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, document);
  console.log(summary.join("\n"));
  console.log(`\n${failures} failed checks. Written to ${out}`);
  if (failures > 0) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
