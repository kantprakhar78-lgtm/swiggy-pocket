import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { CopilotBrief } from "./brief";
import { logCopilot } from "@/lib/swiggy/mcp";
import { templateMessage } from "./templates";
import { validateCopilotText } from "./validate";

const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-5-5";

const SYSTEM = `You write the copilot message for Swiggy Pocket, a budgeting copilot inside the Swiggy app for college students who live in hostels in India.

You get a JSON brief computed by Pocket's budget engine from live Swiggy data. Write one message of at most two short sentences (under 45 words). Sound like a smart senior in the hostel: casual, warm, direct, never preachy. Plain text only: no markdown, no hashtags, at most one emoji.

Hard rules:
- Use only facts from the brief. Never invent a dish, product, restaurant, coupon, price, date or number.
- Copy every rupee amount exactly as written in the brief (for example "₹1,299"). Never do arithmetic and never round; if a figure is not in the brief, leave it out.
- Name dishes, products and coupon codes exactly as written in the brief. Coupon codes go in capitals; write nothing else in capitals.
- cart_check: first say the all-in price (cart.all_in) and what it leaves in the pot for how many days (days_left_after_today), e.g. "₹400 all-in leaves ₹300 for 9 days." Then the best_move: say its all-in price after the move (if_best_move_taken.all_in) and, when keeps_on_track is true for the move but false as-is, that it keeps them on track. If best_move is null, give only the budget picture. For swap_dish_and_coupon you may call the dish by to_short. For instamart_instead_of_whole_cart, compare the product price with delivery_cart_to_pay. For join_hostel_drop, say how much cheaper it is to join the drop at drop_time. For healthier_swap, name the tag.
- Never tell the student to track, log or check their spending.`;

export interface CopilotResult {
  text: string;
  source: "llm" | "template";
  /** Why the template was used, when it was. Shown in the dev log, not to users. */
  fallbackReason?: string;
  model?: string;
}

const cache = new Map<string, CopilotResult>();

let client: Anthropic | null = null;
function getClient(): Anthropic {
  client ??= new Anthropic({ timeout: 25_000, maxRetries: 1 });
  return client;
}

export async function copilotMessage(brief: CopilotBrief): Promise<CopilotResult> {
  const started = Date.now();
  const result = await writeMessage(brief);
  logCopilot({
    source: result.source,
    task: brief.task,
    ms: Date.now() - started,
    model: result.model,
    cached: result.cached,
    // Keep the reason short and never include what the model wrote.
    reason: result.fallbackReason?.split(" | model said:")[0],
  });
  const { cached: _cached, ...out } = result; // eslint-disable-line @typescript-eslint/no-unused-vars
  return out;
}

async function writeMessage(brief: CopilotBrief): Promise<CopilotResult & { cached?: boolean }> {
  const key = JSON.stringify(brief);
  const hit = cache.get(key);
  if (hit) return { ...hit, cached: true };

  const fallback = (reason: string): CopilotResult => ({
    text: templateMessage(brief),
    source: "template",
    fallbackReason: reason,
  });

  if (process.env.POCKET_COPILOT === "template") return fallback("POCKET_COPILOT=template");
  if (!process.env.ANTHROPIC_API_KEY) return fallback("no ANTHROPIC_API_KEY set");

  let result: CopilotResult;
  try {
    const response = await getClient().beta.messages.create({
      model: MODEL,
      max_tokens: 4000,
      // Thinking stays on (it can't be disabled on this model); low effort keeps it quick.
      output_config: { effort: "low" },
      // If a safety classifier declines, the API retries on a fallback model in the same call.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      messages: [{ role: "user", content: JSON.stringify(brief, null, 2) }],
    });

    if (response.stop_reason === "refusal") {
      result = fallback("model refused");
    } else {
      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      const check = validateCopilotText(text, brief);
      result = check.ok
        ? { text, source: "llm", model: response.model }
        : fallback(`₹ check failed: ${check.reason} | model said: ${text}`);
    }
  } catch (err) {
    if (err instanceof Anthropic.AuthenticationError) result = fallback("Anthropic API key missing or invalid");
    else if (err instanceof Anthropic.RateLimitError) result = fallback("Anthropic rate limit");
    else if (err instanceof Anthropic.APIError) result = fallback(`Anthropic API error ${err.status}: ${err.message}`);
    else result = fallback(err instanceof Error ? err.message : String(err));
  }

  // Don't pin a transient failure in the cache.
  if (result.source === "llm") cache.set(key, result);
  return result;
}
