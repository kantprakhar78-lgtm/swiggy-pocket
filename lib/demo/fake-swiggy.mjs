// TEST DOUBLE for Swiggy's Food and Instamart MCP tools. Not Swiggy.
//
// Invented restaurants and products, returned in the shapes on Swiggy's
// reference pages, under Swiggy's tool names. Shared by:
//   - scripts/mock-swiggy-mcp.mjs: a local HTTP MCP server for rehearsal;
//   - demo mode (DROP_DEMO=1, the hosted demo): an in-process MCP server,
//     with each visitor's carts and orders kept in their own state.
//
// Plain JavaScript so the Node script can import it without a build step.
// Every handler takes the caller's state object (see freshFakeState) and may
// change it; nothing here is global.

export const ADDRESS_LINE = "Hostel 4, Example University, Mumbai";

const foodAddresses = [
  { id: "addr_hostel", addressLine: ADDRESS_LINE, phoneNumber: "98XXXXXX21", addressCategory: "Other", addressTag: "Hostel" },
  { id: "addr_home", addressLine: "12 Example Street, Powai, Mumbai", phoneNumber: "98XXXXXX21", addressCategory: "Home" },
];
const imAddresses = foodAddresses.map((a) => ({ ...a, id: `im_${a.id}` }));
const addressPayload = (list) => ({
  addresses: list,
  pagination: { page: 1, pageSize: 10, total: list.length, totalPages: 1, hasMore: false },
  resolution: { defaultAddressId: list[0].id, resolutionSource: "ranked_saved_address", needsUserClarification: false, candidateAddressIds: list.map((a) => a.id) },
});

const RESTAURANTS = [
  { id: "r_101", name: "Dum Pukht Express", cuisines: ["Biryani", "Mughlai"], avgRating: 4.3, totalRatings: 1200, costForTwo: "₹350 for two", areaName: "Powai", distanceKm: 1.8, deliveryTimeMinutes: 28, offer: "60% OFF UPTO ₹120", availabilityStatus: "OPEN", tags: ["biryani"] },
  { id: "r_102", name: "Hostel Gate Biryani Co.", cuisines: ["Biryani", "North Indian"], avgRating: 4.1, costForTwo: "₹250 for two", areaName: "Chandivali", distanceKm: 0.9, deliveryTimeMinutes: 22, availabilityStatus: "OPEN", tags: ["biryani", "thali"] },
  { id: "r_103", name: "Campus Pizza Lab", cuisines: ["Pizzas", "Fast Food"], avgRating: 4.0, costForTwo: "₹300 for two", areaName: "Powai", distanceKm: 2.4, deliveryTimeMinutes: 31, availabilityStatus: "OPEN", tags: ["pizza", "garlic bread"] },
  { id: "r_104", name: "Roll Junction", cuisines: ["Rolls", "Momos"], avgRating: 4.2, costForTwo: "₹200 for two", areaName: "Saki Naka", distanceKm: 1.2, deliveryTimeMinutes: 25, availabilityStatus: "OPEN", tags: ["rolls", "momos"] },
  { id: "r_105", name: "Night Owl Cafe", cuisines: ["Cafe", "Beverages"], avgRating: 4.4, costForTwo: "₹300 for two", areaName: "Powai", distanceKm: 1.5, deliveryTimeMinutes: 20, availabilityStatus: "OPEN", tags: ["cold coffee", "fries", "snacks", "shake"] },
  { id: "r_106", name: "Punjabi Tadka", cuisines: ["North Indian", "Punjabi"], avgRating: 4.2, costForTwo: "₹350 for two", areaName: "Chandivali", distanceKm: 1.9, deliveryTimeMinutes: 27, availabilityStatus: "OPEN", tags: ["paneer", "butter paneer", "dal makhani", "dal", "naan", "north indian"] },
  // Multi-cuisine: the One-Stop Cart and the group order land here.
  { id: "r_107", name: "Campus Bites", cuisines: ["Pizzas", "North Indian", "Beverages"], avgRating: 4.3, costForTwo: "₹400 for two", areaName: "Powai", distanceKm: 1.1, deliveryTimeMinutes: 24, availabilityStatus: "OPEN", tags: ["pizza", "paneer", "butter paneer", "dal makhani", "dal", "cold coffee", "garlic bread", "biryani", "multi-cuisine"] },
  // The two meal-box brands most of the hostel's orders come from (see lib/drop/seed.ts).
  { id: "r_108", name: "Meal Box Co.", cuisines: ["North Indian", "Meal Boxes"], avgRating: 4.2, costForTwo: "₹300 for two", areaName: "Powai", distanceKm: 1.3, deliveryTimeMinutes: 26, availabilityStatus: "OPEN", tags: ["meal box", "rajma chawal", "chole", "north indian meals"] },
  { id: "r_109", name: "Bowl Street", cuisines: ["Rice Bowls", "Healthy"], avgRating: 4.3, costForTwo: "₹350 for two", areaName: "Hiranandani", distanceKm: 1.6, deliveryTimeMinutes: 25, availabilityStatus: "OPEN", tags: ["bowl", "rice bowl", "burrito bowl", "healthy"] },
];

