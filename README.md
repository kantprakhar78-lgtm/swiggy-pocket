# Swiggy Pocket: flex more, spend less

A prototype for Swiggy's *Food for Thought 2.0* case competition. Swiggy Pocket is an AI copilot inside Swiggy for students living in hostels. It has exactly three features (bottom nav: **Pocket · Food · Drops · Recap**):

1. **Budget pots.** Set up your month once (allowance, the day it arrives, how much goes to food), split into Meals, Treat and Instamart pots. Each pot shows the money left and "lasts until <date>". Nothing to track by hand; the warning only appears at checkout.
2. **AI smart cart.** Before you pay, *Check with Pocket* shows the all-in price and the best move: a cheaper or healthier dish from the same menu, the best Swiggy coupon, the same thing on Instamart, or joining the next Hostel Drop. *One-Stop Cart* finds one restaurant that has everything you're craving.
3. **Hostel Drops.** Scheduled gate drops (lunch, dinner, late) where the delivery fee per person falls as the drop fills, a group order optimiser with split-pay, and the twice-weekly Instamart *Hostel Run*. Counts only: no names, rooms or avatars anywhere.

The **Recap** tab shows what Pocket saved you last month and how many weeks you stayed on budget.

The page shows the app in a phone frame, sized to fill the screen (about 1.2× on a laptop or 1080p screen; edge to edge on a real phone). **How it works** (top right) opens two side panels: the pitch and Swiggy sign-in on the left, and a **live log of every Swiggy MCP call** on the right, so a screen recording can show what is real. The choice is remembered in the browser.

---

## Run it

```bash
npm install
```

```bash
cp .env.example .env.local   # then fill it in, see below
```

```bash
npm run dev                  # http://localhost:3000
```

1. Open <http://localhost:3000>, go to the **Food** tab and tap **Sign in with Swiggy** (also in the left panel under **How it works**).
2. Sign in on Swiggy's page with your phone number and OTP. One sign-in covers both servers (Food and Instamart).
3. Once you are redirected back, the server connects to `/food` and `/im` one after the other, calls `listTools()` on each, and logs every tool name with its input schema (`[swiggy-mcp] food.search_restaurants input={…}`). It also writes the lists to `.swiggy/tools-food.json` and `.swiggy/tools-instamart.json`. You can see them at `/api/swiggy/tools`.

### Environment

| Variable | What it does |
|---|---|
| `ANTHROPIC_API_KEY` | Claude writes the copilot's wording. You can run `ant auth login` once instead of setting a key. Bubbles Claude wrote are labelled **✦ Claude**; with no key, or when a message fails the ₹ check, the template is used and labelled **Template**. The side panel logs which one wrote each message. |
| `POCKET_SECRET` | 16+ characters. Encrypts the Swiggy OAuth tokens at rest (AES-256-GCM, `.swiggy/*.enc`). Swiggy's docs say tokens must not sit on disk in plain text, so without this they stay in memory and you sign in again after each restart. |
| `APP_BASE_URL` | Default `http://localhost:3000`. The OAuth redirect is `APP_BASE_URL/api/swiggy/callback`. |
| `ALLOW_REAL_ORDER` | Default `false`. With `false`, "Place order" runs every check and stops at **Order ready to place (demo mode)**; nothing is ordered. Set `true` to let `place_food_order` run. **On production this places a real cash-on-delivery order.** The older name `SWIGGY_ALLOW_ORDER_PLACEMENT` still works. Always off in demo mode. |
| `SWIGGY_FOOD_MCP_URL`, `SWIGGY_INSTAMART_MCP_URL` | Default `https://mcp.swiggy.com/food` and `/im`. Point them at staging (`https://mcp-staging.swiggy.com/…`) or at the local test double. The app shows a **LIVE · <tool>**, **STAGING** or **MOCK** badge to match, and the status panel shows "Food: connected (live)" / "Instamart: connected (live)". |
| `POCKET_TODAY` | Overrides the demo day. Pocket runs on a fixed clock, **22 Dec 2026, 8:00 pm IST**, so every take shows the same forecasts. |
| `POCKET_TIME` | Overrides the demo time (`HH:MM`, IST). `22:30` shows the late-night Instamart rule. |
| `POCKET_CLOCK` | `real` uses the real date and time instead of the demo clock. |
| `ANTHROPIC_MODEL`, `POCKET_COPILOT=template`, `SWIGGY_CLIENT_NAME` | Optional overrides. |

