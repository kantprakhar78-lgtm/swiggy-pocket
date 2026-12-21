# Swiggy Hostel Drop: Order together, pay less.

A prototype for Swiggy's *Food for Thought 2.0* case competition. Swiggy Hostel Drop helps students in one hostel order together: everyone's own Swiggy order rides in a shared trip to the hostel gate, so the delivery fee is split. It has exactly three features (bottom nav: **Drops · Food · Gang · Run**):

1. **Gate Drops** (Drops tab, the home screen). Fixed delivery slots at the hostel gate: 1:30 pm lunch, 8:30 pm dinner, 10:15 pm late ("before curfew"). Each drop closes 15 minutes before it leaves. The card shows orders joined, the fee per person now, the next step ("2 more orders → ₹8 each") and the riders needed ("16 orders · 4 riders instead of 16"). Joining attaches your real Swiggy cart; you still place your own order on your own cart.
2. **AI smart cart** (Food tab). *What are you craving?* takes several items ("pizza + butter paneer + cold coffee", optionally "under ₹500") and finds one restaurant that has them all (One-Stop Cart). **Check before you pay** shows the all-in price, how much cheaper the next drop is (₹32 → ₹8 on the demo cart), and the best move: a cheaper or healthier swap from the same menu, the best coupon, or Instamart for snacks and drinks. The copilot puts it in one sentence.
3. **Gang Pass** (Gang tab). Register a gang of 4–8 hostelmates. When 3+ of you are in the same drop, each gets 10% off, funded by the shared delivery trip. The group cart optimiser rebuilds everyone's cravings into the cheapest combined order, with split-pay and a monthly gang recap.

The **Run** tab is the **Instamart Hostel Run**: twice a week (Tuesday and Friday, 7:30 pm) groceries come to the same gate point for a lower fee.

The page shows the app in a phone frame, sized to fill the screen (about 1.2× on a laptop or 1080p screen; edge to edge on a real phone). **How it works** (top right) opens two side panels: the pitch and Swiggy sign-in on the left, and a **live log of every Swiggy MCP call** on the right (tool, status, time), so a screen recording can show what is real.

*Not an official Swiggy app. A student prototype built on Swiggy's public MCP servers.*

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

1. Open <http://localhost:3000>, open **How it works** and tap **Sign in with Swiggy** in the left panel.
2. Sign in on Swiggy's page with your phone number and OTP. One sign-in covers both servers (Food and Instamart).
3. Once you are redirected back, the server connects to `/food` and `/im` one after the other, calls `listTools()` on each, and logs every tool name with its input schema (`[swiggy-mcp] food.search_restaurants input={…}`). It also writes the lists to `.swiggy/tools-food.json` and `.swiggy/tools-instamart.json`. You can see them at `/api/swiggy/tools`.

### Environment

| Variable | What it does |
|---|---|
| `ANTHROPIC_API_KEY` | Claude writes the copilot's wording. You can run `ant auth login` once instead of setting a key. Bubbles Claude wrote are labelled **✦ Claude**; with no key, or when a message fails the ₹ check, the template is used and labelled **Template**. The side panel logs which one wrote each message. Setting it on a public deployment spends API credits on every visitor's cart check. |
| `DROP_SECRET` | 16+ characters. Encrypts the Swiggy OAuth tokens at rest (AES-256-GCM, `.swiggy/*.enc`); in demo mode it signs the visitor cookie. Without it, tokens stay in memory and you sign in again after each restart. |
| `APP_BASE_URL` | Default `http://localhost:3000`. The OAuth redirect is `APP_BASE_URL/api/swiggy/callback`. |
| `ALLOW_REAL_ORDER` | Default `false`. With `false`, "Place order" runs every check and stops at **Order ready to place (demo mode)**; nothing is ordered. With `true`, an explicit confirm dialog comes before `place_food_order`. **On production this places a real cash-on-delivery order.** The older name `SWIGGY_ALLOW_ORDER_PLACEMENT` still works. Always off in demo mode. |
| `SWIGGY_FOOD_MCP_URL`, `SWIGGY_INSTAMART_MCP_URL` | Default `https://mcp.swiggy.com/food` and `/im`. Point them at staging (`https://mcp-staging.swiggy.com/…`) or at the local test double. Badges read **LIVE · <tool>**, **STAGING** or **MOCK** to match, and the status shows "Food: connected (live)" / "Instamart: connected (live)". |
| `DROP_TODAY`, `DROP_TIME` | Override the demo day (`YYYY-MM-DD`) or time (`HH:MM`, IST). The app runs on a fixed clock, **Saturday 19 Dec 2026, 7:45 pm**, so every take shows the same drops. `21:30` shows the 10:15 pm late drop open. |
| `DROP_CLOCK` | `real` uses the real date and time instead of the demo clock. |
| `DROP_DEMO` | `1` turns on demo mode (below). |
| `ANTHROPIC_MODEL`, `DROP_COPILOT=template`, `SWIGGY_CLIENT_NAME` | Optional overrides. |

