import { connection, type NextRequest } from "next/server";
import { callLog, lastCallId } from "@/lib/swiggy/mcp";

// GET /api/swiggy/log?since=<id> -> real MCP calls made by this server (for the live panel).
export async function GET(request: NextRequest) {
  await connection(); // per-request, never prerendered
  const since = Number(request.nextUrl.searchParams.get("since") ?? 0) || 0;
  return Response.json({ entries: callLog(since), last: lastCallId() });
}
