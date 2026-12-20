import { body, json } from "@/lib/pocket/http";
import { PocketError } from "@/lib/pocket/flows";
import { pocketSnapshot } from "@/lib/pocket/snapshot";
import { updateState } from "@/lib/pocket/state";

// POST /api/pocket/pots {limits: {meals, treat, instamart}} -> set monthly limits.
export async function POST(request: Request) {
  const b = await body<{ limits: Record<string, number> }>(request);
  return json(async () => {
    const limits = b.limits ?? {};
    for (const v of Object.values(limits)) {
      if (typeof v !== "number" || !Number.isFinite(v) || v < 0 || v > 100000) throw new PocketError("Limits must be between ₹0 and ₹1,00,000");
    }
    await updateState((s) => {
      for (const p of s.pots) if (typeof limits[p.id] === "number") p.monthlyLimit = Math.round(limits[p.id]);
    });
    return pocketSnapshot();
  });
}
