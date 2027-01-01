// The pick goes in (M1): a small copy of the card flies along an arc from
// the card to its slot. It is only a picture: hidden from screen readers,
// never in the way of a click, and gone when it lands. With less motion
// asked for, nothing flies.

const FLIGHT_MS = 700;

/** The copy's height, and the room it keeps to the window's edge when it lands there. */
const FLYER = 42;
const EDGE = 12;

type Box = Pick<DOMRect, "left" | "top" | "width" | "height">;
type Point = { left: number; top: number };

/**
 * Where the copy of a picked card comes down: on its row in the itinerary,
 * a little in from the left and centred on it. A row above or below the
 * window gets a landing at that edge, so the copy always shows which way the
 * card went and the page keeps its place (TB-DSN-02). On a phone, where the
 * itinerary is folded away, it lands on the itinerary's bar. Undefined when
 * neither is drawn.
 */
export function landingAt(
  row: Box | undefined,
  bar: Box | undefined,
  windowHeight: number,
): Point | undefined {
  const drawn = (box: Box | undefined) =>
    box && box.width > 0 && box.height > 0 ? box : undefined;
  const inWindow = (box: Box | undefined) =>
    box && box.top + box.height > 0 && box.top < windowHeight ? box : undefined;
  const to = inWindow(drawn(row)) ?? inWindow(drawn(bar)) ?? drawn(row);
  if (!to) return undefined;
  const top = to.top + to.height / 2 - FLYER / 2;
  return {
    left: to.left + Math.min(56, to.width / 4),
    top: Math.max(EDGE, Math.min(windowHeight - FLYER - EDGE, top)),
  };
}

/** `landingAt` for a slot of the page as it is now. */
export function landingOf(slotId: string): Point | undefined {
  const box = (selector: string) =>
    document.querySelector(selector)?.getBoundingClientRect();
  return landingAt(
    box(`[data-slot="${CSS.escape(slotId)}"]`),
    box('[data-qa="itinerary-toggle"]'),
    window.innerHeight,
  );
}

/** Flies a copy of the card named `name` from the card at `from` to `to`. */
export function fly(from: Box, { left, top }: Point, name: string): void {
  const flyer = document.createElement("div");
  flyer.className = "pick-flyer";
  flyer.setAttribute("aria-hidden", "true");
  flyer.dataset.qa = "pick-flyer";
  const art = document.createElement("span");
  art.className = "pick-flyer-art";
  const label = document.createElement("span");
  label.textContent = name;
  flyer.append(art, label);
  flyer.style.left = `${left}px`;
  flyer.style.top = `${top}px`;
  document.body.append(flyer);
  const dx = from.left + from.width / 2 - 108 - left;
  const dy = from.top + from.height / 2 - FLYER / 2 - top;
  const lift = Math.min(120, 40 + Math.abs(dx) / 6);
  flyer
    .animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(1) rotate(-2deg)`,
          opacity: 0,
        },
        {
          offset: 0.12,
          transform: `translate(${dx}px, ${dy - 18}px) scale(1.05) rotate(-2deg)`,
          opacity: 1,
        },
        {
          offset: 0.5,
          transform: `translate(${dx / 2}px, ${dy / 2 - lift}px) scale(1.06) rotate(-1deg)`,
        },
        {
          offset: 0.88,
          transform: "translate(0, 0) scale(1) rotate(0deg)",
          opacity: 1,
        },
        { transform: "translate(0, 0) scale(1) rotate(0deg)", opacity: 0 },
      ],
      { duration: FLIGHT_MS, easing: "cubic-bezier(0.25, 0.7, 0.25, 1)" },
    )
    .finished.catch(() => undefined)
    .finally(() => flyer.remove());
}
