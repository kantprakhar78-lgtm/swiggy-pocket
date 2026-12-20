import { describe, expect, it } from "vitest";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { normaliseAddresses, normaliseCart, normaliseMenu, normaliseOrder, normaliseRestaurants, normaliseTracking } from "./food";
import { normaliseInstamartCart, normaliseProducts } from "./instamart";
import { readToolData, SwiggyToolError } from "./mcp";
import { normaliseCoupons, num, parseCouponTerms } from "./parse";

// Fixtures follow the output schemas on Swiggy's reference pages
// (mcp.swiggy.com/builders/docs/reference/...). IDs are made up.

describe("readToolData (Swiggy 'Read tool results')", () => {
  it("prefers structuredContent", () => {
    const r = { content: [{ type: "text", text: "Found 2 saved addresses" }], structuredContent: { addresses: [] } } as CallToolResult;
    expect(readToolData("food", "get_addresses", r)).toEqual({ addresses: [] });
  });
  it("falls back to the JSON envelope in content, merging siblings of data", () => {
    const r = { content: [{ type: "text", text: JSON.stringify({ success: true, data: { a: 1 }, lat: 2 }) }] } as CallToolResult;
    expect(readToolData("food", "x", r)).toEqual({ a: 1, lat: 2 });
  });
  it("throws Swiggy's message on isError or a success:false envelope", () => {
    const env = { success: false, error: { message: "Restaurant is closed", reportId: "ERR-1" } };
    const r1 = { isError: true, content: [{ type: "text", text: "x" }], structuredContent: env } as CallToolResult;
    const r2 = { content: [{ type: "text", text: JSON.stringify(env) }], structuredContent: env } as CallToolResult;
    for (const r of [r1, r2]) {
      try {
        readToolData("food", "update_food_cart", r);
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(SwiggyToolError);
        expect((e as SwiggyToolError).message).toBe("Restaurant is closed");
        expect((e as SwiggyToolError).reportId).toBe("ERR-1");
      }
    }
  });
});

describe("Food normalisers", () => {
  it("addresses + default", () => {
    const book = normaliseAddresses({
      addresses: [{ id: "a1", addressLine: "Hostel 4, Room 212", phoneNumber: "x", addressCategory: "Other", addressTag: "Hostel" }],
      resolution: { defaultAddressId: "a1", resolutionSource: "ranked_saved_address", needsUserClarification: false, candidateAddressIds: [] },
    });
    expect(book).toEqual({ addresses: [{ id: "a1", label: "Hostel", line: "Hostel 4, Room 212" }], defaultId: "a1" });
  });

  it("restaurants: string costForTwo, OPEN flag", () => {
    const rs = normaliseRestaurants({
      restaurants: [
        { id: "r1", name: "Behrouz", cuisines: ["Biryani"], avgRating: 4.3, costForTwo: "₹500 for two", deliveryTimeMinutes: 32, availabilityStatus: "OPEN", distanceKm: 2.1 },
        { id: "r2", name: "Closed Co", cuisines: [], availabilityStatus: "CLOSED" },
      ],
      dishes: [],
    });
    expect(rs[0]).toMatchObject({ id: "r1", costForTwo: 500, isOpen: true, rating: 4.3, etaMinutes: 32, distanceKm: 2.1 });
    expect(rs[1].isOpen).toBe(false);
  });

  it("menu: flat and nested categories, numeric inStock, variants flagged", () => {
    const m = normaliseMenu(
      {
        restaurant: { id: "r1", name: "Behrouz", isOpen: true },
        categories: [
          { title: "Biryani", items: [{ id: "m1", name: "Chicken Dum Biryani", price: 349, inStock: 1, isVeg: false, hasVariants: true }] },
          { title: "Sides", subcategories: [{ title: "Raita", items: [{ id: "m2", name: "Raita", price: 59, inStock: 0, isVeg: true }] }] },
        ],
        totalCategories: 2,
        page: 1,
        pageSize: 5,
        hasMore: false,
      },
      "r1",
    );
    expect(m.categories).toEqual(["Biryani", "Raita"]);
    expect(m.items[0]).toMatchObject({ id: "m1", price: 349, inStock: true, isVeg: false, needsCustomisation: true, category: "Biryani" });
    expect(m.items[1]).toMatchObject({ id: "m2", inStock: false, isVeg: true, needsCustomisation: false });
  });

  it("cart: get_food_cart shape (data.data + availablePaymentMethods), coupon only applied when discount > 0", () => {
    const c = normaliseCart({
      data: {
        cart_id: "c1",
        restaurant: { id: "r1", name: "Behrouz" },
        items: [{ menu_item_id: "m1", name: "Chicken Dum Biryani", quantity: 2, is_veg: "false", subtotal: 698, total: 698, final_price: 349 }],
        item_count: 2,
        pricing: { item_total: 698, delivery_charge: 39, taxes_and_charges: 52.4, to_pay: 789.4 },
        offers: { coupon_applied: "TRYNEW", coupon_discount: 0 },
      },
      addressId: "a1",
      availablePaymentMethods: ["Cash"],
    });
    expect(c.lines[0]).toEqual({ itemId: "m1", name: "Chicken Dum Biryani", quantity: 2, unitPrice: 349, lineTotal: 698, isVeg: false });
    expect(c.bill).toMatchObject({ itemTotal: 698, deliveryFee: 39, toPay: 789.4 });
    expect(c.appliedCoupon).toBeUndefined(); // auto-suggested, not applied
    expect(c.availablePaymentMethods).toEqual(["Cash"]);
    expect(c.cartId).toBe("c1");
  });

  it("cart: update_food_cart shape ({data, statusCode}) and an empty cart", () => {
    const c = normaliseCart({ data: { items: [], pricing: { item_total: 0, delivery_charge: 0, taxes_and_charges: 0, to_pay: 0 } }, statusCode: 0 });
    expect(c.empty).toBe(true);
  });

  it("order + tracking", () => {
    expect(normaliseOrder({ orderId: "o1", status: "CONFIRMED", normalizedStatus: "success", items: [{ name: "Biryani", quantity: 1 }], totalAmount: "450" })).toMatchObject({
      orderId: "o1",
      totalAmount: 450,
      items: [{ name: "Biryani", quantity: 1 }],
    });
    expect(normaliseTracking({ orders: [{ orderId: "o1", title: "Behrouz", orderStatus: "Out for delivery", etaText: "12 mins", progressPercentage: 70 }] })[0]).toMatchObject({
      orderId: "o1",
      status: "Out for delivery",
      progress: 70,
    });
  });
});

