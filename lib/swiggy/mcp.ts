import "server-only";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport, StreamableHTTPError } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { CallToolResultSchema, McpError, type CallToolResult, type Tool } from "@modelcontextprotocol/sdk/types.js";
import { isDemo, recordVisitCall, visitor } from "@/lib/demo/visitor";
import { SERVER_LABEL, SERVERS, serverUrl, type SwiggyServer } from "./config";
import { hasSwiggyTokens, SwiggyOAuthProvider } from "./oauth";
import { writeJson } from "./store";

// Swiggy MCP client: one persistent session per server, initialised one at a
// time (Swiggy rate-limit guidance), tools discovered with listTools(), results
// read the way Swiggy's "Read tool results" page prescribes.

interface Conn {
  client: Client;
  tools: Tool[];
}

export interface CallLogEntry {
  id: number;
  at: string;
  /** "copilot": not an MCP call; records whether Claude or the template wrote a message. */
  server: SwiggyServer | "copilot";
  tool: string;
  /** Arguments with addresses, phone numbers and coordinates masked. */
  args: Record<string, unknown>;
  ms: number;
  ok: boolean;
  /** Short, non-personal summary of the result, e.g. "12 restaurants". */
  summary?: string;
  error?: string;
  attempts: number;
}

interface McpGlobal {
  conns: Partial<Record<SwiggyServer, Promise<Conn>>>;
  connectChain: Promise<unknown>;
  log: CallLogEntry[];
  seq: number;
}

const g = globalThis as unknown as { __swiggyMcp?: McpGlobal };
const state: McpGlobal = (g.__swiggyMcp ??= { conns: {}, connectChain: Promise.resolve(), log: [], seq: 0 });

export class SwiggyAuthRequired extends Error {
  constructor(readonly server: SwiggyServer) {
    super(`${SERVER_LABEL[server]} is not connected. Sign in with Swiggy first.`);
  }
}

/** A failed tool call: Swiggy's `error.message`, plus its diagnostic report id when there is one. */
export class SwiggyToolError extends Error {
  constructor(
    readonly server: SwiggyServer,
    readonly tool: string,
    message: string,
    readonly reportId?: string,
  ) {
    super(message);
  }
}

// ---------------------------------------------------------------------------
// Connections
// ---------------------------------------------------------------------------

async function listAllTools(client: Client): Promise<Tool[]> {
  const tools: Tool[] = [];
  let cursor: string | undefined;
  do {
    const page = await client.listTools(cursor ? { cursor } : undefined);
    tools.push(...page.tools);
    cursor = page.nextCursor;
  } while (cursor);
  return tools;
}

async function openConnection(server: SwiggyServer): Promise<Conn> {
  if (isDemo()) return openDemoConnection(server);
  if (!(await hasSwiggyTokens())) throw new SwiggyAuthRequired(server);

  // authProvider: the SDK reads the token on every request and refreshes it on a 401.
  const transport = new StreamableHTTPClientTransport(serverUrl(server), {
    authProvider: new SwiggyOAuthProvider(server),
  });
  const client = new Client({ name: "swiggy-pocket", version: "0.1.0" });
  try {
    await client.connect(transport);
  } catch (err) {
    if (err instanceof UnauthorizedError) throw new SwiggyAuthRequired(server);
    throw err;
  }

  const tools = await listAllTools(client);
  await recordDiscovery(server, client, tools);
  return { client, tools };
}

/**
 * Demo mode: the same MCP client, talking over an in-memory transport to an
 * in-process MCP server that serves the test double (lib/demo/fake-swiggy.mjs).
 * Each tool call runs against the calling visitor's own state.
 */