const item = (id, name, price, isVeg, extra = {}) => ({ id, name, price, isVeg, inStock: 1, ...extra });
const MENUS = {
  r_101: [
    { title: "Biryani", items: [
      item("m_1011", "Chicken Dum Biryani", 349, false, { isBestseller: true, description: "Slow-cooked dum biryani with tender chicken." }),
      item("m_1012", "Egg Biryani", 249, false, { description: "Two masala eggs, long-grain rice." }),
      item("m_1013", "Veg Dum Biryani", 229, true),
      item("m_1014", "Mutton Biryani", 449, false, { hasVariants: true }),
    ] },
    { title: "Sides", items: [item("m_1021", "Raita", 49, true), item("m_1022", "Mirchi ka Salan", 39, true)] },
    { title: "Beverages", items: [item("m_1031", "Coke (300 ml)", 60, true), item("m_1032", "Masala Chaas", 49, true)] },
    { title: "Desserts", items: [item("m_1041", "Gulab Jamun (2 pc)", 79, true), item("m_1042", "Chocolate Brownie", 129, true, { inStock: 0 })] },
  ],
  r_102: [
    { title: "Biryani", items: [item("m_1111", "Chicken Biryani", 229, false), item("m_1112", "Veg Biryani", 179, true)] },
    { title: "Thali", items: [item("m_1121", "Veg Thali", 149, true), item("m_1122", "Chicken Thali", 199, false)] },
  ],
  // The deck's hero cart (19 Dec): the large pizza comes to ₹400 all-in; the
  // combo with HOSTEL40 comes to ₹260. All-in = items + ₹32 delivery trip + ₹10
  // platform + ₹6 packaging + ₹4 GST - coupon.
  r_103: [
    { title: "Pizzas", items: [
      item("m_1201", "Large Farmhouse Pizza", 348, true, { isBestseller: true, description: "Capsicum, onion, tomato, mushroom. 12 inch." }),
      item("m_1211", "Margherita Pizza", 199, true, { hasVariants: true, description: "Pick a size in the Swiggy app." }),
      item("m_1212", "Chicken Tikka Pizza", 329, false),
      item("m_1213", "Whole Wheat Veggie Pizza", 329, true, { tags: ["lighter"], description: "Whole wheat base, light cheese, loaded veggies." }),
    ] },
    { title: "Combos", items: [item("m_1221", "Pizza + Garlic Bread Combo", 248, true, { description: "Medium veg pizza + garlic bread." })] },
    { title: "Sides", items: [item("m_1231", "Garlic Bread", 99, true)] },
  ],
  // Late-night snack cart: Cold Coffee + Peri Peri Fries = ₹228 + ₹52 fees = ₹280 all-in.
  r_105: [
    { title: "Beverages", items: [item("m_1401", "Cold Coffee", 129, true, { isBestseller: true }), item("m_1402", "Chocolate Shake", 139, true)] },
    { title: "Snacks", items: [item("m_1411", "Peri Peri Fries", 99, true), item("m_1412", "Cheese Nachos", 119, true)] },
  ],
  r_104: [{ title: "Rolls", items: [item("m_1311", "Paneer Kathi Roll", 129, true), item("m_1312", "Chicken Kathi Roll", 149, false)] }, { title: "Momos", items: [item("m_1321", "Veg Momos (6 pc)", 99, true)] }],
  r_106: [
    { title: "Main Course", items: [
      item("m_1501", "Paneer Butter Masala", 207, true, { isBestseller: true }),
      item("m_1502", "Dal Makhani", 197, true),
      item("m_1503", "Kadhai Chicken", 259, false),
    ] },
    { title: "Breads", items: [item("m_1511", "Butter Naan", 49, true), item("m_1512", "Tandoori Roti", 25, true)] },
  ],
  // Pizza + butter paneer = ₹199 + ₹219 + ₹52 fees = ₹470 all-in (One-Stop Cart).
  // Group order: 2 Farmhouse Pizzas become one "for 2", then the combo with
  // garlic bread; + butter paneer, dal makhani, cold coffee = ₹1,231, FLAT100
  // -> ₹1,131 + ₹59 fees = ₹1,190.
  r_108: [
    { title: "Meal Boxes", items: [
      item("m_1701", "Rajma Chawal Box", 179, true, { isBestseller: true }),
      item("m_1702", "Chole Kulche Box", 169, true),
      item("m_1703", "Chicken Curry Rice Box", 229, false),
    ] },
  ],
  r_109: [
    { title: "Bowls", items: [
      item("m_1801", "Burrito Bowl", 219, true, { tags: ["high protein"] }),
      item("m_1802", "Teriyaki Chicken Bowl", 259, false),
      item("m_1803", "Paneer Tikka Rice Bowl", 229, true),
    ] },
  ],
  r_107: [
    { title: "Pizzas", items: [
      item("m_1601", "Margherita Pizza (Medium)", 199, true),
      item("m_1602", "Farmhouse Pizza", 341, true, { isBestseller: true }),
      item("m_1603", "Farmhouse Pizza for 2", 649, true, { description: "Serves 2." }),
    ] },
    { title: "Combos", items: [item("m_1611", "Farmhouse Pizza for 2 + Garlic Bread Combo", 721, true)] },
    { title: "North Indian", items: [
      item("m_1621", "Butter Paneer with 2 Rotis", 219, true),
      item("m_1622", "Dal Makhani with Rice", 179, true),
      item("m_1623", "Paneer Tikka Salad Bowl", 189, true, { tags: ["high protein"] }),
      item("m_1624", "Veg Biryani", 199, true),
    ] },
    { title: "Beverages", items: [item("m_1631", "Cold Coffee", 119, true)] },
    { title: "Sides", items: [item("m_1641", "Garlic Bread", 99, true)] },
  ],
};
const allItems = (rid) => (MENUS[rid] ?? []).flatMap((c) => c.items.map((i) => ({ ...i, category: c.title })));