describe("coupons", () => {
  it("parses Swiggy's published coupon terms", () => {
    expect(parseCouponTerms("60% OFF UPTO ₹120", "On orders above ₹199")).toEqual({ percentOff: 60, maxDiscount: 120, minOrder: 199 });
    expect(parseCouponTerms("FLAT ₹100 OFF", "Valid on orders above Rs.399")).toEqual({ flatOff: 100, minOrder: 399 });
    expect(parseCouponTerms("Get ₹75 off", undefined)).toEqual({ flatOff: 75 });
    expect(parseCouponTerms("FREE DELIVERY", "on orders of ₹149 & above")).toEqual({ minOrder: 149, freeDelivery: true });
    expect(parseCouponTerms("Exclusive offer for you")).toEqual({});
  });

  it("normalises fetch_food_coupons (id is the code), de-duplicated", () => {
    const cs = normaliseCoupons({
      coupon_sections: [
        { title: "Best", coupons: [{ id: "TRYNEW", applicable: true, title: "60% OFF UPTO ₹120", subtitle: "Above ₹199" }] },
        { title: "More", coupons: [{ id: "trynew", applicable: true }, { id: "BIGSAVE", applicable: false, title: "FLAT ₹150 OFF" }] },
      ],
      summary: { total_coupons: 3, applicable_coupons: 2, sections_count: 2, filter_applied: "COD only" },
    });
    expect(cs.map((c) => c.code)).toEqual(["TRYNEW", "BIGSAVE"]);
    expect(cs[0]).toMatchObject({ applicable: true, percentOff: 60, maxDiscount: 120, minOrder: 199 });
    expect(cs[1]).toMatchObject({ applicable: false, flatOff: 150 });
  });

  it("num reads money strings", () => {
    expect(num("₹1,299")).toBe(1299);
    expect(num("Rs. 49.50")).toBe(49.5);
    expect(num("abc")).toBeUndefined();
  });
});

describe("Instamart normalisers", () => {
  it("search_products: first in-stock variation, offer price, spin/sku refs", () => {
    const ps = normaliseProducts({
      nextOffset: "1",
      products: [
        {
          displayName: "Coca-Cola",
          brand: "Coca-Cola",
          inStock: true,
          isAvail: true,
          productId: "p1",
          parentProductId: "pp1",
          variations: [
            { spinId: "s0", skuId: "k0", quantityDescription: "2 L", displayName: "Coca-Cola 2 L", brandName: "Coca-Cola", price: { mrp: 99, offerPrice: 95 }, isInStockAndAvailable: false },
            { spinId: "s1", skuId: "k1", quantityDescription: "750 ml", displayName: "Coca-Cola 750 ml", brandName: "Coca-Cola", price: { mrp: 45, offerPrice: 40 }, isInStockAndAvailable: true },
          ],
        },
      ],
    });
    expect(ps).toEqual([
      { id: "s1", name: "Coca-Cola 750 ml", price: 40, mrp: 45, quantityLabel: "750 ml", inStock: true, brand: "Coca-Cola", imageUrl: undefined, addRef: { spinId: "s1", skuId: "k1" } },
    ]);
  });

  it("get_cart: string totals", () => {
    const c = normaliseInstamartCart({
      cartTotalAmount: "₹138",
      items: [{ spinId: "s1", skuId: "k1", productId: "p1", itemName: "Maggi", quantity: 2, isInStockAndAvailable: true, mrp: 15, discountedFinalPrice: 14 }],
      billBreakdown: { lineItems: [{ label: "Item total", value: "₹28" }], toPay: { label: "To pay", value: "₹138" } },
    });
    expect(c.lines[0]).toMatchObject({ spinId: "s1", quantity: 2, unitPrice: 14, lineTotal: 28 });
    expect(c.toPay).toBe(138);
    expect(c.total).toBe(138);
  });
});
