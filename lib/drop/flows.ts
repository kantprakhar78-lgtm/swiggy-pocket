import "server-only";
import { randomUUID } from "node:crypto";
import { checkCart, type DropOffer, type Suggestion } from "@/lib/money/cartCheck";
import { optimiseGroup, oneStop, parseCravings, type FriendOrder, type GroupPlan, type OneStopResult } from "@/lib/money/onestop";
import { rupees } from "@/lib/money/format";
import { instamartQueryFor, isLateNight, isSnackOrDrink, looksPackaged } from "@/lib/money/text";
import type { Coupon, InstamartProduct, MenuItem, Restaurant } from "@/lib/money/types";
import { cartCheckBrief, type CartCheckBrief } from "@/lib/copilot/brief";
import { isDemo } from "@/lib/demo/visitor";
import {
  applyCoupon,
  flushCart,
  FOOD_ORDER_CAP,
  getActiveOrders,
  getAddresses,
  getCart,
  getMenuPages,
  listCoupons,
  placeOrder,
  searchRestaurants,
  setCartItems,
  trackOrder,
  type ActiveOrder,
  type AddressBook,
  type FoodCartView,
  type Menu,
  type PlacedOrder,
} from "@/lib/swiggy/food";
import { addToInstamartCart, getInstamartAddresses, searchProducts, type InstamartRef } from "@/lib/swiggy/instamart";
import { SwiggyAuthRequired, SwiggyToolError } from "@/lib/swiggy/mcp";
import { caches, dropsElapsedMs, journey, resetChecks, type AttachedCart, type CheckRecord } from "./session";
import { hourIST, loadState, nowMs, today, updateState } from "./state";
import { CAMPUS, departure, dropFeePerPerson, dropsAt, nextOpenDrop, ridersFor, slotById, TYPICAL_DELIVERY_FEE, type DropDeparture, type DropStatus } from "./drops";
import { clampGangSize, friendLabels, gangProgress, gangRecap, type GangProgress, type GangRecap } from "./gang";
import { hostelInsights, type HostelInsights } from "./insights";
import { GANG_DROPS, hostelOrders } from "./seed";

export class DropError extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Addresses (cached: Swiggy asks clients not to re-fetch on every turn)
// ---------------------------------------------------------------------------

const ADDRESS_TTL = 30 * 60_000;

export async function foodAddresses(refresh = false): Promise<{ book: AddressBook; selectedId?: string }> {
  const c = caches();
  const cached = c.addresses.food;
  if (!cached || refresh || Date.now() - cached.fetchedAt > ADDRESS_TTL) {
    c.addresses.food = { book: await getAddresses(), fetchedAt: Date.now() };
  }
  const book = c.addresses.food!.book;
  const j = journey();
  const selected = j.selectedAddress.food;
  const selectedId = book.addresses.some((a) => a.id === selected)
    ? selected
    : (book.defaultId ?? book.addresses[0]?.id);
  j.selectedAddress.food = selectedId;
  return { book, selectedId };
}

export async function selectFoodAddress(id: string) {
  const { book } = await foodAddresses();
  if (!book.addresses.some((a) => a.id === id)) throw new DropError("Unknown address");
  journey().selectedAddress.food = id;
  journey().selectedAddress.instamart = undefined; // re-match on Instamart
}

export async function foodAddressId(): Promise<string> {
  const { selectedId } = await foodAddresses();
  if (!selectedId) throw new DropError("No saved Swiggy address. Add one in the Swiggy app first.");
  return selectedId;
}

/** Instamart has its own address IDs: match the Food address by its text, else Instamart's default. */
export async function instamartAddressId(): Promise<string> {
  const j = journey();
  const c = caches();
  if (j.selectedAddress.instamart) return j.selectedAddress.instamart;
  const cached = c.addresses.instamart;
  const book =
    cached && Date.now() - cached.fetchedAt < ADDRESS_TTL ? cached.book : await getInstamartAddresses();
  c.addresses.instamart = { book, fetchedAt: Date.now() };
  const foodLine = c.addresses.food?.book.addresses.find((a) => a.id === j.selectedAddress.food)?.line;
  const match = foodLine ? book.addresses.find((a) => a.line === foodLine) : undefined;
  const id = match?.id ?? book.defaultId ?? book.addresses[0]?.id;
  if (!id) throw new DropError("No saved Instamart address. Add one in the Swiggy app first.");
  j.selectedAddress.instamart = id;
  return id;
}