### Checks

```bash
npm test && npm run typecheck && npm run lint && npm run build
```

The unit tests cover the money engine (forecast, swaps, coupons, budget streak, Recap), the copilot's amount validator, and the Swiggy result normalisers against payloads shaped like the documented output schemas.

---

## What's real on screen

Every element carries a badge that says where its data comes from.

| Badge | Meaning | Where |
|---|---|---|
| **LIVE** + tool name | A real Swiggy MCP call made server-side. It also shows up in the calls log (**How it works**). | Addresses, restaurant search, menus, the Food cart, coupons, applying a coupon, placing and tracking the order, Instamart search and cart |
| **POCKET ENGINE** | Deterministic TypeScript in `lib/money`. Never the LLM. | Pots, all-in price, best move, One-Stop Cart, group optimiser and split-pay, drop fee per person, budget streak, Recap |
| **✦ CLAUDE · WORDS ONLY** | Copilot wording from Claude. It is checked before it is shown. | The copilot bubble in *Check with Pocket* |
| **TEMPLATE** | The deterministic fallback wording | Same boxes, when there is no key, the model refuses, or validation fails |
| **SIMULATED** | Swiggy has no API for this yet | Hostel Drops: orders joined, the drop schedule, group friends and UPI requests (the fee being split is the real delivery fee from your cart); the Hostel Run schedule |
| **SAMPLE DATA** | A seeded November and 1–21 December, so the forecast, budget streak and Recap have history | Home "Recent", budget streak, Recap |

### The copilot rule

The model never does money maths. `lib/copilot/brief.ts` builds a JSON brief: pot state, the live cart, and candidate swaps, coupons and Instamart items, all taken from MCP, with every amount already formatted as `₹…`. Claude returns one short message (`lib/copilot/copilot.ts`). `lib/copilot/validate.ts` then rejects the message if any ₹ amount in it is not in the brief, or if it names a coupon code that is not in the brief. A rejected message is replaced with the template message (`lib/copilot/templates.ts`). The model is `claude-opus-5-5` at low effort, with the API's server-side refusal fallback turned on.

---

## How the Swiggy MCP integration works

This follows Swiggy's developer docs (Authenticate, Connect with the MCP SDK, Read tool results, Errors, Rate limits, Order food, Order groceries):

- **Auth.** OAuth 2.1 with PKCE (S256), dynamic client registration, scope `mcp:tools`. The `@modelcontextprotocol/sdk` client discovers the authorization server from the 401's `resource_metadata`. One token is shared by `/food` and `/im`, and refresh tokens rotate. See `lib/swiggy/oauth.ts` and `app/api/swiggy/{connect,callback}`.
- **Transport.** `StreamableHTTPClientTransport` in stateless JSON mode. Sessions are opened one server at a time, never in parallel. All calls happen in route handlers; the browser only talks to `/api/*`. See `lib/swiggy/mcp.ts`.
- **Tool discovery.** No tool name is guessed. Each call checks the tool appears in that server's `listTools()` result, and fails with a clear error if it is missing.
- **Results.** Read `structuredContent` first, then the JSON text envelope. `isError` or `success:false` throws `SwiggyToolError`, which carries Swiggy's `reportId`.
- **Retries.** Retryable errors (429 and `Retry-After`, 5xx, -32000, -32603, timeouts) back off from 500 ms, doubling to 8 s, with up to 5 retries. `place_food_order` is **never** retried. If it fails, Pocket checks `get_food_orders(activeOnly)` and reports "uncertain" instead of ordering twice.
- **Orders.** An explicit confirm sheet comes first. Swiggy's ₹1000 cap is enforced, and the cart is re-read just before the order (a changed total is refused). Payment is cash on delivery only, with Swiggy's wording: "pay in the Swiggy app any time until delivery, or on delivery". Tracking polls at most every 10 s.
- **Privacy.** The call log masks addresses, phone numbers and coordinates, and never logs response bodies. Addresses are cached in memory.
- **Brand.** "Powered by Swiggy" and "Powered by Instamart" badges use the square logos on discovery, cart and tracking screens. There is no "official app" claim.

