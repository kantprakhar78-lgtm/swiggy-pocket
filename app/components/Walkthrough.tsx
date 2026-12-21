"use client";

import { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { useApp, type Tab } from "./AppContext";

/**
 * Demo walkthrough for screen recordings (only with ?demo=1 in the URL).
 *
 * It resets the visitor's state, then each "Next" performs the next step of the
 * video by operating the app's own buttons, so every step uses the same MCP
 * calls (the test double on the hosted demo) as a person tapping through.
 * Nothing here computes or fakes a number: it only controls timing and resets.
 */

const phone = () => document.getElementById("phone-scroll");
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitFor<T>(find: () => T | null | undefined | false, what: string, timeout = 30000): Promise<T> {
  const t0 = Date.now();
  for (;;) {
    const v = find();
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error(`Timed out waiting for ${what}`);
    await sleep(150);
  }
}

const buttons = () => Array.from(document.querySelectorAll<HTMLButtonElement>("button"));
const label = (b: HTMLElement) => `${b.getAttribute("aria-label") ?? ""} ${b.innerText.trim()}`.trim();
const findButton = (re: RegExp) => buttons().find((b) => (re.test(b.innerText.trim()) || re.test(b.getAttribute("aria-label") ?? "")) && !b.disabled && b.offsetParent !== null);
const hasText = (re: RegExp) => re.test(phone()?.innerText ?? "");

async function click(re: RegExp, what = String(re)) {
  const b = await waitFor(() => findButton(re), `the "${what}" button`);
  b.scrollIntoView({ block: "center", behavior: "smooth" });
  await sleep(350);
  b.click();
}
async function seeText(re: RegExp, what = String(re), timeout?: number) {
  await waitFor(() => hasText(re), what, timeout);
}
function typeInto(label: string, value: string) {
  const el = document.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`);
  if (!el) throw new Error(`No "${label}" field`);
  const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  set.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
}

interface Step {
  title: string;
  tab: Tab;
  run: () => Promise<void>;
}

export function Walkthrough() {
  const { setTab, setSnapshot } = useApp();
  const [on, setOn] = useState(false);
  const [step, setStep] = useState(-1); // index of the step last run
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-off read of the URL
    setOn(p.get("demo") === "1");
    setArmed(p.get("walk") === "1");
  }, []);

  const steps: Step[] = [
    {
      title: "Drops: 10 → 16 orders",
      tab: "drops",
      run: async () => {
        await seeText(/10 orders joined, fee now ₹10 each/, "the 10-order state", 8000).catch(() => {});
        await seeText(/16 orders joined, fee now ₹8 each/, "16 orders joined", 40000);
      },
    },
    {
      title: "Food: One-Stop search",
      tab: "food",
      run: async () => {
        await waitFor(() => document.querySelector('input[aria-label="What are you craving?"]'), "the craving box");
        typeInto("What are you craving?", "pizza + butter paneer");
        await sleep(400);
        await click(/Find one place/, "Find one place");
        await seeText(/Campus Bites has both/, "Campus Bites result");
      },
    },
    {
      title: "Food: Add all to cart",
      tab: "food",
      run: async () => {
        await click(/Add all to cart/, "Add all to cart");
        await seeText(/Your cart|Check before you pay/, "the cart");
      },
    },
    {
      title: "Food: Check before you pay (Campus Pizza Lab)",
      tab: "food",
      run: async () => {
        // The deck's hero cart: Campus Pizza Lab's Large Farmhouse Pizza replaces the One-Stop cart.
        await click(/Back to menu/, "Back to menu");
        await click(/Back to search/, "Back to search");
        await click(/^pizza$/i, "the pizza chip");
        await click(/Campus Pizza Lab/, "Campus Pizza Lab");
        await click(/Add Large Farmhouse Pizza/, "Add Large Farmhouse Pizza");
        await sleep(600);
        const replace = findButton(/Replace cart/);
        if (replace) replace.click();
        await click(/View cart/, "View cart");
        await click(/Check before you pay/, "Check before you pay");
        await seeText(/ALL-IN PRICE|All-in price/i, "the all-in price");
        await seeText(/₹24 cheaper if you join the 8:30 pm gate drop/, "the drop saving");
        await sleep(1500);
        await seeText(/₹400 all-in\./, "the copilot sentence", 20000).catch(() => {});
        // One tap joins the drop with this real cart attached (the join itself is simulated).
        await click(/Join the 8:30 pm drop/, "Join the 8:30 pm drop");
        await seeText(/You're in the 8:30 pm gate drop/, "the joined confirmation");
      },
    },
    {
      title: "Gang: 3 in the drop",
      tab: "gang",
      run: async () => {
        const reg = await waitFor(() => findButton(/Verify via Student Rewards/) || (hasText(/of your gang are in the/) ? document.body : null), "the Gang Pass screen");
        if (reg instanceof HTMLButtonElement) await click(/Verify via Student Rewards/, "register");
        await seeText(/3 of your gang are in the 8:30 pm drop: 10% off for each of you\./, "the gang progress");
      },
    },
    {
      title: "Gang: group cart optimiser",
      tab: "gang",
      run: async () => {
        await click(/Start a group cart/, "Start a group cart");
        await click(/Optimise the group cart/, "Optimise the group cart");
        await seeText(/₹1,640 separately → ₹1,190 combined/, "the combined cart");
      },
    },
    {
      title: "Gang: split-pay",
      tab: "gang",
      run: async () => {
        await click(/Send UPI requests/, "Send UPI requests");
        await seeText(/UPI requests/, "the request list");
      },
    },
    {
      title: "Run: add Maggi",
      tab: "run",
      run: async () => {
        const add = await waitFor(
          () => buttons().find((b) => label(b).startsWith("Add") && b.innerText.trim() === "Add" && /noodles/i.test(b.closest("li,div")?.parentElement?.innerText ?? b.parentElement?.innerText ?? "")),
          "Add on the Maggi (noodles) suggestion",
        );
        add.scrollIntoView({ block: "center", behavior: "smooth" });
        await sleep(350);
        add.click();
        await seeText(/Instant delivery fee ₹\d+ vs Hostel Run fee/, "the fee comparison", 30000);
      },
    },
  ];

  const go = async (i: number) => {
    setBusy(true);
    setErr(null);
    try {
      setTab(steps[i].tab);
      await sleep(500);
      await steps[i].run();
      setStep(i);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  // After "Demo walkthrough" reloaded the page with fresh state, run step 1.
  useEffect(() => {
    if (!on || !armed || started.current) return;
    started.current = true;
    void go(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, armed]);

  const reset = async (thenWalk: boolean) => {
    setBusy(true);
    try {
      setSnapshot(await api("/api/app/reset", { method: "POST" }));
    } catch {
      /* a reload re-reads the fresh state either way */
    }
    const p = new URLSearchParams(window.location.search);
    p.set("demo", "1");
    if (thenWalk) p.set("walk", "1");
    else p.delete("walk");
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- a deliberate full reload
    window.location.assign(`${window.location.pathname}?${p.toString()}`); // a full reload: every screen starts clean
  };

  if (!on) return null;
  const last = step >= steps.length - 1;
  return (
    <div className="fixed bottom-4 left-4 z-40 w-[290px] rounded-2xl bg-white p-3 text-[13px] shadow-lg ring-1 ring-line" role="region" aria-label="Demo walkthrough">
      {!armed ? (
        <>
          <div className="text-[12px] font-extrabold uppercase tracking-wide text-swiggy-dark">Demo walkthrough</div>
          <p className="mt-1 text-[12px] text-ink/70">Resets the demo to Sat 19 Dec, 7:45 pm, then steps through the video: Drops, Food, Gang, Run.</p>
          <button className="mt-2 w-full rounded-xl bg-swiggy px-3 py-2 font-bold text-white disabled:opacity-60" disabled={busy} onClick={() => void reset(true)}>
            Start walkthrough
          </button>
        </>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <span className="text-[12px] font-extrabold uppercase tracking-wide text-swiggy-dark">
              Step {Math.min(step + 2, steps.length)} of {steps.length}
            </span>
            <button className="text-[12px] font-bold text-ink/70 underline" disabled={busy} onClick={() => void reset(false)}>
              Reset demo
            </button>
          </div>
          <div className="mt-1 font-bold text-ink">{step < 0 ? steps[0].title : last ? "Done: that's the video" : steps[step + 1].title}</div>
          <div className="mt-0.5 text-[11.5px] text-ink/60">{busy ? "Running…" : step >= 0 ? `Done: ${steps[step].title}` : "Starting…"}</div>
          {err && <div className="mt-1 rounded-lg bg-[#FFE7D6] p-2 text-[11.5px] text-ink">{err}</div>}
          <button
            className="mt-2 w-full rounded-xl bg-swiggy px-3 py-2 font-bold text-white disabled:opacity-60"
            disabled={busy || last || step < 0}
            onClick={() => void go(step + 1)}
          >
            {last ? "Finished" : "Next"}
          </button>
        </>
      )}
    </div>
  );
}