// ---------------------------------------------------------------------------
// Menu cache
// ---------------------------------------------------------------------------

const MENU_TTL = 10 * 60_000;

export async function menuFor(restaurantId: string, addressId: string): Promise<Menu> {
  const menus = caches().menus;
  const hit = menus.get(restaurantId);
  if (hit && Date.now() - hit.fetchedAt < MENU_TTL) return hit.menu;
  const menu = await getMenuPages(addressId, restaurantId, 2);
  menus.set(restaurantId, { menu, fetchedAt: Date.now() });
  return menu;
}

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

interface CartRestaurant {
  id: string;
  name?: string;
}

function cartRestaurant(cart: FoodCartView): CartRestaurant | undefined {
  if (cart.restaurantId) return { id: cart.restaurantId, name: cart.restaurantName };
  return journey().cartRestaurant;
}

export async function currentCart(): Promise<FoodCartView> {
  const addressId = await foodAddressId();
  const known = journey().cartRestaurant;
  const cart = await getCart(addressId, known?.name);
  if (!cart.restaurantId && known && !cart.empty) {
    cart.restaurantId = known.id;
    cart.restaurantName ??= known.name;
  }
  rememberFees(cart);
  return cart;
}

/** Fees on one order (delivery + platform + packaging + taxes), from the last real cart Swiggy priced. */
function rememberFees(cart: FoodCartView) {
  if (cart.empty) return;
  const b = cart.bill;
  const fees = (b.deliveryFee ?? 0) + (b.platformFee ?? 0) + (b.packagingFee ?? 0) + (b.taxesAndCharges ?? 0);
  if (fees > 0) caches().lastCartFees = { amount: rupees(fees), deliveryFee: b.deliveryFee, at: Date.now() };
}

/** Typical fees on one student order when no cart has been priced yet: ₹32 delivery + ₹20 platform, packaging and GST. */
export const TYPICAL_ORDER_FEES = 52;

export function feesEstimate(): { amount: number; source: "last-cart" | "typical" } {
  const last = caches().lastCartFees;
  return last ? { amount: last.amount, source: "last-cart" } : { amount: TYPICAL_ORDER_FEES, source: "typical" };
}

export async function setCart(
  restaurant: CartRestaurant,
  items: Array<{ itemId: string; quantity: number }>,
): Promise<FoodCartView> {
  const addressId = await foodAddressId();
  const wanted = items.filter((i) => i.quantity > 0);
  if (wanted.length === 0) {
    await flushCart();
    journey().cartRestaurant = undefined;
    resetChecks();
    return currentCart();
  }
  if (journey().cartRestaurant?.id !== restaurant.id) resetChecks(); // new restaurant replaces the cart
  journey().cartRestaurant = { id: restaurant.id, name: restaurant.name };
  const cart = await setCartItems(addressId, restaurant, wanted);
  // update_food_cart can answer with a partial payload; read the live cart for totals.
  return cart.empty || cart.bill.toPay === undefined ? currentCart() : withRestaurant(cart, restaurant);
}

function withRestaurant(cart: FoodCartView, r: CartRestaurant): FoodCartView {
  return { ...cart, restaurantId: cart.restaurantId ?? r.id, restaurantName: cart.restaurantName ?? r.name };
}

// ---------------------------------------------------------------------------
// AI cart check: live cart + menu + coupons + Instamart -> deterministic check
// ---------------------------------------------------------------------------

export interface CartCheckResponse extends Omit<CheckRecord, "createdAt" | "imRefs"> {
  brief: CartCheckBrief;
  imAvailable: boolean;
  notes: string[];
}

const MAX_CHECKS = 3;

