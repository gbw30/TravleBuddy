// The pick goes in (M1): a small copy of the card flies along an arc from
// the card to its slot. It is only a picture: hidden from screen readers,
// never in the way of a click, and gone when it lands. With less motion
// asked for, nothing flies.

const FLIGHT_MS = 700;

const shown = (rect: DOMRect | undefined) =>
  rect &&
  rect.width > 0 &&
  rect.bottom > 0 &&
  rect.top < window.innerHeight &&
  rect.right > 0 &&
  rect.left < window.innerWidth
    ? rect
    : undefined;

/**
 * Where a pick lands: its row in the itinerary, or on a phone, where the
 * itinerary is folded away, the itinerary bar. Undefined when neither is in
 * view.
 */
export function landingOf(slotId: string): DOMRect | undefined {
  const row = document.querySelector(`[data-slot="${CSS.escape(slotId)}"]`);
  return (
    shown(row?.getBoundingClientRect()) ??
    shown(
      document
        .querySelector('[data-qa="itinerary-toggle"]')
        ?.getBoundingClientRect(),
    )
  );
}

/** Flies a copy of the card named `name` from `from` to `to`. */
export function fly(from: DOMRect, to: DOMRect, name: string): void {
  const flyer = document.createElement("div");
  flyer.className = "pick-flyer";
  flyer.setAttribute("aria-hidden", "true");
  flyer.dataset.qa = "pick-flyer";
  const art = document.createElement("span");
  art.className = "pick-flyer-art";
  const label = document.createElement("span");
  label.textContent = name;
  flyer.append(art, label);
  // It lands at the row's left, a little in, centred on the row.
  const left = to.left + Math.min(56, to.width / 4);
  const top = to.top + to.height / 2 - 21;
  flyer.style.left = `${left}px`;
  flyer.style.top = `${top}px`;
  document.body.append(flyer);
  const dx = from.left + from.width / 2 - 108 - left;
  const dy = from.top + from.height / 2 - 21 - top;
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
