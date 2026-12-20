#!/usr/bin/env node
// LOCAL TEST DOUBLE for Swiggy's MCP servers. Not Swiggy, not used by the app
// unless you point SWIGGY_FOOD_MCP_URL / SWIGGY_INSTAMART_MCP_URL at it.
//
// It speaks the same protocol as mcp.swiggy.com (Streamable HTTP, stateless
// JSON mode, OAuth 2.1 + PKCE with dynamic client registration) and returns
// payloads shaped like the output schemas on Swiggy's reference pages, with
// made-up restaurants and products. Use it to rehearse the UI or run the
// end-to-end check without a Swiggy account. The app labels its data "MOCK".
//
//   node scripts/mock-swiggy-mcp.mjs            # http://localhost:4010
//   SWIGGY_FOOD_MCP_URL=http://localhost:4010/food \
//   SWIGGY_INSTAMART_MCP_URL=http://localhost:4010/im npm run dev

import { createHash, randomBytes } from "node:crypto";
import express from "express";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";

const PORT = Number(process.env.MOCK_PORT || 4010);
const ORIGIN = `http://localhost:${PORT}`;

// ---------------------------------------------------------------------------
// OAuth 2.1 + PKCE (auto-approving test sign-in)
// ---------------------------------------------------------------------------

const clients = new Map();
const codes = new Map();
const tokens = new Set();
const refreshTokens = new Set();
const b64url = (buf) => buf.toString("base64url");

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

app.get("/.well-known/oauth-protected-resource", (_req, res) =>
  res.json({ resource: ORIGIN, authorization_servers: [`${ORIGIN}/auth`], scopes_supported: ["mcp:tools"] }),
);
app.get("/.well-known/oauth-authorization-server/auth", (_req, res) =>
  res.json({
    issuer: `${ORIGIN}/auth`,
    authorization_endpoint: `${ORIGIN}/auth/authorize`,
    token_endpoint: `${ORIGIN}/auth/token`,
    registration_endpoint: `${ORIGIN}/auth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp:tools", "mcp:resources", "mcp:prompts"],
  }),
);
app.post("/auth/register", (req, res) => {
  const client_id = `mock_${randomBytes(8).toString("hex")}`;
  const info = { ...req.body, client_id, client_id_issued_at: Math.floor(Date.now() / 1000), token_endpoint_auth_method: "none" };
  clients.set(client_id, info);
  res.status(201).json(info);
});
app.get("/auth/authorize", (req, res) => {
  const q = req.query;
  if (!clients.has(q.client_id)) return res.status(400).send("unknown client");
  if (q.code_challenge_method !== "S256") return res.status(400).send("PKCE S256 required");
  const code = randomBytes(16).toString("hex");
  codes.set(code, { clientId: q.client_id, redirectUri: q.redirect_uri, challenge: q.code_challenge, at: Date.now() });
  const back = new URL(String(q.redirect_uri));
  back.searchParams.set("code", code);
  if (q.state) back.searchParams.set("state", String(q.state));
  res.send(`<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:system-ui;padding:40px;max-width:420px;margin:auto">
<h2>Mock Swiggy sign-in</h2><p>Local test server. No real account is used.</p>
<a id="approve" href="${back.toString().replace(/"/g, "&quot;")}" style="display:inline-block;background:#fc8019;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Continue as test user</a></body>`);
});
app.post("/auth/token", (req, res) => {
  const b = req.body;
  if (b.grant_type === "authorization_code") {
    const c = codes.get(b.code);
    codes.delete(b.code);
    if (!c || Date.now() - c.at > 120_000) return res.status(400).json({ error: "invalid_grant" });
    if (b64url(createHash("sha256").update(String(b.code_verifier)).digest()) !== c.challenge) return res.status(400).json({ error: "invalid_grant", error_description: "PKCE mismatch" });
  } else if (b.grant_type === "refresh_token") {
    if (!refreshTokens.delete(b.refresh_token)) return res.status(400).json({ error: "invalid_grant" });
  } else return res.status(400).json({ error: "unsupported_grant_type" });
  const access_token = `mock_at_${randomBytes(16).toString("hex")}`;
  const refresh_token = `mock_rt_${randomBytes(16).toString("hex")}`;
  tokens.add(access_token);
  refreshTokens.add(refresh_token);
  res.json({ access_token, token_type: "Bearer", expires_in: 432000, refresh_token, scope: "mcp:tools" });
});

function requireBearer(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (!tokens.has(token)) {
    res.set("WWW-Authenticate", `Bearer realm="mcp", resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`);
    return res.status(401).json({ error: "invalid_token" });
  }
  next();
}

