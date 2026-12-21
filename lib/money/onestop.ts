// One-Stop Cart and the group cart optimiser. Pure functions over real
// search_restaurants results, get_restaurant_menu items and fetch_food_coupons
// coupons: no network, no LLM. Every price comes from a menu; fees are the
// caller's estimate (the real all-in comes from Swiggy once the cart is built).

import { couponSavings } from "./cartCheck";
import { rupees } from "./format";
import type { Coupon, MenuItem, Restaurant } from "./types";

// ---------------------------------------------------------------------------
// Parsing and matching
// ---------------------------------------------------------------------------

/** "pizza + butter paneer, cold coffee under ₹500" -> cravings and maxTotal. */
export function parseCravings(text: string): { cravings: string[]; maxTotal: number | null } {
  let maxTotal: number | null = null;
  const m = text.match(/(?:under|below|within|max)\s*(?:of\s*)?(?:₹|rs\.?|inr)?\s*([\d,]+)/i);
  let rest = text;
  if (m) {
    maxTotal = Number(m[1].replace(/,/g, "")) || null;
    rest = text.replace(m[0], " ");
  }
  const cravings = rest
    .split(/\+|,|&|\band\b|\bwith\b|\n/i)
    .map((s) => s.trim().toLowerCase().replace(/\s+/g, " "))
    .filter((s) => /[a-z]/.test(s))
    .slice(0, 6);
  return { cravings: Array.from(new Set(cravings)), maxTotal };
}

const SKIP = new Set(["a", "an", "the", "of", "and", "with", "&", "some", "one", "1"]);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t && !SKIP.has(t))
    .map((t) => (t.length > 3 && t.endsWith("s") ? t.slice(0, -1) : t));
}

const isCombo = (name: string) => /\bcombo\b|\+/i.test(name);
/** "Farmhouse Pizza for 2", or a description that says it serves two. */
const isForTwo = (m: MenuItem) => /\bfor 2\b|\bfor two\b/i.test(m.name) || /\bserves 2\b|\bserves two\b/i.test(m.description ?? "");

function orderable(m: MenuItem): boolean {
  return m.inStock !== false && !m.needsCustomisation && m.price > 0;
}

/** Every word of the craving is in the dish name ("butter paneer" ~ "Paneer Butter Masala"). Never a combo. */
export function matchesCraving(craving: string, m: MenuItem): boolean {
  const want = tokens(craving);
  if (!want.length || isCombo(m.name)) return false;
  const have = new Set(tokens(m.name));
  return want.every((t) => have.has(t));
}

/** The cheapest single dish for a craving on one menu (veg first on a tie). */
export function cheapestFor(craving: string, menu: MenuItem[]): MenuItem | null {
  const hits = menu.filter((m) => orderable(m) && matchesCraving(craving, m));
  hits.sort((a, b) => a.price - b.price || Number(b.isVeg === true) - Number(a.isVeg === true) || a.id.localeCompare(b.id));
  return hits[0] ?? null;
}

// ---------------------------------------------------------------------------
// One-Stop Cart
// ---------------------------------------------------------------------------

export interface PickedDish {
  craving: string;
  itemId: string;
  name: string;
  price: number;
}

export interface StopOption {
  restaurant: Restaurant;
  dishes: PickedDish[];
  itemTotal: number;
  fees: number;
  allIn: number;
}

export interface SeparateLine extends PickedDish {
  restaurant: Restaurant;
  allIn: number;
}

export interface OneStopResult {
  cravings: string[];
  maxTotal: number | null;
  feesEach: number;
  /** Restaurants whose menus have every craving, cheapest all-in first. */
  options: StopOption[];
  best: StopOption | null;
  /** No restaurant has everything: the best two that cover it between them. */
  pair: { first: StopOption; second: StopOption; allIn: number; extraFee: number } | null;
  /** Each craving from its top search result, one order each. */
  separate: { lines: SeparateLine[]; allIn: number; deliveries: number } | null;
  saves: number | null;
  overLimit: boolean;
  missing: string[];
}

