import { daysBetween, monthEnd } from "./dates";
import { forecastPot, type PotForecast } from "./forecast";
import { rupees } from "./format";
import { meaningfulTokens, sharedTokens } from "./text";
import { keepsWeekOnBudget } from "./streaks";
import type { Coupon, FoodCart, InstamartProduct, LedgerEntry, MenuItem, Pot } from "./types";

// Thresholds are product decisions, kept here so they are easy to defend.
export const RULES = {
  /** A swap must save at least this much on the order... */
  minSwapSaving: 20,
  /** ...and the cheaper dish must cost at least this share of the original (no biryani -> raita). */
  minSwapPriceRatio: 0.4,
  /** Instamart alternative must save at least this much versus the dish line. */
  minInstamartSaving: 20,
  /** A dish tagged lighter / high protein is preferred when it costs at most this much more than the plain pick. */
  healthierWithin: 30,
  maxSuggestions: 5,
} as const;

/** Menu tags that mark a healthier dish. */
const HEALTHY_TAGS = ["lighter", "high protein"];
export function healthyTag(m: { tags?: string[] }): string | undefined {
  return m.tags?.find((t) => HEALTHY_TAGS.includes(t.toLowerCase()));
}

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
  /** Set when this is the healthier pick ("lighter", "high protein"). */
  healthier?: string;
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

/** Join the next Hostel Drop: the real delivery fee, shared (the drop itself is simulated). */
export interface DropSuggestion extends SuggestionBase {
  kind: "drop";
  dropId: string;
  /** "8:30 pm" */
  dropTime: string;
  /** "8:15 pm" */
  closes: string;
  deliveryFee: number;
  feeEach: number;
  joined: number;
}

export type Suggestion = SwapSuggestion | CouponSuggestion | InstamartSuggestion | SwapCouponSuggestion | DropSuggestion;

/** The next drop you can join, as the cart check sees it. */
export interface DropOffer {
  id: string;
  timeLabel: string;
  closesLabel: string;
  joined: number;
  feeEach: number;
}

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
  /** All pots, to judge whether the order keeps this week on budget. */
  pots?: Pot[];
  /** The next Hostel Drop, when the student has drops switched on. */
  drop?: DropOffer | null;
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
  /** Can this week still end on budget after this order? (null when pots weren't given) */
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
    const candidates: Array<{ m: MenuItem; savings: number; shared: string[]; tag?: string }> = [];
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
      candidates.push({ m, savings, shared, tag: healthyTag(m) });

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
    if (best) {
      // Prefer a dish tagged lighter / high protein when it costs at most
      // RULES.healthierWithin more than the plain pick (and still saves enough).
      const healthier = candidates
        .filter((c) => c.tag && c.m.price <= best!.toPrice + RULES.healthierWithin && c.m.id !== best!.toItemId)
        .sort((a, b) => a.m.price - b.m.price)[0];
      if (healthier && !healthyTag({ tags: menu.find((x) => x.id === best!.toItemId)?.tags })) {
        best = {
          ...best,
          id: `swap:${line.itemId}->${healthier.m.id}`,
          toItemId: healthier.m.id,
          toName: healthier.m.name,
          toPrice: healthier.m.price,
          savings: healthier.savings,
          matchedOn: healthier.shared.length ? healthier.shared : [`category:${healthier.m.category}`],
          healthier: healthier.tag,
        };
      } else if (healthyTag({ tags: menu.find((x) => x.id === best!.toItemId)?.tags })) {
        best = { ...best, healthier: healthyTag({ tags: menu.find((x) => x.id === best!.toItemId)?.tags }) };
      }
      out.push(best);
    }
  }
  return out;
}

/**
 * Healthier swaps at a similar price: dishes tagged lighter / high protein on
 * the same menu, within RULES.healthierWithin of the cart dish (cheaper or a
 * little dearer), matched like a swap. Skips lines that already have a
 * healthier cheaper swap.
 */
export function findHealthierSwaps(cart: FoodCart, menu: MenuItem[], source: Provenance, already: SwapSuggestion[]): SwapSuggestion[] {
  const inCart = new Set(cart.lines.map((l) => l.itemId));
  const out: SwapSuggestion[] = [];
  for (const line of cart.lines) {
    if (already.some((s) => s.fromItemId === line.itemId && s.healthier)) continue;
    let best: SwapSuggestion | null = null;
    for (const m of menu) {
      const tag = healthyTag(m);
      if (!tag || inCart.has(m.id) || m.inStock === false || m.needsCustomisation || !(m.price > 0)) continue;
      if (Math.abs(m.price - line.unitPrice) > RULES.healthierWithin) continue;
      if (line.isVeg === true && m.isVeg === false) continue;
      const shared = sharedTokens(line.name, m.name);
      const sameCategory = !!line.category && !!m.category && line.category === m.category;
      if (!shared.length && !sameCategory) continue;
      const savings = rupees((line.unitPrice - m.price) * line.quantity);
      if (!best || savings > (best.savings ?? -Infinity)) {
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
          matchedOn: shared.length ? shared : [`category:${m.category}`],
          healthier: tag,
        };
      }
    }
    if (best && !already.some((s) => s.id === best!.id)) out.push(best);
  }
  return out;
}

/** "₹31 cheaper if you join the 8:30 pm drop": the cart's real delivery fee minus the drop's fee per person. */
export function dropMove(cart: FoodCart, drop: DropOffer | null | undefined): DropSuggestion | null {
  const fee = cart.bill.deliveryFee;
  if (!drop || fee === undefined || !(fee > 0)) return null;
  const savings = rupees(fee - drop.feeEach);
  if (savings < 1) return null;
  return {
    kind: "drop",
    id: `drop:${drop.id}`,
    savings,
    source: { server: "food", tool: "get_food_cart" },
    dropId: drop.id,
    dropTime: drop.timeLabel,
    closes: drop.closesLabel,
    deliveryFee: fee,
    feeEach: drop.feeEach,
    joined: drop.joined,
  };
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
  const drop = dropMove(cart, input.drop);
  const suggestions = rankSuggestions([
    ...(combo ? [combo] : []),
    ...swaps,
    ...findHealthierSwaps(cart, input.menu, input.sources.menu, swaps),
    ...(drop ? [drop] : []),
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
  const onTrack = (amount: number) => (input.pots ? keepsWeekOnBudget(input.pots, ledger, today, { pot: pot.id, amount }) : null);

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