// ---------------------------------------------------------------------------
// Data (invented)
// ---------------------------------------------------------------------------

const ADDRESS_LINE = "Room 214, C Block, Boys Hostel 4, Example University, Bengaluru";
const foodAddresses = [
  { id: "addr_hostel", addressLine: ADDRESS_LINE, phoneNumber: "98XXXXXX21", addressCategory: "Other", addressTag: "Hostel" },
  { id: "addr_home", addressLine: "12 Example Street, Indiranagar, Bengaluru", phoneNumber: "98XXXXXX21", addressCategory: "Home" },
];
const imAddresses = foodAddresses.map((a) => ({ ...a, id: `im_${a.id}` }));
const addressPayload = (list) => ({
  addresses: list,
  pagination: { page: 1, pageSize: 10, total: list.length, totalPages: 1, hasMore: false },
  resolution: { defaultAddressId: list[0].id, resolutionSource: "ranked_saved_address", needsUserClarification: false, candidateAddressIds: list.map((a) => a.id) },
});

const RESTAURANTS = [
  { id: "r_101", name: "Dum Pukht Express", cuisines: ["Biryani", "Mughlai"], avgRating: 4.3, totalRatings: 1200, costForTwo: "₹350 for two", areaName: "Koramangala", distanceKm: 1.8, deliveryTimeMinutes: 28, offer: "60% OFF UPTO ₹120", availabilityStatus: "OPEN", tags: ["biryani"] },
  { id: "r_102", name: "Hostel Gate Biryani Co.", cuisines: ["Biryani", "North Indian"], avgRating: 4.1, costForTwo: "₹250 for two", areaName: "Ejipura", distanceKm: 0.9, deliveryTimeMinutes: 22, availabilityStatus: "OPEN", tags: ["biryani", "thali"] },
  { id: "r_103", name: "Campus Pizza Lab", cuisines: ["Pizzas", "Fast Food"], avgRating: 4.0, costForTwo: "₹300 for two", areaName: "Koramangala", distanceKm: 2.4, deliveryTimeMinutes: 31, availabilityStatus: "OPEN", tags: ["pizza"] },
  { id: "r_104", name: "Roll Junction", cuisines: ["Rolls", "Momos"], avgRating: 4.2, costForTwo: "₹200 for two", areaName: "BTM Layout", distanceKm: 1.2, deliveryTimeMinutes: 25, availabilityStatus: "OPEN", tags: ["rolls", "momos"] },
  { id: "r_105", name: "Night Owl Cafe", cuisines: ["Cafe", "Beverages"], avgRating: 4.4, costForTwo: "₹300 for two", areaName: "Koramangala", distanceKm: 1.5, deliveryTimeMinutes: 20, availabilityStatus: "CLOSED", tags: ["cold coffee"] },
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
  r_103: [{ title: "Pizzas", items: [item("m_1211", "Margherita Pizza", 199, true), item("m_1212", "Chicken Tikka Pizza", 329, false)] }],
  r_104: [{ title: "Rolls", items: [item("m_1311", "Paneer Kathi Roll", 129, true), item("m_1312", "Chicken Kathi Roll", 149, false)] }, { title: "Momos", items: [item("m_1321", "Veg Momos (6 pc)", 99, true)] }],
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
];
const productPayload = (p, i) => ({
  displayName: p.name,
  brand: p.brand,
  inStock: true,
  isAvail: true,
  productId: `p_${i}`,
  parentProductId: `pp_${i}`,
  variations: p.variations.map(([qty, offer, mrp], j) => ({
    spinId: `spin_${i}_${j}`,
    skuId: `sku_${i}_${j}`,
    quantityDescription: qty,
    displayName: `${p.name} ${qty}`,
    brandName: p.brand,
    price: { mrp, offerPrice: offer },
    isInStockAndAvailable: true,
  })),
});

// ---------------------------------------------------------------------------
// Cart / order state (single test user)
// ---------------------------------------------------------------------------

let foodCart = { restaurantId: null, items: [], coupon: null };
let orders = [];
let imCart = [];

