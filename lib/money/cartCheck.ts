import { daysBetween, monthEnd } from "./dates";
import { forecastPot, type PotForecast } from "./forecast";
import { rupees } from "./format";
import { meaningfulTokens, sharedTokens } from "./text";
import { dayCheck } from "./streaks";
import type { Coupon, FoodCart, InstamartProduct, LedgerEntry, MenuItem, Pot } from "./types";

// Thresholds are product decisions, kept here so they are easy to defend.
export const RULES = {
  /** A swap must save at least this much on the order... */
  minSwapSaving: 20,
  /** ...and the cheaper dish must cost at least this share of the original (no biryani -> raita). */
  minSwapPriceRatio: 0.4,
  /** Instamart alternative must save at least this much versus the dish line. */
  minInstamartSaving: 20,
  maxSuggestions: 4,
} as const;

export type Verdict = "fits" | "tight" | "over";

export interface Provenance {
  server: "food" | "instamart";
  tool: string;
}

interface SuggestionBase {
  id: string;
  /** Rupees saved on this order; null when Swiggy did not report enough to compute it. */
  savings: number | null;
  source: Provenance;
}

export interface SwapSuggestion extends SuggestionBase {
  kind: "swap";
  fromItemId: string;
  fromName: string;
  fromPrice: number;
  toItemId: string;
  toName: string;
  toPrice: number;
  quantity: number;
  matchedOn: string[]; // shared words, or ["category:<name>"]
}

export interface CouponSuggestion extends SuggestionBase {
  kind: "coupon";
  code: string;
  title?: string;
  description?: string;
  basis: "server" | "flat" | "percent" | "unknown";
}

export interface InstamartSuggestion extends SuggestionBase {
  kind: "instamart";
  /** "line": replaces one dish. "cart": replaces the whole delivery cart (late-night or snack/drink carts). */
  scope: "line" | "cart";
  forItemId: string;
  forName: string;
  dishLineTotal: number;
  productId: string;
  productName: string;
  productPrice: number;
  quantityLabel?: string;
}

/** Swap a dish AND apply a coupon that is valid on the cheaper cart. */
export interface SwapCouponSuggestion extends SuggestionBase {
  kind: "swap+coupon";
  swap: SwapSuggestion;
  coupon: CouponSuggestion;
}

export type Suggestion = SwapSuggestion | CouponSuggestion | InstamartSuggestion | SwapCouponSuggestion;

export interface CartCheckInput {
  today: string;
  pot: Pot;
  ledger: LedgerEntry[];
  cart: FoodCart;
  menu: MenuItem[];
  coupons: Coupon[];
  /** Instamart search results keyed by cart line itemId. */
  instamartMatches: Record<string, InstamartProduct[]>;
  /** Instamart results that could replace the whole cart (searched for snack/drink or late-night carts). */
  instamartCartMatches?: InstamartProduct[];
  sources: { menu: Provenance; coupons: Provenance; instamart: Provenance };
  /** All pots, to judge whether the order keeps the on-track streak. */
  pots?: Pot[];
}

export interface CartCheckResult {
  verdict: Verdict;
  cartTotal: number;
  potBefore: PotForecast;
  potAfter: PotForecast;
  suggestions: Suggestion[];
  best: Suggestion | null;
  /** Pot after this order if the best suggestion (with known savings) is taken. */
  potAfterBest: PotForecast | null;
  /** Days in the month after today (what "leaves ₹X for N days" refers to). */
  daysAfterToday: number;
  /** Would today count as an on-track day? (null when pots weren't given) */
  onTrackAsIs: boolean | null;
  onTrackAfterBest: boolean | null;
}

export function verdictFor(cartTotal: number, pot: PotForecast): Verdict {
  if (cartTotal > pot.remaining) return "over";
  if (cartTotal > pot.safeDailySpend) return "tight";
  return "fits";
}

