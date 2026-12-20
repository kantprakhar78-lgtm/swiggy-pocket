import { connection } from "next/server";
import { homeBrief } from "@/lib/copilot/brief";
import { copilotMessage } from "@/lib/copilot/copilot";
import { summarise } from "@/lib/money/forecast";
import { onTrackStreak } from "@/lib/money/streaks";
import { json } from "@/lib/pocket/http";
import { loadState, today } from "@/lib/pocket/state";

// GET /api/copilot/home -> the home nudge. Numbers from the engine, words from Claude
// (validated; template fallback).
export async function GET() {
  await connection(); // per-request, never prerendered
  return json(async () => {
    const st = await loadState();
    const day = today();
    const brief = homeBrief(summarise(st.pots, st.ledger, day).pots, onTrackStreak(st.pots, st.ledger, day).current);
    return { brief, ...(await copilotMessage(brief)) };
  });
}
