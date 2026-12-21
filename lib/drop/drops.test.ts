import { describe, expect, it } from "vitest";
import { CAMPUS, compareRunFees, departure, dropFeePerPerson, dropsAt, nextFeeStep, nextHostelRun, restockSuggestions, ridersFor, runSchedule, slotById } from "./drops";

const DAY = "2026-12-19"; // Saturday
const at = (hhmm: string) => Date.parse(`${DAY}T${hhmm}:00+05:30`);
const FEE = { amount: 39, source: "cart" as const };

describe("Gate Drops (counts only)", () => {
  it("7:45 pm: 8:30 pm gate drop is open, 9 orders joined, fee now ₹12 each, closes 8:15 pm", () => {
    const drops = dropsAt(DAY, at("19:45"), FEE);
    const dinner = drops.find((d) => d.id === "dinner")!;
    expect(dinner).toMatchObject({ timeLabel: "8:30 pm", closesLabel: "8:15 pm", status: "open", joined: 9, feeEach: 12, riders: 3, gate: "Main gate, Hostel 4" });
    expect(drops.find((d) => d.id === "lunch")).toMatchObject({ timeLabel: "1:30 pm", status: "closed" });
    expect(drops.find((d) => d.id === "late")).toMatchObject({ timeLabel: "10:15 pm", closesLabel: "10:00 pm", note: "before curfew", status: "open", joined: 0 });
  });

  it("the joins tick up honestly to 14 and stop: fee ₹8 each, 4 riders, next step 6 more -> ₹6", () => {
    const dinner = (ms: number, joinedId?: string) => dropsAt(DAY, at("19:45"), FEE, { elapsedMs: ms, joinedId }).find((d) => d.id === "dinner")!;
    expect(dinner(3000).joined).toBe(10);
    expect(dinner(15_000)).toMatchObject({ joined: 14, feeEach: 8, riders: 4, nextStep: { moreOrders: 6, feeEach: 6 } });
    expect(dinner(10 * 60_000).joined).toBe(14); // stops
    // Joined: you are one of the 14.
    expect(dinner(10 * 60_000, "dinner")).toMatchObject({ joined: 14, you: true, feeEach: 8 });
  });

  it("each drop closes 15 minutes before it leaves", () => {
    expect(dropsAt(DAY, at("20:15"), FEE).find((d) => d.id === "dinner")!.status).toBe("closed");
    expect(dropsAt(DAY, at("20:14"), FEE).find((d) => d.id === "dinner")!.status).toBe("open");
  });

  it("has no names, rooms or other personal fields", () => {
    const [d] = dropsAt(DAY, at("19:45"), FEE);
    const keys = Object.keys(d).join(" ");
    expect(keys).not.toMatch(/name|initial|avatar|room|block|member|people/i);
    expect(JSON.stringify(CAMPUS)).not.toMatch(/room|block [a-z]/i);
  });

  it("fee per person: the real fee shared, ₹5 floor, never above the fee itself", () => {
    expect([1, 3, 9, 10, 13, 14, 15, 16, 20, 30].map((n) => dropFeePerPerson(39, n))).toEqual([39, 36, 12, 11, 9, 8, 8, 7, 6, 5]);
    expect(dropFeePerPerson(0, 10)).toBe(0);
    expect([1, 4, 5, 14].map((n) => ridersFor(n))).toEqual([1, 1, 2, 4]);
    expect(nextFeeStep(39, 9)).toEqual({ moreOrders: 1, feeEach: 11 });
    expect(nextFeeStep(39, 30)).toBeNull();
  });

  it("at 8:30 pm: 14 orders, 4 riders instead of 14, fee ₹8 each; a simulated tracker", () => {
    const d = departure(slotById("dinner")!, 39, 14);
    expect(d).toMatchObject({ orders: 14, riders: 4, feeEach: 8, yourRider: 4 });
    expect(d.steps).toContain("Rider 2 of 4 at the gate");
  });
});

describe("Hostel Run schedule", () => {
  it("Tuesday and Friday 7:30 pm; on Saturday the next is Tuesday 22 Dec", () => {
    expect(runSchedule()).toBe("Tuesday 7:30 pm and Friday 7:30 pm");
    expect(nextHostelRun(DAY, at("19:45"))).toMatchObject({ date: "2026-12-22", weekday: "Tuesday", time: "7:30 pm", gate: "Main gate, Hostel 4", isToday: false });
    expect(CAMPUS.runHostelmates).toBe(21);
  });
});

describe("Usually needed (Hostel Run restock)", () => {
  const goTo = [
    { id: "a", name: "Instant Coffee 50 g jar" },
    { id: "b", name: "Instant Masala Noodles" },
    { id: "c", name: "Anti-Dandruff Shampoo", inStock: false },
    { id: "d", name: "Toned Milk" },
    { id: "e", name: "Whole Wheat Bread" },
  ];
  it("takes the first 3 go-to items that are in stock and not on the list", () => {
    expect(restockSuggestions(goTo, []).map((p) => p.id)).toEqual(["a", "b", "d"]);
    expect(restockSuggestions(goTo, [{ productId: "b", name: "Instant Masala Noodles" }]).map((p) => p.id)).toEqual(["a", "d", "e"]);
  });
});

describe("Hostel Run fee comparison", () => {
  it("instant delivery ₹25 vs ₹5 on the run (22 orders); handling stays per order", () => {
    const bill = [
      { label: "Item total", value: "₹151" },
      { label: "Delivery fee", value: "₹25" },
      { label: "Handling fee", value: "₹9" },
    ];
    expect(compareRunFees(bill, 22)).toEqual({
      lines: [
        { label: "Delivery fee", amount: 25, onRun: 5, shared: true },
        { label: "Handling fee", amount: 9, onRun: 9, shared: false },
      ],
      people: 22,
      aloneTotal: 34,
      runTotal: 14,
      youSave: 20,
    });
  });

  it("saves nothing when delivery is already free", () => {
    const r = compareRunFees([{ label: "Delivery fee", value: "FREE" }, { label: "Handling fee", value: "₹9" }], 12);
    expect(r).toMatchObject({ aloneTotal: 9, runTotal: 9, youSave: 0 });
  });
});
