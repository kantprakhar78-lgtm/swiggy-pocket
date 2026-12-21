import { describe, expect, it } from "vitest";
import { clampGangSize, friendLabels, gangDiscountOn, gangProgress, gangRecap, withGangDiscount } from "./gang";
import { hostelInsights } from "./insights";
import { GANG_DROPS, HOSTEL_STUDENTS, hostelOrders } from "./seed";

describe("Gang Pass", () => {
  it("a gang is 4-8 hostelmates, shown only as Friend 1…7", () => {
    expect([2, 4, 6, 8, 12].map(clampGangSize)).toEqual([4, 4, 6, 8, 8]);
    expect(friendLabels(6)).toEqual(["Friend 1", "Friend 2", "Friend 3", "Friend 4", "Friend 5"]);
  });

  it("3+ of the gang in the same drop: 10% off each", () => {
    const gang = { size: 6, verified: true };
    expect(gangProgress(gang, 2, false)).toMatchObject({ inDrop: 2, withYou: 3, qualifies: false, qualifiesWithYou: true, rate: 0.1 });
    expect(gangProgress(gang, 2, true)).toMatchObject({ inDrop: 3, qualifies: true });
    expect(gangProgress(null, 2, true)).toBeNull();
    expect(gangDiscountOn(201, 3)).toBe(20);
    expect(gangDiscountOn(201, 2)).toBe(0);
  });

  it("split-pay takes 10% off each person's food when the gang qualifies", () => {
    const shares = withGangDiscount([{ items: 200, total: 230 }, { items: 150, total: 180 }], true);
    expect(shares).toEqual([
      { items: 200, total: 230, gangOff: 20, pay: 210 },
      { items: 150, total: 180, gangOff: 15, pay: 165 },
    ]);
  });

  it("monthly gang recap: counts and rupees, top restaurant, no members", () => {
    const r = gangRecap(GANG_DROPS, "2026-12");
    expect(r).toEqual({ month: "2026-12", dropsTogether: 9, feesShared: 958, gangDiscount: 628, topRestaurant: "Meal Box Co.", topRestaurantDrops: 4, total: 1586 });
  });
});

describe("hostel seed (counts only)", () => {
  it("~60 students, most orders from two brands, peaks Saturday 8-9 pm and 10 pm-12 am", () => {
    const rows = hostelOrders("2026-12-19");
    expect(rows.every((r) => Object.keys(r).sort().join() === "date,hour,restaurant,student")).toBe(true);
    const i = hostelInsights(rows);
    expect(i.students).toBe(HOSTEL_STUDENTS);
    expect(i.topBrands.map((b) => b.name)).toEqual(["Meal Box Co.", "Bowl Street"]);
    expect(i.topBrandsShare).toBeGreaterThanOrEqual(50);
    expect(i.busiestDay).toBe("Saturday");
    expect(i.peaks).toEqual(["8–9 pm", "10 pm–12 am"]);
  });
});
