import { flushSync } from "react-dom";

import { drawTrail, legs } from "./story-flight";
import {
  DRIFT,
  clamp,
  ease,
  flightThrough,
  follow,
  heading,
  mix,
  planeAt,
  progress,
  scrollFor,
  type Flight,
  type Scene,
} from "./story-math";
import { cssOf, skyPainter, skyThrough, sunAt, sunshine } from "./story-sky";

// When the story may play: motion is welcome and the window has room for a
// scene. Everything else, paper too, gets the finished page. Both queries are
// also in story.module.css; keep them the same.
const ROOM =
  "screen and (prefers-reduced-motion: no-preference) and (scripting: enabled) and (min-width: 22em) and (min-height: 37.5em)";
/** Upright windows have no margins for the plane to fly in. */
const UPRIGHT = "(max-width: 47.99em), (max-aspect-ratio: 1/1)";

/** How much of its size the plane has on the ticket. Also in story.module.css. */
const PARKED = 0.62;
/** How long clouds and prints go on after the reader stops, in milliseconds. */
const REST = 4000;

/** Plays the landing page's story inside `root` whenever there is room for it. */
export function playStory(root: HTMLElement) {
  const room = matchMedia(ROOM);
  const page = root.querySelector<HTMLElement>('[data-part="page"]')!;
  const scenes = [...root.querySelectorAll("[data-scene]")];
  let stop: (() => void) | undefined;

  // Turning a phone, zooming, and starting or stopping the story all give the
  // page another height. The reader stays with what was mid-window.
  let height = 0;
  let scene = scenes[0];
  let through = 0;
  const notePlace = () => {
    height = page.offsetHeight;
    const middle = innerHeight / 2;
    scene =
      scenes.findLast((el) => el.getBoundingClientRect().top <= middle) ??
      scenes[0];
    const box = scene.getBoundingClientRect();
    through = (middle - box.top) / box.height;
  };
  const keepPlace = () => {
    if (page.offsetHeight === height) return;
    const box = scene.getBoundingClientRect();
    const top = box.top + through * box.height - innerHeight / 2;
    if (scrollY > 0) scrollBy({ top, behavior: "instant" });
    notePlace();
  };

  const update = () => {
    // The samples finish at once: a printout is made as soon as this returns.
    if (stop) flushSync(stop);
    stop = room.matches ? play(root) : undefined;
    keepPlace();
  };
  const listening = new AbortController();
  const { signal } = listening;
  // When the story stops, the page gets shorter and scrolls by itself, just
  // before `update` hears of it. That is not where the reader was. In Safari
  // `room` itself is as late, so the query is asked anew.
  const onScroll = () => {
    if (matchMedia(ROOM).matches === Boolean(stop)) notePlace();
  };
  addEventListener("scroll", onScroll, { passive: true, signal });
  addEventListener("resize", keepPlace, { signal });
  room.addEventListener("change", update, { signal });
  notePlace();
  update();
  return () => {
    listening.abort();
    stop?.();
  };
}

/** Where an element lies inside an ancestor, whatever transforms are on it. */
function offset(el: HTMLElement, ancestor: Element) {
  let x = 0;
  let y = 0;
  for (
    let at: HTMLElement | null = el;
    at && at !== ancestor;
    at = at.offsetParent as HTMLElement | null
  ) {
    x += at.offsetLeft;
    y += at.offsetTop;
  }
  return { x, y };
}

function middle(el: HTMLElement, ancestor: Element) {
  const { x, y } = offset(el, ancestor);
  return { x: x + el.offsetWidth / 2, y: y + el.offsetHeight / 2 };
}