const PRODUCTS = [
  { name: "Classic Cola", brand: "FizzCo", tags: ["coke", "cola", "soft drink"], variations: [["750 ml", 40, 45], ["2.25 L", 99, 105]] },
  { name: "Lemon Soda", brand: "FizzCo", tags: ["soda", "coke"], variations: [["600 ml", 35, 40]] },
  { name: "Instant Masala Noodles", brand: "QuickBite", tags: ["maggi", "noodles"], variations: [["Pack of 4 (280 g)", 56, 60]] },
  { name: "Toned Milk", brand: "DairyFresh", tags: ["milk"], variations: [["500 ml", 27, 27]] },
  { name: "Whole Wheat Bread", brand: "BakeHouse", tags: ["bread"], variations: [["400 g", 45, 50]] },
  { name: "Farm Eggs", brand: "HenHouse", tags: ["eggs", "egg"], variations: [["6 pc", 54, 60]] },
  { name: "Cold Coffee Can", brand: "BrewCo", tags: ["cold coffee", "coffee"], variations: [["180 ml", 30, 35]] },
  { name: "Chocolate Brownie", brand: "BakeHouse", tags: ["brownie", "chocolate"], variations: [["2 pc", 79, 90]] },
  { name: "Salted Chips", brand: "CrunchCo", tags: ["chips"], variations: [["52 g", 20, 20]] },
  { name: "Instant Coffee", brand: "BrewCo", tags: ["instant coffee", "coffee powder"], variations: [["50 g jar", 95, 110]] },
  { name: "Anti-Dandruff Shampoo", brand: "CleanCo", tags: ["shampoo"], variations: [["180 ml", 149, 175]] },
  { name: "Midnight Snack Box", brand: "Instamart Picks", tags: ["snack box", "snacks"], variations: [["4 snacks", 140, 165, "Midnight Snack Box"]] },
];
const productPayload = (p, i) => ({
  displayName: p.name,
  brand: p.brand,
  inStock: true,
  isAvail: true,
  productId: `p_${i}`,
  parentProductId: `pp_${i}`,
  variations: p.variations.map(([qty, offer, mrp, name], j) => ({
    spinId: `spin_${i}_${j}`,
    skuId: `sku_${i}_${j}`,
    quantityDescription: qty,
    displayName: name ?? `${p.name} ${qty}`,
    brandName: p.brand,
    price: { mrp, offerPrice: offer },
    isInStockAndAvailable: true,
  })),
});