export interface OneStopInput {
  cravings: string[];
  maxTotal?: number | null;
  /** search_restaurants results per craving, in Swiggy's order. */
  searches: Record<string, Restaurant[]>;
  /** get_restaurant_menu items per restaurant id. */
  menus: Record<string, MenuItem[]>;
  /** Fees on one order (delivery + platform + packaging + taxes), estimated. */
  feesEach: number;
}

function optionAt(r: Restaurant, cravings: string[], menu: MenuItem[], fees: number): StopOption | null {
  const dishes: PickedDish[] = [];
  for (const c of cravings) {
    const d = cheapestFor(c, menu);
    if (!d) return null;
    dishes.push({ craving: c, itemId: d.id, name: d.name, price: d.price });
  }
  const itemTotal = rupees(dishes.reduce((s, d) => s + d.price, 0));
  return { restaurant: r, dishes, itemTotal, fees, allIn: rupees(itemTotal + fees) };
}

const byTotalThenRating = (a: StopOption, b: StopOption) =>
  a.allIn - b.allIn ||
  (b.restaurant.rating ?? 0) - (a.restaurant.rating ?? 0) ||
  (a.restaurant.etaMinutes ?? 999) - (b.restaurant.etaMinutes ?? 999) ||
  a.restaurant.id.localeCompare(b.restaurant.id);

/** Each craving ordered on its own from the top search result that has it. */
export function separateOrders(cravings: string[], searches: Record<string, Restaurant[]>, menus: Record<string, MenuItem[]>, fees: number) {
  const lines: SeparateLine[] = [];
  for (const c of cravings) {
    for (const r of searches[c] ?? []) {
      const d = menus[r.id] ? cheapestFor(c, menus[r.id]) : null;
      if (!d) continue;
      lines.push({ craving: c, itemId: d.id, name: d.name, price: d.price, restaurant: r, allIn: rupees(d.price + fees) });
      break;
    }
  }
  if (lines.length !== cravings.length) return null;
  return { lines, allIn: rupees(lines.reduce((s, l) => s + l.allIn, 0)), deliveries: lines.length };
}

export function oneStop(input: OneStopInput): OneStopResult {
  const { cravings, searches, menus, feesEach } = input;
  const maxTotal = input.maxTotal ?? null;
  const restaurants = new Map<string, Restaurant>();
  for (const c of cravings) for (const r of searches[c] ?? []) if (!restaurants.has(r.id)) restaurants.set(r.id, r);

  const options: StopOption[] = [];
  for (const r of restaurants.values()) {
    const menu = menus[r.id];
    if (!menu) continue;
    const o = optionAt(r, cravings, menu, feesEach);
    if (o) options.push(o);
  }
  options.sort(byTotalThenRating);
  const best = options[0] ?? null;

  const missing = cravings.filter((c) => ![...restaurants.values()].some((r) => menus[r.id] && cheapestFor(c, menus[r.id])));

  // Nobody has everything: the cheapest pair of restaurants that covers it.
  let pair: OneStopResult["pair"] = null;
  if (!best && !missing.length && cravings.length > 1) {
    const list = [...restaurants.values()].filter((r) => menus[r.id]);
    for (const a of list) {
      for (const b of list) {
        if (a.id >= b.id) continue;
        const onA = cravings.filter((c) => cheapestFor(c, menus[a.id]));
        const rest = cravings.filter((c) => !onA.includes(c));
        if (!onA.length || !rest.length) continue;
        const first = optionAt(a, onA, menus[a.id], feesEach);
        const second = optionAt(b, rest, menus[b.id], feesEach);
        if (!first || !second) continue;
        const allIn = rupees(first.allIn + second.allIn);
        if (!pair || allIn < pair.allIn) pair = { first, second, allIn, extraFee: feesEach };
      }
    }
  }

  const separate = separateOrders(cravings, searches, menus, feesEach);
  const total = best?.allIn ?? pair?.allIn ?? null;
  return {
    cravings,
    maxTotal,
    feesEach,
    options: options.slice(0, 3),
    best,
    pair,
    separate,
    saves: total !== null && separate ? rupees(separate.allIn - total) : null,
    overLimit: maxTotal !== null && total !== null && total > maxTotal,
    missing,
  };
}

