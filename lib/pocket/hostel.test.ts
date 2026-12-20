import { describe, expect, it } from "vitest";
import { CAMPUS, dropFeePerPerson, dropsAt, hostelRunJoiners, nextFeeStep, nextHostelRun } from "./hostel";

const AT_8PM = Date.parse("2026-12-22T20:00:00+05:30");

describe("Hostel Drops (counts only)", () => {
  it("8:30 pm gate drop at 8 pm: 14 orders joined, fee now ₹8 each, closes 8:15 pm", () => {
    const drops = dropsAt("2026-12-22", AT_8PM, { amount: 39, source: "cart" });
    const dinner = drops.find((d) => d.id === "dinner")!;
    expect(dinner).toMatchObject({ timeLabel: "8:30 pm", closesLabel: "8:15 pm", status: "open", joined: 14, feeEach: 8, gate: "Main gate, Hostel 4" });
    expect(dinner.nextStep).toEqual({ moreOrders: 6, feeEach: 6 });
    expect(drops.find((d) => d.id === "lunch")!.status).toBe("closed");
    expect(drops.find((d) => d.id === "late")).toMatchObject({ timeLabel: "10:15 pm", note: "before curfew" });
  });

  it("has no names, rooms or other personal fields", () => {
    const [d] = dropsAt("2026-12-22", AT_8PM, { amount: 39, source: "cart" });
    const keys = Object.keys(d).join(" ");
    expect(keys).not.toMatch(/name|initial|avatar|room|block|member|people/i);
    expect(JSON.stringify(CAMPUS)).not.toMatch(/room|block [a-z]/i);
  });

  it("the fee falls as the drop fills, never below ₹5 or above the fee", () => {
    expect([1, 3, 5, 14, 15, 20, 30, 60].map((n) => dropFeePerPerson(39, n))).toEqual([39, 39, 23, 8, 8, 6, 5, 5]);
    expect(dropFeePerPerson(0, 10)).toBe(0);
    expect(nextFeeStep(39, 20)).toEqual({ moreOrders: 10, feeEach: 5 });
    expect(nextFeeStep(39, 30)).toBeNull();
  });
});

describe("Hostel Run schedule", () => {
  it("Tuesday 7:30 pm has left at 8 pm, so the next run is Friday 25 Dec with 21 hostelmates", () => {
    const run = nextHostelRun("2026-12-22", AT_8PM);
    expect(run).toMatchObject({ date: "2026-12-25", weekday: "Friday", time: "7:30 pm", gate: "Main gate, Hostel 4", isToday: false });
    expect(hostelRunJoiners(run.date)).toBe(21);
    expect(nextHostelRun("2026-12-22", Date.parse("2026-12-22T19:00:00+05:30")).isToday).toBe(true);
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

describe("Hostel Run fee comparison", () => {
  it("the delivery fee becomes the drop fee per person, handling stays per order", async () => {
    const { compareRunFees } = await import("./hostel");
    const bill = [
      { label: "Item total", value: "₹151" },
      { label: "Delivery fee", value: "₹25" },
      { label: "Handling fee", value: "₹9" },
    ];
    expect(compareRunFees(bill, 15)).toEqual({
      lines: [
        { label: "Delivery fee", amount: 25, onRun: 5, shared: true }, // 3 x 25 / 15 = 5 (the floor)
        { label: "Handling fee", amount: 9, onRun: 9, shared: false },
      ],
      people: 15,
      aloneTotal: 34,
      runTotal: 14,
      youSave: 20,
    });
  });

  it("saves nothing when delivery is already free", async () => {
    const { compareRunFees } = await import("./hostel");
    const r = compareRunFees([{ label: "Delivery fee", value: "FREE" }, { label: "Handling fee", value: "₹9" }], 12);
    expect(r).toMatchObject({ aloneTotal: 9, runTotal: 9, youSave: 0 });
  });
});
