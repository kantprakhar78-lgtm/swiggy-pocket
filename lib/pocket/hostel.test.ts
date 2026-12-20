import { describe, expect, it } from "vitest";
import { hostelGroup, ridersFor, splitDeliveryFee } from "./hostel";

describe("hostel group (counts only)", () => {
  it("has no names, rooms or other personal fields", () => {
    const g = hostelGroup("r_103", Date.parse("2026-12-22T21:12:00+05:30"));
    expect(Object.keys(g).sort()).toEqual(["closesAt", "minutesLeft", "orders", "restaurantId", "riders", "simulated"]);
    expect(g.orders).toBe(14);
    expect(g.riders).toBe(4);
    expect(g.minutesLeft).toBe(8);
  });

  it("needs one rider per 4 orders", () => {
    expect([1, 4, 5, 8, 14, 17].map(ridersFor)).toEqual([1, 1, 2, 2, 4, 5]);
  });

  it("splits the fee by orders in your bundle, max 4", () => {
    expect(splitDeliveryFee(39, 14)).toEqual({ deliveryFee: 39, ordersInBundle: 4, yourShare: 9.75, youSave: 29 });
    expect(splitDeliveryFee(39, 2)).toMatchObject({ ordersInBundle: 2, yourShare: 19.5, youSave: 19 });
    expect(splitDeliveryFee(0, 14)).toMatchObject({ yourShare: 0, youSave: 0 });
  });
});

describe("Pocket suggests (Hostel Run restock)", () => {
  const goTo = [
    { id: "a", name: "Instant Coffee 50 g jar" },
    { id: "b", name: "Instant Masala Noodles" },
    { id: "c", name: "Anti-Dandruff Shampoo", inStock: false },
    { id: "d", name: "Toned Milk" },
    { id: "e", name: "Whole Wheat Bread" },
  ];
  it("takes the first 3 go-to items that are in stock and not on the list", async () => {
    const { restockSuggestions } = await import("./hostel");
    expect(restockSuggestions(goTo, []).map((p) => p.id)).toEqual(["a", "b", "d"]);
    expect(restockSuggestions(goTo, [{ productId: "b", name: "Instant Masala Noodles" }]).map((p) => p.id)).toEqual(["a", "d", "e"]);
  });
});