Deployments set up before the rename can keep `POCKET_DEMO` and `POCKET_SECRET`: they are read as a fallback for `DROP_DEMO` and `DROP_SECRET`. `POCKET_TODAY` is ignored.

### Checks

```bash
npm test && npm run typecheck && npm run lint && npm run build
```

The unit tests cover the drop engine (schedule, fee per person, riders, join ticker, departure), Gang Pass (threshold, discount, recap), the money engine (swaps, coupons, One-Stop Cart, group optimiser, split-pay), the hostel seed, the copilot's amount validator and templates, and the Swiggy result normalisers.

---

## What's real on screen

Every Swiggy-backed element carries a badge that says where its data comes from.

| Badge | Means | Where |
|---|---|---|
| **LIVE · <tool>** | A real Swiggy MCP call (production) | Carts, menus, fees, coupons, Instamart products, order tracking |
| **DEMO · <tool>** | The same MCP call, answered by the built-in test double (hosted demo) | Same places, on the Vercel link |
| **DROP ENGINE** | Deterministic TypeScript in `lib/drop` and `lib/money`. Never the LLM. | Fee per person, riders, next step, all-in price, best move, One-Stop Cart, group optimiser, split-pay, gang discount |
| **SIMULATED** | No Swiggy tool exists for this yet | Drop schedule and join counts, gang members, Student Rewards badge, UPI requests, Hostel Run schedule and fee, the rider tracker when no real order was placed |
| **SAMPLE DATA** | Seeded history | Hostel order patterns, the monthly gang recap |
| **✦ Claude / Template** | Who wrote the copilot sentence | The copilot bubble in *Check before you pay* |

### The drop engine

- **Fee per person.** A drop sends `riders = ⌈orders ÷ 4⌉` riders (max 4 orders each), and every rider trip costs the real delivery fee from `get_food_cart` (₹32 in the test double). The orders share it: `fee each = max(₹5, round(riders × fee ÷ orders))`, never above ordering alone. So 10 orders (3 riders) → ₹10 each, 12 → ₹8, 16 (4 riders) → ₹8. The next step is the first order count that saves ₹2 or more ("2 more orders → ₹8 each"). "₹24 cheaper" on the check screen is ₹32 → ₹8 at the drop's usual 16 orders.
- **Join counts** are simulated and counts only: no names, initials, avatars or rooms anywhere. At 7:45 pm the 8:30 pm drop has 10 orders; on screen one more joins every 3 seconds up to its usual 16 (you take one of them when you join), then it stops.
- **Gang Pass.** 3+ gang members in the same drop: 10% off each member's food after coupons.
- **Hostel seed.** About 60 students' past orders over 4 weeks (472 orders, counts only) give the patterns on the Drops tab: most orders from two brands, and Saturday peaks at 8–9 pm and 10 pm–12 am.

### The copilot

The model never does money maths. `lib/copilot/brief.ts` builds a JSON brief: the live cart, the best move and the next drop, all computed by the engine from MCP data, with every amount already formatted as `₹…`. Claude returns one short sentence (`lib/copilot/copilot.ts`). `lib/copilot/validate.ts` rejects it if any ₹ amount in it is not in the brief, or if it names a coupon code that is not in the brief; a rejected message is replaced with the template (`lib/copilot/templates.ts`). The model is `claude-opus-5-5` at low effort, with the API's server-side refusal fallback turned on.

---

## Swiggy MCP tools used

| Feature | Tools |
|---|---|
| Gate Drops | `get_food_cart` (the real fee and the cart attached to a drop), `track_food_order` (LIVE tracking after a real order) |
| AI smart cart | `search_restaurants`, `get_restaurant_menu`, `update_food_cart`, `get_food_cart`, `flush_food_cart`, `fetch_food_coupons`, `apply_food_coupon`, `search_products` (Instamart alternative), `place_food_order` (only with `ALLOW_REAL_ORDER=true` and a confirm), `get_food_orders` |
| Gang Pass | `search_restaurants`, `get_restaurant_menu`, `fetch_food_coupons`, `update_food_cart` (the combined cart) |
| Instamart Hostel Run | `your_go_to_items` ("Usually needed"), `search_products`, `update_cart`, `get_cart` |
| Both servers | `get_addresses` |

### What is simulated, and why

