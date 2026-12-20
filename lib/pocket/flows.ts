import "server-only";
import { randomUUID } from "node:crypto";
import { checkCart, type Suggestion } from "@/lib/money/cartCheck";
import { rupees } from "@/lib/money/format";
import { instamartQueryFor, looksPackaged } from "@/lib/money/text";
import type { InstamartProduct, LedgerEntry, PotId } from "@/lib/money/types";
import { cartCheckBrief } from "@/lib/copilot/brief";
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
import { addPendingSaving, resetJourney, session, type CheckRecord } from "./session";
import { loadState, potById, today, updateState } from "./state";

export class PocketError extends Error {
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
  const s = session();
  const cached = s.addresses.food;
  if (!cached || refresh || Date.now() - cached.fetchedAt > ADDRESS_TTL) {
    s.addresses.food = { book: await getAddresses(), fetchedAt: Date.now() };
  }
  const book = s.addresses.food!.book;
  const selected = s.selectedAddress.food;
  const selectedId = book.addresses.some((a) => a.id === selected)
    ? selected
    : (book.defaultId ?? book.addresses[0]?.id);
  s.selectedAddress.food = selectedId;
  return { book, selectedId };
}

export async function selectFoodAddress(id: string) {
  const { book } = await foodAddresses();
  if (!book.addresses.some((a) => a.id === id)) throw new PocketError("Unknown address");
  session().selectedAddress.food = id;
  session().selectedAddress.instamart = undefined; // re-match on Instamart
}

export async function foodAddressId(): Promise<string> {
  const { selectedId } = await foodAddresses();
  if (!selectedId) throw new PocketError("No saved Swiggy address. Add one in the Swiggy app first.");
  return selectedId;
}

/** Instamart has its own address IDs: match the Food address by its text, else Instamart's default. */
export async function instamartAddressId(): Promise<string> {
  const s = session();
  if (s.selectedAddress.instamart) return s.selectedAddress.instamart;
  const cached = s.addresses.instamart;
  const book =
    cached && Date.now() - cached.fetchedAt < ADDRESS_TTL ? cached.book : await getInstamartAddresses();
  s.addresses.instamart = { book, fetchedAt: Date.now() };
  const foodLine = s.addresses.food?.book.addresses.find((a) => a.id === s.selectedAddress.food)?.line;
  const match = foodLine ? book.addresses.find((a) => a.line === foodLine) : undefined;
  const id = match?.id ?? book.defaultId ?? book.addresses[0]?.id;
  if (!id) throw new PocketError("No saved Instamart address. Add one in the Swiggy app first.");
  s.selectedAddress.instamart = id;
  return id;
}

// ---------------------------------------------------------------------------
// Menu cache
// ---------------------------------------------------------------------------

const MENU_TTL = 10 * 60_000;

export async function menuFor(restaurantId: string, addressId: string): Promise<Menu> {
  const s = session();
  const hit = s.menus.get(restaurantId);
  if (hit && Date.now() - hit.fetchedAt < MENU_TTL) return hit.menu;
  const menu = await getMenuPages(addressId, restaurantId, 2);
  s.menus.set(restaurantId, { menu, fetchedAt: Date.now() });
  return menu;
}

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

interface CartRestaurant {
  id: string;
  name?: string;
}
const g = globalThis as unknown as { __pocketCartRestaurant?: CartRestaurant };

function cartRestaurant(cart: FoodCartView): CartRestaurant | undefined {
  if (cart.restaurantId) return { id: cart.restaurantId, name: cart.restaurantName };
  return g.__pocketCartRestaurant;
}

export async function currentCart(): Promise<FoodCartView> {
  const addressId = await foodAddressId();
  const cart = await getCart(addressId, g.__pocketCartRestaurant?.name);
  if (!cart.restaurantId && g.__pocketCartRestaurant && !cart.empty) {
    cart.restaurantId = g.__pocketCartRestaurant.id;
    cart.restaurantName ??= g.__pocketCartRestaurant.name;
  }
  return cart;
}

