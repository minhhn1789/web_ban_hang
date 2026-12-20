import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { clearBuyNowIntent, readBuyNowIntent, saveBuyNowIntent } from "../src/services/buy-now.ts";
import { cartAfterOrder, selectCheckoutItems } from "../src/services/checkout-items.ts";

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: (key) => values.delete(key),
  };
}

let sessionStorage;
let localStorage;

beforeEach(() => {
  sessionStorage = memoryStorage();
  localStorage = memoryStorage();
  Object.defineProperty(globalThis, "window", { configurable: true, value: { sessionStorage, localStorage } });
});

afterEach(() => {
  delete globalThis.window;
});

test("buy-now intent keeps its selected quantity in tab storage without changing the cart", () => {
  localStorage.setItem("nha-hoa:cart:user:7", JSON.stringify([{ productId: 41, quantity: 3 }]));

  saveBuyNowIntent({ productId: 41, quantity: 1 });

  assert.deepEqual(readBuyNowIntent(), { productId: 41, quantity: 1 });
  assert.equal(localStorage.getItem("nha-hoa:cart:user:7"), JSON.stringify([{ productId: 41, quantity: 3 }]));
});

test("invalid buy-now storage does not become a checkout line", () => {
  sessionStorage.setItem("nha-hoa:buy-now", "{invalid");

  assert.equal(readBuyNowIntent(), null);
});

test("clearing buy-now intent leaves unrelated tab data intact", () => {
  sessionStorage.setItem("unrelated", "keep");
  saveBuyNowIntent({ productId: 41, quantity: 2 });

  clearBuyNowIntent();

  assert.equal(readBuyNowIntent(), null);
  assert.equal(sessionStorage.getItem("unrelated"), "keep");
});

test("checkout selects only the buy-now item even when the cart has that product and other items", () => {
  const cart = [{ productId: 41, quantity: 3 }, { productId: 52, quantity: 2 }];

  assert.deepEqual(selectCheckoutItems(cart, { productId: 41, quantity: 1 }, null), {
    source: "buy-now",
    items: [{ productId: 41, quantity: 1 }],
  });
});

test("a pending buy-now attempt keeps its source after reload and leaves the cart untouched on success", () => {
  const cart = [{ productId: 41, quantity: 3 }, { productId: 52, quantity: 2 }];
  const pending = { source: "buy-now", input: { items: [{ productId: 41, quantity: 1 }] } };
  const selection = selectCheckoutItems(cart, null, pending);

  assert.equal(selection.source, "buy-now");
  assert.deepEqual(selection.items, pending.input.items);
  assert.deepEqual(cartAfterOrder(selection.source, cart, selection.items), cart);
});

test("a normal cart order still removes only its purchased quantities", () => {
  const cart = [{ productId: 41, quantity: 3 }, { productId: 52, quantity: 2 }];

  assert.deepEqual(cartAfterOrder("cart", cart, [{ productId: 41, quantity: 1 }]), [
    { productId: 41, quantity: 2 }, { productId: 52, quantity: 2 },
  ]);
});

test("Buy Now is refused while a cart order attempt is unresolved and leaves the cart untouched", () => {
  const cart = [{ productId: 41, quantity: 3 }, { productId: 52, quantity: 2 }];
  localStorage.setItem("nha-hoa:cart:user:7", JSON.stringify(cart));
  sessionStorage.setItem("nha-hoa:order-attempt:7", JSON.stringify({
    key: "attempt-1",
    input: { items: [{ productId: 41, quantity: 1 }] },
    preview: { lines: [{ productId: 41, quantity: 1 }] },
    source: "cart",
  }));

  const started = saveBuyNowIntent({ productId: 52, quantity: 1 }, 7);

  assert.equal(started, false);
  assert.equal(readBuyNowIntent(), null);
  assert.equal(localStorage.getItem("nha-hoa:cart:user:7"), JSON.stringify(cart));
});
