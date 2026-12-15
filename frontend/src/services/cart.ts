export type CartLine = { productId: number; quantity: number };

const GUEST_KEY = "nha-hoa:cart:guest";
const CHANGE_EVENT = "nha-hoa:cart-change";

function accountKey(userId: number) {
  return `nha-hoa:cart:user:${userId}`;
}

function parseCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value)) return [];
    const quantities = new Map<number, number>();
    for (const line of value) {
      if (!line || !Number.isSafeInteger(line.productId) || line.productId < 1
        || !Number.isSafeInteger(line.quantity) || line.quantity < 1) continue;
      quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
    }
    return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
  } catch {
    return [];
  }
}

function read(key: string) {
  try { return parseCart(window.localStorage.getItem(key)); }
  catch { return []; }
}

function write(key: string, cart: CartLine[]) {
  window.localStorage.setItem(key, JSON.stringify(cart));
}

function changed() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function readGuestCart() {
  return read(GUEST_KEY);
}

export function readUserCart(userId: number) {
  return read(accountKey(userId));
}

export function readCart(userId: number | null) {
  return userId === null ? readGuestCart() : readUserCart(userId);
}

export function saveCart(userId: number | null, cart: CartLine[]) {
  write(userId === null ? GUEST_KEY : accountKey(userId), cart);
  changed();
}

export function addToCart(userId: number | null, productId: number, quantity: number) {
  if (!Number.isSafeInteger(productId) || productId < 1 || !Number.isSafeInteger(quantity) || quantity < 1) return;
  const cart = readCart(userId);
  const existing = cart.find((line) => line.productId === productId);
  if (existing) existing.quantity += quantity;
  else cart.push({ productId, quantity });
  saveCart(userId, cart);
}

export function mergeGuestCartIntoUser(userId: number) {
  const guest = readGuestCart();
  if (guest.length === 0) return true;
  try {
    const merged = new Map(readUserCart(userId).map((line) => [line.productId, line.quantity]));
    for (const line of guest) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    write(accountKey(userId), [...merged].map(([productId, quantity]) => ({ productId, quantity })));
    window.localStorage.removeItem(GUEST_KEY);
    changed();
    return true;
  } catch {
    return false;
  }
}

export function subscribeToCart(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
