import "server-only";
import type { CartLine, Coupon, FoodCart, MenuItem, Restaurant } from "../money/types";
import { callTool, hasTool } from "./mcp";
import { arr, bool, isObj, normaliseCoupons, num, str, withKey, type Obj } from "./parse";

// Typed adapter for the Swiggy Food MCP server (https://mcp.swiggy.com/food).
// Every function maps one app action onto one real tool; tool names and fields
// follow Swiggy's reference pages and are checked against listTools() at call
// time (callTool refuses a tool the server does not advertise).

export const FOOD_TOOLS = {
  getAddresses: "get_addresses",
  searchRestaurants: "search_restaurants",
  getMenu: "get_restaurant_menu",
  searchMenu: "search_menu",
  updateCart: "update_food_cart",
  getCart: "get_food_cart",
  flushCart: "flush_food_cart",
  listCoupons: "fetch_food_coupons",
  applyCoupon: "apply_food_coupon",
  placeOrder: "place_food_order",
  getOrders: "get_food_orders",
  trackOrder: "track_food_order",
} as const;

/** Swiggy Builders Club v1: hard ₹1000 cap per food order. */
export const FOOD_ORDER_CAP = 1000;

// ---------------------------------------------------------------------------
// Addresses
// ---------------------------------------------------------------------------

export interface Address {
  id: string;
  label: string;
  line: string;
}

export interface AddressBook {
  addresses: Address[];
  defaultId?: string;
}

export function normaliseAddresses(payload: unknown): AddressBook {
  const root = withKey(payload, "addresses");
  const addresses: Address[] = [];
  for (const a of arr(root?.addresses)) {
    if (!isObj(a)) continue;
    const id = str(a.id);
    if (!id) continue;
    addresses.push({
      id,
      label: str(a.addressTag) ?? str(a.addressCategory) ?? "Saved address",
      line: str(a.addressLine) ?? "",
    });
  }
  const resolution = isObj(root?.resolution) ? root.resolution : undefined;
  return { addresses, defaultId: str(resolution?.defaultAddressId) };
}

export async function getAddresses(): Promise<AddressBook> {
  const data = await callTool("food", FOOD_TOOLS.getAddresses, {}, {
    summarize: (d) => `${normaliseAddresses(d).addresses.length} saved addresses`,
  });
  return normaliseAddresses(data);
}

// ---------------------------------------------------------------------------
// Discovery
// ---------------------------------------------------------------------------

export function normaliseRestaurants(payload: unknown): Restaurant[] {
  const root = withKey(payload, "restaurants");
  const out: Restaurant[] = [];
  for (const r of arr(root?.restaurants)) {
    if (!isObj(r)) continue;
    const id = str(r.id);
    const name = str(r.name);
    if (!id || !name) continue;
    const status = str(r.availabilityStatus);
    out.push({
      id,
      name,
      cuisines: arr(r.cuisines).map(str).filter((c): c is string => !!c),
      rating: num(r.avgRating),
      etaMinutes: num(r.deliveryTimeMinutes),
      costForTwo: num(r.costForTwo),
      areaName: str(r.areaName),
      imageUrl: str(r.imageUrl),
      isOpen: status ? status === "OPEN" : undefined,
      offerText: str(r.offer),
      distanceKm: num(r.distanceKm),
      veg: bool(r.veg),
    });
  }
  return out;
}

/** Restaurants for a query. Swiggy's guidance: recommend only OPEN ones. */
export async function searchRestaurants(addressId: string, query: string): Promise<Restaurant[]> {
  const data = await callTool("food", FOOD_TOOLS.searchRestaurants, { addressId, query }, {
    summarize: (d) => {
      const all = normaliseRestaurants(d);
      return `${all.length} restaurants, ${all.filter((r) => r.isOpen !== false).length} open`;
    },
  });
  return normaliseRestaurants(data).filter((r) => r.isOpen !== false);
}

export interface Menu {
  restaurant: { id: string; name: string; isOpen?: boolean; areaName?: string };
  categories: string[];
  items: MenuItem[];
  page: number;
  hasMore: boolean;
}