/** The open drop you could still join, with the fee per person once you're in (your order counts too). */
export async function dropOfferFor(cart: FoodCartView): Promise<DropOffer | null> {
  const fee = cart.bill.deliveryFee;
  if (fee === undefined || !(fee > 0)) return null;
  const j = journey();
  const open = nextOpenDrop(dropsAt(today(), nowMs(), { amount: fee, source: "cart" }, { joinedId: j.joinedDrop?.id, elapsedMs: dropsElapsedMs() }));
  if (!open) return null;
  // The offer is priced at the drop's usual size at close (you included): "₹24 cheaper" is ₹32 -> ₹8.
  // The Drops tab shows the live count, which ticks up to the same number.
  const usual = slotById(open.id)?.usualOrders ?? open.joined + 1;
  const withYou = usual; // joining takes one of the drop's usual orders: the count never goes past it
  const state = await loadState();
  const gang = gangProgress(state.gang, slotById(open.id)?.usualGang ?? 0, true);
  return {
    id: open.id,
    timeLabel: open.timeLabel,
    closesLabel: open.closesLabel,
    joined: withYou,
    feeEach: dropFeePerPerson(fee, withYou),
    riders: ridersFor(withYou),
    gang: gang ? { inDrop: gang.withYou, rate: gang.qualifiesWithYou ? gang.rate : 0 } : null,
  };
}

export async function runCartCheck(opts: { drops?: boolean } = {}): Promise<CartCheckResponse> {
  const addressId = await foodAddressId();
  const cart = await currentCart();
  if (cart.empty) throw new DropError("Your Swiggy cart is empty. Add a dish first.");
  const restaurant = cartRestaurant(cart);
  if (!restaurant) throw new DropError("Couldn't tell which restaurant this cart is from. Re-add a dish.");

  const notes: string[] = [];
  const menu = await menuFor(restaurant.id, addressId);
  const coupons = await listCoupons(addressId, restaurant.id);

  // Instamart: per dish for packaged-looking lines (at most two searches), plus
  // one "snack box" search to replace the whole cart when it is late night
  // (10 pm-4 am) or every line is a snack or a drink. One search at a time.
  const instamartMatches: Record<string, InstamartProduct[]> = {};
  let instamartCartMatches: InstamartProduct[] = [];
  let imAvailable = true;
  const packaged = cart.lines.filter((l) => looksPackaged(l.name)).slice(0, 2);
  const category = (itemId: string) => menu.items.find((m) => m.id === itemId)?.category;
  const lateNight = isLateNight(hourIST());
  const snackCart = cart.lines.length > 0 && cart.lines.every((l) => isSnackOrDrink(l.name, l.category ?? category(l.itemId)));
  if (packaged.length || lateNight || snackCart) {
    try {
      const imAddress = await instamartAddressId();
      for (const line of packaged) {
        const products = await searchProducts(imAddress, instamartQueryFor(line.name));
        instamartMatches[line.itemId] = products.slice(0, 8);
      }
      if (lateNight || snackCart) {
        instamartCartMatches = (await searchProducts(imAddress, "snack box")).slice(0, 4);
        notes.push(lateNight ? "It's after 10 pm, so the smart cart looked for a snack box on Instamart." : "Snacks and drinks only, so the smart cart looked for a snack box on Instamart.");
      }
    } catch (err) {
      imAvailable = false;
      notes.push(
        err instanceof SwiggyAuthRequired ? "Instamart isn't connected, so no Instamart alternatives." : `Instamart: ${(err as Error).message}`,
      );
    }
  }

  const result = checkCart({
    cart,
    menu: menu.items,
    coupons,
    instamartMatches,
    instamartCartMatches,
    drop: opts.drops === false ? null : await dropOfferFor(cart),
    sources: {
      menu: { server: "food", tool: "get_restaurant_menu" },
      coupons: { server: "food", tool: "fetch_food_coupons" },
      instamart: { server: "instamart", tool: "search_products" },
    },
  });
  const brief = cartCheckBrief(result, cart);
  // Keep the Instamart variant ref of each offered product, so taking the move needs no new search.
  const imRefs: Record<string, InstamartRef> = {};
  for (const sug of result.suggestions) {
    if (sug.kind !== "instamart") continue;
    const pool = sug.scope === "cart" ? instamartCartMatches : instamartMatches[sug.forItemId];
    const p = pool?.find((x) => x.id === sug.productId);
    if (p?.addRef) imRefs[p.id] = p.addRef as InstamartRef;
  }
  const j = journey();
  const id = `chk_${++j.seq}_${randomUUID().slice(0, 8)}`;
  j.checks = [
    ...j.checks.filter((c) => Date.now() - c.createdAt < 30 * 60_000),
    { id, createdAt: Date.now(), cart, result, imRefs },
  ].slice(-MAX_CHECKS);
  return { id, cart, result, brief, imAvailable, notes };
}

