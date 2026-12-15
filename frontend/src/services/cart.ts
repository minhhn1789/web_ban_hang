export type CartLine = { productId: number; quantity: number };

const GUEST_KEY = "nha-hoa:cart:guest";
const CHANGE_EVENT = "nha-hoa:cart-change";

type GuestCartState = { items: CartLine[]; token: string };
type UserCartState = { items: CartLine[]; mergedGuestToken?: string };

function accountKey(userId: number) {
  return `nha-hoa:cart:user:${userId}`;
}

function validCart(value: unknown): CartLine[] {
    if (!Array.isArray(value)) return [];
    const quantities = new Map<number, number>();
    for (const line of value) {
      if (!line || !Number.isSafeInteger(line.productId) || line.productId < 1
        || !Number.isSafeInteger(line.quantity) || line.quantity < 1) continue;
      quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
    }
    return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
}

function parseCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (value && typeof value === "object" && "items" in value) return validCart(value.items);
    return validCart(value);
  } catch {
    return [];
  }
}

function readUserState(userId: number): UserCartState {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(accountKey(userId)) ?? "null");
    if (Array.isArray(value)) return { items: validCart(value) };
    if (value && typeof value === "object" && "items" in value) {
      const state = value as Record<string, unknown>;
      return { items: validCart(state.items), mergedGuestToken: typeof state.mergedGuestToken === "string" ? state.mergedGuestToken : undefined };
    }
  } catch { /* Invalid or unavailable storage is treated as an empty cart. */ }
  return { items: [] };
}

function readGuestState(): GuestCartState {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? "null");
    if (value && typeof value === "object" && !Array.isArray(value) && "items" in value) {
      const state = value as Record<string, unknown>;
      return { items: validCart(state.items), token: typeof state.token === "string" ? state.token : JSON.stringify(validCart(state.items)) };
    }
    const items = validCart(value);
    return { items, token: JSON.stringify(items) };
  } catch { return { items: [], token: "" }; }
}

function write(key: string, cart: CartLine[]) {
  window.localStorage.setItem(key, JSON.stringify(cart));
}

function changed() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function readGuestCart() {
  return readGuestState().items;
}

export function readUserCart(userId: number) {
  return readUserState(userId).items;
}

export function readCart(userId: number | null) {
  return userId === null ? readGuestCart() : readUserCart(userId);
}

export function saveCart(userId: number | null, cart: CartLine[]) {
  if (userId === null) {
    const token = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`;
    window.localStorage.setItem(GUEST_KEY, JSON.stringify({ items: cart, token } satisfies GuestCartState));
  } else {
    const state = readUserState(userId);
    window.localStorage.setItem(accountKey(userId), JSON.stringify({ items: cart, mergedGuestToken: state.mergedGuestToken } satisfies UserCartState));
  }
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
  const guestState = readGuestState();
  const guest = guestState.items;
  if (guest.length === 0) return true;
  try {
    const userState = readUserState(userId);
    if (userState.mergedGuestToken !== guestState.token) {
      const merged = new Map(userState.items.map((line) => [line.productId, line.quantity]));
      for (const line of guest) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
      window.localStorage.setItem(accountKey(userId), JSON.stringify({
        items: [...merged].map(([productId, quantity]) => ({ productId, quantity })),
        mergedGuestToken: guestState.token,
      } satisfies UserCartState));
    }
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