// `only`: restaurants a coupon works at (none = everywhere).
const GO_TO = ["Instant Coffee", "Instant Masala Noodles", "Anti-Dandruff Shampoo", "Toned Milk", "Whole Wheat Bread"];

const COUPONS = [
  { id: "TRYNEW", title: "60% OFF UPTO ₹120", subtitle: "On orders above ₹199", pct: 60, cap: 120, min: 199, only: ["r_101", "r_102", "r_104"] },
  { id: "HOSTEL40", title: "Get ₹40 off", subtitle: "On orders above ₹149", flat: 40, min: 149 },
  { id: "FLAT100", title: "FLAT ₹100 OFF", subtitle: "On orders above ₹599", flat: 100, min: 599 },
];

// ---------------------------------------------------------------------------
// State (one per user: a module variable in the script, a cookie in demo mode)
// ---------------------------------------------------------------------------

/** @returns {{ foodCart: { restaurantId: string | null, items: { id: string, quantity: number }[], coupon: string | null }, imCart: { spinId: string, skuId: string, quantity: number }[], orders: { orderId: string, at: number, restaurantName: string, total: number }[] }} */
export function freshFakeState() {
  return { foodCart: { restaurantId: null, items: [], coupon: null }, imCart: [], orders: [] };
}

const round2 = (x) => Math.round(x * 100) / 100;
const couponsFor = (rid) => COUPONS.filter((c) => !c.only || c.only.includes(rid));
function couponDiscount(code, itemTotal, rid) {
  const c = couponsFor(rid).find((x) => x.id === code);
  if (!c || itemTotal < c.min) return 0;
  return c.flat ?? Math.min(c.cap, Math.floor((itemTotal * c.pct) / 100));
}

