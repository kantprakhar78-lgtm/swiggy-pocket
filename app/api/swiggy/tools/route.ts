import { connection } from "next/server";
import { SERVERS } from "@/lib/swiggy/config";
import { discoveredTools } from "@/lib/swiggy/mcp";

// GET /api/swiggy/tools -> the tool names and input schemas each server
// actually advertises (from listTools()). Developer diagnostics.
export async function GET() {
  await connection(); // per-request, never prerendered
  const out: Record<string, unknown> = {};
  for (const server of SERVERS) {
    try {
      out[server] = (await discoveredTools(server)).map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
      }));
    } catch (err) {
      out[server] = { error: (err as Error).message };
    }
  }
  return Response.json(out);
}