const COUPONS = [
  { id: "TRYNEW", title: "60% OFF UPTO ₹120", subtitle: "On orders above ₹199", pct: 60, cap: 120, min: 199 },
  { id: "HOSTEL40", title: "Get ₹40 off", subtitle: "On orders above ₹149", flat: 40, min: 149 },
  { id: "FLAT100", title: "FLAT ₹100 OFF", subtitle: "On orders above ₹599", flat: 100, min: 599 },
];
const round2 = (x) => Math.round(x * 100) / 100;
function couponDiscount(code, itemTotal) {
  const c = COUPONS.find((x) => x.id === code);
  if (!c || itemTotal < c.min) return 0;
  return c.flat ?? Math.min(c.cap, Math.floor((itemTotal * c.pct) / 100));
}
function cartData() {
  const r = RESTAURANTS.find((x) => x.id === foodCart.restaurantId);
  const menu = allItems(foodCart.restaurantId);
  const items = foodCart.items.map(({ id, quantity }) => {
    const m = menu.find((x) => x.id === id);
    return { menu_item_id: id, name: m.name, quantity, is_veg: m.isVeg, subtotal: m.price * quantity, total: m.price * quantity, final_price: m.price, in_stock: true };
  });
  const item_total = items.reduce((s, i) => s + i.total, 0);
  if (foodCart.coupon && couponDiscount(foodCart.coupon, item_total) === 0) foodCart.coupon = null;
  const coupon_discount = foodCart.coupon ? couponDiscount(foodCart.coupon, item_total) : 0;
  const delivery_charge = items.length ? 39 : 0;
  const taxes_and_charges = items.length ? round2(item_total * 0.05 + 10) : 0;
  return {
    cart_id: items.length ? "cart_mock_1" : undefined,
    restaurant: r ? { id: r.id, name: r.name, area: r.areaName } : null,
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    pricing: { item_total, delivery_charge, taxes_and_charges, to_pay: round2(item_total + delivery_charge + taxes_and_charges - coupon_discount) },
    offers: { coupon_applied: foodCart.coupon ?? (items.length ? "TRYNEW" : null), coupon_discount },
  };
}
function imCartPayload() {
  const items = imCart.map(({ spinId, skuId, quantity }) => {
    const [, i, j] = spinId.split("_").map(Number);
    const p = PRODUCTS[i];
    const [qty, offer, mrp] = p.variations[j];
    return { spinId, skuId, productId: `p_${i}`, itemName: p.name, itemVariant: qty, quantity, isInStockAndAvailable: true, mrp, discountedFinalPrice: offer };
  });
  const itemTotal = items.reduce((s, i) => s + i.discountedFinalPrice * i.quantity, 0);
  const fee = items.length ? (itemTotal >= 199 ? 0 : 25) : 0;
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

const FOOD_TOOLS = {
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
    ({ restaurantId, cartItems }) => {
      const menu = allItems(restaurantId);
      for (const ci of cartItems) {
        const m = menu.find((x) => x.id === ci.menu_item_id);
        if (!m) return fail(`Invalid menu_item_id ${ci.menu_item_id}`);
        if (!m.inStock) return fail(`${m.name} is out of stock`);
      }
      if (foodCart.restaurantId !== restaurantId) foodCart = { restaurantId, items: [], coupon: null };
      foodCart.items = cartItems.filter((c) => c.quantity > 0).map((c) => ({ id: c.menu_item_id, quantity: c.quantity }));
      return ok({ data: cartData(), statusCode: 0, statusMessage: "Cart updated" });
    },
  ],
  get_food_cart: [obj({ addressId: S, restaurantName: S }, ["addressId"]), ({ addressId }) => ok({ data: cartData(), addressId, availablePaymentMethods: ["Cash", "UPI"] })],
  flush_food_cart: [obj({}), () => {
    foodCart = { restaurantId: null, items: [], coupon: null };
    return ok({ success: true, message: "Cart cleared" });
  }],
  fetch_food_coupons: [
    obj({ restaurantId: S, addressId: S, couponCode: S }, ["restaurantId", "addressId"]),
    () => {
      const total = cartData().pricing.item_total;
      const coupons = COUPONS.map((c) => ({ id: c.id, title: c.title, subtitle: c.subtitle, applicable: total >= c.min }));
      return ok({ coupon_sections: [{ title: "Best coupons", coupons }], summary: { total_coupons: coupons.length, applicable_coupons: coupons.filter((c) => c.applicable).length, sections_count: 1, filter_applied: "COD only" } });
    },
  ],
  apply_food_coupon: [
    obj({ couponCode: S, addressId: S, cartId: S }, ["couponCode", "addressId"]),
    ({ couponCode }) => {
      const total = cartData().pricing.item_total;
      if (!couponDiscount(couponCode, total)) return fail(`Coupon ${couponCode} is not applicable on this cart`);
      foodCart.coupon = couponCode;
      const d = cartData();
      return ok({ statusCode: 0, statusMessage: "Coupon applied", data: { cart_id: d.cart_id, pricing: { item_total: d.pricing.item_total, delivery_fee: d.pricing.delivery_charge, taxes: d.pricing.taxes_and_charges, coupon_discount: d.offers.coupon_discount, to_pay: d.pricing.to_pay }, offers: d.offers, item_count: d.item_count } });
    },
  ],
  place_food_order: [
    obj({ addressId: S, paymentMethod: S }, ["addressId"]),
    ({ paymentMethod }) => {
      const d = cartData();
      if (!d.items.length) return fail("Cart is empty");
      if (paymentMethod && paymentMethod !== "Cash") return fail("Only Cash is supported by this test server");
      const orderId = `MOCK${Date.now()}`;
      orders.push({ orderId, at: Date.now(), restaurantName: d.restaurant.name, total: d.pricing.to_pay });
      const out = { orderId, status: "CONFIRMED", normalizedStatus: "success", items: d.items.map((i) => ({ name: i.name, quantity: i.quantity })), restaurantName: d.restaurant.name, restaurantAddress: "Test address", totalAmount: d.pricing.to_pay, estimatedDelivery: "Arriving in 30-35 mins", deliveryAddress: ADDRESS_LINE };
      foodCart = { restaurantId: null, items: [], coupon: null };
      return ok(out, `Order ${orderId} placed`);
    },
  ],
  get_food_orders: [obj({ addressId: S, activeOnly: { type: "boolean" } }, ["addressId"]), () => ok({ orders: orders.map((o) => ({ orderId: o.orderId, title: o.restaurantName, orderStatus: "ACTIVE" })) })],
  track_food_order: [
    obj({ orderId: S }),
    ({ orderId }) => {
      const o = orders.find((x) => x.orderId === orderId) ?? orders.at(-1);
      if (!o) return ok({ orders: [], statusMessage: "No active orders" });
      const mins = (Date.now() - o.at) / 60000;
      const [orderStatus, progressPercentage, etaText] = mins < 1 ? ["Order confirmed", 15, "Arriving in 32 mins"] : mins < 3 ? ["Food is being prepared", 40, "Arriving in 28 mins"] : ["Out for delivery", 75, "Arriving in 12 mins"];
      return ok({ orders: [{ orderId: o.orderId, title: o.restaurantName, subtitle: "Test order", orderStatus, progressPercentage, etaText, pollingDuration: 10 }] });
    },
  ],
};