function cartData(st) {
  const fc = st.foodCart;
  const r = RESTAURANTS.find((x) => x.id === fc.restaurantId);
  const menu = allItems(fc.restaurantId);
  const items = fc.items.flatMap(({ id, quantity }) => {
    const m = menu.find((x) => x.id === id);
    if (!m || !(quantity > 0)) return []; // state comes from a cookie: skip anything unknown
    return [{ menu_item_id: id, name: m.name, quantity, is_veg: m.isVeg, subtotal: m.price * quantity, total: m.price * quantity, final_price: m.price, in_stock: true }];
  });
  const item_total = items.reduce((s, i) => s + i.total, 0);
  if (fc.coupon && couponDiscount(fc.coupon, item_total, fc.restaurantId) === 0) fc.coupon = null;
  const coupon_discount = fc.coupon ? couponDiscount(fc.coupon, item_total, fc.restaurantId) : 0;
  // Flat fees per order (a test double; Swiggy's vary by distance and time).
  const delivery_charge = items.length ? 32 : 0;
  const platform_fee = items.length ? 10 : 0;
  const packaging_charge = items.length ? 6 : 0;
  const taxes_and_charges = items.length ? 4 : 0;
  const fees = delivery_charge + platform_fee + packaging_charge + taxes_and_charges;
  return {
    cart_id: items.length ? "cart_mock_1" : undefined,
    restaurant: r ? { id: r.id, name: r.name, area: r.areaName } : null,
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    pricing: { item_total, delivery_charge, platform_fee, packaging_charge, taxes_and_charges, to_pay: round2(item_total + fees - coupon_discount) },
    offers: { coupon_applied: fc.coupon ?? (items.length ? "TRYNEW" : null), coupon_discount },
  };
}

function imCartPayload(st) {
  const items = st.imCart.flatMap(({ spinId, skuId, quantity }) => {
    const [, i, j] = String(spinId).split("_").map(Number);
    const p = PRODUCTS[i];
    const v = p?.variations[j];
    if (!v || !(quantity > 0)) return [];
    const [qty, offer, mrp] = v;
    return [{ spinId, skuId, productId: `p_${i}`, itemName: p.name, itemVariant: qty, quantity, isInStockAndAvailable: true, mrp, discountedFinalPrice: offer }];
  });
  const itemTotal = items.reduce((s, i) => s + i.discountedFinalPrice * i.quantity, 0);
  const fee = items.length ? (itemTotal >= 499 ? 0 : 25) : 0;
  const handling = items.length ? 9 : 0;
  const toPay = itemTotal + fee + handling;
  return {
    selectedAddress: imAddresses[0].id,
    cartTotalAmount: `₹${toPay}`,
    items,
    billBreakdown: {
      lineItems: [{ label: "Item total", value: `₹${itemTotal}` }, { label: "Delivery fee", value: fee ? `₹${fee}` : "FREE" }, { label: "Handling fee", value: `₹${handling}` }],
      toPay: { label: "To pay", value: `₹${toPay}` },
    },
    cartId: items.length ? "im_cart_mock_1" : undefined,
    availablePaymentMethods: ["COD"],
  };
}

const fail = (message) => ({ isError: true, content: [{ type: "text", text: message }], structuredContent: { success: false, error: { message } } });
const ok = (data, text) => ({ content: [{ type: "text", text: text ?? JSON.stringify(data).slice(0, 200) }], structuredContent: data });
const match = (tags, name, q) => {
  const s = q.toLowerCase();
  return tags.some((t) => s.includes(t) || t.includes(s)) || name.toLowerCase().includes(s);
};

const obj = (props, required = []) => ({ type: "object", properties: props, required });
const S = { type: "string" };
const N = { type: "number" };

// ---------------------------------------------------------------------------
// Tools: { name: [inputSchema, (args, state) => CallToolResult] }
// ---------------------------------------------------------------------------