export function getCheck(id: string): CheckRecord & { brief: CartCheckBrief } {
  const c = journey().checks.find((x) => x.id === id);
  if (!c) throw new DropError("That cart check expired. Run it again.", 404);
  return { ...c, brief: cartCheckBrief(c.result, c.cart) };
}

// ---------------------------------------------------------------------------
// Taking a suggested move (all real Swiggy calls)
// ---------------------------------------------------------------------------

export interface MoveOutcome {
  kind: Suggestion["kind"];
  ok: boolean;
  message: string;
  /** Real saving, measured from Swiggy's own totals before and after. */
  saved?: number;
  cart: FoodCartView;
  instamartCartToPay?: number;
}

export async function applyMove(checkId: string, suggestionId: string): Promise<MoveOutcome> {
  const check = getCheck(checkId);
  const move = check.result.suggestions.find((x) => x.id === suggestionId) ?? (check.result.drop?.id === suggestionId ? check.result.drop : undefined);
  if (!move) throw new DropError("Unknown suggestion");
  const addressId = await foodAddressId();
  const before = await currentCart();
  const restaurant = cartRestaurant(before) ?? { id: check.cart.restaurantId ?? "", name: check.cart.restaurantName };
  if (!restaurant.id) throw new DropError("Couldn't tell which restaurant this cart is from.");
  const items = before.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity }));

  const doSwap = async (swap: Extract<Suggestion, { kind: "swap" }>) => {
    const line = items.find((i) => i.itemId === swap.fromItemId);
    if (!line) throw new DropError(`${swap.fromName} is no longer in your cart.`);
    const next = items.filter((i) => i.itemId !== swap.fromItemId);
    const existing = next.find((i) => i.itemId === swap.toItemId);
    if (existing) existing.quantity += line.quantity;
    else next.push({ itemId: swap.toItemId, quantity: line.quantity });
    const after = await setCart(restaurant, next);
    const saved = rupees(before.bill.toPay - after.bill.toPay);
    return { after, saved };
  };

  if (move.kind === "swap") {
    const { after, saved } = await doSwap(move);
    return { kind: "swap", ok: true, saved, cart: after, message: `Swapped ${move.fromName} for ${move.toName}.` };
  }

  if (move.kind === "swap+coupon") {
    // Swap first (the coupon's minimum order is checked on the cheaper cart), then the coupon.
    const { after: swapped, saved: swapSaved } = await doSwap(move.swap);
    const r = await applyCoupon(addressId, move.coupon.code, swapped.cartId);
    const after = await currentCart();
    if (!r.applied) {
      return {
        kind: "swap+coupon",
        ok: true,
        saved: swapSaved,
        cart: after,
        message: `Swapped ${move.swap.fromName} for ${move.swap.toName}, but Swiggy didn't apply ${move.coupon.code}${r.message ? `: ${r.message}` : "."}`,
      };
    }
    const couponSaved = rupees(r.discount ?? 0);
    return {
      kind: "swap+coupon",
      ok: true,
      saved: rupees(swapSaved + couponSaved),
      cart: after,
      message: `Swapped to ${move.swap.toName} and applied ${move.coupon.code}.`,
    };
  }

  if (move.kind === "drop") {
    // SIMULATED drop; the cart attached to it is the real Swiggy cart, which stays yours to order.
    const joined = await joinDrop(move.dropId, before);
    return {
      kind: "drop",
      ok: true,
      saved: move.savings ?? undefined,
      cart: before,
      message: `You're in the ${move.dropTime} gate drop at ${CAMPUS.gate} (simulated): ${joined.position} orders, delivery ₹${move.feeEach} each instead of ₹${move.deliveryFee}.`,
    };
  }

  if (move.kind === "coupon") {
    const r = await applyCoupon(addressId, move.code, before.cartId);
    const after = await currentCart();
    if (!r.applied) {
      return { kind: "coupon", ok: false, cart: after, message: r.message ?? `Swiggy didn't apply ${move.code} to this cart.` };
    }
    const saved = rupees(r.discount ?? 0);
    return { kind: "coupon", ok: true, saved, cart: after, message: `${move.code} applied.` };
  }

  // Instamart instead: drop the dish from the food cart, add the product to the Instamart cart.
  const ref = check.imRefs?.[move.productId];
  if (!ref) throw new DropError("That Instamart product is no longer available. Run the check again.");
  const imCart = await addToInstamartCart(await instamartAddressId(), ref, 1);
  const remaining = move.scope === "cart" ? [] : items.filter((i) => i.itemId !== move.forItemId);
  const after = await setCart(restaurant, remaining);
  const saved = rupees(before.bill.toPay - after.bill.toPay - move.productPrice);
  return {
    kind: "instamart",
    ok: true,
    saved,
    cart: after,
    instamartCartToPay: imCart.toPay ?? imCart.total,
    message:
      move.scope === "cart"
        ? `${move.productName} is in your Instamart cart; the delivery cart is cleared.`
        : `${move.productName} is in your Instamart cart; ${move.forName} is out of the food cart.`,
  };
}