### Adapter map

| Pocket function | Swiggy tool |
|---|---|
| `food.getAddresses` | `get_addresses` |
| `food.searchRestaurants` | `search_restaurants` |
| `food.getMenu` / `getMenuPages` | `get_restaurant_menu` |
| `food.addToCart` / `setCartItems` | `update_food_cart` (absolute quantities, one restaurant per cart) |
| `food.getCart` | `get_food_cart` |
| `food.flushCart` | `flush_food_cart` |
| `food.listCoupons` | `fetch_food_coupons` |
| `food.applyCoupon` | `apply_food_coupon` (applied only if `coupon_discount > 0`) |
| `food.placeOrder` | `place_food_order` (never retried) |
| `food.getActiveOrders` / `trackOrder` | `get_food_orders` / `track_food_order` |
| `instamart.getInstamartAddresses` | `get_addresses` |
| `instamart.searchProducts` | `search_products` |
| `instamart.getInstamartCart` | `get_cart` |
| `instamart.addToInstamartCart` / `setInstamartCart` | `update_cart` (whole list) / `clear_cart` |
| `instamart.goToItems` | `your_go_to_items` |

---

## Rehearse without a Swiggy account

`scripts/mock-swiggy-mcp.mjs` is a **local test double**, not Swiggy. It speaks the same protocol: Streamable HTTP, and OAuth with DCR and PKCE through an auto-approve page. Its payloads have the documented shapes, with made-up restaurants and products. The app labels everything from it **MOCK**.

```bash
npm run mock:swiggy
```

```bash
SWIGGY_FOOD_MCP_URL=http://localhost:4010/food SWIGGY_INSTAMART_MCP_URL=http://localhost:4010/im ALLOW_REAL_ORDER=true POCKET_SECRET=rehearsal-secret-123 npm run dev
```

Don't record the competition video against the mock: the badges will say MOCK.

---

## Hosted demo (Vercel)

The public link runs in **demo mode** (`POCKET_DEMO=1`), so judges can click through without a Swiggy account. It is not the real integration:

- **Swiggy is replaced by the same test double**, run inside the app and reached over MCP's in-memory transport (`lib/demo/fake-swiggy.mjs`). The MCP client, tool names, adapters, cart check and money engine are the same code as the live version.
- **Nothing reaches Swiggy.** Sign-in is off, and "Place order" goes to the test double. Badges read **DEMO**, and a notice at the top says so on every screen size.
- **Each visitor gets their own copy.** Pots, carts and orders live in a signed, compressed cookie (`lib/demo/visitor.ts`), so no visitor sees another's data and no server storage is needed. The calls panel is fed by the tool calls each response made.
- **Why not real Swiggy from Vercel:** Swiggy's v1 access is invite-based and only allowlisted redirect URIs can sign in (`http://localhost` is allowed for local development). A hosted URL would need Swiggy to add it.

Environment variables for the hosted demo:

| Variable | Value |
| --- | --- |
| `POCKET_DEMO` | `1` |
| `POCKET_SECRET` | 16+ random characters; signs the visitor cookie |
| `POCKET_TODAY` | optional; leave it unset to use the fixed demo day, 22 Dec 2026 |
| `ANTHROPIC_API_KEY` | optional; without it the copilot uses its template messages, labelled TEMPLATE |

To try demo mode locally:

```bash
POCKET_DEMO=1 POCKET_SECRET=local-demo-secret npm run dev
```

---

## A 2–3 minute demo script

