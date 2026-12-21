import "server-only";
import { randomBytes } from "node:crypto";
import type { OAuthClientProvider, OAuthDiscoveryState } from "@modelcontextprotocol/sdk/client/auth.js";
import type {
  OAuthClientInformationMixed,
  OAuthClientMetadata,
  OAuthTokens,
} from "@modelcontextprotocol/sdk/shared/auth.js";
import { appBaseUrl, type SwiggyServer } from "./config";
import { readSecret, removeSecret, writeSecret } from "./store";

// Swiggy docs (Authenticate): OAuth 2.1 + PKCE (S256), Dynamic Client
// Registration at /auth/register, scope mcp:tools, refresh tokens rotate.
// One token works across Food, Instamart, Dineout and Scenes, so the sign-in
// (client registration, tokens, PKCE verifier) is shared; only the per-URL
// discovery cache is kept per server.

interface AuthRecord {
  clientInformation?: OAuthClientInformationMixed;
  tokens?: OAuthTokens;
  codeVerifier?: string;
  state?: string;
  discovery?: Partial<Record<SwiggyServer, OAuthDiscoveryState>>;
}

const RECORD = "swiggy-oauth";

async function load(): Promise<AuthRecord> {
  return (await readSecret<AuthRecord>(RECORD)) ?? {};
}

async function patch(update: Partial<AuthRecord>): Promise<void> {
  await writeSecret(RECORD, { ...(await load()), ...update });
}

export async function hasSwiggyTokens(): Promise<boolean> {
  return !!(await load()).tokens?.access_token;
}

export async function forgetSwiggySignIn(): Promise<void> {
  await removeSecret(RECORD);
}

/**
 * Before an interactive sign-in with no tokens to refresh: drop the saved
 * client registration too, so a registration the server no longer knows
 * (revoked, or a restarted dev server) can't leave the user stuck on an
 * "unknown client" page. DCR is automatic, so registering again costs nothing.
 */
export async function prepareFreshSignIn(): Promise<void> {
  if (!(await hasSwiggyTokens())) await forgetSwiggySignIn();
}

export class SwiggyOAuthProvider implements OAuthClientProvider {
  /** Set by redirectToAuthorization(); read by the /connect route. */
  public authorizationUrl: URL | undefined;

  constructor(readonly server: SwiggyServer) {}

  get redirectUrl(): string {
    // Swiggy allows http://localhost redirect URIs for development.
    return `${appBaseUrl()}/api/swiggy/callback`;
  }

  get clientMetadata(): OAuthClientMetadata {
    return {
      client_name: process.env.SWIGGY_CLIENT_NAME || "Swiggy Hostel Drop (prototype)",
      redirect_uris: [this.redirectUrl],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      scope: "mcp:tools",
    };
  }

  /** "<server>.<nonce>" so the shared callback route knows which server started the flow. */
  async state(): Promise<string> {
    const state = `${this.server}.${randomBytes(16).toString("hex")}`;
    await patch({ state });
    return state;
  }

  async expectedState(): Promise<string | undefined> {
    return (await load()).state;
  }

  async clientInformation(): Promise<OAuthClientInformationMixed | undefined> {
    return (await load()).clientInformation;
  }

  async saveClientInformation(clientInformation: OAuthClientInformationMixed): Promise<void> {
    await patch({ clientInformation });
  }

  async tokens(): Promise<OAuthTokens | undefined> {
    return (await load()).tokens;
  }

  async saveTokens(tokens: OAuthTokens): Promise<void> {
    await patch({ tokens });
  }

  redirectToAuthorization(authorizationUrl: URL): void {
    this.authorizationUrl = authorizationUrl;
  }

  async saveCodeVerifier(codeVerifier: string): Promise<void> {
    await patch({ codeVerifier });
  }

  async codeVerifier(): Promise<string> {
    const v = (await load()).codeVerifier;
    if (!v) throw new Error("No PKCE code verifier saved; start the Swiggy sign-in again.");
    return v;
  }

  async saveDiscoveryState(state: OAuthDiscoveryState): Promise<void> {
    const r = await load();
    await patch({ discovery: { ...r.discovery, [this.server]: state } });
  }

  async discoveryState(): Promise<OAuthDiscoveryState | undefined> {
    return (await load()).discovery?.[this.server];
  }

  async invalidateCredentials(scope: "all" | "client" | "tokens" | "verifier" | "discovery"): Promise<void> {
    if (scope === "all") return forgetSwiggySignIn();
    if (scope === "discovery") {
      const r = await load();
      return patch({ discovery: { ...r.discovery, [this.server]: undefined } });
    }
    const field = ({ client: "clientInformation", tokens: "tokens", verifier: "codeVerifier" } as const)[scope];
    await patch({ [field]: undefined });
  }
}
