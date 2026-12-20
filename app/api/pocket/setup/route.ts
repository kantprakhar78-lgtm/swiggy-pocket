import { body, json } from "@/lib/pocket/http";
import { PocketError } from "@/lib/pocket/flows";
import { pocketSnapshot } from "@/lib/pocket/snapshot";
import { updateState } from "@/lib/pocket/state";

// POST /api/pocket/setup {allowance, arrivesOnDay, foodBudget, pots:{meals,treat,instamart}}
// -> "Set up your month". The pots must add up to the food budget.
export async function POST(request: Request) {
  const b = await body<{ allowance: number; arrivesOnDay: number; foodBudget: number; pots: Record<string, number> }>(request);
  return json(async () => {
    const n = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? Math.round(x) : NaN);
    const allowance = n(b.allowance);
    const arrivesOnDay = n(b.arrivesOnDay);
    const foodBudget = n(b.foodBudget);
    const pots = { meals: n(b.pots?.meals), treat: n(b.pots?.treat), instamart: n(b.pots?.instamart) };
    if (!(allowance > 0 && allowance <= 1_00_000)) throw new PocketError("Allowance must be between ₹1 and ₹1,00,000");
    if (!(arrivesOnDay >= 1 && arrivesOnDay <= 28)) throw new PocketError("Pick a day between 1 and 28");
    if (!(foodBudget > 0 && foodBudget <= allowance)) throw new PocketError("Food budget must be more than ₹0 and at most your allowance");
    if (Object.values(pots).some((v) => !(v >= 0))) throw new PocketError("Pots can't be negative");
    if (pots.meals + pots.treat + pots.instamart !== foodBudget) throw new PocketError("Meals + Treat + Instamart must add up to your food budget");
    await updateState((s) => {
      s.setup = { allowance, arrivesOnDay, foodBudget };
      for (const p of s.pots) p.monthlyLimit = pots[p.id as keyof typeof pots];
    });
    return pocketSnapshot();
  });
}
