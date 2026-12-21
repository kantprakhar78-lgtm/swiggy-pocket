import { describe, expect, it } from "vitest";
// The hosted demo's test double: menus, searches and coupons in Swiggy's shapes.
import { fakeTools, freshFakeState } from "../demo/fake-swiggy.mjs";
import { normaliseMenu, normaliseRestaurants } from "../swiggy/food";
import { normaliseCoupons } from "../swiggy/parse";
import { optimiseGroup, oneStop, parseCravings } from "./onestop";
import type { Coupon, MenuItem, Restaurant } from "./types";

type Tool = [unknown, (args: Record<string, unknown>, st: unknown) => { structuredContent: unknown }];
const food = fakeTools("food") as unknown as Record<string, Tool>;
const st = freshFakeState();
const call = (name: string, args: Record<string, unknown>) => food[name][1](args, st).structuredContent;

function world(cravings: string[]) {
  const searches: Record<string, Restaurant[]> = {};
  const menus: Record<string, MenuItem[]> = {};
  const coupons: Record<string, Coupon[]> = {};
  for (const c of cravings) {
    searches[c] = normaliseRestaurants(call("search_restaurants", { query: c })).slice(0, 3);
    for (const r of searches[c]) {
      menus[r.id] ??= normaliseMenu(call("get_restaurant_menu", { restaurantId: r.id }), r.id).items;
      coupons[r.id] ??= normaliseCoupons(call("fetch_food_coupons", { restaurantId: r.id, addressId: "addr_hostel" }));
    }
  }
  return { searches, menus, coupons };
}

describe("parseCravings", () => {
  it("splits on + , and 'and', and reads 'under ₹500'", () => {
    expect(parseCravings("pizza + butter paneer + cold coffee under ₹500")).toEqual({
      cravings: ["pizza", "butter paneer", "cold coffee"],
      maxTotal: 500,
    });
    expect(parseCravings("Biryani, raita and coke").cravings).toEqual(["biryani", "raita", "coke"]);
  });
});

describe("One-Stop Cart (deck)", () => {
  it("pizza + butter paneer: Campus Bites has both, ₹470 all-in vs ₹640 from separate places", () => {
    const { searches, menus } = world(["pizza", "butter paneer"]);
    const r = oneStop({ cravings: ["pizza", "butter paneer"], searches, menus, feesEach: 59 });
    expect(r.best?.restaurant.name).toBe("Campus Bites");
    expect(r.best?.dishes.map((d) => [d.name, d.price])).toEqual([
      ["Margherita Pizza (Medium)", 199],
      ["Butter Paneer with 2 Rotis", 212],
    ]);
    expect(r.best?.allIn).toBe(470);
    expect(r.separate?.allIn).toBe(640);
    expect(r.separate?.deliveries).toBe(2);
    expect(r.saves).toBe(170);
  });

  it("flags a cart over the student's 'under ₹X'", () => {
    const { searches, menus } = world(["pizza", "butter paneer", "cold coffee"]);
    const r = oneStop({ cravings: ["pizza", "butter paneer", "cold coffee"], maxTotal: 500, searches, menus, feesEach: 59 });
    expect(r.best?.allIn).toBe(589);
    expect(r.overLimit).toBe(true);
  });

  it("no restaurant has everything: the best pair, one extra fee", () => {
    const { searches, menus } = world(["biryani", "momos"]);
    const r = oneStop({ cravings: ["biryani", "momos"], searches, menus, feesEach: 59 });
    expect(r.best).toBeNull();
    expect(r.pair?.extraFee).toBe(59);
    expect(r.pair?.second.restaurant.name).toBe("Roll Junction");
  });
});

describe("group optimiser (deck)", () => {
  const orders = [
    { person: "Friend 1", craving: "farmhouse pizza" },
    { person: "Friend 2", craving: "farmhouse pizza" },
    { person: "Friend 3", craving: "butter paneer" },
    { person: "Friend 4", craving: "cold coffee" },
    { person: "Friend 5", craving: "garlic bread" },
    { person: "Friend 6", craving: "dal makhani" },
  ];

  it("6 friends, 6 cravings: one restaurant, ₹1,640 separately -> ₹1,190 combined", () => {
    const w = world([...new Set(orders.map((o) => o.craving))]);
    const plan = optimiseGroup({ orders, ...w, feesEach: 59 })!;
    expect(plan.restaurant.name).toBe("Campus Bites");
    expect(plan.separately.allIn).toBe(1640);
    expect(plan.lines.map((l) => l.name).sort()).toEqual([
      "Butter Paneer with 2 Rotis",
      "Cold Coffee",
      "Dal Makhani with Rice",
      "Farmhouse Pizza for 2 + Garlic Bread Combo",
    ]);
    expect(plan.coupon).toEqual({ code: "FLAT100", saves: 100 });
    expect(plan.allIn).toBe(1190);
    expect(plan.saves).toBe(450);
    expect(plan.steps.reduce((s, x) => s + x.saves, 0)).toBe(450);
  });

  it("split-pay: shares follow what each friend ordered, fees equal, and add up to the total", () => {
    const w = world([...new Set(orders.map((o) => o.craving))]);
    const plan = optimiseGroup({ orders, ...w, feesEach: 59 })!;
    expect(plan.shares.map((s) => s.person)).toEqual(orders.map((o) => o.person));
    expect(Math.round(plan.shares.reduce((s, x) => s + x.total, 0) * 100)).toBe(119000);
    expect(plan.shares[0].total).toBe(plan.shares[1].total);
    expect(plan.shares[3].total).toBeLessThan(plan.shares[2].total);
    expect(JSON.stringify(plan)).not.toMatch(/room|block|initial|avatar/i);
  });
});
