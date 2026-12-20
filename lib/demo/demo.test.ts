import { beforeAll, describe, expect, it } from "vitest";
import { freshState } from "@/lib/pocket/state";
import { callTool } from "@/lib/swiggy/mcp";
import { decodeVisitor, encodeVisitor, encodeWithinLimit, freshVisitor, runAsVisitor } from "./visitor";

// Demo mode: the visitor cookie codec and the in-process test double.

beforeAll(() => {
  process.env.POCKET_DEMO = "1";
  process.env.POCKET_SECRET = "test-secret-for-the-codec";
});

describe("visitor cookie", () => {
  it("round-trips a visitor's state", () => {
    const s = freshVisitor();
    s.pocket = freshState("2026-12-19");
    s.swiggy.foodCart = { restaurantId: "r_101", items: [{ id: "m_1011", quantity: 2 }], coupon: null };
    expect(decodeVisitor(encodeVisitor(s))).toEqual(s);
  });

  it("starts fresh when the cookie was changed or signed with another secret", () => {
    const s = freshVisitor();
    s.swiggy.foodCart.restaurantId = "r_101";
    const enc = encodeVisitor(s);
    const [sig, payload] = enc.split(".");
    const forged = `${sig}.${payload.slice(0, -2)}AA`;
    expect(decodeVisitor(forged).swiggy.foodCart.restaurantId).toBeNull();
    expect(decodeVisitor(`.${payload}`).swiggy.foodCart.restaurantId).toBeNull();
    expect(decodeVisitor("not a cookie").journey.checks).toEqual([]);
  });

  it("fits a full sample month in the cookie budget (3 x 3800 chars)", () => {
    const s = freshVisitor();
    s.pocket = freshState("2026-12-19");
    s.swiggy.orders = Array.from({ length: 5 }, (_, i) => ({ orderId: `DEMO${i}`, at: i, restaurantName: "Test", total: 300 }));
    expect(encodeWithinLimit(s).length).toBeLessThanOrEqual(3 * 3800);
  });
});

describe("test double over MCP", () => {
  it("keeps each visitor's cart apart and reports the calls made", async () => {
    const a = freshVisitor();
    const b = freshVisitor();
    const addresses = await runAsVisitor(a, () => callTool<{ addresses?: Array<{ id: string }> }>("food", "get_addresses"));
    const addressId = JSON.stringify(addresses.result).match(/"(addr_[^"]+)"/)?.[1];
    expect(addressId).toBeTruthy();

    const found = await runAsVisitor(a, () => callTool("food", "search_restaurants", { addressId, query: "biryani" }));
    const restaurantId = JSON.stringify(found.result).match(/"(r_\d+)"/)?.[1];
    expect(restaurantId).toBeTruthy();
    const menu = await runAsVisitor(a, () => callTool("food", "get_restaurant_menu", { addressId, restaurantId }));
    const itemId = JSON.stringify(menu.result).match(/"(m_\d+)"/)?.[1];
    expect(itemId).toBeTruthy();

    // Both visitors use the one shared MCP connection, at the same time.
    const [addA, cartB] = await Promise.all([
      runAsVisitor(a, () =>
        callTool("food", "update_food_cart", { addressId, restaurantId, cartItems: [{ menu_item_id: itemId, quantity: 1 }] }),
      ),
      runAsVisitor(b, () => callTool("food", "get_food_cart", { addressId })),
    ]);
    expect(addA.state.swiggy.foodCart.items).toHaveLength(1);
    expect(addA.calls.map((c) => c.tool)).toEqual(["update_food_cart"]);
    expect(cartB.state.swiggy.foodCart.items).toHaveLength(0);
    expect(cartB.calls.map((c) => c.tool)).toEqual(["get_food_cart"]);
    expect(b.swiggy.foodCart.items).toHaveLength(0);
  });
});
