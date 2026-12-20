import type { CartLine } from "./cart";

export type CheckoutSource = "cart" | "buy-now";
export type CheckoutSelection = { source: CheckoutSource; items: CartLine[] };
export type PendingCheckoutItems = { source?: unknown; input: { items: CartLine[] } };

export function selectCheckoutItems(cart: CartLine[], intent: CartLine | null, pending: PendingCheckoutItems | null): CheckoutSelection {
  if (pending) {
    return {
      source: pending.source === "buy-now" ? "buy-now" : "cart",
      items: pending.input.items.map(({ productId, quantity }) => ({ productId, quantity })),
    };
  }
  return intent
    ? { source: "buy-now", items: [{ productId: intent.productId, quantity: intent.quantity }] }
    : { source: "cart", items: cart };
}

export function cartAfterOrder(source: CheckoutSource, cart: CartLine[], purchased: CartLine[]): CartLine[] {
  if (source === "buy-now") return cart;
  const quantities = new Map(purchased.map((line) => [line.productId, line.quantity]));
  return cart.flatMap((line) => {
    const quantity = line.quantity - (quantities.get(line.productId) ?? 0);
    return quantity > 0 ? [{ ...line, quantity }] : [];
  });
}