// ---------------------------------------------------------------------------
// Placing the order (real; gated; never retried)
// ---------------------------------------------------------------------------

/** ALLOW_REAL_ORDER=true (or the older SWIGGY_ALLOW_ORDER_PLACEMENT=true) lets Hostel Drop place real orders. Off by default. */
export function orderPlacementEnabled(): boolean {
  if (isDemo()) return false;
  return process.env.ALLOW_REAL_ORDER === "true" || process.env.SWIGGY_ALLOW_ORDER_PLACEMENT === "true";
}

export function pickPaymentMethod(methods: string[]): string | undefined {
  // Hostel Drop only places Cash on Delivery orders; UPI needs Swiggy's payment flow.
  return methods.find((m) => /^(cash|cod)$/i.test(m)) ?? methods.find((m) => /cash|cod/i.test(m));
}

export interface OrderOutcome {
  status: "placed" | "uncertain" | "ready";
  order?: PlacedOrder;
  activeOrders?: ActiveOrder[];
  message: string;
}

export async function placeFoodOrder(confirmedToPay: number): Promise<OrderOutcome> {
  const addressId = await foodAddressId();
  // Refresh the cart right before placing (Swiggy: totals can change).
  const cart = await currentCart();
  if (cart.empty) throw new DropError("Your cart is empty.");
  if (!orderPlacementEnabled()) {
    // ALLOW_REAL_ORDER is off: stop here. The cart is real and priced; nothing is ordered.
    return { status: "ready", message: "Order ready to place (demo mode). Nothing was ordered or charged." };
  }
  if (cart.bill.toPay > FOOD_ORDER_CAP) {
    throw new DropError(`Swiggy MCP orders are capped at ₹${FOOD_ORDER_CAP}. Remove something first.`);
  }
  if (Math.abs(cart.bill.toPay - confirmedToPay) > 0.5) {
    throw new DropError(`The total changed to ₹${cart.bill.toPay}. Check it and confirm again.`, 409);
  }
  const method = pickPaymentMethod(cart.availablePaymentMethods) ?? (cart.availablePaymentMethods.length ? undefined : "Cash");
  if (!method) throw new DropError("Cash on delivery isn't available for this cart. Pay in the Swiggy app instead.");

  let order: PlacedOrder;
  try {
    order = await placeOrder(addressId, method);
  } catch (err) {
    // Never retry: check whether it went through instead.
    if (err instanceof SwiggyToolError || err instanceof SwiggyAuthRequired) throw err;
    let activeOrders: ActiveOrder[] = [];
    try {
      activeOrders = await getActiveOrders(addressId);
    } catch {
      /* report uncertainty below */
    }
    return {
      status: "uncertain",
      activeOrders,
      message: activeOrders.length
        ? "The order call didn't answer cleanly, but Swiggy shows an active order. Check it before trying again."
        : "The order call didn't answer cleanly and Swiggy shows no active order. Check the Swiggy app before trying again.",
    };
  }

  const j = journey();
  // LIVE tracking after the drop uses this order's id (track_food_order).
  if (order.orderId) j.lastOrder = { orderId: order.orderId, restaurant: order.restaurantName ?? cart.restaurantName };
  resetChecks();
  j.cartRestaurant = undefined;
  return {
    status: "placed",
    order,
    message: "Order placed. You can pay in the Swiggy app any time until delivery, or on delivery.",
  };
}