Swiggy MCP has no shared-cart, group-order, gang or payment-request tool yet. So drop scheduling and join counts, gang membership and Student Rewards verification, UPI requests (nothing is sent), the Hostel Run schedule and fee, and the rider tracker (when no real order was placed) are simulated and labelled SIMULATED. Carts, menus, fees, coupons and products are real from Swiggy (or the test double on the hosted demo).

---

## How the Swiggy MCP integration works

This follows Swiggy's developer docs (Authenticate, Connect with the MCP SDK, Read tool results, Errors, Rate limits, Order food, Order groceries):

- **Auth.** OAuth 2.1 with PKCE (S256), dynamic client registration, scope `mcp:tools`. The `@modelcontextprotocol/sdk` client discovers the authorization server from the 401's `resource_metadata`. One token is shared by `/food` and `/im`, and refresh tokens rotate. See `lib/swiggy/oauth.ts` and `app/api/swiggy/{connect,callback}`.
- **Transport.** `StreamableHTTPClientTransport` in stateless JSON mode. Sessions are opened one server at a time, never in parallel. All calls happen in route handlers; the browser only talks to `/api/*`. See `lib/swiggy/mcp.ts`.
- **Tool discovery.** No tool name is guessed. Each call checks the tool appears in that server's `listTools()` result, and fails with a clear error if it is missing.
- **Results.** Read `structuredContent` first, then the JSON text envelope. `isError` or `success:false` throws `SwiggyToolError`, which carries Swiggy's `reportId`.
- **Retries.** Retryable errors (429 and `Retry-After`, 5xx, -32000, -32603, timeouts) back off from 500 ms, doubling to 8 s, with up to 5 retries. `place_food_order` is **never** retried. If it fails, the app checks `get_food_orders(activeOnly)` and reports "uncertain" instead of ordering twice.
- **Orders.** An explicit confirm sheet comes first. Swiggy's ₹1000 cap is enforced, and the cart is re-read just before the order (a changed total is refused). Payment is cash on delivery only, with Swiggy's wording: "pay in the Swiggy app any time until delivery, or on delivery". Tracking polls at most every 10 s.
- **Privacy.** The call log masks addresses, phone numbers and coordinates, and never logs response bodies. Addresses are cached in memory.
- **Brand.** "Powered by Swiggy" and "Powered by Instamart" badges use the square logos on discovery, cart and tracking screens. There is no "official app" claim.

### Adapter map

| App function | Swiggy tool |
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
SWIGGY_FOOD_MCP_URL=http://localhost:4010/food SWIGGY_INSTAMART_MCP_URL=http://localhost:4010/im ALLOW_REAL_ORDER=true DROP_SECRET=rehearsal-secret-123 npm run dev
```

Don't record the competition video against the mock: the badges will say MOCK.

---

## Hosted demo (Vercel)

The public link runs in **demo mode** (`DROP_DEMO=1`), so judges can click through without a Swiggy account. It is not the real integration:

- **Swiggy is replaced by the same test double**, run inside the app and reached over MCP's in-memory transport (`lib/demo/fake-swiggy.mjs`). The MCP client, tool names, adapters, cart check and engine are the same code as the live version. Restaurant names are invented (for example *Meal Box Co.* and *Bowl Street* stand in for the brands that lead hostel orders).
- **Nothing reaches Swiggy.** Sign-in is off, and "Place order" goes to the test double. Badges read **DEMO**, and a notice at the top says it is a student prototype, not an official Swiggy app.
- **Each visitor gets their own copy.** Carts, the joined drop, the gang and the run list live in a signed, compressed cookie (`lib/demo/visitor.ts`), so no visitor sees another's data and no server storage is needed. The calls panel is fed by the tool calls each response made.
- **Why not real Swiggy from Vercel:** Swiggy's v1 access is invite-based and only allowlisted redirect URIs can sign in (`http://localhost` is allowed for local development). A hosted URL would need Swiggy to add it.

Environment variables for the hosted demo:

| Variable | Value |
| --- | --- |
| `DROP_DEMO` (or `POCKET_DEMO`) | `1` |
| `DROP_SECRET` (or `POCKET_SECRET`) | 16+ random characters; signs the visitor cookie |
| `ANTHROPIC_API_KEY` | optional; without it the copilot uses its template messages, labelled Template. With it, every visitor's check spends credits. |

To try demo mode locally:

```bash
DROP_DEMO=1 DROP_SECRET=local-demo-secret npm run dev
```

---

## A 2–3 minute demo script

The app runs on a fixed clock: **Saturday 19 Dec 2026, 7:45 pm**, Hostel 4, Example University, Mumbai. Open **How it works** and click **Reset to Sat 19 Dec, 7:45 pm** in the left panel. Tick **Blur addresses** before recording. Record in full screen (F11). Keep the panels hidden except when you point at the calls log.

