export type CartLine = { productId: number; quantity: number };

const CARTS_KEY = "nha-hoa:carts";
const CHANGE_EVENT = "nha-hoa:cart-change";
const GUEST_KEY = "nha-hoa:cart:guest";
const LEGACY_USER_PREFIX = "nha-hoa:cart:user:";

type Carts = { guest: CartLine[]; users: Record<string, CartLine[]> };

function validCart(value: unknown): CartLine[] {
  if (!Array.isArray(value)) return [];
  const quantities = new Map<number, number>();
  for (const line of value) {
    if (!line || typeof line !== "object") continue;
    const item = line as Record<string, unknown>;
    if (!Number.isSafeInteger(item.productId) || (item.productId as number) < 1
      || !Number.isSafeInteger(item.quantity) || (item.quantity as number) < 1) continue;
    quantities.set(item.productId as number, (quantities.get(item.productId as number) ?? 0) + (item.quantity as number));
  }
  return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
}

function emptyCarts(): Carts { return { guest: [], users: {} }; }

function parseLegacyCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === "object" && !Array.isArray(value) && "items" in value) {
      return validCart((value as { items: unknown }).items);
    }
    return validCart(value);
  } catch { return []; }
}

function readCarts(): Carts {
  try {
    const raw = window.localStorage.getItem(CARTS_KEY);
    if (raw) {
      const value: unknown = JSON.parse(raw);
      if (value && typeof value === "object" && "guest" in value && "users" in value) {
        const state = value as { guest: unknown; users: unknown };
        const users: Record<string, CartLine[]> = {};
        if (state.users && typeof state.users === "object" && !Array.isArray(state.users)) {
          for (const [userId, cart] of Object.entries(state.users)) users[userId] = validCart(cart);
        }
        return { guest: validCart(state.guest), users };
      }
    }

    const carts = emptyCarts();
    carts.guest = parseLegacyCart(window.localStorage.getItem(GUEST_KEY));
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(LEGACY_USER_PREFIX)) {
        const userId = key.slice(LEGACY_USER_PREFIX.length);
        if (/^\d+$/.test(userId)) carts.users[userId] = parseLegacyCart(window.localStorage.getItem(key));
      }
    }
    return carts;
  } catch { return emptyCarts(); }
}

function writeCarts(carts: Carts) {
  // One localStorage write makes login merge atomic across guest and account carts.
  window.localStorage.setItem(CARTS_KEY, JSON.stringify(carts));
  try {
    const legacyKeys = [GUEST_KEY];
    for (let index = 0; index < window.localStorage.length; index += 1) {
      const key = window.localStorage.key(index);
      if (key?.startsWith(LEGACY_USER_PREFIX)) legacyKeys.push(key);
    }
    for (const key of legacyKeys) window.localStorage.removeItem(key);
  } catch { /* The canonical cart was saved; stale legacy keys are ignored. */ }
}

function changed() { window.dispatchEvent(new Event(CHANGE_EVENT)); }

export function readGuestCart() { return readCarts().guest; }
export function readUserCart(userId: number) { return readCarts().users[String(userId)] ?? []; }
export function readCart(userId: number | null) { return userId === null ? readGuestCart() : readUserCart(userId); }

export function saveCart(userId: number | null, cart: CartLine[]) {
  const carts = readCarts();
  if (userId === null) carts.guest = validCart(cart);
  else carts.users[String(userId)] = validCart(cart);
  writeCarts(carts);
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
  try {
    const carts = readCarts();
    if (carts.guest.length === 0) return true;
    const merged = new Map((carts.users[String(userId)] ?? []).map((line) => [line.productId, line.quantity]));
    for (const line of carts.guest) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    carts.users[String(userId)] = [...merged].map(([productId, quantity]) => ({ productId, quantity }));
    carts.guest = [];
    writeCarts(carts);
    changed();
    return true;
  } catch { return false; }
}

export function subscribeToCart(listener: () => void) {
  window.addEventListener(CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}
