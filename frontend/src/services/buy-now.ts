import type { CartLine } from "./cart";

const BUY_NOW_KEY = "nha-hoa:buy-now";
const PENDING_ATTEMPT_PREFIX = "nha-hoa:order-attempt:";

export function pendingAttemptKey(userId: number) {
  return `${PENDING_ATTEMPT_PREFIX}${userId}`;
}

function hasPendingOrderAttempt(userId: number): boolean {
  try {
    const stored = window.sessionStorage.getItem(pendingAttemptKey(userId));
    if (!stored) return false;
    const attempt = JSON.parse(stored) as Record<string, unknown>;
    const input = attempt.input as Record<string, unknown> | null;
    const preview = attempt.preview as Record<string, unknown> | null;
    return typeof attempt.key === "string" && attempt.key.length > 0
      && !!input && Array.isArray(input.items)
      && !!preview && Array.isArray(preview.lines);
  } catch {
    return false;
  }
}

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

export function saveBuyNowIntent(intent: CartLine, userId: number | null = null): boolean {
  if (!Number.isSafeInteger(intent.productId) || intent.productId < 1
    || !Number.isSafeInteger(intent.quantity) || intent.quantity < 1) {
    throw new Error("Invalid buy-now intent");
  }
  if (userId !== null && hasPendingOrderAttempt(userId)) return false;
  window.sessionStorage.setItem(BUY_NOW_KEY, JSON.stringify(intent));
  return true;
}

export function clearBuyNowIntent() {
  window.sessionStorage.removeItem(BUY_NOW_KEY);
}
