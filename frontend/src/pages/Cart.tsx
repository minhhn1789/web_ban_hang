import { useCallback, useEffect, useState } from "react";
import { getAuthState, getStoreProduct, RequestError, type AuthState, type StoreProductDetail } from "../services/api";
import { readCart, saveCart, subscribeToCart, type CartLine } from "../services/cart";
import { StoreHeader } from "../layouts/StoreHeader";

type CartEntry = CartLine & { product: StoreProductDetail | null; unavailable: boolean };
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

export function Cart() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [entries, setEntries] = useState<CartEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const state = await getAuthState();
      if (signal?.aborted) return;
      setAuth(state);
      const userId = state.user?.role === "CUSTOMER" ? state.user.id : null;
      const cart = readCart(userId);
      const loaded = await Promise.all(cart.map(async (line): Promise<CartEntry> => {
        try { return { ...line, product: await getStoreProduct(line.productId, signal), unavailable: false }; }
        catch (cause) {
          if (cause instanceof RequestError && cause.status === 404) return { ...line, product: null, unavailable: true };
          throw cause;
        }
      }));
      if (signal?.aborted) return;
      setEntries(loaded);
    } catch (cause) {
      if (signal?.aborted) return;
      setError(cause instanceof RequestError ? cause.message : "Không thể tải giỏ hàng. Vui lòng thử lại.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    const unsubscribe = subscribeToCart(() => { void load(); });
    const onAuthChange = () => { void load(); };
    window.addEventListener("nha-hoa:auth-change", onAuthChange);
    return () => { unsubscribe(); window.removeEventListener("nha-hoa:auth-change", onAuthChange); };
  }, [load]);

  function changeQuantity(productId: number, delta: number) {
    if (!auth) return;
    const userId = auth.user?.role === "CUSTOMER" ? auth.user.id : null;
    const cart = readCart(userId).map((line) => line.productId === productId ? { ...line, quantity: Math.max(1, line.quantity + delta) } : line);
    try {
      saveCart(userId, cart);
      setEntries((current) => current.map((entry) => entry.productId === productId ? { ...entry, quantity: Math.max(1, entry.quantity + delta) } : entry));
    } catch { setError("Không thể lưu thay đổi giỏ hàng trong trình duyệt này."); }
  }

  function remove(productId: number) {
    if (!auth) return;
    const userId = auth.user?.role === "CUSTOMER" ? auth.user.id : null;
    try {
      saveCart(userId, readCart(userId).filter((line) => line.productId !== productId));
      setEntries((current) => current.filter((entry) => entry.productId !== productId));
    } catch { setError("Không thể lưu thay đổi giỏ hàng trong trình duyệt này."); }
  }

  const subtotal = entries.reduce((sum, entry) => sum + (entry.product?.price ?? 0) * entry.quantity, 0);
  const hasUnavailable = entries.some((entry) => entry.unavailable);
  const hasSoldOut = entries.some((entry) => entry.product && !entry.product.inStock);

  return <main className="cart-page min-h-svh bg-[#faf7f0] text-[#302b26]">
    <StoreHeader />
    <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 md:pt-14" aria-labelledby="cart-title">
      <p className="text-xs uppercase tracking-[.2em] text-[#8b5e5b]">Những bó hoa bạn đã chọn</p>
      <h1 id="cart-title" className="art-title mt-2 text-5xl leading-tight text-[#344b3c] sm:text-6xl">Giỏ hàng</h1>
      {!loading && <p className="mt-3 max-w-xl text-base leading-7 text-[#514c45]">Mỗi bó hoa đã chọn là một lời thương đang chờ được gửi đi.</p>}
      {loading && <p role="status" className="py-12 text-center text-base text-[#716b64]">Đang cập nhật mẫu hoa và giá…</p>}
      {!loading && error && <div className="mt-8 rounded-3xl border border-[#8b5e5b]/20 bg-white/90 p-6 text-center shadow-sm"><p role="alert" className="text-base text-[#8b5e5b]">{error}</p><button type="button" onClick={() => void load()} className="mt-4 min-h-11 rounded-full border border-[#344b3c]/25 px-5 text-base underline underline-offset-4">Thử tải lại</button></div>}
      {!loading && !error && entries.length === 0 && <div className="cart-empty mt-8 rounded-3xl border border-[#344b3c]/10 px-6 py-14 text-center shadow-sm md:py-20"><h2 className="section-title text-3xl">Giỏ hoa đang chờ bạn chọn</h2><p className="mt-3 text-base leading-7 text-[#716b64]">Khám phá bộ sưu tập và thêm mẫu hoa bạn yêu thích.</p><a href="/products" className="mt-6 inline-flex min-h-12 items-center rounded-full bg-[#344b3c] px-6 text-base font-medium text-white transition hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b5e5b]">Xem mẫu hoa</a></div>}
      {!loading && !error && entries.length > 0 && <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="space-y-4">
          {entries.map((entry) => <article key={entry.productId} className="grid grid-cols-[76px_1fr] gap-4 rounded-2xl border border-[#344b3c]/10 bg-white/90 p-4 shadow-sm sm:grid-cols-[120px_1fr_auto] sm:gap-6 sm:p-5">
            {entry.product ? <img src={entry.product.imageUrl} alt={entry.product.name} className="aspect-[4/5] w-full rounded-xl bg-[#ede4d8] object-cover" /> : <div className="grid aspect-[4/5] w-full place-items-center rounded-xl bg-[#ede4d8] p-2 text-center text-xs text-[#716b64]">Mẫu hoa<br />không còn hiển thị</div>}
            <div className="min-w-0">
              <p className="text-xs text-[#716b64]">{entry.product?.category.name ?? "Không khả dụng"}</p>
              <h2 className="product-title mt-1 text-xl">{entry.product?.name ?? `Mẫu hoa #${entry.productId}`}</h2>
              {entry.product && <p className="mt-2 text-base font-medium">{money.format(entry.product.price)}</p>}
              {entry.unavailable && <p className="mt-2 text-sm text-[#8b5e5b]" role="status">Mẫu hoa đã ẩn hoặc không còn tồn tại. Bạn có thể xóa mẫu này khỏi giỏ.</p>}
              {entry.product && !entry.product.inStock && <p className="mt-2 text-sm text-[#8b5e5b]" role="status">Mẫu hoa hiện hết hàng. Số lượng được giữ lại để bạn chỉnh sau.</p>}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <div className="inline-flex min-h-11 items-center rounded-xl border border-[#344b3c]/20 bg-[#faf7f0]" aria-label={`Số lượng ${entry.product?.name ?? `mẫu hoa ${entry.productId}`}`}>
                  <button type="button" aria-label={`Giảm số lượng ${entry.product?.name ?? `mẫu hoa ${entry.productId}`}`} disabled={entry.quantity <= 1} onClick={() => changeQuantity(entry.productId, -1)} className="min-h-11 min-w-11 disabled:opacity-40">−</button>
                  <span className="min-w-8 text-center tabular-nums" aria-live="polite">{entry.quantity}</span>
                  <button type="button" aria-label={`Tăng số lượng ${entry.product?.name ?? `mẫu hoa ${entry.productId}`}`} onClick={() => changeQuantity(entry.productId, 1)} className="min-h-11 min-w-11">+</button>
                </div>
                <button type="button" onClick={() => remove(entry.productId)} className="min-h-11 px-2 text-base text-[#716b64] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344b3c]">Xóa</button>
              </div>
            </div>
            {entry.product && <p className="col-start-2 text-base font-semibold text-[#302b26] sm:col-start-auto sm:pt-1">{money.format(entry.product.price * entry.quantity)}</p>}
          </article>)}
        </div>
        <aside className="rounded-3xl border border-[#344b3c]/10 bg-[#ede4d8] p-6 shadow-sm lg:sticky lg:top-6" aria-labelledby="subtotal-title"><h2 id="subtotal-title" className="section-title text-2xl">Tạm tính</h2><div className="mt-5 flex items-center justify-between gap-4 border-t border-[#344b3c]/15 pt-5 text-base"><span>Tiền hoa</span><strong className="text-lg">{money.format(subtotal)}</strong></div><p className="mt-3 text-sm leading-6 text-[#514c45]">Phí giao hàng sẽ được tính khi bạn xem trước đơn.</p>{(hasUnavailable || hasSoldOut) && <p className="mt-4 text-base text-[#8b5e5b]">Hãy xử lý các mẫu không khả dụng hoặc hết hàng trước khi tiếp tục.</p>}<a href="/checkout" aria-disabled={hasUnavailable || hasSoldOut} tabIndex={hasUnavailable || hasSoldOut ? -1 : undefined} className={`mt-6 flex min-h-12 w-full items-center justify-center rounded-full bg-[#344b3c] px-5 text-base font-medium text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b5e5b] ${(hasUnavailable || hasSoldOut) ? "pointer-events-none opacity-50" : ""}`}>Tiếp tục đặt hàng</a><p id="checkout-note" className="mt-3 text-center text-sm text-[#514c45]">Xem phí giao và tổng tiền COD trước khi xác nhận.</p></aside>
      </div>}
    </section>
  </main>;
}
