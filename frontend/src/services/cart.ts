export type CartLine = { productId: number; quantity: number };

const CHANGE_EVENT = "nha-hoa:cart-change";
const GUEST_KEY = "nha-hoa:cart:guest";
const USER_KEY_PREFIX = "nha-hoa:cart:user:";
const LEGACY_CARTS_KEY = "nha-hoa:carts";

type LegacyCarts = { guest: unknown; users: Record<string, unknown> };

function cartKey(userId: number | null) {
  return userId === null ? GUEST_KEY : `${USER_KEY_PREFIX}${userId}`;
}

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

function parseCart(raw: string | null): CartLine[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && "items" in parsed) {
      return validCart((parsed as { items: unknown }).items);
    }
    return validCart(parsed);
  } catch {
    return [];
  }
}

function migrateLegacyCarts() {
  const raw = window.localStorage.getItem(LEGACY_CARTS_KEY);
  if (!raw) return;

  let legacy: LegacyCarts;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !("guest" in parsed) || !("users" in parsed)) {
      window.localStorage.removeItem(LEGACY_CARTS_KEY);
      return;
    }
    const state = parsed as Record<string, unknown>;
    legacy = {
      guest: state.guest,
      users: state.users && typeof state.users === "object" && !Array.isArray(state.users)
        ? state.users as Record<string, unknown>
        : {},
    };
  } catch {
    window.localStorage.removeItem(LEGACY_CARTS_KEY);
    return;
  }

  // Fill only missing per-cart keys. If a write fails midway, the legacy value
  // stays in place and the next read safely resumes without adding quantities.
  if (window.localStorage.getItem(GUEST_KEY) === null) {
    window.localStorage.setItem(GUEST_KEY, JSON.stringify(validCart(legacy.guest)));
  }
  for (const [userId, lines] of Object.entries(legacy.users)) {
    if (!/^\d+$/.test(userId)) continue;
    const key = `${USER_KEY_PREFIX}${userId}`;
    if (window.localStorage.getItem(key) === null) {
      window.localStorage.setItem(key, JSON.stringify(validCart(lines)));
    }
  }
  window.localStorage.removeItem(LEGACY_CARTS_KEY);
}

function read(userId: number | null) {
  migrateLegacyCarts();
  return parseCart(window.localStorage.getItem(cartKey(userId)));
}

function changed() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function readGuestCart() { return read(null); }
export function readUserCart(userId: number) { return read(userId); }
export function readCart(userId: number | null) { return read(userId); }

export function saveCart(userId: number | null, cart: CartLine[]) {
  migrateLegacyCarts();
  window.localStorage.setItem(cartKey(userId), JSON.stringify(validCart(cart)));
  changed();
}

export function addToCart(userId: number | null, productId: number, quantity: number) {
  if (!Number.isSafeInteger(productId) || productId < 1 || !Number.isSafeInteger(quantity) || quantity < 1) return;
  const cart = read(userId);
  const existing = cart.find((line) => line.productId === productId);
  if (existing) existing.quantity += quantity;
  else cart.push({ productId, quantity });
  saveCart(userId, cart);
}

export function mergeGuestCartIntoUser(userId: number) {
  try {
    migrateLegacyCarts();
    const guestKey = cartKey(null);
    const userKey = cartKey(userId);
    const guestRaw = window.localStorage.getItem(guestKey);
    const guest = parseCart(guestRaw);
    if (guest.length === 0) return true;

    const previousUserRaw = window.localStorage.getItem(userKey);
    const previousUser = parseCart(previousUserRaw);
    const merged = new Map(previousUser.map((line) => [line.productId, line.quantity]));
    for (const line of guest) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);

    // Save the destination before removing the source. If source cleanup fails,
    // restore the destination so a later retry cannot count the guest cart twice.
    window.localStorage.setItem(userKey, JSON.stringify(
      [...merged].map(([productId, quantity]) => ({ productId, quantity })),
    ));
    try {
      window.localStorage.removeItem(guestKey);
    } catch {
      if (previousUserRaw === null) window.localStorage.removeItem(userKey);
      else window.localStorage.setItem(userKey, previousUserRaw);
      return false;
    }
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