function foodTools({ orderPrefix }) {
  return {
    get_addresses: [obj({ page: N, pageSize: N }), () => ok(addressPayload(foodAddresses), `Found ${foodAddresses.length} saved addresses`)],
    search_restaurants: [
      obj({ query: S, addressId: S, offset: N }, ["query"]),
      ({ query }) => {
        const rs = RESTAURANTS.filter((r) => match(r.tags.concat(r.cuisines.map((c) => c.toLowerCase())), r.name, String(query)));
        return ok({ restaurants: rs.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "tags"))), dishes: [], query, totalRestaurants: rs.length, hasMore: false });
      },
    ],
    get_restaurant_menu: [
      obj({ restaurantId: S, addressId: S, page: N, pageSize: N }, ["restaurantId"]),
      ({ restaurantId, page = 1 }) => {
        const r = RESTAURANTS.find((x) => x.id === restaurantId);
        if (!r) return fail("Invalid restaurantId");
        const cats = MENUS[restaurantId] ?? [];
        return ok({ restaurant: { id: r.id, name: r.name, isOpen: r.availabilityStatus === "OPEN" }, categories: page === 1 ? cats : [], totalCategories: cats.length, page, pageSize: 8, hasMore: false });
      },
    ],
    search_menu: [obj({ query: S, addressId: S }, ["query"]), () => ok({ items: [] })],
    update_food_cart: [
      obj({ restaurantId: S, cartItems: { type: "array", items: obj({ menu_item_id: S, quantity: N }, ["menu_item_id", "quantity"]) }, addressId: S, restaurantName: S }, ["restaurantId", "cartItems"]),
      ({ restaurantId, cartItems }, st) => {
        const menu = allItems(restaurantId);
        for (const ci of cartItems ?? []) {
          const m = menu.find((x) => x.id === ci.menu_item_id);
          if (!m) return fail(`Invalid menu_item_id ${ci.menu_item_id}`);
          if (!m.inStock) return fail(`${m.name} is out of stock`);
        }
        if (st.foodCart.restaurantId !== restaurantId) st.foodCart = { restaurantId, items: [], coupon: null };
        st.foodCart.items = (cartItems ?? []).filter((c) => c.quantity > 0).map((c) => ({ id: c.menu_item_id, quantity: c.quantity }));
        return ok({ data: cartData(st), statusCode: 0, statusMessage: "Cart updated" });
      },
    ],
    get_food_cart: [obj({ addressId: S, restaurantName: S }, ["addressId"]), ({ addressId }, st) => ok({ data: cartData(st), addressId, availablePaymentMethods: ["Cash", "UPI"] })],
    flush_food_cart: [obj({}), (_args, st) => {
      st.foodCart = { restaurantId: null, items: [], coupon: null };
      return ok({ success: true, message: "Cart cleared" });
    }],
    fetch_food_coupons: [
      obj({ restaurantId: S, addressId: S, couponCode: S }, ["restaurantId", "addressId"]),
      ({ restaurantId }, st) => {
        const total = cartData(st).pricing.item_total;
        const coupons = couponsFor(restaurantId).map((c) => ({ id: c.id, title: c.title, subtitle: c.subtitle, applicable: total >= c.min }));
        return ok({ coupon_sections: [{ title: "Best coupons", coupons }], summary: { total_coupons: coupons.length, applicable_coupons: coupons.filter((c) => c.applicable).length, sections_count: 1, filter_applied: "COD only" } });
      },
    ],
    apply_food_coupon: [
      obj({ couponCode: S, addressId: S, cartId: S }, ["couponCode", "addressId"]),
      ({ couponCode }, st) => {
        const total = cartData(st).pricing.item_total;
        if (!couponDiscount(couponCode, total, st.foodCart.restaurantId)) return fail(`Coupon ${couponCode} is not applicable on this cart`);
        st.foodCart.coupon = couponCode;
        const d = cartData(st);
        return ok({ statusCode: 0, statusMessage: "Coupon applied", data: { cart_id: d.cart_id, pricing: { item_total: d.pricing.item_total, delivery_fee: d.pricing.delivery_charge, taxes: d.pricing.taxes_and_charges, coupon_discount: d.offers.coupon_discount, to_pay: d.pricing.to_pay }, offers: d.offers, item_count: d.item_count } });
      },
    ],
    place_food_order: [
      obj({ addressId: S, paymentMethod: S }, ["addressId"]),
      ({ paymentMethod }, st) => {
        const d = cartData(st);
        if (!d.items.length) return fail("Cart is empty");
        if (paymentMethod && paymentMethod !== "Cash") return fail("Only Cash is supported by this test server");
        const orderId = `${orderPrefix}${Date.now()}`;
        st.orders = [...st.orders, { orderId, at: Date.now(), restaurantName: d.restaurant.name, total: d.pricing.to_pay }].slice(-5);
        const out = { orderId, status: "CONFIRMED", normalizedStatus: "success", items: d.items.map((i) => ({ name: i.name, quantity: i.quantity })), restaurantName: d.restaurant.name, restaurantAddress: "Test address", totalAmount: d.pricing.to_pay, estimatedDelivery: "Arriving in 30-35 mins", deliveryAddress: ADDRESS_LINE };
        st.foodCart = { restaurantId: null, items: [], coupon: null };
        return ok(out, `Order ${orderId} placed`);
      },
    ],
    get_food_orders: [obj({ addressId: S, activeOnly: { type: "boolean" } }, ["addressId"]), (_args, st) => ok({ orders: st.orders.map((o) => ({ orderId: o.orderId, title: o.restaurantName, orderStatus: "ACTIVE" })) })],
    track_food_order: [
      obj({ orderId: S }),
      ({ orderId }, st) => {
        const o = st.orders.find((x) => x.orderId === orderId) ?? st.orders.at(-1);
        if (!o) return ok({ orders: [], statusMessage: "No active orders" });
        const mins = (Date.now() - o.at) / 60000;
        const [orderStatus, progressPercentage, etaText] = mins < 1 ? ["Order confirmed", 15, "Arriving in 32 mins"] : mins < 3 ? ["Food is being prepared", 40, "Arriving in 28 mins"] : ["Out for delivery", 75, "Arriving in 12 mins"];
        return ok({ orders: [{ orderId: o.orderId, title: o.restaurantName, subtitle: "Test order", orderStatus, progressPercentage, etaText, pollingDuration: 10 }] });
      },
    ],
  };
}