function compareRank(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

export function findSwaps(cart: FoodCart, menu: MenuItem[], source: Provenance): SwapSuggestion[] {
  const inCart = new Set(cart.lines.map((l) => l.itemId));
  const out: SwapSuggestion[] = [];

  for (const line of cart.lines) {
    let best: SwapSuggestion | null = null;
    let bestRank: [number, number, number] = [0, 0, 0];
    for (const m of menu) {
      // Only dishes Pocket can put in the cart itself (no size/portion choice needed).
      if (inCart.has(m.id) || m.inStock === false || m.needsCustomisation) continue;
      if (!(m.price > 0) || m.price >= line.unitPrice) continue;
      if (m.price < line.unitPrice * RULES.minSwapPriceRatio) continue;
      // Never swap a veg dish for a non-veg one.
      if (line.isVeg === true && m.isVeg === false) continue;

      const shared = sharedTokens(line.name, m.name);
      const sameCategory = !!line.category && !!m.category && line.category === m.category;
      const strength = shared.length > 0 ? 2 : sameCategory ? 1 : 0;
      if (strength === 0) continue;

      const savings = rupees((line.unitPrice - m.price) * line.quantity);
      if (savings < RULES.minSwapSaving) continue;

      // Prefer a closer match (shared words beat same category), then the same diet
      // (egg biryani before veg biryani for a chicken biryani), then the bigger saving.
      const sameDiet = line.isVeg !== undefined && line.isVeg === m.isVeg ? 1 : 0;
      const rank: [number, number, number] = [strength, sameDiet, savings];
      const better = !best || compareRank(rank, bestRank) > 0;
      if (better) {
        bestRank = rank;
        best = {
          kind: "swap",
          id: `swap:${line.itemId}->${m.id}`,
          savings,
          source,
          fromItemId: line.itemId,
          fromName: line.name,
          fromPrice: line.unitPrice,
          toItemId: m.id,
          toName: m.name,
          toPrice: m.price,
          quantity: line.quantity,
          matchedOn: shared.length > 0 ? shared : [`category:${m.category}`],
        };
      }
    }
    if (best) out.push(best);
  }
  return out;
}

export function couponSavings(c: Coupon, itemTotal: number): { savings: number | null; basis: CouponSuggestion["basis"] } {
  if (c.applicable === false) return { savings: null, basis: "unknown" };
  if (typeof c.discountAmount === "number" && c.discountAmount > 0) {
    return { savings: rupees(c.discountAmount), basis: "server" };
  }
  if (typeof c.minOrder === "number" && itemTotal < c.minOrder) return { savings: null, basis: "unknown" };
  if (typeof c.flatOff === "number" && c.flatOff > 0) {
    return { savings: rupees(Math.min(c.flatOff, itemTotal)), basis: "flat" };
  }
  if (typeof c.percentOff === "number" && c.percentOff > 0) {
    const raw = (itemTotal * c.percentOff) / 100;
    const capped = typeof c.maxDiscount === "number" ? Math.min(raw, c.maxDiscount) : raw;
    return { savings: rupees(capped), basis: "percent" };
  }
  return { savings: null, basis: "unknown" };
}

export function bestCoupon(cart: FoodCart, coupons: Coupon[], source: Provenance): CouponSuggestion | null {
  let best: CouponSuggestion | null = null;
  for (const c of coupons) {
    if (!c.code || c.applicable === false) continue;
    if (cart.appliedCoupon && cart.appliedCoupon.toUpperCase() === c.code.toUpperCase()) continue;
    // A minimum order we can see and the cart misses rules the coupon out entirely.
    if (typeof c.minOrder === "number" && cart.bill.itemTotal < c.minOrder && c.discountAmount === undefined) continue;
    const { savings, basis } = couponSavings(c, cart.bill.itemTotal);
    const candidate: CouponSuggestion = {
      kind: "coupon",
      id: `coupon:${c.code}`,
      savings,
      source,
      code: c.code,
      title: c.title,
      description: c.description,
      basis,
    };
    if (!best) best = candidate;
    else if ((candidate.savings ?? -1) > (best.savings ?? -1)) best = candidate;
  }
  return best;
}

/**
 * Swap + coupon: the best swap, then the best coupon whose terms we can read
 * (flat or percent, with its minimum order) on the cheaper cart's item total.
 * A server-reported discount is for the current cart, so it doesn't count here.
 */
export function swapThenCoupon(
  cart: FoodCart,
  swaps: SwapSuggestion[],
  coupons: Coupon[],
  sources: { menu: Provenance; coupons: Provenance },
): SwapCouponSuggestion | null {
  const swap = [...swaps].sort((a, b) => (b.savings ?? 0) - (a.savings ?? 0))[0];
  if (!swap || swap.savings === null) return null;
  const itemTotal = rupees(cart.bill.itemTotal - swap.savings);
  let best: CouponSuggestion | null = null;
  for (const c of coupons) {
    if (!c.code || c.applicable === false) continue;
    if (cart.appliedCoupon && cart.appliedCoupon.toUpperCase() === c.code.toUpperCase()) continue;
    const { savings, basis } = couponSavings({ ...c, discountAmount: undefined }, itemTotal);
    if (savings === null || savings <= 0) continue;
    if (!best || savings > (best.savings ?? 0)) {
      best = { kind: "coupon", id: `coupon:${c.code}`, savings, source: sources.coupons, code: c.code, title: c.title, description: c.description, basis };
    }
  }
  if (!best) return null;
  return {
    kind: "swap+coupon",
    id: `swap+coupon:${swap.toItemId}+${best.code}`,
    savings: rupees(swap.savings + (best.savings ?? 0)),
    source: sources.menu,
    swap,
    coupon: best,
  };
}

export function findInstamartAlternatives(
  cart: FoodCart,
  matches: Record<string, InstamartProduct[]>,
  source: Provenance,
): InstamartSuggestion[] {
  const out: InstamartSuggestion[] = [];
  for (const line of cart.lines) {
    const products = matches[line.itemId] ?? [];
    let best: InstamartSuggestion | null = null;
    for (const p of products) {
      if (p.inStock === false || !(p.price > 0)) continue;
      if (sharedTokens(line.name, p.name).length === 0 && meaningfulTokens(line.name).length > 0) continue;
      const savings = rupees(line.lineTotal - p.price);
      if (savings < RULES.minInstamartSaving) continue;
      if (!best || savings > (best.savings ?? 0)) {
        best = {
          kind: "instamart",
          scope: "line",
          id: `instamart:${line.itemId}->${p.id}`,
          savings,
          source,
          forItemId: line.itemId,
          forName: line.name,
          dishLineTotal: line.lineTotal,
          productId: p.id,
          productName: p.name,
          productPrice: p.price,
          quantityLabel: p.quantityLabel,
        };
      }
    }
    if (best) out.push(best);
  }
  return out;
}

/** One Instamart product instead of the whole delivery cart: saves cart to-pay minus its price. */
export function cartInstamartAlternative(cart: FoodCart, products: InstamartProduct[], source: Provenance): InstamartSuggestion | null {
  const toPay = rupees(cart.bill.toPay);
  let best: InstamartSuggestion | null = null;
  for (const p of products) {
    if (p.inStock === false || !(p.price > 0)) continue;
    const savings = rupees(toPay - p.price);
    if (savings < RULES.minInstamartSaving) continue;
    if (!best || savings > (best.savings ?? 0)) {
      best = {
        kind: "instamart",
        scope: "cart",
        id: `instamart:cart->${p.id}`,
        savings,
        source,
        forItemId: "*",
        forName: "delivery cart",
        dishLineTotal: toPay,
        productId: p.id,
        productName: p.name,
        productPrice: p.price,
        quantityLabel: p.quantityLabel,
      };
    }
  }
  return best;
}

export function rankSuggestions(list: Suggestion[]): Suggestion[] {
  return [...list]
    .sort((a, b) => {
      const sa = a.savings ?? -1;
      const sb = b.savings ?? -1;
      if (sb !== sa) return sb - sa;
      return a.id.localeCompare(b.id); // stable, deterministic tie-break
    })
    .slice(0, RULES.maxSuggestions);
}

export function checkCart(input: CartCheckInput): CartCheckResult {
  const { today, pot, ledger, cart } = input;
  const cartTotal = rupees(cart.bill.toPay);
  const potBefore = forecastPot(pot, ledger, today);
  const potAfter = forecastPot(pot, ledger, today, cartTotal);

  const swaps = findSwaps(cart, input.menu, input.sources.menu);
  const coupon = bestCoupon(cart, input.coupons, input.sources.coupons);
  const combo = swapThenCoupon(cart, swaps, input.coupons, input.sources);
  const suggestions = rankSuggestions([
    ...(combo ? [combo] : []),
    ...swaps,
    ...(coupon ? [coupon] : []),
    ...findInstamartAlternatives(cart, input.instamartMatches, input.sources.instamart),
    ...(() => {
      const whole = cartInstamartAlternative(cart, input.instamartCartMatches ?? [], input.sources.instamart);
      return whole ? [whole] : [];
    })(),
  ]);

  const best = suggestions[0] ?? null;
  const bestTotal = best && best.savings !== null ? rupees(cartTotal - best.savings) : null;
  const potAfterBest = bestTotal !== null ? forecastPot(pot, ledger, today, bestTotal) : null;
  const onTrack = (amount: number) => (input.pots ? dayCheck(input.pots, ledger, today, { pot: pot.id, amount }).onTrack : null);

  return {
    verdict: verdictFor(cartTotal, potBefore),
    cartTotal,
    potBefore,
    potAfter,
    suggestions,
    best,
    potAfterBest,
    daysAfterToday: daysBetween(today, monthEnd(today)),
    onTrackAsIs: onTrack(cartTotal),
    onTrackAfterBest: bestTotal !== null ? onTrack(bestTotal) : null,
  };
}