// ---------------------------------------------------------------------------
// Tracking (polled no faster than every 10 s per order)
// ---------------------------------------------------------------------------

const g3 = globalThis as unknown as { __dropTrack?: Map<string, { at: number; orders: ActiveOrder[] }> };
const trackCache = (g3.__dropTrack ??= new Map());

export async function track(orderId: string): Promise<{ orders: ActiveOrder[]; cached: boolean; nextPollMs: number }> {
  const hit = trackCache.get(orderId);
  if (hit && Date.now() - hit.at < 10_000) return { orders: hit.orders, cached: true, nextPollMs: 10_000 - (Date.now() - hit.at) };
  const orders = await trackOrder(orderId);
  trackCache.set(orderId, { at: Date.now(), orders });
  return { orders, cached: false, nextPollMs: 15_000 };
}

// ---------------------------------------------------------------------------
// One-Stop Cart and the group optimiser (real search + menus + coupons)
// ---------------------------------------------------------------------------

const PER_CRAVING = 3;
const MAX_MENUS = 6;

async function searchAndMenus(cravings: string[]) {
  const addressId = await foodAddressId();
  const searches: Record<string, Restaurant[]> = {};
  for (const c of cravings) searches[c] = (await searchRestaurants(addressId, c)).slice(0, PER_CRAVING);
  const ids: string[] = [];
  for (const c of cravings) for (const r of searches[c]) if (!ids.includes(r.id)) ids.push(r.id);
  const menus: Record<string, MenuItem[]> = {};
  for (const id of ids.slice(0, MAX_MENUS)) menus[id] = (await menuFor(id, addressId)).items;
  return { addressId, searches, menus };
}

export interface OneStopResponse extends OneStopResult {
  feesSource: "last-cart" | "typical";
}

export async function oneStopSearch(text: string, maxTotal?: number | null): Promise<OneStopResponse> {
  const parsed = parseCravings(text);
  if (!parsed.cravings.length) throw new DropError("Tell us what you're craving, e.g. pizza + butter paneer.");
  const { searches, menus } = await searchAndMenus(parsed.cravings);
  const fees = feesEstimate();
  const result = oneStop({ cravings: parsed.cravings, maxTotal: maxTotal ?? parsed.maxTotal, searches, menus, feesEach: fees.amount });
  return { ...result, feesSource: fees.source };
}

export interface GroupResponse {
  plan: GroupPlan | null;
  feesSource: "last-cart" | "typical";
}

export async function groupOptimise(orders: FriendOrder[]): Promise<GroupResponse> {
  const clean = orders
    .map((o) => ({ person: o.person.slice(0, 20), craving: o.craving.trim().toLowerCase() }))
    .filter((o) => o.craving)
    .slice(0, 8);
  if (clean.length < 2) throw new DropError("Add at least two friends' dishes.");
  const cravings = Array.from(new Set(clean.map((o) => o.craving)));
  const { addressId, searches, menus } = await searchAndMenus(cravings);
  const fees = feesEstimate();
  // Coupons only for restaurants that can cover everyone.
  const covering = oneStop({ cravings, searches, menus, feesEach: fees.amount }).options;
  const coupons: Record<string, Coupon[]> = {};
  for (const o of covering) coupons[o.restaurant.id] = await listCoupons(addressId, o.restaurant.id);
  return { plan: optimiseGroup({ orders: clean, searches, menus, coupons, feesEach: fees.amount }), feesSource: fees.source };
}

/** "Add all to cart": one real update_food_cart call (it replaces the cart), then the coupon if there is one. */
export async function addAllToCart(
  restaurant: { id: string; name?: string },
  items: Array<{ itemId: string; quantity: number }>,
  coupon?: string,
): Promise<{ cart: FoodCartView; couponApplied: boolean | null; message?: string }> {
  if (!items.length) throw new DropError("Nothing to add.");
  let cart = await setCart(restaurant, items);
  let couponApplied: boolean | null = null;
  let message: string | undefined;
  if (coupon) {
    const r = await applyCoupon(await foodAddressId(), coupon, cart.cartId);
    couponApplied = r.applied;
    if (!r.applied) message = r.message ?? `Swiggy didn't apply ${coupon}.`;
    cart = await currentCart();
  }
  return { cart, couponApplied, message };
}

