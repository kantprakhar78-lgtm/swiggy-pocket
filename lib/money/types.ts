// Domain types shared by the Drop engine, the Swiggy adapters and the UI.
// All amounts are in rupees (numbers, up to 2 decimals). Dates are IST calendar
// days written as "YYYY-MM-DD".

// ---- Swiggy-shaped data, normalised by lib/swiggy adapters ----

export interface Restaurant {
  id: string;
  name: string;
  cuisines?: string[];
  rating?: number;
  etaMinutes?: number;
  costForTwo?: number;
  areaName?: string;
  imageUrl?: string;
  isOpen?: boolean;
  offerText?: string;
  distanceKm?: number;
  veg?: boolean;
}

export interface MenuItem {
  id: string;
  name: string;
  price: number;
  isVeg?: boolean;
  category?: string;
  description?: string;
  inStock?: boolean;
  isBestseller?: boolean;
  imageUrl?: string;
  /** Has size/portion variants that must be picked: Hostel Drop leaves these to the Swiggy app. */
  needsCustomisation?: boolean;
  /** Labels from the menu such as "lighter" or "high protein" (healthier swaps). */
  tags?: string[];
  /** Anything the Swiggy tool needs to add this item to the cart (variants, addons...). */
  addRef?: unknown;
}

export interface CartLine {
  itemId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  isVeg?: boolean;
  category?: string;
}

export interface CartBill {
  itemTotal: number;
  deliveryFee?: number;
  platformFee?: number;
  packagingFee?: number;
  taxesAndCharges?: number;
  discount?: number;
  toPay: number;
}

export interface FoodCart {
  restaurantId?: string;
  restaurantName?: string;
  lines: CartLine[];
  bill: CartBill;
  appliedCoupon?: string;
}

export interface Coupon {
  code: string;
  title?: string;
  description?: string;
  /** Discount the Swiggy server itself computed for the current cart, if it reports one. */
  discountAmount?: number;
  flatOff?: number;
  percentOff?: number;
  maxDiscount?: number;
  minOrder?: number;
  /** false when Swiggy says the coupon cannot be applied to this cart. */
  applicable?: boolean;
}

export interface InstamartProduct {
  id: string;
  name: string;
  price: number;
  mrp?: number;
  quantityLabel?: string;
  inStock?: boolean;
  brand?: string;
  imageUrl?: string;
  addRef?: unknown;
}
