import { flushSync } from "react-dom";

import {
  arrival,
  bends,
  clamp,
  follow,
  indexAt,
  pathOf,
  progress,
  scrollFor,
  skyAt,
  skyLayers,
  smooth,
  trace,
  type Curve,
  type Scene,
} from "./story-math";

// When the story may play: motion is welcome and the window has room for a
// scene. Everything else, paper too, gets the finished page. Both queries are
// also in story.module.css; keep them the same.
const ROOM =
  "screen and (prefers-reduced-motion: no-preference) and (scripting: enabled) and (min-width: 22em) and (min-height: 37.5em)";
/** Upright windows have no margins for the plane to fly in. */
const UPRIGHT = "(max-width: 47.99em), (max-aspect-ratio: 1/1)";

/** How much of its size the plane has on the ground. Also in story.module.css. */
const GROUNDED = 0.52;
/** Distance between the points the route is kept as. */
const STEP = 4;
/** How long clouds and lights go on after the reader stops, in milliseconds. */
const REST = 4000;

const mix = (from: number, to: number, t: number) => from + (to - from) * t;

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
  addEventListener("scroll", notePlace, { passive: true, signal });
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
  const pad = part("pad");
  const runway = part("runway");
  const stopMark = part("stop");
  const plane = part("plane");
  const bank = part("bank");
  const shadow = part("shadow");
  const byNight = part("by-night");
  const railPlane = part("rail-plane");
  const flown = part("flown");
  const flownTakeOff = part<SVGPathElement>("take-off-mask");
  const layers = ["haze", "warm", "dusk", "night"].map((name) => part(name));
  const stars = part("stars");
  const clouds = all("[data-drift]");
  const zones = all('[data-part="zone"]');

  const scenes = all("[data-scene]").map((el) => {
    const [from, to, start = 0, end = 1] = el.dataset
      .sky!.split(" ")
      .map(Number);
    const dot = document.createElement("i");
    railPlane.before(dot);
    return {
      el,
      dot,
      kind: el.dataset.scene as Scene["kind"],
      sky: { from, to, start, end },
      /** How far the scene plays before its controls can all be used. */
      rest: el.dataset.rest === undefined ? null : Number(el.dataset.rest),
      top: 0,
      height: 0,
    };
  });
  // An element marked data-on="from to" is switched on between those two
  // points of its scene, and told so with a "cue" event.
  const cues = all("[data-on]").map((el) => {
    const [from, to = 2] = el.dataset.on!.split(" ").map(Number);
    const scene = scenes.find((one) => one.el.contains(el))!;
    return { el, scene, from, to, lit: null as boolean | null };
  });

  const stageOf = (kind: Scene["kind"]) =>
    scenes.find((scene) => scene.kind === kind)!.el
      .firstElementChild as HTMLElement;

  let screen = 0;
  let pageHeight = 0;
  /** How far the page scrolls while the opening stays put. */
  let hold = 0;
  /** The plane's height on the screen after take-off, and while it cruises. */
  let drop = 0;
  let cruising = 0;
  let stopY = 0;
  /** How wide the plane is. */
  let wing = 0;
  // The route as points: first the take-off, then from `cruise` on the flight
  // down the page. The plane is at the fractional index `at`.
  let route = { x: [0], y: [0] };
  let cruise = 0;
  let at = 0;
  let roll = 0;
  /** How far the story has followed the scroll, and where it was last drawn. */
  let played = 0;
  let drawn = -1;
  let lastFrame = 0;
  let request = 0;
  let rest = 0;

  function measure() {
    for (const { el } of scenes) el.style.removeProperty("--over");
    // A pinned stage is exactly as tall as the window with its toolbars showing.
    screen = stageOf("pinned").offsetHeight;
    fitDrawings();
    pageHeight = document.documentElement.scrollHeight;
    for (const scene of scenes) {
      scene.top = offset(scene.el, page).y;
      scene.height = scene.el.offsetHeight;
      scene.dot.style.top = `${clamp(scene.top / (pageHeight - screen)) * 100}%`;
    }
    hold = scenes[0].height - screen;
    wing = plane.offsetWidth;
    measureFlights();
    drawRoute();
    played = Math.max(0, scrollY);
    drawn = -1;
    next();
  }

  /**
   * Wider text spacing or a longer language can make a drawing taller than its
   * zone. The stage then grows by that much, and scrolls by before it stays put.
   */
  function fitDrawings() {
    const grown = zones.map(() => 0);
    // Twice, because a drawing may spread out in the larger zone.
    for (let pass = 0; pass < 2; pass++) {
      const over = zones.map((zone) => {
        const drawing = zone.firstElementChild!.getBoundingClientRect();
        return drawing.bottom - zone.getBoundingClientRect().bottom;
      });
      zones.forEach((zone, i) => {
        if (over[i] <= 1) return;
        grown[i] += over[i];
        zone
          .closest<HTMLElement>("[data-scene]")!
          .style.setProperty("--over", `${grown[i]}px`);
      });
    }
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

  function drawRoute() {
    const width = root.clientWidth;
    const upright = matchMedia(UPRIGHT).matches;
    const right = upright ? width * 0.86 : width - Math.max(46, width * 0.036);
    const left = width - right;
    // On a phone the plane keeps to a lane between the header and the headline.
    cruising = upright ? 84 : screen * 0.24;

    // Off the ticket at the angle it is parked at, then a turn down the margin.
    const { x, y } = middle(pad, stageOf("opening"));
    drop = Math.max(screen * 0.84, y + 80);
    const run = Math.max(70, (right - x) * 0.62);
    const takeOff: Curve[] = [
      [
        [x, y],
        [x + run, y - run * 0.25],
        [right, y - (right - x) * 0.45],
        [right, drop],
      ],
    ];

    // Down one margin beside each scene, and across the page in the gap
    // between one scene's drawing and the next one's headline. The passing
    // scenes keep a window's sixth of open sky there.
    const landing = offset(runway, page).y;
    const landingX = middle(runway, page).x;
    stopY = offset(stopMark, page).y;
    const points: [number, number][] = [[right, hold + drop]];
    const add = (px: number, py: number) => {
      if (py > points[points.length - 1][1] + 40) points.push([px, py]);
    };
    if (upright)
      for (
        let py = hold + drop + screen * 0.7, i = 0;
        py < landing - screen * 0.5;
        py += screen * 0.7, i++
      )
        add(i % 2 ? right : left, py);
    else
      scenes.slice(1, -1).forEach(({ top, height, kind }, i) => {
        const side = i % 2 ? left : right;
        const passing = kind === "passing";
        add(side, top + screen * (passing ? 0.09 : 0.16));
        add(side, top + height - screen * (passing ? 0.16 : 0.3));
      });
    add(landingX, landing);
    points.push([landingX, stopY]);
    const flight = bends(points);

    part("take-off-ahead").setAttribute("d", pathOf(takeOff));
    part("take-off-flown").setAttribute("d", pathOf(takeOff));
    flownTakeOff.setAttribute("d", pathOf(takeOff));
    part("ahead").setAttribute("d", pathOf(flight));
    flown.firstElementChild!.setAttribute("d", pathOf(flight));

    const start = trace(takeOff, STEP);
    const rest = trace(flight, STEP);
    cruise = start.x.length;
    route = {
      x: [...start.x, ...rest.x],
      // The opening stays put for the take-off, so it is flown lower on the page.
      y: [...start.y.map((height) => height + hold), ...rest.y],
    };
    at = destination(Math.max(0, scrollY));
  }

  /** Where on the route the plane should be. */
  function destination(scroll: number) {
    if (scroll < hold) return (scroll / hold) ** 1.5 * (cruise - 1);
    const end = pageHeight - innerHeight;
    const settled = smooth(clamp((scroll - hold) / (1.1 * screen)));
    const landing = smooth(clamp(1 - (end - scroll) / (1.1 * screen)));
    const height = mix(mix(drop, cruising, settled), stopY - end, landing);
    return indexAt(route.y, scroll + height, cruise);
  }

  function heading(index: number) {
    const a = Math.max(0, index - 3);
    const b = Math.min(route.y.length - 1, index + 3);
    return Math.atan2(route.y[b] - route.y[a], route.x[b] - route.x[a]);
  }

  function drawPlane(scroll: number) {
    const last = route.y.length - 1;
    const i = Math.min(last - 1, Math.floor(at));
    const x = mix(route.x[i], route.x[i + 1], at - i);
    const y = mix(route.y[i], route.y[i + 1], at - i);
    const top = y - Math.max(scroll, hold);
    const angle = heading(i);

    // It leans into a bend, a little after it starts to turn.
    const bend = heading(Math.min(last, i + 16)) - heading(Math.max(0, i - 16));
    const lean = clamp(
      Math.atan2(Math.sin(bend), Math.cos(bend)) * 60,
      -42,
      42,
    );
    roll = mix(roll, lean, 0.14);

    const flownPart = clamp(at / (cruise - 1));
    const altitude = Math.min(
      smooth(clamp(flownPart * 1.6 - 0.25)),
      1 - smooth(clamp((y - (stopY - screen * 0.9)) / (screen * 0.75))),
    );
    const size = mix(GROUNDED, 1, altitude);
    plane.style.transform = `translate(${x}px, ${top}px) rotate(${angle}rad) scale(${size})`;
    bank.style.transform = `perspective(15rem) rotateX(${roll}deg)`;
    // The higher it is, the further off and the fainter its shadow.
    const right = x + (0.07 + altitude * 0.12) * wing;
    const below = top + (0.1 + altitude * 0.24) * wing;
    shadow.style.transform = `translate(${right}px, ${below}px) rotate(${angle}rad) scale(${size * 0.94})`;
    shadow.style.opacity = `${0.3 - altitude * 0.14}`;

    flownTakeOff.style.strokeDashoffset = `${1 - flownPart}`;
    flown.style.clipPath = `inset(0 0 ${pageHeight - Math.max(y, route.y[cruise])}px)`;
    // Until it moves, the plane is the one parked on the ticket.
    root.toggleAttribute("data-flying", at > 0);
    return Math.abs(roll - lean) > 0.05;
  }

  function playScenes(scroll: number) {
    const middle = scroll + screen / 2;
    let current = scenes[0];
    for (const scene of scenes) {
      if (scene.top <= middle) current = scene;
      scene.dot.toggleAttribute("data-passed", scene.top <= middle);
      const played = progress(scene, scroll, screen).toFixed(4);
      const arrived = arrival(scene, scroll, screen).toFixed(4);
      if (scene.el.style.getPropertyValue("--p") !== played)
        scene.el.style.setProperty("--p", played);
      if (scene.el.style.getPropertyValue("--arrived") !== arrived)
        scene.el.style.setProperty("--arrived", arrived);
    }
    for (const one of cues) {
      const p = progress(one.scene, scroll, screen);
      // A little slack on the way back, so it does not flicker on the edge.
      const slack = one.lit ? 0.015 : 0;
      light(one, p >= one.from - slack && p < one.to + slack);
    }

    const through = clamp((middle - current.top) / current.height);
    const sky = skyAt(current.sky, through);
    const night = clamp((sky - 2) / 0.15);
    const shown = skyLayers(sky);
    shown.forEach((opacity, i) => {
      layers[i].style.opacity = `${opacity}`;
    });
    // The band behind the header takes the colour of the sky above it.
    header.style.setProperty("--hazy", `${shown[0] * (1 - shown[1])}`);
    stars.style.opacity = `${clamp(sky - 3) * 0.9}`;
    byNight.style.opacity = `${night}`;
    root.toggleAttribute("data-dark", night > 0.5);
    // What shows when the page is pulled past its end.
    document.documentElement.style.backgroundColor =
      night > 0.5 ? "var(--color-night)" : "";
    for (const cloud of clouds)
      cloud.style.transform = `translateY(${scroll * -Number(cloud.dataset.drift)}px)`;
    railPlane.style.top = `${(scroll / (pageHeight - innerHeight)) * 100}%`;
  }

  function light(one: (typeof cues)[number], on: boolean) {
    if (on === one.lit) return;
    one.lit = on;
    one.el.toggleAttribute("data-lit", on);
    one.el.dispatchEvent(new CustomEvent("cue", { detail: on }));
  }

  function frame(now: number) {
    request = 0;
    const scroll = Math.max(0, scrollY);
    // The story and the plane glide after the page, at the same pace on any
    // display.
    const frames = clamp((now - lastFrame) / (1000 / 60), 0, 2);
    lastFrame = now;
    played = follow(played, scroll, frames, screen);
    if (played !== drawn) playScenes(played);
    drawn = played;

    const goal = destination(scroll);
    at = Math.abs(goal - at) < 0.25 ? goal : mix(at, goal, 1 - 0.84 ** frames);
    // However fast the page moves, the plane stays in the window.
    if (scroll >= hold && at >= cruise)
      at = clamp(
        at,
        indexAt(route.y, scroll - 40, cruise),
        indexAt(route.y, scroll + screen + 40, cruise),
      );
    const leaning = drawPlane(scroll);
    if (at !== goal || leaning || played !== scroll) next();
  }

  function next() {
    if (!request) request = requestAnimationFrame(frame);
  }

  /** Sets everything in motion that moves by itself, until the reader rests. */
  function stir() {
    root.removeAttribute("data-resting");
    clearTimeout(rest);
    rest = window.setTimeout(
      () => root.toggleAttribute("data-resting", true),
      REST,
    );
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
    requestAnimationFrame(() => scrollTo({ top, behavior: "instant" }));
  }

  // Prints tilt a little towards the pointer.
  let tilted: HTMLElement | null = null;
  function onPointer({ target, clientX, clientY, pointerType }: PointerEvent) {
    const card =
      pointerType === "mouse"
        ? (target as Element).closest<HTMLElement>("[data-tilt]")
        : null;
    if (tilted && tilted !== card) tilted.style.transform = "";
    tilted = card;
    if (!card) return;
    const box = card.parentElement!.getBoundingClientRect();
    const across = (clientX - box.left) / box.width - 0.5;
    const down = (clientY - box.top) / box.height - 0.5;
    card.style.transform = `perspective(60em) rotateX(${(down * -7).toFixed(2)}deg) rotateY(${(across * 9).toFixed(2)}deg)`;
  }

  root.toggleAttribute("data-running", true);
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
  root.addEventListener("pointermove", onPointer, { signal });

  return () => {
    listening.abort();
    cancelAnimationFrame(request);
    clearTimeout(rest);
    resized.disconnect();
    for (const name of ["running", "resting", "dark", "flying"])
      root.removeAttribute(`data-${name}`);
    document.documentElement.style.backgroundColor = "";
    header.style.removeProperty("--hazy");
    for (const { el, dot } of scenes) {
      dot.remove();
      for (const name of ["--p", "--arrived", "--over"])
        el.style.removeProperty(name);
    }
    if (tilted) tilted.style.transform = "";
    // Leave every sample as the server sent it: finished.
    for (const one of cues) light(one, true);
  };
}
