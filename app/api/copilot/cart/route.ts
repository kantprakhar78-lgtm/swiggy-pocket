import { copilotMessage } from "@/lib/copilot/copilot";
import { getCheck } from "@/lib/pocket/flows";
import { body, json } from "@/lib/pocket/http";

// POST /api/copilot/cart {checkId} -> copilot message for a cart check. The LLM
// sees only the brief (figures computed by the engine from live Swiggy data).
export async function POST(request: Request) {
  const b = await body<{ checkId: string }>(request);
  return json(async () => {
    const check = getCheck(String(b.checkId ?? ""));
    return copilotMessage(check.brief);
  });
}