async function openDemoConnection(server: SwiggyServer): Promise<Conn> {
  const [{ InMemoryTransport }, { Server }, types, fake] = await Promise.all([
    import("@modelcontextprotocol/sdk/inMemory.js"),
    import("@modelcontextprotocol/sdk/server/index.js"),
    import("@modelcontextprotocol/sdk/types.js"),
    import("@/lib/demo/fake-swiggy.mjs"),
  ]);
  const tools = fake.fakeTools(server, { orderPrefix: "DEMO" });
  const mcpServer = new Server({ name: `hostel-drop-demo-${server}`, version: "0.0.0-demo" }, { capabilities: { tools: {} } });
  mcpServer.setRequestHandler(types.ListToolsRequestSchema, async () => ({
    tools: Object.entries(tools).map(([name, [inputSchema]]) => ({
      name,
      description: `Test double of Swiggy ${SERVER_LABEL[server]} ${name}`,
      inputSchema,
    })),
  }));
  mcpServer.setRequestHandler(types.CallToolRequestSchema, async (req) => {
    const tool = tools[req.params.name];
    if (!tool) return fake.unknownTool(req.params.name);
    return tool[1]((req.params.arguments ?? {}) as Record<string, unknown>, visitor().swiggy);
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await mcpServer.connect(serverSide);
  const client = new Client({ name: "swiggy-pocket", version: "0.1.0" });
  await client.connect(clientSide);
  const listed = await listAllTools(client);
  console.log(`[swiggy-mcp] demo: ${SERVER_LABEL[server]} test double in-process, ${listed.length} tools`);
  return { client, tools: listed };
}

/** Logs every tool name + input schema and saves them to .swiggy/tools-<server>.json. */
async function recordDiscovery(server: SwiggyServer, client: Client, tools: Tool[]) {
  const info = client.getServerVersion();
  console.log(
    `[swiggy-mcp] ${SERVER_LABEL[server]} ${serverUrl(server)} (${info?.name ?? "?"} ${info?.version ?? ""}): ${tools.length} tools`,
  );
  for (const t of tools) {
    console.log(`[swiggy-mcp]   ${server}.${t.name} input=${JSON.stringify(t.inputSchema)}`);
  }
  await writeJson(`tools-${server}.json`, {
    server,
    url: String(serverUrl(server)),
    serverInfo: info ?? null,
    instructions: client.getInstructions() ?? null,
    discoveredAt: new Date().toISOString(),
    tools: tools.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: t.inputSchema,
      outputSchema: t.outputSchema,
      annotations: t.annotations,
    })),
  });
}

/** The cached session for a server. Sessions are opened one after another, never in parallel. */
export function connection(server: SwiggyServer): Promise<Conn> {
  let p = state.conns[server];
  if (!p) {
    const opened = state.connectChain.catch(() => {}).then(() => openConnection(server));
    state.connectChain = opened.catch(() => {});
    p = opened;
    state.conns[server] = p;
    // Don't cache failures: the next call tries again (e.g. right after sign-in).
    p.catch(() => {
      if (state.conns[server] === p) delete state.conns[server];
    });
  }
  return p;
}

export async function dropConnection(server: SwiggyServer): Promise<void> {
  const p = state.conns[server];
  delete state.conns[server];
  try {
    await (await p)?.client.close();
  } catch {
    /* already gone */
  }
}

export async function discoveredTools(server: SwiggyServer): Promise<Tool[]> {
  return (await connection(server)).tools;
}

export async function hasTool(server: SwiggyServer, tool: string): Promise<boolean> {
  return (await discoveredTools(server)).some((t) => t.name === tool);
}

// ---------------------------------------------------------------------------
// Reading results (Swiggy docs: build/read-tool-results)
// ---------------------------------------------------------------------------

type Envelope = { success?: boolean; message?: string; data?: unknown; error?: unknown; [k: string]: unknown };

function failedEnvelope(p: unknown): p is Envelope {
  return !!p && typeof p === "object" && (p as Envelope).success === false && (p as Envelope).error != null;
}

function errorParts(err: unknown, top?: Envelope): { message?: string; reportId?: string } {
  if (typeof err === "string") return { message: err };
  const e = (err ?? {}) as { message?: unknown; reportId?: unknown };
  const reportId = typeof e.reportId === "string" ? e.reportId : typeof top?.reportId === "string" ? top.reportId : undefined;
  return { message: typeof e.message === "string" ? e.message : undefined, reportId };
}

