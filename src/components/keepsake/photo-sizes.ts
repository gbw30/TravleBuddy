// The sample photos that also exist 240 and 480 pixels wide, made by hand
// (public/prototype/photos/CREDITS.md), and the width of the full one.
export const SIZED = {
  "alfama-tram": 960,
  "fushimi-inari": 960,
  "meiji-jingu": 960,
  "national-museum": 960,
  "nezu-shrine": 960,
  "rome-saint-peter-small": 900,
  "senso-ji": 960,
  "yanaka-ginza": 960,
} as const;

const SAMPLE = /^(\/prototype\/photos\/)([\w-]+)\.jpg$/;

/**
 * The smaller files of a photo, for an `img` that also says in `sizes` how
 * wide it is drawn: a cover of 64 pixels then loads 10 KB, not 200. Nothing
 * for a photo that has only the one size.
 */
export function smallerFiles(src: string): string | undefined {
  const [, folder, name] = SAMPLE.exec(src) ?? [];
  if (!name || !Object.hasOwn(SIZED, name)) return undefined;
  const base = folder + name.replace(/-small$/, "");
  return `${base}-240.jpg 240w, ${base}-480.jpg 480w, ${src} ${SIZED[name as keyof typeof SIZED]}w`;
}