function play(root: HTMLElement) {
  const all = (selector: string) => [
    ...root.querySelectorAll<HTMLElement>(selector),
  ];
  const part = <E extends Element = HTMLElement>(name: string) =>
    root.querySelector<E>(`[data-part="${name}"]`)!;

  const page = part("page");
  const header = part("header");
  const plane = part("plane");
  const bank = part("bank");
  const shadow = part("shadow");
  const byNight = part("by-night");
  const sky = part("sky");
  const sun = part("sun");
  const painted = part<HTMLCanvasElement>("painted");
  const trail = part<HTMLCanvasElement>("trail");
  const typed = part("typed");
  const brief = typed.textContent!;

  const scenes = all("[data-scene]").map((el) => ({
    el,
    name: el.dataset.name!,
    kind: el.dataset.scene as Scene["kind"],
    /** How far the scene plays before its controls can all be used. */
    rest: el.dataset.rest === undefined ? null : Number(el.dataset.rest),
    top: 0,
    height: 0,
    moving: [...el.querySelectorAll<HTMLElement>("[data-scrub]")],
    drawn: "",
  }));
  const named = (name: string) => scenes.find((scene) => scene.name === name)!;
  const sceneOf = (el: Element) => scenes.find((one) => one.el.contains(el))!;
  // An element marked data-on is switched on from that point of its scene, and
  // told so with a "cue" event.
  const cues = all("[data-on]").map((el) => ({
    el,
    scene: sceneOf(el),
    from: Number(el.dataset.on),
    lit: null as boolean | null,
  }));
  const hanging = all("[data-sway]").map((el) => ({ el, scene: sceneOf(el) }));

  const painter = skyPainter(painted);
  let screen = 0;
  let width = 0;
  /** How wide the plane is. */
  let wing = 0;
  let flight: Flight;
  let skyNow: ReturnType<typeof skyThrough>;
  let roll = 0;
  /** How far what hangs has swung out, in degrees, and how fast it swings. */
  let swing = 0;
  let swinging = 0;
  /** Seconds the story has been moving for. */
  let clock = 0;
  /** How far the story has followed the scroll, and where it was last drawn. */
  let played = 0;
  let drawn = -1;
  let lastFrame = 0;
  let request = 0;
  let rest = 0;
  let resting = false;

  /** How far a scene has played. */
  const p = (name: string) => progress(named(name), played, screen);

  function measure() {
    for (const { el } of scenes) el.style.removeProperty("--over");
    // A pinned stage is exactly as tall as the window with its toolbars showing.
    const stage = named("asks").el.firstElementChild as HTMLElement;
    screen = stage.offsetHeight;
    width = root.clientWidth;
    wing = plane.offsetWidth;
    fitDrawings();
    for (const scene of scenes) {
      scene.top = offset(scene.el, page).y;
      scene.height = scene.el.offsetHeight;
    }
    measureFlights();
    const dots = Math.min(2, devicePixelRatio);
    trail.width = trail.clientWidth * dots;
    trail.height = trail.clientHeight * dots;
    painter?.fit(0.6);
    skyNow = skyThrough((name, p) => scrollFor(named(name), p, screen));
    planFlight(parseFloat(getComputedStyle(stage).paddingTop) - wing * 0.62);
    played = Math.max(0, scrollY);
    drawn = -1;
    next();
  }

  /**
   * Wider text spacing, a longer language or a small window can make a drawing
   * taller than its stage. The stage then grows by that much, and scrolls by
   * before it stays put.
   */
  function fitDrawings() {
    const over = scenes.map(({ el }) => {
      const drawing = el.querySelector<HTMLElement>("[data-fit]");
      if (!drawing) return 0;
      const { paddingTop, paddingBottom } = getComputedStyle(
        drawing.parentElement!,
      );
      return (
        drawing.offsetHeight +
        parseFloat(paddingTop) +
        parseFloat(paddingBottom) -
        screen
      );
    });
    scenes.forEach(({ el }, i) => {
      if (over[i] > 1) el.style.setProperty("--over", `${over[i]}px`);
    });
  }

  /** How far each part that flies has to go. */
  function measureFlights() {
    for (const el of all("[data-fly-to]")) {
      const goal = part(el.dataset.flyTo!);
      const from = middle(el, page);
      const to = middle(goal, page);
      el.style.setProperty("--fly-x", `${to.x - from.x}px`);
      el.style.setProperty("--fly-y", `${to.y - from.y}px`);
      el.style.setProperty(
        "--fly-size",
        `${goal.offsetWidth / el.offsetWidth}`,
      );
    }
  }

  function planFlight(lane: number) {
    const days = named("days").el;
    const way = legs({
      width,
      height: screen,
      upright: matchMedia(UPRIGHT).matches,
      start: middle(part("pad"), named("opening").el.firstElementChild!),
      runway: middle(part("runway"), page).x,
      lane,
      floor: offset(days.querySelector("h2")!, days.firstElementChild!).y,
      sun: (day) => sunAt(day, width, sky.clientHeight),
    }).map(
      ([name, p, x, y]) => [scrollFor(named(name), p, screen), x, y] as const,
    );
    // Once it has landed, it scrolls by with the runway.
    const [landed, x, y] = way[way.length - 1];
    const left = document.documentElement.scrollHeight - innerHeight - landed;
    if (left > 0) way.push([landed + left, x, y - left]);
    flight = flightThrough(way);
  }

  function drawPlane() {
    const { point, x, y } = planeAt(flight, played);
    const angle = heading(flight, point);
    // It leans into a bend, a little after it starts to turn.
    const bend =
      heading(flight, point + 13, 13) - heading(flight, point - 7, 7);
    const lean = clamp(
      Math.atan2(Math.sin(bend), Math.cos(bend)) * 55,
      -48,
      48,
    );
    roll = mix(roll, lean, 0.12);

    const altitude = Math.min(
      ease(p("opening"), 0.04, 0.3),
      1 - ease(p("start"), 0.5, 0.95),
    );
    const size = mix(PARKED, 1, altitude);
    plane.style.transform = `translate(${x}px, ${y}px) rotate(${angle}rad) scale(${size})`;
    bank.style.transform = `perspective(15rem) rotateX(${roll}deg)`;
    // The higher it is, the further off its shadow.
    const right = x + mix(0.06, 0.3, altitude) * wing;
    const below = y + mix(0.08, 0.42, altitude) * wing;
    shadow.style.transform = `translate(${right}px, ${below}px) rotate(${angle}rad) scale(${size * 0.88})`;

    const dark = ease(p("photo"), 0.26, 0.34);
    byNight.style.opacity = `${dark}`;
    drawTrail(
      trail,
      flight,
      point,
      played * DRIFT,
      wing,
      dark > 0.5 ? "#fff3dd" : "#7d4a26",
    );
    // Until it moves, the plane is the one parked on the ticket.
    root.toggleAttribute("data-flying", played > 0);
    return Math.abs(roll - lean) > 0.05;
  }

  function drawSky() {
    const now = skyNow(played);
    const day = p("days");
    const { x, y } = sunAt(day, width, sky.clientHeight);
    const shine = sunshine(day, p("photo"));
    // The painted sky covers it, and redrawing a whole window is not free.
    if (!root.hasAttribute("data-painted"))
      sky.style.backgroundImage = `linear-gradient(${cssOf(now.top)}, ${cssOf(now.bottom)})`;
    sun.style.transform = `translate(${x}px, ${y}px)`;
    sun.style.opacity = `${shine}`;
    painter?.paint({
      ...now,
      sun: { x, y, shine },
      seconds: clock,
      scroll: played,
      dawn: ease(p("start"), 0, 0.4),
    });
    // The band behind the header takes the colour of the sky above it.
    header.style.setProperty("--band", cssOf(now.top));
  }

  function playScenes() {
    for (const scene of scenes) {
      const now = p(scene.name).toFixed(4);
      if (now === scene.drawn) continue;
      scene.drawn = now;
      scene.el.toggleAttribute("data-live", +now > 0 && +now < 1);
      for (const el of scene.moving) el.style.setProperty("--p", now);
    }
    for (const one of cues) {
      // A little slack on the way back, so it does not flicker on the edge.
      const slack = one.lit ? 0.015 : 0;
      light(one, progress(one.scene, played, screen) >= one.from - slack);
    }
    const letters = brief.slice(
      0,
      Math.round(brief.length * clamp((p("quick") - 0.08) / 0.2)),
    );
    if (typed.textContent !== letters) typed.textContent = letters;

    const dark = p("photo") > 0.42;
    root.toggleAttribute("data-dark", dark);
    // What shows when the page is pulled past its end.
    document.documentElement.style.backgroundColor = dark ? "#0d1730" : "";
  }

  function light(one: (typeof cues)[number], on: boolean) {
    if (on === one.lit) return;
    one.lit = on;
    one.el.toggleAttribute("data-lit", on);
    one.el.dispatchEvent(new CustomEvent("cue", { detail: on }));
  }

  /** What hangs swings with the scroll, like prints in a draught. */
  function sway(moved: number, seconds: number) {
    const push = clamp(moved / seconds / screen, -2, 2);
    swinging += (push * 150 - swing * 42 - swinging * 3.4) * seconds;
    swing += swinging * seconds;
    const angle = (swing + Math.sin(clock * 1.25) * 0.9).toFixed(3);
    for (const { el, scene } of hanging)
      if (Math.abs(played - scene.top) < scene.height + screen)
        el.style.setProperty("--sway", angle);
    return Math.abs(swing) + Math.abs(swinging) > 0.02;
  }

  function frame(now: number) {
    request = 0;
    // At the same pace on any display, and without a jump after a pause.
    const seconds = clamp((now - lastFrame) / 1000, 0.001, 0.1);
    lastFrame = now;
    clock += seconds;
    const scroll = Math.max(0, scrollY);
    const before = played;
    played = follow(played, scroll, seconds * 60, screen);
    if (played !== drawn) playScenes();
    drawn = played;
    drawSky();
    const leaning = drawPlane();
    const swung = sway(played - before, seconds);
    if (!resting || leaning || swung || played !== scroll) next();
  }

  function next() {
    if (!request) request = requestAnimationFrame(frame);
  }

  /** Sets everything in motion that moves by itself, until the reader rests. */
  function stir() {
    resting = false;
    root.removeAttribute("data-resting");
    clearTimeout(rest);
    rest = window.setTimeout(() => {
      resting = true;
      root.toggleAttribute("data-resting", true);
    }, REST);
    next();
  }

  // A control can take the focus while its scene has yet to show it. Play the
  // scene to where it does, after the browser's own scroll to the control. What
  // is tapped is on screen already, and a window the reader comes back to only
  // gives the focus back to the control that had it.
  let tapped = false;
  let hadFocus: Element | null = null;
  function onFocus({ target }: FocusEvent) {
    const back = target === hadFocus;
    hadFocus = null;
    const scene = scenes.find(({ el }) => el.contains(target as Node));
    if (tapped || back || !scene || scene.rest === null) return;
    const top = scrollFor(scene, scene.rest, screen);
    requestAnimationFrame(() => {
      scrollTo({ top, behavior: "instant" });
      // Wider text spacing can make the opening taller than the window.
      if (scene.kind === "opening")
        (target as Element).scrollIntoView({
          block: "nearest",
          behavior: "instant",
        });
    });
  }

  root.toggleAttribute("data-running", true);
  root.toggleAttribute("data-painted", painter !== null);
  measure();
  stir();
  const resized = new ResizeObserver(measure);
  resized.observe(page);
  const listening = new AbortController();
  const { signal } = listening;
  // The fonts may take longer than the reader stays.
  document.fonts.ready.then(() => signal.aborted || measure());
  addEventListener("scroll", stir, { passive: true, signal });
  addEventListener("blur", () => (hadFocus = document.activeElement), {
    signal,
  });
  addEventListener("pointerdown", () => (tapped = true), { signal });
  addEventListener("keydown", () => (tapped = false), { signal });
  root.addEventListener("focusin", onFocus, { signal });
  // A phone may take the canvas away: then the plain colours take over.
  painted.addEventListener(
    "webglcontextlost",
    () => {
      root.removeAttribute("data-painted");
      drawn = -1;
      next();
    },
    { signal },
  );

  return () => {
    listening.abort();
    cancelAnimationFrame(request);
    clearTimeout(rest);
    resized.disconnect();
    painter?.leave();
    for (const name of ["running", "resting", "dark", "flying", "painted"])
      root.removeAttribute(`data-${name}`);
    document.documentElement.style.backgroundColor = "";
    header.style.removeProperty("--band");
    typed.textContent = brief;
    for (const { el, moving } of scenes) {
      el.style.removeProperty("--over");
      el.removeAttribute("data-live");
      for (const one of moving) one.style.removeProperty("--p");
    }
    // Leave every sample as the server sent it: finished.
    for (const one of cues) light(one, true);
  };
}