// ---------------------------------------------------------------------------
// Group cart optimiser (Hostel Drops): friends' cravings -> one cheapest cart
// ---------------------------------------------------------------------------

export interface FriendOrder {
  person: string;
  craving: string;
}

export interface GroupLine {
  itemId: string;
  name: string;
  unitPrice: number;
  quantity: number;
  /** Which friends' dishes this line covers (a combo or a "for 2" covers several). */
  people: string[];
}

export interface OptimiserStep {
  kind: "one-restaurant" | "bigger-size" | "combo" | "coupon" | "one-delivery";
  text: string;
  saves: number;
}

export interface Share {
  person: string;
  dishes: string[];
  items: number;
  fees: number;
  total: number;
}

export interface GroupPlan {
  restaurant: Restaurant;
  separately: { lines: SeparateLine[]; allIn: number; deliveries: number };
  lines: GroupLine[];
  itemTotal: number;
  coupon: { code: string; saves: number } | null;
  fees: number;
  allIn: number;
  saves: number;
  steps: OptimiserStep[];
  shares: Share[];
}

/** Repeated dishes -> a bigger size of the same dish when it costs less. */
function biggerSizes(lines: GroupLine[], menu: MenuItem[], steps: OptimiserStep[]): GroupLine[] {
  const out: GroupLine[] = [];
  for (const l of lines) {
    if (l.quantity < 2) {
      out.push(l);
      continue;
    }
    const want = new Set(tokens(l.name));
    const big = menu
      .filter((m) => orderable(m) && !isCombo(m.name) && isForTwo(m) && m.id !== l.itemId)
      .filter((m) => [...want].every((t) => tokens(m.name).includes(t)))
      .sort((a, b) => a.price - b.price)[0];
    if (big && big.price < 2 * l.unitPrice) {
      const pairs = Math.floor(l.quantity / 2);
      const saves = rupees(pairs * (2 * l.unitPrice - big.price));
      steps.push({ kind: "bigger-size", text: `${pairs * 2} × ${l.name} → ${pairs} × ${big.name}`, saves });
      out.push({ itemId: big.id, name: big.name, unitPrice: big.price, quantity: pairs, people: l.people.slice(0, pairs * 2) });
      if (l.quantity % 2) out.push({ ...l, quantity: 1, people: l.people.slice(pairs * 2) });
    } else out.push(l);
  }
  return out;
}

/** Two lines that a menu combo names ("X + Y Combo") -> the combo, when it costs less. */
function combos(lines: GroupLine[], menu: MenuItem[], steps: OptimiserStep[]): GroupLine[] {
  let cur = [...lines];
  for (const m of menu) {
    if (!orderable(m) || !/\bcombo\b/i.test(m.name) || !m.name.includes("+")) continue;
    const parts = m.name.replace(/\bcombo\b/i, "").split("+").map((p) => p.trim().toLowerCase());
    if (parts.length !== 2) continue;
    const a = cur.find((l) => l.quantity === 1 && l.name.toLowerCase() === parts[0]);
    const b = cur.find((l) => l !== a && l.quantity === 1 && l.name.toLowerCase() === parts[1]);
    if (!a || !b) continue;
    const before = a.unitPrice + b.unitPrice;
    if (m.price >= before) continue;
    steps.push({ kind: "combo", text: `${a.name} + ${b.name} → ${m.name}`, saves: rupees(before - m.price) });
    cur = cur.filter((l) => l !== a && l !== b);
    cur.push({ itemId: m.id, name: m.name, unitPrice: m.price, quantity: 1, people: [...a.people, ...b.people] });
  }
  return cur;
}

/** Shares in paise: items by what each person ordered (list price), fees equally; remainder on the last share. */
export function splitShares(
  orders: Array<FriendOrder & { dish: string; listPrice: number }>,
  itemsAfterCoupon: number,
  fees: number,
): Share[] {
  // Whole rupees, the way people pay each other; the last share absorbs the rounding so the shares add up exactly.
  const totalRs = Math.round(itemsAfterCoupon + fees);
  const listTotal = orders.reduce((s, o) => s + o.listPrice, 0);
  const feeRs = Math.floor(Math.round(fees) / orders.length);
  let used = 0;
  return orders.map((o, i) => {
    const last = i === orders.length - 1;
    const itemRs = Math.round((itemsAfterCoupon * o.listPrice) / listTotal);
    const total = last ? totalRs - used : itemRs + feeRs;
    used += total;
    const feesShare = last ? Math.round(fees) - feeRs * (orders.length - 1) : feeRs;
    return { person: o.person, dishes: [o.dish], items: total - feesShare, fees: feesShare, total };
  });
}

