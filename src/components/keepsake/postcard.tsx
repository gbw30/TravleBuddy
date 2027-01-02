"use client";

import { useId, useState } from "react";

import { PlaceArt } from "./place-art";
import { PostageStamp } from "./postage-stamp";
import { button, quiet } from "./styles";
import { essentialFacts, placeKind, type CardPlace } from "./types";

export function priceLabel(level: CardPlace["priceLevel"]): string {
  return level === null ? "Price unknown" : "¥".repeat(level);
}

export function ratingLabel(rating: number | null): string {
  return rating === null ? "No rating yet" : `${rating} rating`;
}

// The article is the white print; the photo and caption turn over inside it.
const face = "block min-w-0 [backface-visibility:hidden]";

export function Postcard({
  place,
  showPhoto,
  busy = false,
  onPick,
  onSave,
  onCloserLook,
}: {
  place: CardPlace;
  showPhoto: boolean;
  /** Something is being saved: nothing else can be picked until it is. */
  busy?: boolean;
  onPick?: () => void;
  onSave?: () => void;
  onCloserLook?: () => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const frontId = useId();
  const backId = useId();
  const kind = placeKind(place);
  const photographed = showPhoto && Boolean(place.photo);
  // The kind is on the stamp; the caption keeps the other essentials.
  const facts = [
    ...essentialFacts(place).slice(1),
    priceLabel(place.priceLevel),
  ].join(". ");

  return (
    <article
      data-qa="postcard"
      className="relative flex h-full min-w-0 flex-col rounded-[4px] bg-card p-2.5 shadow-print transition-[translate,box-shadow] duration-300 ease-settle hover:-translate-y-1 hover:shadow-lift motion-reduce:transition-[box-shadow] motion-reduce:hover:translate-y-0"
    >
      <button
        type="button"
        aria-pressed={flipped}
        // The name carries the visible cue, so voice control can say it (WCAG 2.5.3).
        aria-label={`${place.name}. ${flipped ? "Turn back" : "Turn over for why"}. Flip card`}
        aria-describedby={flipped ? backId : frontId}
        onClick={() => setFlipped((value) => !value)}
        className="block w-full flex-1 cursor-pointer text-left text-ink [perspective:1000px]"
      >
        <span
          className={`relative grid h-full transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none ${flipped ? "[transform:rotateY(180deg)]" : ""}`}
        >
          <span
            aria-hidden={flipped}
            className={`${face} relative bg-card [grid-area:1/1]`}
          >
            <PlaceArt
              place={place}
              showPhoto={showPhoto}
              className={
                photographed
                  ? "aspect-[4/3]"
                  : "h-[150px] sm:aspect-[4/3] sm:h-auto"
              }
            />
            {/* Without a photo, the picture draws its own stamp. */}
            {photographed && (
              <PostageStamp word={kind} className="absolute top-2 right-2" />
            )}
            <span className="block px-1.5 pt-4 pb-2">
              <span className="block font-serif text-[23px] leading-[1.1] tracking-serif [overflow-wrap:anywhere]">
                {place.name}
              </span>
              <span
                id={frontId}
                className="mt-1.5 block font-sans text-[13px] text-muted [overflow-wrap:anywhere]"
              >
                <span className="sr-only">{`${kind}, `}</span>
                {facts}
              </span>
              <span className="mt-3 block w-fit font-sans text-[13px] font-medium underline decoration-ink/25 decoration-[1.5px] underline-offset-4">
                Turn over for why
              </span>
            </span>
          </span>
          {/* The card is as tall as its front; the back takes room only
              once turned, so a long reason never stretches the front. */}
          <span
            aria-hidden={!flipped}
            data-qa="postcard-turned"
            className={`${face} ${flipped ? "[grid-area:1/1]" : "absolute inset-0 overflow-hidden"} rounded-[2px] bg-stamp-paper bg-[repeating-linear-gradient(180deg,transparent_0_27px,rgb(29_26_22/0.1)_27px_28px)] [transform:rotateY(180deg)]`}
          >
            <span
              id={backId}
              className="block p-3 text-[15px] leading-7 [overflow-wrap:anywhere]"
            >
              <span className="block">{place.summary}</span>
              <span className="mt-3 block font-sans text-[13px] font-medium text-muted">
                Why it suits you
              </span>
              <span className="block font-serif text-[16px] italic">
                {place.reason}
              </span>
            </span>
          </span>
        </span>
      </button>
      {/* The flip button's label hides its contents from screen readers, so the back is announced here. */}
      <span aria-live="polite" className="sr-only">
        {flipped ? `${place.summary} Why it suits you: ${place.reason}` : ""}
      </span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1.5 pt-2 pb-2">
        {onPick && (
          <button
            type="button"
            onClick={onPick}
            disabled={busy}
            aria-label={`Pick ${place.name}`}
            className={button}
          >
            Pick
          </button>
        )}
        {onSave && (
          <button
            type="button"
            onClick={onSave}
            disabled={busy}
            aria-label={`Save ${place.name} for later`}
            className={quiet}
          >
            Save
          </button>
        )}
        {onCloserLook && (
          <button
            type="button"
            onClick={onCloserLook}
            aria-label={`Closer look at ${place.name}`}
            className={quiet}
          >
            Closer look
          </button>
        )}
      </div>
    </article>
  );
}