// ---------------------------------------------------------------------------
// Gate Drops (SIMULATED schedule and counts; the fee and your cart are real)
// ---------------------------------------------------------------------------

/** The delivery fee a drop shares: your real Swiggy cart's, else the last one Swiggy priced, else typical. */
async function dropFeeBasis(): Promise<{ amount: number; source: "cart" | "typical"; cart: FoodCartView | null }> {
  try {
    const cart = await currentCart();
    if (!cart.empty && cart.bill.deliveryFee) return { amount: cart.bill.deliveryFee, source: "cart", cart };
    const last = caches().lastCartFees?.deliveryFee;
    if (last) return { amount: last, source: "cart", cart };
    return { amount: TYPICAL_DELIVERY_FEE, source: "typical", cart };
  } catch (err) {
    if (err instanceof SwiggyAuthRequired) return { amount: TYPICAL_DELIVERY_FEE, source: "typical", cart: null };
    throw err;
  }
}

function attach(cart: FoodCartView | null): AttachedCart | null {
  if (!cart || cart.empty) return null;
  const b = cart.bill;
  return {
    restaurant: cart.restaurantName ?? journey().cartRestaurant?.name ?? "Your restaurant",
    items: cart.lines.map((l) => ({ name: l.name, quantity: l.quantity })),
    allIn: rupees(b.toPay),
    itemTotal: rupees(b.itemTotal),
    discount: rupees(b.discount ?? 0),
    deliveryFee: rupees(b.deliveryFee ?? 0),
    coupon: cart.appliedCoupon,
  };
}

export interface DropCard extends DropStatus {
  /** Gang Pass progress in this drop (SIMULATED gang members), when you have a gang. */
  gang: (GangProgress & { discount: number }) | null;
}

export interface DropsView {
  hostel: string;
  gate: string;
  clock: string;
  drops: DropCard[];
  joined: { id: string; time: string; position: number; cart: AttachedCart | null } | null;
  /** After the demo skips to the drop leaving: riders and the tracker. */
  departed: (DropDeparture & { cart: AttachedCart | null; gang: (GangProgress & { discount: number }) | null; liveOrderId: string | null }) | null;
  feeSource: "cart" | "typical";
  hasCart: boolean;
  /** From the seeded order history of the hostel (counts only, no names). */
  insights: HostelInsights;
}

export async function dropsView(): Promise<DropsView> {
  const j = journey();
  const fee = await dropFeeBasis();
  const state = await loadState();
  const elapsed = dropsElapsedMs();
  const cart = fee.cart && !fee.cart.empty ? fee.cart : null;
  const food = cart ? Math.max(0, cart.bill.itemTotal - (cart.bill.discount ?? 0)) : 0;
  // Joined before you had a cart (or changed it since): the drop carries your current real cart.
  if (j.joinedDrop && !j.dropLeft && cart) j.joinedDrop.cart = attach(cart);
  const gangFor = (slotId: string, youIn: boolean) => {
    const g = gangProgress(state.gang, slotById(slotId)?.usualGang ?? 0, youIn);
    if (!g) return null;
    const attached = j.joinedDrop?.id === slotId ? j.joinedDrop.cart : null;
    const base = attached ? Math.max(0, attached.itemTotal - attached.discount) : food;
    return { ...g, discount: g.qualifiesWithYou ? Math.round(base * g.rate) : 0 };
  };
  const drops = dropsAt(today(), nowMs(), { amount: fee.amount, source: fee.source }, { joinedId: j.joinedDrop?.id, elapsedMs: elapsed }).map((d) => ({
    ...d,
    gang: d.status === "closed" ? null : gangFor(d.id, d.you),
  }));
  let departed: DropsView["departed"] = null;
  if (j.dropLeft && j.joinedDrop) {
    const slot = slotById(j.joinedDrop.id);
    if (slot) {
      const dep = departure(slot, j.joinedDrop.cart?.deliveryFee || fee.amount, j.joinedDrop.position);
      departed = { ...dep, cart: j.joinedDrop.cart, gang: gangFor(slot.id, true), liveOrderId: j.lastOrder?.orderId ?? null };
    }
  }
  return {
    hostel: CAMPUS.hostel,
    gate: CAMPUS.gate,
    clock: new Date(nowMs() + 330 * 60_000).toISOString().slice(11, 16),
    drops,
    joined: j.joinedDrop ? { id: j.joinedDrop.id, time: j.joinedDrop.time, position: j.joinedDrop.position, cart: j.joinedDrop.cart } : null,
    departed,
    feeSource: fee.source,
    hasCart: !!cart,
    insights: hostelInsights(hostelOrders(today())),
  };
}

