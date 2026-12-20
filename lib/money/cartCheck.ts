import { forecastPot, type PotForecast } from "./forecast";
import { rupees } from "./format";
import { meaningfulTokens, sharedTokens } from "./text";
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
  forItemId: string;
  forName: string;
  dishLineTotal: number;
  productId: string;
  productName: string;
  productPrice: number;
  quantityLabel?: string;
}

export type Suggestion = SwapSuggestion | CouponSuggestion | InstamartSuggestion;

export interface CartCheckInput {
  today: string;
  pot: Pot;
  ledger: LedgerEntry[];
  cart: FoodCart;
  menu: MenuItem[];
  coupons: Coupon[];
  /** Instamart search results keyed by cart line itemId. */
  instamartMatches: Record<string, InstamartProduct[]>;
  sources: { menu: Provenance; coupons: Provenance; instamart: Provenance };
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

  const suggestions = rankSuggestions([
    ...findSwaps(cart, input.menu, input.sources.menu),
    ...(() => {
      const c = bestCoupon(cart, input.coupons, input.sources.coupons);
      return c ? [c] : [];
    })(),
    ...findInstamartAlternatives(cart, input.instamartMatches, input.sources.instamart),
  ]);

  const best = suggestions[0] ?? null;
  const potAfterBest =
    best && best.savings !== null ? forecastPot(pot, ledger, today, rupees(cartTotal - best.savings)) : null;

  return {
    verdict: verdictFor(cartTotal, potBefore),
    cartTotal,
    potBefore,
    potAfter,
    suggestions,
    best,
    potAfterBest,
  };
}
