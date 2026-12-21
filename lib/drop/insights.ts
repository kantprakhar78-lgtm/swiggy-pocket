// What the hostel orders, from past order counts (no names, no rooms: an
// order is a day, an hour, a restaurant and an anonymous student number).
// This is what the drop schedule is built from: the busiest windows and the
// few brands most orders come from.

export interface HostelOrder {
  date: string; // YYYY-MM-DD
  hour: number; // 0-23 IST
  restaurant: string;
  /** Anonymous index, only so students can be counted. */
  student: number;
}

export interface HostelInsights {
  orders: number;
  students: number;
  weeks: number;
  /** The brands that together make up most orders, biggest first. */
  topBrands: Array<{ name: string; orders: number; share: number }>;
  topBrandsShare: number;
  busiestDay: string;
  /** "8–9 pm", "10 pm–12 am" */
  peaks: string[];
}

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function hourLabel(h: number): { n: string; ap: string } {
  const hh = h % 24;
  return { n: String(((hh + 11) % 12) + 1), ap: hh < 12 ? "am" : "pm" };
}

/** [20, 21) -> "8–9 pm"; [22, 24) -> "10 pm–12 am". */
export function windowLabel(from: number, to: number): string {
  const a = hourLabel(from);
  const b = hourLabel(to);
  return a.ap === b.ap ? `${a.n}–${b.n} ${b.ap}` : `${a.n} ${a.ap}–${b.n} ${b.ap}`;
}

/**
 * Busiest day of the week, then that day's peak hours: hours with at least
 * 60% of its busiest hour, merged into windows, in order of orders.
 * Top brands: the fewest brands that make up at least half of all orders.
 */
export function hostelInsights(rows: HostelOrder[]): HostelInsights {
  const byDow = new Array(7).fill(0);
  const days = new Set<string>();
  for (const r of rows) {
    byDow[new Date(`${r.date}T00:00:00Z`).getUTCDay()]++;
    days.add(r.date);
  }
  const dow = byDow.indexOf(Math.max(...byDow));
  const hours = new Array(24).fill(0);
  for (const r of rows) if (new Date(`${r.date}T00:00:00Z`).getUTCDay() === dow) hours[r.hour]++;
  const max = Math.max(...hours);
  const windows: Array<{ from: number; to: number; orders: number }> = [];
  for (let h = 0; h < 24; h++) {
    if (!(hours[h] >= 0.6 * max) || max === 0) continue;
    const last = windows[windows.length - 1];
    if (last && last.to === h) {
      last.to = h + 1;
      last.orders += hours[h];
    } else windows.push({ from: h, to: h + 1, orders: hours[h] });
  }

  const byBrand = new Map<string, number>();
  for (const r of rows) byBrand.set(r.restaurant, (byBrand.get(r.restaurant) ?? 0) + 1);
  const brands = [...byBrand.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const topBrands: HostelInsights["topBrands"] = [];
  let covered = 0;
  for (const [name, n] of brands) {
    if (covered >= rows.length / 2) break;
    topBrands.push({ name, orders: n, share: Math.round((n / rows.length) * 100) });
    covered += n;
  }
  return {
    orders: rows.length,
    students: new Set(rows.map((r) => r.student)).size,
    weeks: Math.round(days.size / 7),
    topBrands,
    topBrandsShare: rows.length ? Math.round((covered / rows.length) * 100) : 0,
    busiestDay: WEEKDAYS[dow],
    peaks: windows.sort((a, b) => a.from - b.from).map((w) => windowLabel(w.from, w.to)),
  };
}
