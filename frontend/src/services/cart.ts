export type CartLine = { productId: number; quantity: number };

const CHANGE_EVENT = "nha-hoa:cart-change";
const GUEST_KEY = "nha-hoa:cart:guest";
const USER_KEY_PREFIX = "nha-hoa:cart:user:";
const LEGACY_CARTS_KEY = "nha-hoa:carts";
const PENDING_MERGE_PREFIX = "nha-hoa:cart:merge-pending:";

type LegacyCarts = { guest: unknown; users: Record<string, unknown> };
type PendingMerge = { userId: string; guestRaw: string; previousUserRaw: string | null; userRaw: string };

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
    || !(transaction.previousUserRaw === null || typeof transaction.previousUserRaw === "string")
    || typeof transaction.userRaw !== "string") {
    throw new Error("Invalid cart merge journal");
  }

  const userKey = cartKey(Number(transaction.userId));
  const currentGuest = window.localStorage.getItem(GUEST_KEY);
  const currentUser = window.localStorage.getItem(userKey);

  if (currentGuest === transaction.guestRaw) {
    if (currentUser !== transaction.userRaw) {
      if (currentUser !== transaction.previousUserRaw) throw new Error("Account cart changed during merge");
      window.localStorage.setItem(userKey, transaction.userRaw);
    }
    window.localStorage.removeItem(GUEST_KEY);
  } else if (currentUser === transaction.userRaw) {
    // The destination was saved before the guest cart changed. Remove the
    // transferred quantities from the changed guest cart, preserving additions.
    const remaining = new Map(parseCart(currentGuest).map((line) => [line.productId, line.quantity]));
    for (const line of parseCart(transaction.guestRaw)) {
      const quantity = (remaining.get(line.productId) ?? 0) - line.quantity;
      if (quantity > 0) remaining.set(line.productId, quantity);
      else remaining.delete(line.productId);
    }
    const remainingCart = [...remaining].map(([productId, quantity]) => ({ productId, quantity }));
    if (remainingCart.length === 0) window.localStorage.removeItem(GUEST_KEY);
    else window.localStorage.setItem(GUEST_KEY, JSON.stringify(remainingCart));
  } else if (currentUser === transaction.previousUserRaw) {
    if (currentGuest === null) {
      // The source key disappeared before the destination write. Its snapshot is
      // still in the journal, so finish that saved transaction without recursion.
      window.localStorage.setItem(userKey, transaction.userRaw);
      window.localStorage.removeItem(key);
      return;
    }
    // The destination write never completed; include the guest cart's latest
    // contents in a replacement journal before retrying the transfer.
    const guest = parseCart(currentGuest);
    const user = parseCart(currentUser);
    const merged = new Map(user.map((line) => [line.productId, line.quantity]));
    for (const line of guest) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    window.localStorage.setItem(key, JSON.stringify({
      userId: transaction.userId,
      guestRaw: currentGuest ?? "[]",
      previousUserRaw: currentUser,
      userRaw: JSON.stringify([...merged].map(([productId, quantity]) => ({ productId, quantity }))),
    } satisfies PendingMerge));
    resumePendingMerge(key);
    return;
  } else {
    throw new Error("Cart merge conflict");
  }
  window.localStorage.removeItem(key);
}

function prepareStorage(userId: number | null) {
  migrateLegacyCarts();
  if (userId !== null) resumePendingMerge(pendingMergeKey(String(userId)));
}

function resumeAllPendingMerges() {
  const keys: string[] = [];
  for (let index = 0; index < window.localStorage.length; index += 1) {
    const key = window.localStorage.key(index);
    if (key?.startsWith(PENDING_MERGE_PREFIX)) keys.push(key);
  }
  for (const key of keys) resumePendingMerge(key);
}

function readPersistedCart(userId: number | null) {
  try {
    const current = window.localStorage.getItem(cartKey(userId));
    if (current !== null) return parseCart(current);

    const legacyRaw = window.localStorage.getItem(LEGACY_CARTS_KEY);
    if (!legacyRaw) return [];
    const legacy: unknown = JSON.parse(legacyRaw);
    if (!legacy || typeof legacy !== "object" || !("guest" in legacy) || !("users" in legacy)) return [];
    if (userId === null) return validCart((legacy as LegacyCarts).guest);
    const users = (legacy as LegacyCarts).users;
    return users && typeof users === "object" ? validCart(users[String(userId)]) : [];
  } catch {
    return [];
  }
}

function read(userId: number | null) {
  try {
    prepareStorage(userId);
    return parseCart(window.localStorage.getItem(cartKey(userId)));
  } catch {
    // A journal conflict must not make storefront pages unreadable. Keep showing
    // the last persisted cart; save/merge operations remain strict until recovery.
    return readPersistedCart(userId);
  }
}

function changed() {
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function readGuestCart() { return read(null); }
export function readUserCart(userId: number) { return read(userId); }
export function readCart(userId: number | null) { return read(userId); }

export function saveCart(userId: number | null, cart: CartLine[]) {
  prepareStorage(userId);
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
    resumeAllPendingMerges();
    const guestKey = cartKey(null);
    const userKey = cartKey(userId);
    const guestRaw = window.localStorage.getItem(guestKey);
    const guest = parseCart(guestRaw);
    if (guestRaw === null || guest.length === 0) return true;

    const previousUser = parseCart(window.localStorage.getItem(userKey));
    const previousUserRaw = window.localStorage.getItem(userKey);
    const merged = new Map(previousUser.map((line) => [line.productId, line.quantity]));
    for (const line of guest) merged.set(line.productId, (merged.get(line.productId) ?? 0) + line.quantity);
    const pendingKey = pendingMergeKey(String(userId));
    const transaction: PendingMerge = {
      userId: String(userId),
      guestRaw,
      previousUserRaw,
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
