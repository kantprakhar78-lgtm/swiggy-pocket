export type SwiggyServer = "food" | "instamart";

export const SERVERS: SwiggyServer[] = ["food", "instamart"];

export const SERVER_LABEL: Record<SwiggyServer, string> = {
  food: "Swiggy Food MCP",
  instamart: "Swiggy Instamart MCP",
};

/**
 * Server URLs. Production by default; point SWIGGY_*_MCP_URL at the staging
 * hosts to rehearse the demo on seeded data.
 */
export function serverUrl(server: SwiggyServer): URL {
  const fromEnv = server === "food" ? process.env.SWIGGY_FOOD_MCP_URL : process.env.SWIGGY_INSTAMART_MCP_URL;
  return new URL(fromEnv || (server === "food" ? "https://mcp.swiggy.com/food" : "https://mcp.swiggy.com/im"));
}

/** Where the browser is sent back to after Swiggy login. Must match what Swiggy allows. */
export function appBaseUrl(): string {
  return (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
}

export function isSwiggyServer(x: unknown): x is SwiggyServer {
  return x === "food" || x === "instamart";
}
