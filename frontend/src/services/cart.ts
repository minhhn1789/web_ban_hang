export type CartLine = { productId: number; quantity: number };

const CHANGE_EVENT = "nha-hoa:cart-change";
const GUEST_KEY = "nha-hoa:cart:guest";
const USER_KEY_PREFIX = "nha-hoa:cart:user:";
const LEGACY_CARTS_KEY = "nha-hoa:carts";
const PENDING_MERGE_PREFIX = "nha-hoa:cart:merge-pending:";

type LegacyCarts = { guest: unknown; users: Record<string, unknown> };
type PendingMerge = { userId: string; guestRaw: string; userRaw: string };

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

function pendingMergeKey(userId: string) {
  return `${PENDING_MERGE_PREFIX}${userId}`;
}

function resumePendingMerge(key: string) {
  const raw = window.localStorage.getItem(key);
  if (raw === null) return;

  const transaction = JSON.parse(raw) as PendingMerge;
  if (!/^\d+$/.test(transaction.userId) || typeof transaction.guestRaw !== "string"
    || typeof transaction.userRaw !== "string") {
    throw new Error("Invalid cart merge journal");
  }

  const userKey = cartKey(Number(transaction.userId));
  window.localStorage.setItem(userKey, transaction.userRaw);
  const currentGuest = window.localStorage.getItem(GUEST_KEY);
  if (currentGuest === transaction.guestRaw) {
    window.localStorage.removeItem(GUEST_KEY);
  } else if (currentGuest !== null) {
    throw new Error("Guest cart changed during merge");
  }
  window.localStorage.removeItem(key);
}

function resumePendingMerges() {
  const keys: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key?.startsWith(PENDING_MERGE_PREFIX)) keys.push(key);
  }
  for (const key of keys) resumePendingMerge(key);
}

function prepareStorage() {
  migrateLegacyCarts();
  resumePendingMerges();
}

function read(userId: number | null) {
  prepareStorage();
  return parseCart(window.localStorage.getItem(cartKey(userId)));
}

function changed() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function readGuestCart() { return read(null); }
export function readUserCart(userId: number) { return read(userId); }
export function readCart(userId: number | null) { return read(userId); }

export function saveCart(userId: number | null, cart: CartLine[]) {
  prepareStorage();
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
    prepareStorage();
    const guestKey = cartKey(null);
    const userKey = cartKey(userId);
    const guestRaw = window.localStorage.getItem(guestKey);
    const guest = parseCart(guestRaw);
    if (guest.length === 0) return true;

    const previousUser = parseCart(window.localStorage.getItem(userKey));
    const merged = new Map(previousUser.map((line) => [line.productId, line.quantity]));
    for (const line of guest) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    const pendingKey = pendingMergeKey(String(userId));
    const transaction: PendingMerge = {
      userId: String(userId),
      guestRaw,
      userRaw: JSON.stringify([...merged].map(([productId, quantity]) => ({ productId, quantity }))),
    };
    window.localStorage.setItem(pendingKey, JSON.stringify(transaction));
    resumePendingMerge(pendingKey);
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
