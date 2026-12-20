// Calendar-day helpers. Everything is a "YYYY-MM-DD" string for an IST day;
// arithmetic is done on UTC midnights so there are no DST or offset surprises.

const IST = "Asia/Kolkata";

export function todayIST(now: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: IST,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function toUTC(day: string): Date {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const d = toUTC(day);
  d.setUTCDate(d.getUTCDate() + n);
  return fromUTC(d);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUTC(to).getTime() - toUTC(from).getTime()) / 86_400_000);
}

export function monthKey(day: string): string {
  return day.slice(0, 7);
}

export function dayOfMonth(day: string): number {
  return Number(day.slice(8, 10));
}

export function daysInMonth(day: string): number {
  const [y, m] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

export function monthStart(day: string): string {
  return `${monthKey(day)}-01`;
}

export function monthEnd(day: string): string {
  return `${monthKey(day)}-${String(daysInMonth(day)).padStart(2, "0")}`;
}

/** "24 Dec" */
export function shortDate(day: string): string {
  const d = toUTC(day);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }).format(d);
}

/** "December 2026" */
export function monthLabel(day: string): string {
  const d = toUTC(day);
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(d);
}
