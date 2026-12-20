// Tiny, deterministic text helpers used to match a cart dish with cheaper
// menu items and Instamart products. No fuzzy magic: shared meaningful words.

const STOPWORDS = new Set([
  "a", "an", "and", "the", "of", "with", "in", "on", "for", "to", "or", "&",
  "combo", "special", "regular", "large", "medium", "small", "mini", "jumbo",
  "full", "half", "quarter", "plate", "portion", "piece", "pieces", "pc", "pcs",
  "classic", "signature", "chef", "chefs", "house", "new", "best", "seller", "bestseller",
  "spicy", "hot", "cold", "fresh", "homestyle", "style", "veg", "nonveg", "non",
  "serves", "pack", "ml", "g", "gm", "kg", "l", "ltr", "x", "fried",
]);

/** "2", "300ml", "1kg", "6pc" */
function isQuantity(t: string): boolean {
  return /^\d+[a-z]{0,3}$/.test(t);
}

export function meaningfulTokens(name: string): string[] {
  const tokens = name
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && !STOPWORDS.has(t) && !isQuantity(t));
  return Array.from(new Set(tokens));
}

export function sharedTokens(a: string, b: string): string[] {
  const tb = new Set(meaningfulTokens(b));
  return meaningfulTokens(a).filter((t) => tb.has(t));
}

/**
 * Query used to look a dish up on Instamart ("Classic Cold Coffee" -> "cold coffee").
 * Keeps "cold" here on purpose: it matters for drinks.
 */
export function instamartQueryFor(dishName: string): string {
  const keep = dishName
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 2 && (t === "cold" || !STOPWORDS.has(t)) && !isQuantity(t));
  return keep.slice(0, 3).join(" ");
}

// Dishes that Instamart also sells packaged: only these are looked up there,
// so a cart check costs at most a couple of extra Instamart searches.
const PACKAGED = [
  "coke", "coca", "cola", "pepsi", "sprite", "fanta", "thums", "limca", "7up", "mountain dew", "dew",
  "soft drink", "soda", "water", "juice", "red bull", "monster", "energy drink",
  "ice cream", "icecream", "kulfi", "chocolate", "chips", "nachos", "brownie", "cookie", "cookies",
  "lassi", "buttermilk", "chaas", "cold coffee", "iced tea", "milkshake", "shake",
];

export function looksPackaged(dishName: string): boolean {
  const n = ` ${dishName.toLowerCase().replace(/[^a-z0-9 ]+/g, " ")} `;
  return PACKAGED.some((k) => n.includes(` ${k} `) || n.includes(` ${k}s `));
}

// Menu sections that hold snacks and drinks (Swiggy's category titles vary).
const SNACK_CATEGORIES = /\b(beverage|drink|shake|juice|coffee|tea|snack|side|starter|fries|dessert|nacho|chips)/i;

/** A cart line that is a snack or a drink: by its menu category, else by its name. */
export function isSnackOrDrink(name: string, category?: string): boolean {
  if (category && SNACK_CATEGORIES.test(category)) return true;
  return looksPackaged(name) || /\b(fries|nachos|shake|cold coffee)\b/i.test(name);
}

/** Late night in IST: 10 pm to 4 am. */
export function isLateNight(hour: number): boolean {
  return hour >= 22 || hour < 4;
}