export async function setCart(
  restaurant: CartRestaurant,
  items: Array<{ itemId: string; quantity: number }>,
): Promise<FoodCartView> {
  const addressId = await foodAddressId();
  const wanted = items.filter((i) => i.quantity > 0);
  if (wanted.length === 0) {
    await flushCart();
    g.__pocketCartRestaurant = undefined;
    resetJourney();
    return currentCart();
  }
  if (g.__pocketCartRestaurant?.id !== restaurant.id) resetJourney(); // new restaurant replaces the cart
  g.__pocketCartRestaurant = restaurant;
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

export interface CartCheckResponse extends Omit<CheckRecord, "createdAt"> {
  imAvailable: boolean;
  notes: string[];
}

const g2 = globalThis as unknown as { __pocketImProducts?: Map<string, InstamartProduct> };
const imProducts = (g2.__pocketImProducts ??= new Map());

export async function runCartCheck(potId: PotId): Promise<CartCheckResponse> {
  const addressId = await foodAddressId();
  const cart = await currentCart();
  if (cart.empty) throw new PocketError("Your Swiggy cart is empty. Add a dish first.");
  const restaurant = cartRestaurant(cart);
  if (!restaurant) throw new PocketError("Couldn't tell which restaurant this cart is from. Re-add a dish.");

  const notes: string[] = [];
  const menu = await menuFor(restaurant.id, addressId);
  const coupons = await listCoupons(addressId, restaurant.id);

  // Instamart: only for packaged-looking lines, at most two searches, one after the other.
  const instamartMatches: Record<string, InstamartProduct[]> = {};
  let imAvailable = true;
  const packaged = cart.lines.filter((l) => looksPackaged(l.name)).slice(0, 2);
  if (packaged.length) {
    try {
      const imAddress = await instamartAddressId();
      for (const line of packaged) {
        const products = await searchProducts(imAddress, instamartQueryFor(line.name));
        instamartMatches[line.itemId] = products.slice(0, 8);
        for (const p of products) imProducts.set(p.id, p);
      }
    } catch (err) {
      imAvailable = false;
      notes.push(
        err instanceof SwiggyAuthRequired ? "Instamart isn't connected, so no Instamart alternatives." : `Instamart: ${(err as Error).message}`,
      );
    }
  }

  const state = await loadState();
  const pot = potById(state, potId);
  const result = checkCart({
    today: today(),
    pot,
    ledger: state.ledger,
    cart,
    menu: menu.items,
    coupons,
    instamartMatches,
    sources: {
      menu: { server: "food", tool: "get_restaurant_menu" },
      coupons: { server: "food", tool: "fetch_food_coupons" },
      instamart: { server: "instamart", tool: "search_products" },
    },
  });
  const brief = cartCheckBrief(result, cart);
  const s = session();
  const id = `chk_${++s.seq}_${randomUUID().slice(0, 8)}`;
  const record: CheckRecord = { id, createdAt: Date.now(), pot: potId, cart, result, brief };
  s.checks.set(id, record);
  for (const [k, v] of s.checks) if (Date.now() - v.createdAt > 30 * 60_000) s.checks.delete(k);
  return { id, pot: potId, cart, result, brief, imAvailable, notes };
}

export function getCheck(id: string): CheckRecord {
  const c = session().checks.get(id);
  if (!c) throw new PocketError("That cart check expired. Run it again.", 404);
  return c;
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
  const move = check.result.suggestions.find((x) => x.id === suggestionId);
  if (!move) throw new PocketError("Unknown suggestion");
  const addressId = await foodAddressId();
  const before = await currentCart();
  const restaurant = cartRestaurant(before) ?? { id: check.cart.restaurantId ?? "", name: check.cart.restaurantName };
  if (!restaurant.id) throw new PocketError("Couldn't tell which restaurant this cart is from.");
  const items = before.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity }));

  if (move.kind === "swap") {
    const line = items.find((i) => i.itemId === move.fromItemId);
    if (!line) throw new PocketError(`${move.fromName} is no longer in your cart.`);
    const next = items.filter((i) => i.itemId !== move.fromItemId);
    const existing = next.find((i) => i.itemId === move.toItemId);
    if (existing) existing.quantity += line.quantity;
    else next.push({ itemId: move.toItemId, quantity: line.quantity });
    const after = await setCart(restaurant, next);
    const saved = rupees(before.bill.toPay - after.bill.toPay);
    addPendingSaving(restaurant.id, "swap", saved);
    return { kind: "swap", ok: true, saved, cart: after, message: `Swapped ${move.fromName} for ${move.toName}.` };
  }

  if (move.kind === "coupon") {
    const r = await applyCoupon(addressId, move.code, before.cartId);
    const after = await currentCart();
    if (!r.applied) {
      return { kind: "coupon", ok: false, cart: after, message: r.message ?? `Swiggy didn't apply ${move.code} to this cart.` };
    }
    const saved = rupees(r.discount ?? 0);
    addPendingSaving(restaurant.id, "coupon", saved);
    return { kind: "coupon", ok: true, saved, cart: after, message: `${move.code} applied.` };
  }

  // Instamart instead: drop the dish from the food cart, add the product to the Instamart cart.
  const product = imProducts.get(move.productId);
  const ref = product?.addRef as InstamartRef | undefined;
  if (!ref) throw new PocketError("That Instamart product is no longer available. Run the check again.");
  const imCart = await addToInstamartCart(await instamartAddressId(), ref, 1);
  const remaining = items.filter((i) => i.itemId !== move.forItemId);
  const after = await setCart(restaurant, remaining);
  const saved = rupees(before.bill.toPay - after.bill.toPay - move.productPrice);
  addPendingSaving(restaurant.id, "instamart", saved);
  return {
    kind: "instamart",
    ok: true,
    saved,
    cart: after,
    instamartCartToPay: imCart.toPay ?? imCart.total,
    message: `${move.productName} is in your Instamart cart; ${move.forName} is out of the food cart.`,
  };
}

