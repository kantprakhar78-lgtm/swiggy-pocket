#!/usr/bin/env node
// LOCAL TEST DOUBLE for Swiggy's MCP servers. Not Swiggy, not used by the app
// unless you point SWIGGY_FOOD_MCP_URL / SWIGGY_INSTAMART_MCP_URL at it.
//
// It speaks the same protocol as mcp.swiggy.com (Streamable HTTP, stateless
// JSON mode, OAuth 2.1 + PKCE with dynamic client registration) and returns
// payloads shaped like the output schemas on Swiggy's reference pages, with
// made-up restaurants and products. Use it to rehearse the UI or run the
// end-to-end check without a Swiggy account. The app labels its data "MOCK".
//
//   node scripts/mock-swiggy-mcp.mjs            # http://localhost:4010
//   SWIGGY_FOOD_MCP_URL=http://localhost:4010/food \
//   SWIGGY_INSTAMART_MCP_URL=http://localhost:4010/im npm run dev

import { createHash, randomBytes } from "node:crypto";
import express from "express";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { fakeTools, freshFakeState, unknownTool } from "../lib/demo/fake-swiggy.mjs";

const PORT = Number(process.env.MOCK_PORT || 4010);
const ORIGIN = `http://localhost:${PORT}`;

// ---------------------------------------------------------------------------
// OAuth 2.1 + PKCE (auto-approving test sign-in)
// ---------------------------------------------------------------------------

const clients = new Map();
const codes = new Map();
const tokens = new Set();
const refreshTokens = new Set();
const b64url = (buf) => buf.toString("base64url");

const app = express();
app.use(express.urlencoded({ extended: false }));
app.use(express.json());

app.get("/.well-known/oauth-protected-resource", (_req, res) =>
  res.json({ resource: ORIGIN, authorization_servers: [`${ORIGIN}/auth`], scopes_supported: ["mcp:tools"] }),
);
app.get("/.well-known/oauth-authorization-server/auth", (_req, res) =>
  res.json({
    issuer: `${ORIGIN}/auth`,
    authorization_endpoint: `${ORIGIN}/auth/authorize`,
    token_endpoint: `${ORIGIN}/auth/token`,
    registration_endpoint: `${ORIGIN}/auth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["mcp:tools", "mcp:resources", "mcp:prompts"],
  }),
);
app.post("/auth/register", (req, res) => {
  const client_id = `mock_${randomBytes(8).toString("hex")}`;
  const info = { ...req.body, client_id, client_id_issued_at: Math.floor(Date.now() / 1000), token_endpoint_auth_method: "none" };
  clients.set(client_id, info);
  res.status(201).json(info);
});
app.get("/auth/authorize", (req, res) => {
  const q = req.query;
  if (!clients.has(q.client_id)) return res.status(400).send("unknown client");
  if (q.code_challenge_method !== "S256") return res.status(400).send("PKCE S256 required");
  const code = randomBytes(16).toString("hex");
  codes.set(code, { clientId: q.client_id, redirectUri: q.redirect_uri, challenge: q.code_challenge, at: Date.now() });
  const back = new URL(String(q.redirect_uri));
  back.searchParams.set("code", code);
  if (q.state) back.searchParams.set("state", String(q.state));
  res.send(`<!doctype html><meta name=viewport content="width=device-width"><body style="font-family:system-ui;padding:40px;max-width:420px;margin:auto">
<h2>Mock Swiggy sign-in</h2><p>Local test server. No real account is used.</p>
<a id="approve" href="${back.toString().replace(/"/g, "&quot;")}" style="display:inline-block;background:#fc8019;color:#fff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:700">Continue as test user</a></body>`);
});
app.post("/auth/token", (req, res) => {
  const b = req.body;
  if (b.grant_type === "authorization_code") {
    const c = codes.get(b.code);
    codes.delete(b.code);
    if (!c || Date.now() - c.at > 120_000) return res.status(400).json({ error: "invalid_grant" });
    if (b64url(createHash("sha256").update(String(b.code_verifier)).digest()) !== c.challenge) return res.status(400).json({ error: "invalid_grant", error_description: "PKCE mismatch" });
  } else if (b.grant_type === "refresh_token") {
    if (!refreshTokens.delete(b.refresh_token)) return res.status(400).json({ error: "invalid_grant" });
  } else return res.status(400).json({ error: "unsupported_grant_type" });
  const access_token = `mock_at_${randomBytes(16).toString("hex")}`;
  const refresh_token = `mock_rt_${randomBytes(16).toString("hex")}`;
  tokens.add(access_token);
  refreshTokens.add(refresh_token);
  res.json({ access_token, token_type: "Bearer", expires_in: 432000, refresh_token, scope: "mcp:tools" });
});

function requireBearer(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (!tokens.has(token)) {
    res.set("WWW-Authenticate", `Bearer realm="mcp", resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`);
    return res.status(401).json({ error: "invalid_token" });
  }
  next();
}

// ---------------------------------------------------------------------------
// Tools: shared with demo mode (lib/demo/fake-swiggy.mjs). One test user here.
// ---------------------------------------------------------------------------

const state = freshFakeState();
const FOOD_TOOLS = fakeTools("food");
const IM_TOOLS = fakeTools("instamart");

function mcpHandler(name, tools) {
  return async (req, res) => {
    const server = new Server({ name: `mock-swiggy-${name}`, version: "0.0.0-test" }, { capabilities: { tools: {} } });
    server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: Object.entries(tools).map(([n, [inputSchema]]) => ({ name: n, description: `Mock of Swiggy ${name} ${n}`, inputSchema })),
    }));
    server.setRequestHandler(CallToolRequestSchema, async (r) => {
      const t = tools[r.params.name];
      if (!t) return unknownTool(r.params.name);
      return t[1](r.params.arguments ?? {}, state);
    });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  };
}

app.post("/food", requireBearer, mcpHandler("food", FOOD_TOOLS));
app.post("/im", requireBearer, mcpHandler("instamart", IM_TOOLS));
app.all(["/food", "/im"], (_req, res) => res.status(405).json({ error: "method not allowed" }));

app.listen(PORT, () => console.log(`[mock-swiggy-mcp] test double on ${ORIGIN} (/food, /im). Not Swiggy.`));
