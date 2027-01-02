// Every control answers the pointer, a press and the keyboard. Speeds and the
// curve come from the sites measured in docs/design/mockups-2026-11.
const settle = "duration-150 ease-settle";

/** The browser's own bar takes the top of the page's sky (.travel-paper). */
export const skyBar = { themeColor: "#cbe2ec" };

// One dark button per decision; everything else is a quiet text link.
// Controls press to 0.96; the one exception is the large choice card
// (start-trip.tsx, 0.98), where 0.96 jumps.
// `pointer-coarse:` sizes are 44 px touch targets; a mouse sees no change.
const buttonBase = `group inline-flex items-center justify-center gap-3 rounded-full bg-ink font-sans font-medium text-paper transition-[background-color,box-shadow,scale] ${settle} hover:bg-black hover:shadow-[0_10px_24px_rgb(29_26_22/0.22)] active:scale-[0.96] disabled:opacity-40 disabled:hover:bg-ink disabled:hover:shadow-none disabled:active:scale-100`;
export const button = `${buttonBase} h-9 px-4 text-[13px] pointer-coarse:h-11`;
export const buttonLarge = `${buttonBase} h-[52px] px-6 text-[15px]`;

/** The second choice next to a main button. Fills with ink on hover. */
export const buttonSecond = `inline-flex h-9 items-center justify-center rounded-full pointer-coarse:h-11 px-4 font-sans text-[13px] font-medium text-ink shadow-[inset_0_0_0_1.5px_rgb(29_26_22/0.25)] transition-[background-color,color,box-shadow,scale] ${settle} hover:bg-ink hover:text-paper hover:shadow-none enabled:active:scale-[0.96] disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-ink disabled:hover:shadow-[inset_0_0_0_1.5px_rgb(29_26_22/0.25)]`;

const quietBase = `min-w-6 inline-flex items-center font-sans font-medium text-ink underline decoration-ink/25 decoration-[1.5px] underline-offset-4 transition-colors ${settle} hover:text-terracotta hover:decoration-terracotta disabled:opacity-40 disabled:no-underline disabled:hover:text-ink pointer-coarse:min-h-11 pointer-coarse:min-w-11`;
export const quiet = `${quietBase} min-h-8 text-[13px]`;
export const quietLarge = `${quietBase} min-h-11 text-[15px]`;

const fieldBase = `rounded-control border border-ink/60 bg-white font-sans text-ink transition-[border-color,box-shadow] ${settle} placeholder:text-muted hover:border-ink/80 focus-visible:border-ink focus-visible:shadow-[0_0_0_4px_rgb(164_80_44/0.18)] focus-visible:outline-none`;
// Under 16 px an iPhone zooms the page when a field takes focus.
export const field = `${fieldBase} min-h-9 px-2.5 py-1.5 text-[13px] pointer-coarse:min-h-11 pointer-coarse:text-base`;
// A textarea is left out so one set larger (22 px on the profile) keeps its size.
export const fieldLarge = `${fieldBase} px-3.5 py-2.5 text-[15px] pointer-coarse:[&:not(textarea)]:text-base`;
/** A small form's label, with its control under it at full width. */
export const fieldLabel = "block font-sans text-[13px] text-muted";
export const fieldControl = `${field} mt-1 block w-full`;

/** The line above a headline, and a small heading over a group. */
export const eyebrow =
  "font-sans text-[13px] font-medium text-balance text-muted";
/** Printed objects (stamps, stubs) and the itinerary's times and days only. */
export const stampLabel =
  "font-mono text-[11px] tracking-[0.14em] text-muted uppercase";
/** A header link; the underlined span inside it marks the current page. */
export const navLink = `inline-flex min-h-8 items-center justify-center font-sans text-[15px] font-medium whitespace-nowrap text-ink/80 transition-colors ${settle} hover:text-ink pointer-coarse:min-h-11`;
/** Where a photograph runs on behind the navigation (Create), it gets paper of its own. */
export const navOnPhoto =
  "lg:group-has-[[data-photo-behind-nav]]/page:rounded-full lg:group-has-[[data-photo-behind-nav]]/page:bg-card lg:group-has-[[data-photo-behind-nav]]/page:px-6 lg:group-has-[[data-photo-behind-nav]]/page:py-[3px]";

const display = "font-headline font-normal text-balance";
export const pageTitle = `${display} text-[44px] leading-headline tracking-headline md:text-[72px]`;
export const sectionTitle = `${display} text-[30px] leading-none tracking-headline md:text-[44px]`;
export const cardTitle = `${display} text-[24px] leading-[1.06] tracking-serif md:text-[27px]`;

/** A sheet of paper lying on the page. */
export const panel =
  "rounded-paper bg-card shadow-[0_0_0_1px_rgb(29_26_22/0.1),0_10px_26px_rgb(29_26_22/0.07)]";
/** Paper that isn't filled in yet: an open question, an empty slot, nothing booked. */
export const openSheet =
  "rounded-paper border-[1.5px] border-dashed border-ink/50";
/** The same for a line of text or a single booking. */
export const openPaper =
  "rounded-[4px] border-[1.5px] border-dashed border-ink/50 px-[18px] py-3.5 font-sans text-[15px] leading-[1.45]";
/** The card with a screen's name or headline, lying over the photograph above it. */
export const headlineCard = "relative rounded-[4px] bg-card shadow-lift";
/** A card that can be picked: it rises to meet the pointer. */
export const lift =
  "transition-[translate,box-shadow] duration-300 ease-settle hover:-translate-y-1 hover:shadow-lift motion-reduce:transition-[box-shadow] motion-reduce:hover:translate-y-0";

/** An answer you can switch on and off. */
const chipBase = `inline-flex items-center rounded-full font-sans text-ink shadow-[inset_0_0_0_1px_rgb(29_26_22/0.25)] transition-[background-color,color,box-shadow,scale] ${settle} hover:shadow-[inset_0_0_0_1px_rgb(29_26_22/0.7)] enabled:active:scale-[0.96] aria-pressed:bg-ink aria-pressed:text-paper disabled:opacity-40 disabled:hover:shadow-[inset_0_0_0_1px_rgb(29_26_22/0.25)] pointer-coarse:min-h-11`;
export const chip = `${chipBase} min-h-9 px-4 text-[13px]`;
/** The answers to the question that is the page's headline. */
export const chipLarge = `${chipBase} min-h-11 px-5 text-[15px]`;
