// Guardrail between the LLM and the screen. The model only writes words; any
// figure it writes must already be in the brief it was given, or the message is
// thrown away and a deterministic template is shown instead.

const RUPEE_RE =
  /(?:₹|\brs\.?|\binr)\s*-?\s*([0-9][0-9,]*(?:\.[0-9]+)?)|([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:rupees|bucks|\/-)/gi;
const NUMBER_RE = /\d[\d,]*(?:\.\d+)?/g;
const PERCENT_RE = /(\d+(?:\.\d+)?)\s*%/g;
const SHORTHAND_RE = /\d+(?:\.\d+)?\s*k\b/i; // "1.2k" can't be checked: reject
const CAPS_RE = /\b[A-Z0-9]*[A-Z][A-Z0-9]{3,}\b/g; // coupon-code-looking words

export const MAX_MESSAGE_CHARS = 320;

function toPaise(s: string): number {
  return Math.round(Number(s.replace(/,/g, "")) * 100);
}

/** All rupee amounts written in a piece of text, in paise. */
export function parseRupeeAmounts(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(RUPEE_RE)) {
    const raw = m[1] ?? m[2];
    if (raw) out.push(toPaise(raw));
  }
  return out;
}

function collectStrings(value: unknown, into: string[] = []): string[] {
  if (typeof value === "string") into.push(value);
  else if (typeof value === "number") into.push(String(value));
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, into));
  else if (value && typeof value === "object") Object.values(value).forEach((v) => collectStrings(v, into));
  return into;
}

export interface Allowed {
  amounts: Set<number>; // paise
  numbers: Set<number>; // paise, every number anywhere in the brief
  capsWords: Set<string>;
}

export function allowedFrom(brief: unknown): Allowed {
  const strings = collectStrings(brief);
  const amounts = new Set<number>();
  const numbers = new Set<number>();
  const capsWords = new Set<string>();
  for (const s of strings) {
    for (const a of parseRupeeAmounts(s)) amounts.add(a);
    for (const n of s.match(NUMBER_RE) ?? []) numbers.add(toPaise(n));
    for (const w of s.match(CAPS_RE) ?? []) capsWords.add(w);
    // Coupon codes may arrive in any case from Swiggy; allow their upper-case form.
    if (/^[A-Za-z0-9]{4,}$/.test(s)) capsWords.add(s.toUpperCase());
  }
  return { amounts, numbers, capsWords };
}

export type Validation = { ok: true } | { ok: false; reason: string };

export function validateCopilotText(text: string, brief: unknown): Validation {
  const t = text.trim();
  if (!t) return { ok: false, reason: "empty message" };
  if (t.length > MAX_MESSAGE_CHARS) return { ok: false, reason: `too long (${t.length} chars)` };
  if (/[*#`|]|\n\s*\n/.test(t)) return { ok: false, reason: "markdown or multiple paragraphs" };
  if (SHORTHAND_RE.test(t)) return { ok: false, reason: "uses 'k' shorthand for an amount" };

  const allowed = allowedFrom(brief);

  for (const a of parseRupeeAmounts(t)) {
    if (!allowed.amounts.has(a)) return { ok: false, reason: `amount ₹${a / 100} is not in the input` };
  }
  for (const n of t.match(NUMBER_RE) ?? []) {
    if (!allowed.numbers.has(toPaise(n))) return { ok: false, reason: `number ${n} is not in the input` };
  }
  for (const m of t.matchAll(PERCENT_RE)) {
    if (!allowed.numbers.has(toPaise(m[1]))) return { ok: false, reason: `percentage ${m[1]}% is not in the input` };
  }
  for (const w of t.match(CAPS_RE) ?? []) {
    if (!allowed.capsWords.has(w)) return { ok: false, reason: `"${w}" looks like a code that is not in the input` };
  }
  return { ok: true };
}