function menuItem(raw: Obj, category: string): MenuItem | null {
  const id = str(raw.id);
  const name = str(raw.name);
  const price = num(raw.price);
  if (!id || !name || price === undefined) return null;
  const inStock = raw.inStock === undefined ? undefined : bool(raw.inStock);
  return {
    id,
    name,
    price,
    isVeg: bool(raw.isVeg),
    category,
    description: str(raw.description),
    inStock,
    isBestseller: bool(raw.isBestseller),
    tags: arr(raw.tags).map(str).filter((t): t is string => !!t),
    imageUrl: str(raw.imageUrl),
    needsCustomisation: bool(raw.hasVariants) === true,
    addRef: { hasVariants: bool(raw.hasVariants), hasAddons: bool(raw.hasAddons) },
  };
}

export function normaliseMenu(payload: unknown, restaurantId: string): Menu {
  const root = withKey(payload, "categories") ?? {};
  const r = isObj(root.restaurant) ? root.restaurant : {};
  const categories: string[] = [];
  const items: MenuItem[] = [];
  const addCategory = (c: Obj, title: string) => {
    categories.push(title);
    for (const raw of arr(c.items)) {
      if (!isObj(raw)) continue;
      const m = menuItem(raw, title);
      if (m && !items.some((x) => x.id === m.id)) items.push(m);
    }
  };
  // Categories are either flat ({ items }) or nested ({ subcategories: [{ items }] }).
  for (const c of arr(root.categories)) {
    if (!isObj(c)) continue;
    const title = str(c.title) ?? "Menu";
    if (Array.isArray(c.subcategories)) {
      for (const s of c.subcategories) if (isObj(s)) addCategory(s, str(s.title) ?? title);
    } else {
      addCategory(c, title);
    }
  }
  return {
    restaurant: {
      id: str(r.id) ?? restaurantId,
      name: str(r.name) ?? "",
      isOpen: r.isOpen === undefined ? undefined : bool(r.isOpen),
      areaName: str(r.areaName),
    },
    categories,
    items,
    page: num(root.page) ?? 1,
    hasMore: bool(root.hasMore) === true,
  };
}

/** One page of a restaurant's menu (Swiggy pages by category, at most 8 per page). */
export async function getMenu(addressId: string, restaurantId: string, page = 1): Promise<Menu> {
  const data = await callTool("food", FOOD_TOOLS.getMenu, { addressId, restaurantId, page, pageSize: 8 }, {
    summarize: (d) => {
      const m = normaliseMenu(d, restaurantId);
      return `${m.categories.length} categories, ${m.items.length} dishes (page ${m.page}${m.hasMore ? ", more" : ""})`;
    },
  });
  return normaliseMenu(data, restaurantId);
}

/** The first `maxPages` pages merged: enough dishes for the cart check to find swaps. */
export async function getMenuPages(addressId: string, restaurantId: string, maxPages = 2): Promise<Menu> {
  const first = await getMenu(addressId, restaurantId, 1);
  let page = first;
  while (page.hasMore && page.page < maxPages) {
    page = await getMenu(addressId, restaurantId, page.page + 1);
    first.categories.push(...page.categories);
    for (const it of page.items) if (!first.items.some((x) => x.id === it.id)) first.items.push(it);
    first.hasMore = page.hasMore;
  }
  return first;
}

// ---------------------------------------------------------------------------
// Cart
// ---------------------------------------------------------------------------

export interface FoodCartView extends FoodCart {
  cartId?: string;
  itemCount: number;
  /** coupon_discount > 0: Swiggy treats the coupon as applied only then. */
  couponDiscount?: number;
  freeDeliveryApplied?: boolean;
  availablePaymentMethods: string[];
  modifierIssue?: string;
  statusMessage?: string;
  empty: boolean;
}