/** SIMULATED join. Attaches your real Swiggy cart (read now with get_food_cart); the order is still placed on your own cart. */
export async function joinDrop(dropId: string, cart?: FoodCartView): Promise<{ position: number }> {
  const j = journey();
  const fee = cart ? { amount: cart.bill.deliveryFee ?? TYPICAL_DELIVERY_FEE, source: "cart" as const, cart } : await dropFeeBasis();
  const drop = dropsAt(today(), nowMs(), fee, { joinedId: j.joinedDrop?.id, elapsedMs: dropsElapsedMs() }).find((d) => d.id === dropId);
  if (!drop) throw new DropError("Unknown drop");
  if (drop.status !== "open") throw new DropError(`The ${drop.timeLabel} drop isn't open to join.`);
  if (j.joinedDrop?.id === dropId) {
    j.joinedDrop.cart = attach(fee.cart) ?? j.joinedDrop.cart; // re-attach the latest cart
    return { position: j.joinedDrop.position };
  }
  // Your place in the drop decides your rider bundle. Joining while others are still joining: you're the next order.
  const position = Math.min(slotById(dropId)?.usualOrders ?? drop.joined + 1, drop.joined + 1); // you take one of the drop's usual orders
  j.joinedDrop = { id: drop.id, time: drop.timeLabel, position, cart: attach(fee.cart) };
  j.dropLeft = false;
  return { position };
}

export function leaveDrop() {
  const j = journey();
  j.joinedDrop = undefined;
  j.dropLeft = false;
}

/** Demo control: skip ahead to the drop leaving the gate (needs a joined drop). */
export function sendDrop() {
  const j = journey();
  if (!j.joinedDrop) throw new DropError("Join a drop first.");
  j.dropLeft = true;
}

// ---------------------------------------------------------------------------
// Gang Pass (SIMULATED gang; the discount maths is the Drop engine's)
// ---------------------------------------------------------------------------

export interface GangView {
  gang: { size: number; verified: boolean; members: string[] } | null;
  /** Your gang in the next open drop. */
  drop: { id: string; timeLabel: string; closesLabel: string; you: boolean; progress: GangProgress } | null;
  recap: GangRecap | null;
}

export async function gangView(): Promise<GangView> {
  const st = await loadState();
  const j = journey();
  const open = nextOpenDrop(dropsAt(today(), nowMs(), { amount: TYPICAL_DELIVERY_FEE, source: "typical" }, { joinedId: j.joinedDrop?.id, elapsedMs: dropsElapsedMs() }));
  const progress = open ? gangProgress(st.gang, slotById(open.id)?.usualGang ?? 0, open.you) : null;
  return {
    gang: st.gang ? { ...st.gang, members: friendLabels(st.gang.size) } : null,
    drop: open && progress ? { id: open.id, timeLabel: open.timeLabel, closesLabel: open.closesLabel, you: open.you, progress } : null,
    recap: st.gang ? gangRecap(GANG_DROPS, today().slice(0, 7)) : null,
  };
}

export async function registerGang(size: number): Promise<GangView> {
  if (!Number.isFinite(size)) throw new DropError("How many in your gang, you included?");
  await updateState((st) => {
    st.gang = { size: clampGangSize(size), verified: true };
  });
  return gangView();
}

export async function leaveGang(): Promise<GangView> {
  await updateState((st) => {
    st.gang = null;
  });
  return gangView();
}

export { TYPICAL_DELIVERY_FEE };
