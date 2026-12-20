// lib/dates.ts
// School weeks run Sunday to Thursday. Dates are plain "YYYY-MM-DD" strings in Dhaka time.

const DAY = 24 * 60 * 60 * 1000;

function parse(d: string): Date {
  return new Date(`${d}T00:00:00Z`);
}

function format(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: string, days: number): string {
  return format(new Date(parse(d).getTime() + days * DAY));
}

// Today's date in Dhaka, whatever the computer's own time zone is
export function todayInDhaka(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);
}

// The Dhaka date of a saved time (a time before 6 AM in Dhaka is still the day before in UTC)
export function dhakaDate(iso: string): string {
  return todayInDhaka(new Date(iso));
}

// The Sunday on or before this date
export function weekStartOf(d: string): string {
  return addDays(d, -parse(d).getUTCDay());
}

// "13 Dec" or "13 Dec 2026"
export function shortDate(d: string, withYear = false): string {
  return parse(d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(withYear ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
}

// "13–17 Dec" for the school days of a week
export function weekLabel(weekStart: string): string {
  return `${shortDate(weekStart)} – ${shortDate(addDays(weekStart, 4), true)}`;
}

// "17 Dec, 2:00 PM" in Dhaka time, for "who entered it, when"
export function stamp(iso: string | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Dhaka",
  });
}

export const SCHOOL_DAYS = ["Su", "Mo", "Tu", "We", "Th"] as const;
