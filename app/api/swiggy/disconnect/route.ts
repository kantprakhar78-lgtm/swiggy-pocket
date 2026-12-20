import { isDemo } from "@/lib/demo/visitor";
import { SERVERS } from "@/lib/swiggy/config";
import { dropConnection } from "@/lib/swiggy/mcp";
import { forgetSwiggySignIn } from "@/lib/swiggy/oauth";

// POST /api/swiggy/disconnect -> close both sessions and forget the Swiggy sign-in.
export async function POST() {
  if (isDemo()) return Response.json({ error: "sign-in is off in the hosted demo" }, { status: 400 });
  for (const server of SERVERS) await dropConnection(server);
  await forgetSwiggySignIn();
  return Response.json({ ok: true });
}