1. **Drops (30 s).** *"8:30 pm gate drop is open: 10 orders joined, fee now ₹10 each."* Watch it tick up to *"16 orders joined, fee now ₹8 each. Join before 8:15 pm?"*, "16 orders · 4 riders instead of 16". Read the honesty note under the card.
2. **Food → One-Stop (20 s).** *What are you craving?* → "pizza + butter paneer": *"Pizza + butter paneer? Campus Bites has both: ₹470 all-in, one delivery fee instead of two."* vs *"From separate places: ₹640 with 2–3 delivery fees"*. **Add all to cart**.
3. **Food → "pizza" → Campus Pizza Lab (35 s).** Add the **Large Farmhouse Pizza** → View cart → **Check before you pay**. ₹400 all-in with the breakdown; *"₹24 cheaper if you join the 8:30 pm gate drop"* (₹32 → ₹8); best move: the **Pizza + Garlic Bread Combo** + **HOSTEL40**, ₹400 → ₹260. Copilot: *"₹400 all-in. The ₹260 combo + HOSTEL40 gets you the same meal, and the 8:30 pm drop saves another ₹24 on delivery."* Join the drop, tap **Do both**, then **Place order** → *Order ready to place (demo mode)*.
4. **Gang (40 s).** Register a gang (verified via Student Rewards, simulated): *"3 of your gang are in the 8:30 pm drop: 10% off for each of you."* **Start a group cart** → **Optimise**: *"6 friends, 6 cravings: one restaurant covers all. ₹1,640 separately → ₹1,190 combined."* Split-pay with the gang discount, **Send UPI requests** (simulated), the December gang recap and **Share** (PNG).
5. **Drops → Demo: skip to 8:30 pm (15 s).** *"16 orders, 4 riders instead of 16. Fee ₹8 each, gang 10% off."* and the tracker ("Rider 2 of 4 at the gate"; LIVE via `track_food_order` when a real order was placed).
6. **Run (15 s).** Tuesday 7:30 pm Hostel Run, "21 hostelmates in this run". Add coffee or Maggi from **Usually needed** (a real `update_cart`), then *"Instant delivery fee ₹25 vs Hostel Run fee ₹7"*.

### Walkthrough mode for recording

Open the app with `?demo=1` (for example `https://swiggy-pocket.vercel.app/?demo=1`). A **Demo walkthrough** card appears bottom left. **Start walkthrough** resets the demo state and reloads. Each **Next** then runs one step of the video by operating the app's own buttons, so every step makes the same MCP calls (the test double on the hosted copy) as tapping by hand: Drops (10 → 16 orders) → Food (One-Stop search, Add all to cart, Campus Pizza Lab, Check before you pay, join the drop) → Gang (3 in the drop, optimiser, split-pay) → Run (add Maggi). Nothing is faked: the walkthrough only controls timing and resets. **Reset demo** (there, and in the left panel) goes back to Sat 19 Dec, 7:45 pm.

---

## Limits (by design, for a prototype)

- **Dishes with size or add-on options** (`hasVariants`) cannot be added from the app: their schemas aren't documented. They show "add in the Swiggy app".
- **Gate Drops, Gang Pass membership and the Hostel Run schedule are simulated** (see above). Fees and carts are real from Swiggy.
- **Group carts over ₹1,000** (the ₹1,190 demo group cart) can be built through MCP but not placed: Swiggy's MCP order cap is ₹1,000.
- **Instamart checkout is left to the Swiggy app.** The Run fills the real Instamart cart; it doesn't call `checkout`.
- **The app's own state** (joined drop, gang, Hostel Run list) lives in `.swiggy/hostel-drop.json` for a single local user. It is gitignored. In demo mode it lives in each visitor's cookie instead.
- **Production checklist**, if this went further: apply at Swiggy's `/access` page with this video, use an HTTPS redirect, move token storage to a KMS-backed store, and get a DPA for LLM inference outside India (the brief sent to Claude holds no address or phone number, only dish names and amounts).

## Layout

```
app/                 UI (phone frame, screens) and route handlers under app/api
lib/drop/            drop engine, Gang Pass, hostel seed, app flows (cart check, moves, order, drops), state
lib/money/           deterministic money engine (swaps, coupons, One-Stop, group optimiser, split-pay) + tests
lib/copilot/         brief → Claude → validator → template fallback
lib/swiggy/          MCP client, OAuth, Food + Instamart adapters, normalisers
lib/demo/            test double data and tools, per-visitor cookie state (demo mode)
scripts/             local Swiggy MCP test double (HTTP + OAuth)
```

*Not an official Swiggy app. A student prototype built on Swiggy's public MCP servers.*
