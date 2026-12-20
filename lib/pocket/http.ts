import "server-only";
import { withVisitor } from "@/lib/demo/visitor";
import { SwiggyAuthRequired, SwiggyToolError } from "@/lib/swiggy/mcp";
import { PocketError } from "./flows";

/** JSON error body the UI understands. Swiggy's own error message is passed through. */
export function errorResponse(err: unknown): Response {
  if (err instanceof SwiggyAuthRequired) {
    return Response.json({ error: err.message, needsAuth: true, server: err.server }, { status: 401 });
  }
  if (err instanceof SwiggyToolError) {
    return Response.json(
      { error: err.message, swiggy: { server: err.server, tool: err.tool, reportId: err.reportId } },
      { status: 502 },
    );
  }
  if (err instanceof PocketError) return Response.json({ error: err.message }, { status: err.status });
  console.error("[pocket]", err);
  return Response.json({ error: (err as Error)?.message || "Something went wrong" }, { status: 500 });
}

/** Runs a route body and answers with JSON. In demo mode it runs with the visitor's cookie state. */
export async function json<T>(fn: () => Promise<T>): Promise<Response> {
  return withVisitor(async () => {
    try {
      return Response.json(await fn());
    } catch (err) {
      return errorResponse(err);
    }
  });
}

export async function body<T>(request: Request): Promise<Partial<T>> {
  try {
    return (await request.json()) as Partial<T>;
  } catch {
    return {};
  }
}

export function isPot(x: unknown): x is "meals" | "treat" | "instamart" {
  return x === "meals" || x === "treat" || x === "instamart";
}
