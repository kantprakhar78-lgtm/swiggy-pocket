import "server-only";
import type { InstamartProduct } from "../money/types";
import { normaliseAddresses, type AddressBook } from "./food";
import { callTool } from "./mcp";
import { arr, bool, isObj, num, str, withKey } from "./parse";

// Typed adapter for the Swiggy Instamart MCP server (https://mcp.swiggy.com/im).
// Its cart and session are separate from Food's.

export const INSTAMART_TOOLS = {
  getAddresses: "get_addresses",
  searchProducts: "search_products",
  getCart: "get_cart",
  updateCart: "update_cart",
  clearCart: "clear_cart",
  goToItems: "your_go_to_items",
} as const;

/** Instamart's minimum order value. */
export const INSTAMART_MIN_ORDER = 99;

export interface InstamartRef {
  spinId: string;
  skuId: string;
}

export async function getInstamartAddresses(): Promise<AddressBook> {
  const data = await callTool("instamart", INSTAMART_TOOLS.getAddresses, {}, {
    summarize: (d) => `${normaliseAddresses(d).addresses.length} saved addresses`,
  });
  return normaliseAddresses(data);
}

/** One sellable variation per product: the first in-stock one (Swiggy lists the default first). */
export function normaliseProducts(payload: unknown): InstamartProduct[] {
  const root = withKey(payload, "products");
  const out: InstamartProduct[] = [];
  for (const p of arr(root?.products)) {
    if (!isObj(p)) continue;
    const variations = arr(p.variations).filter(isObj);
    const v = variations.find((x) => bool(x.isInStockAndAvailable) !== false) ?? variations[0];
    if (!v) continue;
    const spinId = str(v.spinId);
    const skuId = str(v.skuId);
    const price = isObj(v.price) ? v.price : {};
    const offer = num(price.offerPrice) ?? num(price.mrp);
    if (!spinId || !skuId || offer === undefined) continue;
    const productInStock = bool(p.inStock) !== false && bool(p.isAvail) !== false;
    out.push({
      id: spinId,
      name: str(v.displayName) ?? str(p.displayName) ?? "Product",
      price: offer,
      mrp: num(price.mrp),
      quantityLabel: str(v.quantityDescription),
      inStock: productInStock && bool(v.isInStockAndAvailable) !== false,
      brand: str(v.brandName) ?? str(p.brand),
      imageUrl: str(v.imageUrl),
      addRef: { spinId, skuId } satisfies InstamartRef,
    });
  }
  return out;
}

export async function searchProducts(addressId: string, query: string): Promise<InstamartProduct[]> {
  const data = await callTool("instamart", INSTAMART_TOOLS.searchProducts, { addressId, query }, {
    summarize: (d) => `${normaliseProducts(d).length} products`,
  });
  return normaliseProducts(data);
}

export interface InstamartCartLine extends InstamartRef {
  name: string;
  variant?: string;
  quantity: number;
  unitPrice: number;
  mrp?: number;
  lineTotal: number;
  inStock: boolean;
}

export interface InstamartCartView {
  lines: InstamartCartLine[];
  total?: number;
  toPay?: number;
  billLines: Array<{ label: string; value: string }>;
  warning?: string;
  empty: boolean;
}

export function normaliseInstamartCart(payload: unknown): InstamartCartView {
  const root = withKey(payload, "items") ?? withKey(payload, "cartTotalAmount") ?? {};
  const lines: InstamartCartLine[] = [];
  for (const it of arr(root.items)) {
    if (!isObj(it)) continue;
    const spinId = str(it.spinId);
    const skuId = str(it.skuId);
    const quantity = num(it.quantity) ?? 0;
    if (!spinId || !skuId || quantity <= 0) continue;
    const unitPrice = num(it.discountedFinalPrice) ?? num(it.mrp) ?? 0;
    lines.push({
      spinId,
      skuId,
      name: str(it.itemName) ?? "Item",
      variant: str(it.itemVariant),
      quantity,
      unitPrice,
      mrp: num(it.mrp),
      lineTotal: Math.round(unitPrice * quantity * 100) / 100,
      inStock: bool(it.isInStockAndAvailable) !== false,
    });
  }
  const bill = isObj(root.billBreakdown) ? root.billBreakdown : {};
  const toPay = isObj(bill.toPay) ? num(bill.toPay.value) : undefined;
  const cartWarning = isObj(root.cartWarning) ? str(root.cartWarning.message) : str(root.cartWarning);
  return {
    lines,
    total: num(root.cartTotalAmount),
    toPay,
    billLines: arr(bill.lineItems)
      .filter(isObj)
      .map((l) => ({ label: str(l.label) ?? "", value: str(l.value) ?? "" }))
      .filter((l) => l.label),
    warning: cartWarning ?? str(root.addressWarning) ?? (bool(root.cartAbsent) ? str(root.cartAbsentReason) : undefined),
    empty: lines.length === 0,
  };
}

const cartSummary = (d: unknown) => {
  const c = normaliseInstamartCart(d);
  return c.empty ? "cart empty" : `${c.lines.length} items, to pay ₹${c.toPay ?? c.total ?? "?"}`;
};

export async function getInstamartCart(): Promise<InstamartCartView> {
  const data = await callTool("instamart", INSTAMART_TOOLS.getCart, {}, { summarize: cartSummary });
  return normaliseInstamartCart(data);
}

/** update_cart takes the COMPLETE desired list; an omitted item is removed. */
export async function setInstamartCart(
  addressId: string,
  items: Array<InstamartRef & { quantity: number }>,
): Promise<InstamartCartView> {
  const wanted = items.filter((i) => i.quantity > 0);
  if (wanted.length === 0) {
    await callTool("instamart", INSTAMART_TOOLS.clearCart, {}, { summarize: () => "cart cleared" });
    return { lines: [], billLines: [], empty: true };
  }
  const data = await callTool(
    "instamart",
    INSTAMART_TOOLS.updateCart,
    {
      selectedAddressId: addressId,
      items: wanted.map((i) => ({ spinId: i.spinId, skuId: i.skuId, quantity: i.quantity })),
    },
    { summarize: cartSummary },
  );
  const view = normaliseInstamartCart(data);
  // Some responses only acknowledge the update: read the cart back for live totals.
  return view.empty ? getInstamartCart() : view;
}

/** Adds (or bumps) one product, keeping whatever else is already in the Instamart cart. */
export async function addToInstamartCart(addressId: string, ref: InstamartRef, quantity = 1): Promise<InstamartCartView> {
  const current = await getInstamartCart();
  const items = current.lines.map((l) => ({ spinId: l.spinId, skuId: l.skuId, quantity: l.quantity }));
  const existing = items.find((i) => i.spinId === ref.spinId && i.skuId === ref.skuId);
  if (existing) existing.quantity += quantity;
  else items.push({ ...ref, quantity });
  return setInstamartCart(addressId, items);
}

/** The user's usual Instamart buys (one call instead of several searches). */
export async function goToItems(addressId: string): Promise<InstamartProduct[]> {
  const data = await callTool("instamart", INSTAMART_TOOLS.goToItems, { addressId }, {
    summarize: (d) => `${normaliseProducts(d).length} go-to items`,
  });
  return normaliseProducts(data);
}
