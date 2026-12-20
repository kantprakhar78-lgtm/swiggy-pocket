// Types for fake-swiggy.mjs (plain JS so the Node mock script can import it).
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

export interface FakeSwiggyState {
  foodCart: { restaurantId: string | null; items: { id: string; quantity: number }[]; coupon: string | null };
  imCart: { spinId: string; skuId: string; quantity: number }[];
  orders: { orderId: string; at: number; restaurantName: string; total: number }[];
}

export type FakeTool = [
  inputSchema: { type: "object"; properties: Record<string, unknown>; required: string[] },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- tool arguments are checked by each handler
  run: (args: Record<string, any>, state: FakeSwiggyState) => CallToolResult,
];

export const ADDRESS_LINE: string;
export function freshFakeState(): FakeSwiggyState;
export function fakeTools(server: "food" | "instamart", opts?: { orderPrefix?: string }): Record<string, FakeTool>;
export function unknownTool(name: string): CallToolResult;