export function normaliseCart(payload: unknown): FoodCartView {
  const outer = isObj(payload) ? payload : {};
  const cart = withKey(payload, "pricing") ?? withKey(payload, "items") ?? {};
  const pricing = isObj(cart.pricing) ? cart.pricing : {};
  const offers = isObj(cart.offers) ? cart.offers : {};
  const restaurant = isObj(cart.restaurant) ? cart.restaurant : {};

  const lines: CartLine[] = [];
  for (const it of arr(cart.items)) {
    if (!isObj(it)) continue;
    const itemId = str(it.menu_item_id);
    const quantity = num(it.quantity) ?? 0;
    if (!itemId || quantity <= 0) continue;
    const lineTotal = num(it.total) ?? num(it.subtotal) ?? (num(it.final_price) ?? 0) * quantity;
    lines.push({
      itemId,
      name: str(it.name) ?? "Item",
      quantity,
      unitPrice: Math.round((lineTotal / quantity) * 100) / 100,
      lineTotal,
      isVeg: bool(it.is_veg),
    });
  }

  const couponDiscount = num(offers.coupon_discount);
  const couponCode = str(offers.coupon_applied);
  const itemTotal = num(pricing.item_total) ?? lines.reduce((s, l) => s + l.lineTotal, 0);
  const toPay = num(pricing.to_pay) ?? itemTotal;
  const methods = arr(outer.availablePaymentMethods ?? (isObj(outer.data) ? outer.data.availablePaymentMethods : undefined))
    .map(str)
    .filter((m): m is string => !!m);

  return {
    restaurantId: str(restaurant.id),
    restaurantName: str(restaurant.name),
    lines,
    bill: {
      itemTotal,
      deliveryFee: num(pricing.delivery_charge),
      platformFee: num(pricing.platform_fee),
      packagingFee: num(pricing.packaging_charge),
      taxesAndCharges: num(pricing.taxes_and_charges),
      discount: couponDiscount && couponDiscount > 0 ? couponDiscount : undefined,
      toPay,
    },
    appliedCoupon: couponCode && couponDiscount && couponDiscount > 0 ? couponCode : undefined,
    cartId: str(cart.cart_id),
    itemCount: num(cart.item_count) ?? lines.reduce((s, l) => s + l.quantity, 0),
    couponDiscount,
    freeDeliveryApplied: bool(offers.free_delivery_applied),
    availablePaymentMethods: methods,
    modifierIssue: str(cart.modifier_issue) ?? (isObj(cart.modifier_issue) ? JSON.stringify(cart.modifier_issue) : undefined),
    statusMessage: str(outer.statusMessage),
    empty: lines.length === 0,
  };
}

const cartSummary = (d: unknown) => {
  const c = normaliseCart(d);
  return c.empty ? "cart empty" : `${c.itemCount} items, to pay ₹${c.bill.toPay}`;
};

/**
 * Sets the cart to exactly these dishes (quantities are absolute; an omitted
 * dish is removed). One restaurant per cart: a different restaurant replaces it.
 */
export async function setCartItems(
  addressId: string,
  restaurant: { id: string; name?: string },
  items: Array<{ itemId: string; quantity: number }>,
): Promise<FoodCartView> {
  const data = await callTool(
    "food",
    FOOD_TOOLS.updateCart,
    {
      addressId,
      restaurantId: restaurant.id,
      restaurantName: restaurant.name,
      cartItems: items.map((i) => ({ menu_item_id: i.itemId, quantity: i.quantity })),
    },
    { summarize: cartSummary },
  );
  return normaliseCart(data);
}

/**
 * Adds `quantity` of one dish to the live cart (update_food_cart takes the whole
 * list with absolute quantities, so this reads the cart and merges first). A
 * dish from a different restaurant starts a new cart, as in the Swiggy app.
 */
export async function addToCart(
  addressId: string,
  restaurant: { id: string; name?: string },
  itemId: string,
  quantity = 1,
): Promise<FoodCartView> {
  const current = await getCart(addressId, restaurant.name);
  const same = !current.empty && (current.restaurantId ? current.restaurantId === restaurant.id : current.restaurantName === restaurant.name);
  const lines = same ? current.lines.map((l) => ({ itemId: l.itemId, quantity: l.quantity })) : [];
  const hit = lines.find((l) => l.itemId === itemId);
  if (hit) hit.quantity += quantity;
  else lines.push({ itemId, quantity });
  return setCartItems(addressId, restaurant, lines.filter((l) => l.quantity > 0));
}

export async function getCart(addressId: string, restaurantName?: string): Promise<FoodCartView> {
  const data = await callTool("food", FOOD_TOOLS.getCart, { addressId, restaurantName }, { summarize: cartSummary });
  return normaliseCart(data);
}

export async function flushCart(): Promise<void> {
  await callTool("food", FOOD_TOOLS.flushCart, {}, { summarize: () => "cart cleared" });
}

// ---------------------------------------------------------------------------
// Coupons
// ---------------------------------------------------------------------------

/** Coupons Swiggy offers for this restaurant + address (already filtered to the COD path). */
export async function listCoupons(addressId: string, restaurantId: string): Promise<Coupon[]> {
  const data = await callTool("food", FOOD_TOOLS.listCoupons, { addressId, restaurantId }, {
    summarize: (d) => {
      const cs = normaliseCoupons(d);
      return `${cs.length} coupons, ${cs.filter((c) => c.applicable !== false).length} applicable`;
    },
  });
  return normaliseCoupons(data);
}

