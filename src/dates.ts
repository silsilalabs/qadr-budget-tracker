import { today } from "./domain.ts";
import { formatLocalizedDate } from "./i18n.ts";

/**
 * The two date styles the app shows. Use these instead of hand-built
 * formats, so every page reads the same way:
 *
 * - `formatDate("2026-12-18")` gives "18 Dec 2026" (tables, details, lists
 *   that can span years).
 * - `formatShortDate("2026-12-18")` gives "18 Dec", and adds the year when
 *   the date isn't in the current year (compact rows and badges).
 *
 * Both take a stored yyyy-mm-dd date (or a full timestamp) and follow the
 * app language.
 */
export function formatDate(iso: string): string {
  return formatLocalizedDate(iso.length > 10 ? toUaeDay(iso) : iso);
}

export function formatShortDate(iso: string, now: string = today()): string {
  const day = iso.length > 10 ? toUaeDay(iso) : iso;
  if (day.slice(0, 4) !== now.slice(0, 4)) return formatLocalizedDate(day);
  return formatLocalizedDate(day, undefined, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/** A day name with the full date, for day headings: "Friday, 18 December 2026". */
export function formatDayHeading(iso: string): string {
  return formatLocalizedDate(iso, undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** A timestamp's calendar day in the app's time zone (UAE). */
function toUaeDay(timestamp: string): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return timestamp;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dubai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}
