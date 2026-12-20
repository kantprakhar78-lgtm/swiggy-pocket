import { auth } from "@modelcontextprotocol/sdk/client/auth.js";
import { type NextRequest } from "next/server";
import { isDemo } from "@/lib/demo/visitor";
import { isSwiggyServer, serverUrl } from "@/lib/swiggy/config";
import { dropConnection } from "@/lib/swiggy/mcp";
import { prepareFreshSignIn, SwiggyOAuthProvider } from "@/lib/swiggy/oauth";

// GET /api/swiggy/connect[?server=food|instamart]
// Starts Swiggy's OAuth 2.1 + PKCE sign-in (discovery, dynamic client
// registration, authorize) and sends the browser to Swiggy's login page.
export async function GET(request: NextRequest) {
  if (isDemo()) return Response.redirect(new URL(`/?swiggy_error=${encodeURIComponent("sign-in is off in the hosted demo")}`, request.url));
  const server = request.nextUrl.searchParams.get("server") ?? "food";
  if (!isSwiggyServer(server)) return Response.json({ error: "unknown server" }, { status: 400 });

  const provider = new SwiggyOAuthProvider(server);
  try {
    await prepareFreshSignIn();
    const result = await auth(provider, { serverUrl: serverUrl(server), scope: "mcp:tools" });
    if (result === "AUTHORIZED") {
      await dropConnection(server);
      return Response.redirect(new URL(`/?swiggy=connected`, request.url));
    }
    if (!provider.authorizationUrl) throw new Error("Swiggy did not return an authorization URL");
    return Response.redirect(provider.authorizationUrl);
  } catch (err) {
    console.error(`[swiggy-mcp] connect failed: ${(err as Error).message}`);
    return Response.redirect(new URL(`/?swiggy_error=${encodeURIComponent((err as Error).message)}`, request.url));
  }
}