function instamartTools() {
  return {
    get_addresses: [obj({ page: N }), () => ok(addressPayload(imAddresses))],
    search_products: [
      obj({ query: S, addressId: S, offset: N }, ["query"]),
      ({ query }) => ok({ nextOffset: "", products: PRODUCTS.map(productPayload).filter((_, i) => match(PRODUCTS[i].tags, PRODUCTS[i].name, String(query))) }),
    ],
    get_cart: [obj({}), (_args, st) => ok(imCartPayload(st))],
    update_cart: [
      obj({ selectedAddressId: S, items: { type: "array", items: obj({ spinId: S, skuId: S, quantity: N }) } }, ["items"]),
      ({ items }, st) => {
        if (!items?.length) return fail("Missing items: supply at least one item");
        st.imCart = items.map((i) => ({ spinId: i.spinId, skuId: i.skuId, quantity: i.quantity }));
        return ok(imCartPayload(st));
      },
    ],
    clear_cart: [obj({}), (_args, st) => {
      st.imCart = [];
      return ok({ success: true });
    }],
    // The student's usual buys, most frequent first.
    your_go_to_items: [
      obj({ addressId: S }, ["addressId"]),
      () => ok({ nextOffset: "", products: GO_TO.map((name) => PRODUCTS.findIndex((p) => p.name === name)).map((i) => productPayload(PRODUCTS[i], i)) }),
    ],
  };
}

/**
 * The tool table for one server ("food" or "instamart").
 * @param {"food" | "instamart"} server
 * @param {{ orderPrefix?: string }} [opts]
 */
export function fakeTools(server, opts = {}) {
  return server === "food" ? foodTools({ orderPrefix: opts.orderPrefix ?? "MOCK" }) : instamartTools();
}

/** Result for a tool name the server doesn't have. */
export const unknownTool = (name) => fail(`Unknown tool ${name}`);
