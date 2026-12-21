import { describe, expect, it } from "vitest";
import { CAMPUS, compareRunFees, departure, dropFeePerPerson, dropsAt, nextFeeStep, nextHostelRun, restockSuggestions, ridersFor, runSchedule, slotById } from "./drops";

const DAY = "2026-12-19"; // Saturday
const at = (hhmm: string) => Date.parse(`${DAY}T${hhmm}:00+05:30`);
const FEE = { amount: 32, source: "cart" as const };

describe("Gate Drops (counts only)", () => {
  it("7:45 pm: 8:30 pm gate drop is open, 10 orders joined, fee now ₹10 each, closes 8:15 pm", () => {
    const drops = dropsAt(DAY, at("19:45"), FEE);
    const dinner = drops.find((d) => d.id === "dinner")!;
    expect(dinner).toMatchObject({ timeLabel: "8:30 pm", closesLabel: "8:15 pm", status: "open", joined: 10, feeEach: 10, riders: 3, gate: "Main gate, Hostel 4" });
    expect(drops.find((d) => d.id === "lunch")).toMatchObject({ timeLabel: "1:30 pm", status: "closed" });
    expect(drops.find((d) => d.id === "late")).toMatchObject({ timeLabel: "10:15 pm", closesLabel: "10:00 pm", note: "before curfew", status: "open", joined: 0 });
  });

  it("the joins tick up honestly to 16 and stop: fee ₹8 each, 4 riders, nothing more to gain", () => {
    const dinner = (ms: number, joinedId?: string) => dropsAt(DAY, at("19:45"), FEE, { elapsedMs: ms, joinedId }).find((d) => d.id === dinner_id)!;
    const dinner_id = "dinner";
    expect(dinner(0)).toMatchObject({ joined: 10, feeEach: 10, riders: 3, nextStep: { moreOrders: 2, feeEach: 8 } });
    expect(dinner(3000).joined).toBe(11);
    expect(dinner(18_000)).toMatchObject({ joined: 16, feeEach: 8, riders: 4, nextStep: null });
    expect(dinner(10 * 60_000).joined).toBe(16); // stops
    // Joined: you are one of the 16.
    expect(dinner(10 * 60_000, "dinner")).toMatchObject({ joined: 16, you: true, feeEach: 8 });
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

  it("fee per person: riders x the real trip fee shared, ₹5 floor, never above the fee itself", () => {
    // ₹32 trip: 1 -> ₹32, 3 -> ₹11, 4 -> ₹8, 5 (2 riders) -> ₹13, 10 (3 riders) -> ₹10, 12 -> ₹8, 16 -> ₹8
    expect([1, 3, 4, 5, 10, 11, 12, 16, 17, 20].map((n) => dropFeePerPerson(32, n))).toEqual([32, 11, 8, 13, 10, 9, 8, 8, 9, 8]);
    expect(dropFeePerPerson(0, 10)).toBe(0);
    expect(dropFeePerPerson(8, 40)).toBe(5); // floor
    expect([1, 4, 5, 16].map((n) => ridersFor(n))).toEqual([1, 1, 2, 4]);
    expect(nextFeeStep(32, 10)).toEqual({ moreOrders: 2, feeEach: 8 });
    expect(nextFeeStep(32, 16)).toBeNull();
  });

  it("at 8:30 pm: 16 orders, 4 riders instead of 16, fee ₹8 each; a simulated tracker", () => {
    const d = departure(slotById("dinner")!, 32, 16);
    expect(d).toMatchObject({ orders: 16, riders: 4, feeEach: 8, yourRider: 4 });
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
  it("instant delivery ₹25 vs ₹7 on the run (6 riders) (22 orders); handling stays per order", () => {
    const bill = [
      { label: "Item total", value: "₹151" },
      { label: "Delivery fee", value: "₹25" },
      { label: "Handling fee", value: "₹9" },
    ];
    expect(compareRunFees(bill, 22)).toEqual({
      lines: [
        { label: "Delivery fee", amount: 25, onRun: 7, shared: true },
        { label: "Handling fee", amount: 9, onRun: 9, shared: false },
      ],
      people: 22,
      aloneTotal: 34,
      runTotal: 16,
      youSave: 18,
    });
  });

  it("saves nothing when delivery is already free", () => {
    const r = compareRunFees([{ label: "Delivery fee", value: "FREE" }, { label: "Handling fee", value: "₹9" }], 12);
    expect(r).toMatchObject({ aloneTotal: 9, runTotal: 9, youSave: 0 });
  });
});