export interface CouponResult {
  code: string;
  applied: boolean;
  discount?: number;
  toPay?: number;
  message?: string;
}

export async function applyCoupon(addressId: string, couponCode: string, cartId?: string): Promise<CouponResult> {
  const data = await callTool("food", FOOD_TOOLS.applyCoupon, { addressId, couponCode, cartId }, {
    summarize: (d) => {
      const r = readCoupon(d, couponCode);
      return r.applied ? `applied, saves ₹${r.discount}` : (r.message ?? "not applied");
    },
  });
  return readCoupon(data, couponCode);
}

function readCoupon(payload: unknown, code: string): CouponResult {
  const outer = isObj(payload) ? payload : {};
  const d = withKey(payload, "pricing") ?? withKey(payload, "offers") ?? {};
  const pricing = isObj(d.pricing) ? d.pricing : {};
  const offers = isObj(d.offers) ? d.offers : {};
  const discount = num(offers.coupon_discount) ?? num(pricing.coupon_discount);
  return {
    code,
    applied: (discount ?? 0) > 0,
    discount,
    toPay: num(pricing.to_pay),
    message: str(outer.statusMessage),
  };
}

// ---------------------------------------------------------------------------
// Orders
// ---------------------------------------------------------------------------

export interface PlacedOrder {
  orderId?: string;
  status?: string;
  normalizedStatus?: string;
  totalAmount?: number;
  restaurantName?: string;
  estimatedDelivery?: string;
  items: Array<{ name: string; quantity: number }>;
}

export function normaliseOrder(payload: unknown): PlacedOrder {
  const o = withKey(payload, "orderId") ?? (isObj(payload) ? payload : {});
  return {
    orderId: str(o.orderId),
    status: str(o.status),
    normalizedStatus: str(o.normalizedStatus),
    totalAmount: num(o.totalAmount),
    restaurantName: str(o.restaurantName),
    estimatedDelivery: str(o.estimatedDelivery),
    items: arr(o.items)
      .filter(isObj)
      .map((i) => ({ name: str(i.name) ?? "Item", quantity: num(i.quantity) ?? 1 })),
  };
}

/**
 * Places a REAL order. Called exactly once (never retried: Swiggy does not
 * de-duplicate it). The caller must have shown the cart, total and address
 * and got an explicit yes.
 */
export async function placeOrder(addressId: string, paymentMethod: string): Promise<PlacedOrder> {
  const data = await callTool("food", FOOD_TOOLS.placeOrder, { addressId, paymentMethod }, {
    timeoutMs: 90_000,
    summarize: (d) => {
      const o = normaliseOrder(d);
      return `order ${o.status ?? "?"}${o.totalAmount ? `, ₹${o.totalAmount}` : ""}`;
    },
  });
  return normaliseOrder(data);
}

export interface ActiveOrder {
  orderId: string;
  title?: string;
  subtitle?: string;
  status?: string;
  etaText?: string;
  progress?: number;
}

export function normaliseTracking(payload: unknown): ActiveOrder[] {
  const root = withKey(payload, "orders");
  return arr(root?.orders)
    .filter(isObj)
    .map((o) => ({
      orderId: str(o.orderId) ?? str(o.order_id) ?? str(o.id) ?? "",
      title: str(o.title) ?? str(o.restaurantName),
      subtitle: str(o.subtitle),
      status: str(o.orderStatus) ?? str(o.status),
      etaText: str(o.etaText),
      progress: num(o.progressPercentage),
    }))
    .filter((o) => o.orderId);
}

/** After a failed placeOrder: did the order go through anyway? */
export async function getActiveOrders(addressId: string): Promise<ActiveOrder[]> {
  const data = await callTool("food", FOOD_TOOLS.getOrders, { addressId, activeOnly: true }, {
    summarize: (d) => `${normaliseTracking(d).length} active orders`,
  });
  return normaliseTracking(data);
}

/** Live status. Poll no faster than every 10 s (Swiggy guidance). */
export async function trackOrder(orderId?: string): Promise<ActiveOrder[]> {
  const data = await callTool("food", FOOD_TOOLS.trackOrder, orderId ? { orderId } : {}, {
    summarize: (d) => {
      const o = normaliseTracking(d)[0];
      return o ? `${o.status ?? "tracking"}${o.etaText ? `, ${o.etaText}` : ""}` : "no active order";
    },
  });
  return normaliseTracking(data);
}

export async function canPlaceOrders(): Promise<boolean> {
  return hasTool("food", FOOD_TOOLS.placeOrder);
}