const IM_TOOLS = {
  get_addresses: [obj({ page: N }), () => ok(addressPayload(imAddresses))],
  search_products: [
    obj({ query: S, addressId: S, offset: N }, ["query"]),
    ({ query }) => ok({ nextOffset: "", products: PRODUCTS.map(productPayload).filter((_, i) => match(PRODUCTS[i].tags, PRODUCTS[i].name, String(query))) }),
  ],
  get_cart: [obj({}), () => ok(imCartPayload())],
  update_cart: [
    obj({ selectedAddressId: S, items: { type: "array", items: obj({ spinId: S, skuId: S, quantity: N }) } }, ["items"]),
    ({ items }) => {
      if (!items?.length) return fail("Missing items: supply at least one item");
      imCart = items.map((i) => ({ spinId: i.spinId, skuId: i.skuId, quantity: i.quantity }));
      return ok(imCartPayload());
    },
  ],
  clear_cart: [obj({}), () => {
    imCart = [];
    return ok({ success: true });
  }],
  your_go_to_items: [obj({ addressId: S }, ["addressId"]), () => ok({ nextOffset: "", products: PRODUCTS.slice(2, 6).map((p, i) => productPayload(p, i + 2)) })],
};

function mcpHandler(name, tools) {
  return async (req, res) => {
    const server = new Server({ name: `mock-swiggy-${name}`, version: "0.0.0-test" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: Object.entries(tools).map(([n, [inputSchema]]) => ({ name: n, description: `Mock of Swiggy ${name} ${n}`, inputSchema })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async (r) => {
      const t = tools[r.params.name];
      if (!t) return fail(`Unknown tool ${r.params.name}`);
      return t[1](r.params.arguments ?? {});
    });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  };
}

app.post("/food", requireBearer, mcpHandler("food", FOOD_TOOLS));
app.post("/im", requireBearer, mcpHandler("instamart", IM_TOOLS));
app.all(["/food", "/im"], (_req, res) => res.status(405).json({ error: "method not allowed" }));

app.listen(PORT, () => console.log(`[mock-swiggy-mcp] test double on ${ORIGIN} (/food, /im). Not Swiggy.`));
