import { connection } from "next/server";
import { serverStatuses } from "@/lib/swiggy/mcp";

// GET /api/swiggy/status -> sign-in and connection state of both MCP servers
// (checked one after the other, per Swiggy's session guidance).
export async function GET() {
  await connection(); // per-request, never prerendered
  return Response.json({ servers: await serverStatuses() });
}