export function optimiseGroup(input: {
  orders: FriendOrder[];
  searches: Record<string, Restaurant[]>;
  menus: Record<string, MenuItem[]>;
  coupons: Record<string, Coupon[]>;
  feesEach: number;
}): GroupPlan | null {
  const { orders, searches, menus, feesEach } = input;
  const cravings = Array.from(new Set(orders.map((o) => o.craving)));
  const sep = separateOrders(cravings, searches, menus, feesEach);
  if (!sep) return null;
  const separately = {
    lines: orders.map((o) => sep.lines.find((l) => l.craving === o.craving)!),
    allIn: 0,
    deliveries: orders.length,
  };
  separately.allIn = rupees(separately.lines.reduce((s, l) => s + l.allIn, 0));

  const stop = oneStop({ cravings, searches, menus, feesEach });
  const plans: GroupPlan[] = [];
  for (const opt of stop.options) {
    const menu = menus[opt.restaurant.id];
    const steps: OptimiserStep[] = [];
    // Start: each friend's dish at this one restaurant.
    const priced = orders.map((o) => {
      const d = opt.dishes.find((x) => x.craving === o.craving)!;
      return { ...o, dish: d.name, itemId: d.itemId, listPrice: d.price };
    });
    let lines: GroupLine[] = [];
    for (const p of priced) {
      const l = lines.find((x) => x.itemId === p.itemId);
      if (l) {
        l.quantity += 1;
        l.people.push(p.person);
      } else lines.push({ itemId: p.itemId, name: p.dish, unitPrice: p.listPrice, quantity: 1, people: [p.person] });
    }
    const listTotal = rupees(priced.reduce((s, p) => s + p.listPrice, 0));
    const sepItems = rupees(separately.lines.reduce((s, l) => s + l.price, 0));
    if (sepItems !== listTotal) {
      steps.push({ kind: "one-restaurant", text: `All ${orders.length} dishes from ${opt.restaurant.name}`, saves: rupees(sepItems - listTotal) });
    }
    lines = biggerSizes(lines, menu, steps);
    lines = combos(lines, menu, steps);
    const itemTotal = rupees(lines.reduce((s, l) => s + l.unitPrice * l.quantity, 0));

    let coupon: GroupPlan["coupon"] = null;
    for (const c of input.coupons[opt.restaurant.id] ?? []) {
      if (!c.code) continue;
      const { savings } = couponSavings({ ...c, applicable: undefined, discountAmount: undefined }, itemTotal);
      if (savings !== null && savings > 0 && (!coupon || savings > coupon.saves)) coupon = { code: c.code, saves: savings };
    }
    if (coupon) steps.push({ kind: "coupon", text: `${coupon.code} on the combined ₹${itemTotal.toLocaleString("en-IN")}`, saves: coupon.saves });
    steps.push({
      kind: "one-delivery",
      text: `One delivery, platform and packaging fee instead of ${orders.length}`,
      saves: rupees(feesEach * (orders.length - 1)),
    });
    const itemsAfterCoupon = rupees(itemTotal - (coupon?.saves ?? 0));
    const allIn = rupees(itemsAfterCoupon + feesEach);
    plans.push({
      restaurant: opt.restaurant,
      separately,
      lines,
      itemTotal,
      coupon,
      fees: feesEach,
      allIn,
      saves: rupees(separately.allIn - allIn),
      steps,
      shares: splitShares(priced, itemsAfterCoupon, feesEach),
    });
  }
  plans.sort((a, b) => a.allIn - b.allIn || (b.restaurant.rating ?? 0) - (a.restaurant.rating ?? 0));
  return plans[0] ?? null;
}
