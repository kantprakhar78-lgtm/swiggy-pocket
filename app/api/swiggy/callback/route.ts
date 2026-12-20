import { auth } from "@modelcontextprotocol/sdk/client/auth.js";
import { type NextRequest } from "next/server";
import { isDemo } from "@/lib/demo/visitor";
import { isSwiggyServer, SERVERS, serverUrl } from "@/lib/swiggy/config";
import { connection, dropConnection } from "@/lib/swiggy/mcp";
import { SwiggyOAuthProvider } from "@/lib/swiggy/oauth";

// GET /api/swiggy/callback?code=...&state=<server>.<nonce>
// Swiggy redirects here after phone + OTP sign-in. Exchanges the code for
// tokens (PKCE), then opens both sessions one after the other: Swiggy's token
// works across Food and Instamart. Opening a session runs listTools() and logs
// every tool's input schema.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const fail = (msg: string) => Response.redirect(new URL(`/?swiggy_error=${encodeURIComponent(msg)}`, request.url));
  if (isDemo()) return fail("sign-in is off in the hosted demo");

  const error = params.get("error");
  if (error) return fail(`${error}: ${params.get("error_description") ?? ""}`.trim());

  const code = params.get("code");
  const stateParam = params.get("state") ?? "";
  const server = stateParam.split(".")[0];
  if (!code || !isSwiggyServer(server)) return fail("Swiggy sign-in returned no code or an unknown state");

  const provider = new SwiggyOAuthProvider(server);
  if (stateParam !== (await provider.expectedState())) return fail("Sign-in state did not match; please try again");

  try {
    const result = await auth(provider, { serverUrl: serverUrl(server), authorizationCode: code });
    if (result !== "AUTHORIZED") return fail("Swiggy did not authorize the app");
  } catch (err) {
    console.error(`[swiggy-mcp] token exchange failed: ${(err as Error).message}`);
    return fail((err as Error).message);
  }

  const problems: string[] = [];
  for (const s of SERVERS) {
    await dropConnection(s);
    try {
      await connection(s);
    } catch (err) {
      problems.push(`${s}: ${(err as Error).message}`);
    }
  }
  if (problems.length) return fail(`Signed in, but: ${problems.join("; ")}`);
  return Response.redirect(new URL(`/?swiggy=connected`, request.url));
}
