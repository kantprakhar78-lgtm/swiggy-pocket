// Pure helpers for reading Swiggy tool payloads. No I/O, unit-tested.

import type { Coupon } from "../money/types";

export type Obj = Record<string, unknown>;

export function isObj(x: unknown): x is Obj {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

export function arr(x: unknown): unknown[] {
  return Array.isArray(x) ? x : [];
}

export function str(x: unknown): string | undefined {
  if (typeof x === "string") return x.trim() || undefined;
  if (typeof x === "number" && Number.isFinite(x)) return String(x);
  return undefined;
}

/** Numbers and money strings ("₹1,299", "Rs. 49.50", "300") to a number. */
export function num(x: unknown): number | undefined {
  if (typeof x === "number") return Number.isFinite(x) ? x : undefined;
  if (typeof x !== "string") return undefined;
  const m = x.replace(/,/g, "").match(/-?\d+(?:\.\d+)?/);
  return m ? Number(m[0]) : undefined;
}

export function bool(x: unknown): boolean | undefined {
  if (typeof x === "boolean") return x;
  if (typeof x === "number") return x !== 0;
  if (typeof x === "string") {
    if (/^(true|1|yes|veg)$/i.test(x)) return true;
    if (/^(false|0|no|non-?veg)$/i.test(x)) return false;
  }
  return undefined;
}

/** Swiggy payloads sometimes nest the useful object under `data`; return the object that has `key`. */
export function withKey(x: unknown, key: string): Obj | undefined {
  if (!isObj(x)) return undefined;
  if (key in x) return x;
  if (isObj(x.data) && key in x.data) return x.data;
  if (isObj(x.data) && isObj(x.data.data) && key in x.data.data) return x.data.data;
  return undefined;
}

// ---------------------------------------------------------------------------
// Coupon terms. fetch_food_coupons returns text only (title, subtitle,
// description); the drop engine reads the published terms deterministically to estimate
// the most a coupon can save. The real discount comes from apply_food_coupon.
// ---------------------------------------------------------------------------

const RS = String.raw`(?:₹|rs\.?|inr)\s*`;
const AMT = String.raw`(\d[\d,]*(?:\.\d+)?)`;

function firstAmount(text: string, patterns: RegExp[]): number | undefined {
  for (const re of patterns) {
    const m = text.match(re);
    if (m) return num(m[1]);
  }
  return undefined;
}

export interface CouponTerms {
  flatOff?: number;
  percentOff?: number;
  maxDiscount?: number;
  minOrder?: number;
  freeDelivery?: boolean;
}

export function parseCouponTerms(...texts: Array<string | undefined>): CouponTerms {
  const text = texts.filter(Boolean).join(" . ").replace(/\s+/g, " ").toLowerCase();
  if (!text) return {};

  const percentOff = firstAmount(text, [/(\d{1,2})\s*%\s*off/, /(\d{1,2})\s*%/]);
  const maxDiscount = firstAmount(text, [
    new RegExp(String.raw`up\s*to\s*${RS}${AMT}`),
    new RegExp(String.raw`upto\s*${RS}${AMT}`),
    new RegExp(String.raw`max(?:imum)?\s*(?:discount\s*(?:of\s*)?)?${RS}${AMT}`),
  ]);
  const minOrder = firstAmount(text, [
    new RegExp(String.raw`(?:above|over|min(?:imum)?\.?\s*(?:order|cart)?\s*(?:value\s*)?(?:of\s*)?)\s*${RS}${AMT}`),
    new RegExp(String.raw`orders?\s*(?:of\s*)?${RS}${AMT}\s*(?:&|and)\s*above`),
    new RegExp(String.raw`${RS}${AMT}\s*(?:&|and)\s*above`),
  ]);
  let flatOff: number | undefined;
  if (percentOff === undefined) {
    flatOff = firstAmount(text, [
      new RegExp(String.raw`flat\s*${RS}${AMT}`),
      new RegExp(String.raw`${RS}${AMT}\s*off`),
      new RegExp(String.raw`(?:save|get)\s*${RS}${AMT}`),
    ]);
  }
  const freeDelivery = /free\s*delivery/.test(text) || undefined;
  return {
    ...(flatOff !== undefined && { flatOff }),
    ...(percentOff !== undefined && { percentOff }),
    ...(percentOff !== undefined && maxDiscount !== undefined && { maxDiscount }),
    ...(minOrder !== undefined && { minOrder }),
    ...(freeDelivery && { freeDelivery }),
  };
}

/** fetch_food_coupons -> domain coupons (the coupon's `id` is its code). */
export function normaliseCoupons(payload: unknown): Coupon[] {
  const root = withKey(payload, "coupon_sections");
  const out: Coupon[] = [];
  const seen = new Set<string>();
  for (const section of arr(root?.coupon_sections)) {
    if (!isObj(section)) continue;
    for (const c of arr(section.coupons)) {
      if (!isObj(c)) continue;
      const code = str(c.id) ?? str(c.code) ?? str(c.couponCode);
      if (!code || seen.has(code.toUpperCase())) continue;
      seen.add(code.toUpperCase());
      const title = str(c.title);
      const description = [str(c.subtitle), str(c.description)].filter(Boolean).join(" · ") || undefined;
      const terms = parseCouponTerms(title, str(c.subtitle), str(c.description), str(c.ribbon_text));
      out.push({
        code,
        title,
        description,
        applicable: bool(c.applicable),
        flatOff: terms.flatOff,
        percentOff: terms.percentOff,
        maxDiscount: terms.maxDiscount,
        minOrder: terms.minOrder,
      });
    }
  }
  return out;
}