The app runs on a fixed clock (Tue 22 Dec 2026, 8:00 pm), and the sample month matches the business deck: ₹4,000 budget (Meals ₹2,800, Treat ₹500, Instamart ₹700), ₹700 / ₹210 / ₹220 left. Open **How it works** and click **Reset to the sample month** in the left panel. Tick **Blur addresses** before recording. Record in full screen (F11). Keep the panels hidden except when you point at the live calls log.

1. **Pocket tab (15 s).** Three pots with money left and "lasts until…", the budget streak ("2 weeks on budget" this month, "Last month: 4 weeks"). Nothing to track.
2. **Food → "pizza" → Campus Pizza Lab (15 s).** Add the **Large Farmhouse Pizza**. Open **How it works** and point at the log as the calls come in.
3. **Cart → pay from Meals → "Check with Pocket" (35 s).** All-in price on top: *"₹400 all-in leaves ₹300 for 9 days."* The copilot: *"₹400 all-in leaves ₹300 for 9 days. The ₹260 combo + coupon keeps you on track."* The best move swaps to the **Pizza + Garlic Bread Combo** and applies **HOSTEL40**: ₹260 all-in. Other moves: a lighter pizza, joining the 8:30 pm drop.
4. **One-Stop Cart (20 s).** Food → *What are you craving?* → "pizza + butter paneer": *Campus Bites has both: ₹470 all-in, one delivery fee instead of two.* vs ₹640 from separate places. **Add all to cart**.
5. **Drops tab (40 s).** *"8:30 pm gate drop: 14 orders joined, fee now ₹8 each. Join before 8:15 pm?"*, "6 more orders → ₹6 each". **Start a group order** → Optimise: *6 friends, 6 cravings: one restaurant covers all. ₹1,640 separately → ₹1,190 combined*, split-pay and simulated UPI requests. *Hostel Run*: Pocket suggests coffee, Maggi and shampoo; instant delivery fee vs Hostel Run fee.
6. **Recap (15 s).** *Pocket Recap · November*: ₹1,240 saved, 4 weeks on budget, the breakdown, and Share, which gives a PNG.

**Budget streak:** a whole Mon–Sun week counts as on budget if, at its Sunday, each pot's month-to-date spend is within its pace (limit × day ÷ days in month). It counts weeks, never orders, and starts fresh on the 1st.

---

## Limits (by design, for a prototype)

- **Dishes with size or add-on options** (`hasVariants`) cannot be added from Pocket: their schemas aren't documented. They show "add in the Swiggy app".
- **Hostel Drops, group joining and the Hostel Run schedule are simulated.** Swiggy MCP has no shared-cart or group-order tool yet. Fees and carts are real from Swiggy.
- **Group carts over ₹1,000** (the ₹1,190 demo group cart) can be built through MCP but not placed: Swiggy's MCP order cap is ₹1,000.
- **Instamart checkout is left to the Swiggy app.** Pocket fills the real Instamart cart; it doesn't call `checkout`.
- **Pocket's own state** (pots, ledger, Hostel Run list) lives in `.swiggy/pocket.json` for a single local user. It is gitignored. In demo mode it lives in each visitor's cookie instead.
- **Production checklist**, if this went further: apply at Swiggy's `/access` page with this video, use an HTTPS redirect, move token storage to a KMS-backed store, and get a DPA for LLM inference outside India (the brief sent to Claude holds no address or phone number, only dish names and amounts).

## Layout

```
app/                 UI (phone frame, screens) and route handlers under app/api
lib/money/           deterministic money engine + tests
lib/copilot/         brief → Claude → validator → template fallback
lib/swiggy/          MCP client, OAuth, Food + Instamart adapters, normalisers
lib/pocket/          app flows (cart check, moves, order), state, hostel sim
lib/demo/            test double data and tools, per-visitor cookie state (demo mode)
scripts/             local Swiggy MCP test double (HTTP + OAuth)
```

*Not an official Swiggy app. A student prototype built on Swiggy's public MCP servers.*
