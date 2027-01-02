// Dates arrive as YYYY-MM-DD wall-clock values, so they are formatted in UTC
// and never shifted by the reader's own time zone.
const part = (date: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone: "UTC" }).format(
    new Date(`${date}T00:00:00Z`),
  );

/** "Mon 10 May 2027" */
export function dayLabel(date: string): string {
  return part(date, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).replace(",", "");
}

/** "Sat 11 Jul" */
export function shortDayLabel(date: string): string {
  return part(date, { weekday: "short", day: "numeric", month: "short" });
}

/** "10–12 May 2027", "28 Apr – 3 May 2027", "From 10 May 2027" or "Dates to be set". */
export function dateRange(
  start: string | null,
  end: string | null,
  month: "short" | "long" = "short",
): string {
  if (!start) return "Dates to be set";
  const full = { day: "numeric", month, year: "numeric" } as const;
  if (!end) return `From ${part(start, full)}`;
  if (start === end) return part(start, full);
  if (start.slice(0, 7) === end.slice(0, 7)) {
    return `${part(start, { day: "numeric" })}–${part(end, full)}`;
  }
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  return `${part(start, sameYear ? { day: "numeric", month } : full)} – ${part(end, full)}`;
}

/** "10 May" */
export function dayAndMonth(date: string): string {
  return part(date, { day: "numeric", month: "short" });
}

/** "10 May", the month in full: "2 March". */
export function longDayAndMonth(date: string): string {
  return part(date, { day: "numeric", month: "long" });
}

/** "Monday 10 May", with the year where `year` is set. */
export function longDayLabel(date: string, year = false): string {
  return part(date, {
    weekday: "long",
    day: "numeric",
    month: "long",
    ...(year ? { year: "numeric" } : {}),
  }).replace(",", "");
}

/** "Saturday" */
export function weekdayName(date: string): string {
  return part(date, { weekday: "long" });
}

/** The month and day of a date, as a calendar leaf shows them: "JUL", "10". */
export function leafOf(date: string): { month: string; day: string } {
  return {
    month: part(date, { month: "short" }).toUpperCase(),
    day: part(date, { day: "numeric" }),
  };
}

/** The date `days` after a YYYY-MM-DD date. */
export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/** Nights from one date to another: 10 to 16 April is 6. */
export function nightsBetween(start: string, end: string): number {
  return Math.round(
    (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) /
      86_400_000,
  );
}

/**
 * The month a calendar of the trip opens on: its first day, else its first
 * ticket, else its rough month (the next one to come), else today's month.
 */
export function tripMonth(
  startDate: string | null,
  ticketDate: string | null,
  timeOfYear: number | null,
  today: string,
): string {
  const known = startDate ?? ticketDate;
  if (known) return known.slice(0, 7);
  if (!timeOfYear) return today.slice(0, 7);
  const year = Number(today.slice(0, 4));
  const later = timeOfYear < Number(today.slice(5, 7));
  return `${later ? year + 1 : year}-${String(timeOfYear).padStart(2, "0")}`;
}
