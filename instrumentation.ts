// Runs once when the Next.js server starts: connect to both Swiggy MCP servers
// (if signed in), call listTools() and log every tool name + input schema.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { discoverAll } = await import("./lib/swiggy/mcp");
  // Don't block server start on the network.
  void discoverAll();
}
