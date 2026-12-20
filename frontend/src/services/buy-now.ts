import type { CartLine } from "./cart";

const BUY_NOW_KEY = "nha-hoa:buy-now";

export function readBuyNowIntent(): CartLine | null {
  try {
    const raw = window.sessionStorage.getItem(BUY_NOW_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const line = value as Record<string, unknown>;
    if (!Number.isSafeInteger(line.productId) || (line.productId as number) < 1
      || !Number.isSafeInteger(line.quantity) || (line.quantity as number) < 1) return null;
    return { productId: line.productId as number, quantity: line.quantity as number };
  } catch {
    return null;
  }
}

export function saveBuyNowIntent(intent: CartLine) {
  if (!Number.isSafeInteger(intent.productId) || intent.productId < 1
    || !Number.isSafeInteger(intent.quantity) || intent.quantity < 1) {
    throw new Error("Invalid buy-now intent");
  }
  window.sessionStorage.setItem(BUY_NOW_KEY, JSON.stringify(intent));
}

export function clearBuyNowIntent() {
  window.sessionStorage.removeItem(BUY_NOW_KEY);
}