/** Swiggy's readToolData(): throw on failure, prefer structuredContent, else the JSON envelope in content. */
export function readToolData(server: SwiggyServer, tool: string, result: CallToolResult): unknown {
  const structured = result.structuredContent as Envelope | undefined;
  const block = result.content?.find((b) => b.type === "text");
  const text = block?.type === "text" ? block.text : undefined;

  let envelope: Envelope | undefined;
  try {
    envelope = text ? (JSON.parse(text) as Envelope) : undefined;
  } catch {
    /* prose summary, not machine-readable */
  }

  if (result.isError || failedEnvelope(structured) || failedEnvelope(envelope)) {
    const top = failedEnvelope(structured) ? structured : envelope;
    const { message, reportId } = errorParts(structured?.error ?? envelope?.error, top);
    throw new SwiggyToolError(server, tool, message ?? text ?? "Tool call failed", reportId);
  }

  if (structured && Object.keys(structured).length > 0) return structured;

  if (envelope && typeof envelope === "object" && !Array.isArray(envelope)) {
    const siblings: Record<string, unknown> = { ...(envelope as Record<string, unknown>) };
    const data = siblings.data;
    delete siblings.success;
    delete siblings.message;
    delete siblings.data;
    if (data === undefined) return siblings;
    return data && typeof data === "object" && !Array.isArray(data)
      ? { ...siblings, ...(data as Record<string, unknown>) }
      : data;
  }
  throw new SwiggyToolError(server, tool, "Tool result has no machine-readable payload");
}

// ---------------------------------------------------------------------------
// Calling tools
// ---------------------------------------------------------------------------

/**
 * Order placement is not de-duplicated by Swiggy: a retry after a timeout can
 * place a second order. These are called exactly once, whatever happens.
 */
const NEVER_RETRY = new Set(["place_food_order", "checkout", "confirm_order", "create_address", "delete_address"]);

type Failure = "auth" | "retryable" | "final";

function classify(err: unknown): Failure {
  if (err instanceof SwiggyAuthRequired || err instanceof UnauthorizedError) return "auth";
  if (err instanceof SwiggyToolError) return "final"; // domain failure: surface, don't retry
  if (err instanceof StreamableHTTPError) {
    const c = err.code ?? 0;
    if (c === 401 || c === 419) return "auth";
    if (c === 429 || c >= 500) return "retryable";
    return "final";
  }
  if (err instanceof McpError) {
    // The SDK's own client-side timeout also uses -32001, so check its message first.
    if (/request timed out/i.test(err.message)) return "retryable";
    if (err.code === -32001) return "auth";
    if (err.code === -32000 || err.code === -32603 || /timeout/i.test(err.message)) return "retryable";
    return "final";
  }
  if (err instanceof TypeError && /fetch failed/i.test(err.message)) return "retryable";
  return "final";
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const SENSITIVE_ARG = /address|phone|lat|lng|latitude|longitude|note|upi|vpa/i;

function redactArgs(args: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined) continue;
    out[k] = SENSITIVE_ARG.test(k) ? "•••" : v;
  }
  return out;
}

function pushLog(entry: Omit<CallLogEntry, "id" | "at">) {
  const at = new Date().toISOString();
  // Demo mode: per visitor, returned with the response (there is no shared log).
  if (isDemo()) return recordVisitCall({ ...entry, at });
  state.log.push({ ...entry, id: ++state.seq, at });
  if (state.log.length > 200) state.log.splice(0, state.log.length - 200);
}

/** Logs who wrote a copilot message (Claude or the template) in the same panel as the MCP calls. Never the text. */
export function logCopilot(entry: { source: "llm" | "template"; task: string; ms: number; model?: string; reason?: string; cached?: boolean }) {
  pushLog({
    server: "copilot",
    tool: entry.source === "llm" ? "✦ Claude" : "Template",
    args: { task: entry.task, ...(entry.model ? { model: entry.model } : {}), ...(entry.cached ? { cached: true } : {}) },
    ms: entry.ms,
    ok: true,
    summary: entry.source === "llm" ? "Claude wrote it; every ₹ checked against the engine's figures" : `template used: ${entry.reason ?? "fallback"}`,
    attempts: 1,
  });
}

export function callLog(sinceId = 0): CallLogEntry[] {
  return state.log.filter((e) => e.id > sinceId);
}

/** Id of the newest call so far (0 after a server restart). */
export function lastCallId(): number {
  return state.seq;
}