// ---------------------------------------------------------------------------
// Placing the order (real; gated; never retried)
// ---------------------------------------------------------------------------

export function orderPlacementEnabled(): boolean {
  return process.env.SWIGGY_ALLOW_ORDER_PLACEMENT === "true";
}

export function pickPaymentMethod(methods: string[]): string | undefined {
  // Pocket only places Cash on Delivery orders; UPI needs Swiggy's payment flow.
  return methods.find((m) => /^(cash|cod)$/i.test(m)) ?? methods.find((m) => /cash|cod/i.test(m));
}

export interface OrderOutcome {
  status: "placed" | "uncertain";
  order?: PlacedOrder;
  activeOrders?: ActiveOrder[];
  ledgerEntry?: LedgerEntry;
  message: string;
}

export async function placeFoodOrder(potId: PotId, confirmedToPay: number): Promise<OrderOutcome> {
  if (!orderPlacementEnabled()) {
    throw new PocketError("Order placement is switched off. Set SWIGGY_ALLOW_ORDER_PLACEMENT=true to place real orders.", 403);
  }
  const addressId = await foodAddressId();
  // Refresh the cart right before placing (Swiggy: totals can change).
  const cart = await currentCart();
  if (cart.empty) throw new PocketError("Your cart is empty.");
  if (cart.bill.toPay > FOOD_ORDER_CAP) {
    throw new PocketError(`Swiggy MCP orders are capped at ₹${FOOD_ORDER_CAP}. Remove something first.`);
  }
  if (Math.abs(cart.bill.toPay - confirmedToPay) > 0.5) {
    throw new PocketError(`The total changed to ₹${cart.bill.toPay}. Check it and confirm again.`, 409);
  }
  const method = pickPaymentMethod(cart.availablePaymentMethods) ?? (cart.availablePaymentMethods.length ? undefined : "Cash");
  if (!method) throw new PocketError("Cash on delivery isn't available for this cart. Pay in the Swiggy app instead.");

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

  const s = session();
  const savings = s.pendingRestaurantId === cart.restaurantId || !s.pendingRestaurantId ? { ...s.pendingSavings } : {};
  const entry: LedgerEntry = {
    id: `order-${order.orderId ?? randomUUID()}`,
    date: today(),
    pot: potId,
    amount: rupees(order.totalAmount ?? cart.bill.toPay),
    label: `${order.restaurantName ?? cart.restaurantName ?? "Swiggy order"}: ${cart.lines.map((l) => `${l.name} x${l.quantity}`).join(", ")}`,
    source: "swiggy-food-order",
    savings: Object.keys(savings).length ? savings : undefined,
    orderId: order.orderId,
  };
  await updateState((st) => {
    st.ledger.push(entry);
  });
  resetJourney();
  g.__pocketCartRestaurant = undefined;
  return {
    status: "placed",
    order,
    ledgerEntry: entry,
    message: "Order placed. You can pay in the Swiggy app any time until delivery, or on delivery.",
  };
}

// ---------------------------------------------------------------------------
// Tracking (polled no faster than every 10 s per order)
// ---------------------------------------------------------------------------

const g3 = globalThis as unknown as { __pocketTrack?: Map<string, { at: number; orders: ActiveOrder[] }> };
const trackCache = (g3.__pocketTrack ??= new Map());

export async function track(orderId: string): Promise<{ orders: ActiveOrder[]; cached: boolean; nextPollMs: number }> {
  const hit = trackCache.get(orderId);
  if (hit && Date.now() - hit.at < 10_000) return { orders: hit.orders, cached: true, nextPollMs: 10_000 - (Date.now() - hit.at) };
  const orders = await trackOrder(orderId);
  trackCache.set(orderId, { at: Date.now(), orders });
  return { orders, cached: false, nextPollMs: 15_000 };
}