export interface CallOptions<T> {
  /** Non-personal one-liner for the live call log, e.g. "12 restaurants". */
  summarize?: (data: T) => string | undefined;
  timeoutMs?: number;
}

/**
 * Calls a real Swiggy MCP tool, checked against the server's listTools() first.
 * Transient failures back off 500 ms → 8 s, at most 5 retries (Swiggy's retry
 * guidance), except for order placement, which is never retried.
 */
export async function callTool<T = unknown>(
  server: SwiggyServer,
  tool: string,
  args: Record<string, unknown> = {},
  opts: CallOptions<T> = {},
): Promise<T> {
  const started = Date.now();
  const cleanArgs = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined));
  const maxRetries = NEVER_RETRY.has(tool) ? 0 : 5;
  let attempts = 0;

  for (;;) {
    attempts++;
    try {
      const { client, tools } = await connection(server);
      if (!tools.some((t) => t.name === tool)) {
        throw new SwiggyToolError(server, tool, `${SERVER_LABEL[server]} does not offer a tool named "${tool}" to this account`);
      }
      // client.request() rather than client.callTool(): readToolData() reads
      // Swiggy's error envelopes, which a strict output-schema check would mask.
      const result = await client.request(
        { method: "tools/call", params: { name: tool, arguments: cleanArgs } },
        CallToolResultSchema,
        { timeout: opts.timeoutMs ?? 45_000 },
      );
      const data = readToolData(server, tool, result as CallToolResult) as T;
      let summary: string | undefined;
      try {
        summary = opts.summarize?.(data);
      } catch {
        /* summary is cosmetic */
      }
      pushLog({ server, tool, args: redactArgs(cleanArgs), ms: Date.now() - started, ok: true, summary, attempts });
      return data;
    } catch (raw) {
      const kind = classify(raw);
      let err = raw as Error;
      if (kind === "auth") {
        await dropConnection(server);
        err = new SwiggyAuthRequired(server);
      }
      if (kind === "retryable" && attempts <= maxRetries) {
        const backoff = Math.min(8000, 500 * 2 ** (attempts - 1));
        await sleep(backoff / 2 + Math.random() * (backoff / 2));
        continue;
      }
      pushLog({
        server,
        tool,
        args: redactArgs(cleanArgs),
        ms: Date.now() - started,
        ok: false,
        error: err.message,
        attempts,
      });
      throw err;
    }
  }
}

// ---------------------------------------------------------------------------
// Startup discovery (instrumentation.ts) and status
// ---------------------------------------------------------------------------

export async function discoverAll(): Promise<void> {
  if (isDemo()) return;
  for (const server of SERVERS) {
    try {
      await connection(server);
    } catch (err) {
      if (err instanceof SwiggyAuthRequired) {
        console.log(`[swiggy-mcp] ${SERVER_LABEL[server]}: not signed in yet. Open the app and tap "Connect Swiggy".`);
      } else {
        console.warn(`[swiggy-mcp] ${SERVER_LABEL[server]}: discovery failed: ${(err as Error).message}`);
      }
    }
  }
}

export interface ServerStatus {
  server: SwiggyServer;
  url: string;
  /** production = mcp.swiggy.com; anything else is shown as such in the UI, never as live. */
  env: "production" | "staging" | "other" | "demo";
  connected: boolean;
  needsAuth: boolean;
  toolCount?: number;
  error?: string;
}

export async function serverStatuses(): Promise<ServerStatus[]> {
  const out: ServerStatus[] = [];
  for (const server of SERVERS) {
    const demo = isDemo();
    const url = demo ? "in-process test double" : String(serverUrl(server));
    const host = serverUrl(server).hostname;
    const env = demo ? "demo" : host === "mcp.swiggy.com" ? "production" : host === "mcp-staging.swiggy.com" ? "staging" : "other";
    try {
      const conn = await connection(server);
      out.push({ server, url, env, connected: true, needsAuth: false, toolCount: conn.tools.length });
    } catch (err) {
      const needsAuth = err instanceof SwiggyAuthRequired;
      out.push({ server, url, env, connected: false, needsAuth, error: needsAuth ? undefined : (err as Error).message });
    }
  }
  return out;
}
