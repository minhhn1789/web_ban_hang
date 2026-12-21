import { useEffect, useState } from "react";
import { createOrder, getAuthState, getCustomerProfile, previewOrder, RequestError, updateCustomerPhone, updateCustomerProfile, type AuthState, type CreateOrderInput, type CustomerProfile, type OrderPreview } from "../services/api";
import { getShippingZones, type ShippingZone } from "../services/shipping-zones";
import { readCart, saveCart, subscribeToCart, type CartLine } from "../services/cart";
import { clearBuyNowIntent, pendingAttemptKey, readBuyNowIntent } from "../services/buy-now";
import { cartAfterOrder, selectCheckoutItems, type CheckoutSource } from "../services/checkout-items";
import { StoreHeader } from "../layouts/StoreHeader";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const storeTimeZone = "Asia/Ho_Chi_Minh";
const storeDateFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: storeTimeZone, year: "numeric", month: "2-digit", day: "2-digit" });
function storeDate(date: Date) {
  const parts = Object.fromEntries(storeDateFormatter.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}
function addCalendarDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
}
function dateBounds() {
  const min = storeDate(new Date());
  return { min, max: addCalendarDays(min, 30) };
}

type PendingOrderAttempt = { key: string; input: CreateOrderInput; preview: OrderPreview; source: CheckoutSource };
type PriceReconfirmation = { previous: OrderPreview; current: OrderPreview; shippingFeeBefore: number };

function readPendingAttempt(userId: number): PendingOrderAttempt | null {
  try {
    const stored = window.sessionStorage.getItem(pendingAttemptKey(userId));
    if (!stored) return null;
    const attempt = JSON.parse(stored) as PendingOrderAttempt;
    if (!attempt.key || !attempt.input || !Array.isArray(attempt.input.items) || !attempt.preview || !Array.isArray(attempt.preview.lines)) return null;
    return { ...attempt, source: attempt.source === "buy-now" ? "buy-now" : "cart" };
  } catch { return null; }
}
function savePendingAttempt(userId: number, attempt: PendingOrderAttempt) {
  window.sessionStorage.setItem(pendingAttemptKey(userId), JSON.stringify(attempt));
}
function clearPendingAttempt(userId: number) {
  window.sessionStorage.removeItem(pendingAttemptKey(userId));
}

export function Checkout() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [zones, setZones] = useState<ShippingZone[]>([]);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [checkoutSource, setCheckoutSource] = useState<CheckoutSource>("cart");
  const [zoneId, setZoneId] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [recipientIsBuyer, setRecipientIsBuyer] = useState(true);
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [address, setAddress] = useState("");
  const [cardMessage, setCardMessage] = useState("");
  const [shopNote, setShopNote] = useState("");
  const [saveDefaultAddress, setSaveDefaultAddress] = useState(false);
  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [loading, setLoading] = useState(true);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [ordering, setOrdering] = useState(false);
  const [pendingAttempt, setPendingAttempt] = useState<PendingOrderAttempt | null>(null);
  const [priceReconfirmation, setPriceReconfirmation] = useState<PriceReconfirmation | null>(null);

  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    void (async () => {
      try {
        const currentAuth = await getAuthState();
        if (!currentAuth.user || currentAuth.user.role !== "CUSTOMER") {
          window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
          return;
        }
        const [customerProfile, shippingZones] = await Promise.all([getCustomerProfile(), getShippingZones(controller.signal)]);
        if (!active) return;
        const intent = readBuyNowIntent();
        const items = readCart(currentAuth.user.id);
        const pending = readPendingAttempt(currentAuth.user.id);
        const selection = selectCheckoutItems(items, intent, pending);
        setCheckoutSource(selection.source);
        setCart(selection.items);
        setAuth(currentAuth); setProfile(customerProfile); setZones(shippingZones);
        setBuyerPhone(customerProfile.phone ?? "");
        setRecipientName(customerProfile.fullName); setRecipientPhone(customerProfile.phone ?? "");
        setAddress(customerProfile.defaultAddress ?? "");
        setZoneId(String(customerProfile.defaultZoneId ?? shippingZones[0]?.id ?? ""));
        setDeliveryDate(dateBounds().min);
        if (pending) {
          setPendingAttempt(pending); setPreview(pending.preview);
          setRecipientIsBuyer(pending.input.recipientName === customerProfile.fullName && pending.input.recipientPhone === (customerProfile.phone ?? "") && pending.input.address === (customerProfile.defaultAddress ?? ""));
          setZoneId(String(pending.input.zoneId)); setDeliveryDate(pending.input.deliveryDate);
          setRecipientName(pending.input.recipientName); setRecipientPhone(pending.input.recipientPhone);
          setAddress(pending.input.address); setCardMessage(pending.input.cardMessage); setShopNote(pending.input.shopNote);
        }
      } catch (cause) {
        if (active) setError(cause instanceof RequestError ? cause.message : "Không thể tải thông tin thanh toán. Vui lòng thử lại.");
      } finally { if (active) setLoading(false); }
    })();
    return () => { active = false; controller.abort(); };
  }, []);

  useEffect(() => {
    if (!auth?.user || auth.user.role !== "CUSTOMER") return;
    const refresh = () => {
      if (checkoutSource === "buy-now") return;
      setCart(readCart(auth.user!.id)); setPreview(null);
    };
    return subscribeToCart(refresh);
  }, [auth, checkoutSource]);

  useEffect(() => {
    if (!recipientIsBuyer || !profile) return;
    setRecipientName(profile.fullName); setRecipientPhone(buyerPhone); setAddress(profile.defaultAddress ?? "");
  }, [buyerPhone, profile, recipientIsBuyer]);

  async function refreshPreview(nextZoneId = zoneId) {
    if (!auth?.user || auth.user.role !== "CUSTOMER" || pendingAttempt || !nextZoneId || cart.length === 0) return;
    setPreviewing(true); setError(""); setSuccess("");
    try {
      const updatedProfile = profile;
      if (buyerPhone && buyerPhone !== updatedProfile?.phone) {
        const saved = await updateCustomerPhone(buyerPhone, auth.csrfToken);
        setProfile(saved);
      }
      if (saveDefaultAddress && recipientIsBuyer) {
        if (!profile) throw new Error("Không thể tải hồ sơ khách hàng.");
        const saved = await updateCustomerProfile({ fullName: profile.fullName, phone: buyerPhone, defaultAddress: address, defaultZoneId: Number(nextZoneId) }, auth.csrfToken);
        setProfile(saved);
        setSaveDefaultAddress(false);
      }
      const result = await previewOrder({ items: cart, zoneId: Number(nextZoneId) }, auth.csrfToken);
      setPreview(result); setSuccess("Đã cập nhật tạm tính theo giá và phí giao hiện tại.");
    } catch (cause) {
      setPreview(null);
      setError(cause instanceof RequestError ? cause.message : "Không thể xem trước đơn. Vui lòng thử lại.");
    } finally { setPreviewing(false); }
  }

  function selectZone(value: string) {
    if (pendingAttempt) return;
    setZoneId(value); setPreview(null);
    if (value) void refreshPreview(value);
  }

  async function placeOrder() {
    if (!auth?.user || !preview || (!pendingAttempt && (invalidDate || !zoneId)) || priceReconfirmation) return;
    setOrdering(true); setError(""); setSuccess("");
    try {
      const attempt = pendingAttempt ?? (() => {
        const input: CreateOrderInput = {
          items: preview.lines.map((line) => ({ productId: line.productId, quantity: line.quantity, expectedUnitPrice: line.unitPrice })),
          zoneId: Number(zoneId), expectedShippingFee: preview.shippingFee, expectedTotal: preview.total,
          recipientName, recipientPhone, address, deliveryDate, cardMessage, shopNote, paymentMethod: "COD",
        };
        const next = { key: crypto.randomUUID(), input, preview, source: checkoutSource };
        savePendingAttempt(auth.user!.id, next);
        setPendingAttempt(next);
        return next;
      })();
      const order = await createOrder(attempt.input, attempt.key, auth.csrfToken);
      if (attempt.source === "cart") {
        saveCart(auth.user.id, cartAfterOrder(attempt.source, readCart(auth.user.id), attempt.input.items));
      }
      clearBuyNowIntent();
      clearPendingAttempt(auth.user.id);
      setPendingAttempt(null);
      window.location.assign(`/orders/${order.id}/success`);
    } catch (cause) {
      if (cause instanceof RequestError && cause.apiError.code === "PRICE_CHANGED") {
        const current = cause.apiError.current;
        const attempted = pendingAttempt?.preview ?? preview;
        clearPendingAttempt(auth.user.id); setPendingAttempt(null);
        if (current) {
          setPriceReconfirmation({ previous: attempted, current, shippingFeeBefore: pendingAttempt?.input.expectedShippingFee ?? attempted.shippingFee });
          setSuccess(""); setError("");
        } else setError("Giá hoặc phí giao đã đổi. Vui lòng cập nhật tạm tính rồi xác nhận lại.");
      } else if (cause instanceof RequestError && ["OUT_OF_STOCK", "PRODUCT_UNAVAILABLE", "VALIDATION_ERROR", "IDEMPOTENCY_CONFLICT"].includes(cause.apiError.code)) {
        clearPendingAttempt(auth.user.id); setPendingAttempt(null);
        if (["OUT_OF_STOCK", "PRODUCT_UNAVAILABLE", "IDEMPOTENCY_CONFLICT"].includes(cause.apiError.code)) setPreview(null);
        if (cause.apiError.code === "IDEMPOTENCY_CONFLICT") {
          setError("Mã lần gửi này đã được dùng cho nội dung khác. Vui lòng liên hệ cửa hàng để kiểm tra kết quả trước khi bắt đầu yêu cầu mới.");
          return;
        }
        setError(cause.apiError.message);
      } else {
        setError(cause instanceof RequestError ? `${cause.message} Mã đơn và nội dung lần gửi được giữ để thử lại an toàn.` : "Chưa rõ kết quả gửi đơn. Giỏ hàng và nội dung lần gửi được giữ lại để thử lại.");
      }
    } finally { setOrdering(false); }
  }

  function acceptChangedPrices() {
    if (!priceReconfirmation) return;
    setPreview(priceReconfirmation.current);
    setPriceReconfirmation(null);
    setSuccess("Bạn đã xác nhận giá và phí giao mới. Hãy đặt đơn để gửi yêu cầu với mã mới.");
  }

  const bounds = dateBounds();
  const invalidDate = !!deliveryDate && (deliveryDate < bounds.min || deliveryDate > bounds.max);
  const initializationFailed = !loading && !auth && Boolean(error);
  const emptyCart = !loading && !initializationFailed && cart.length === 0 && !pendingAttempt;

  return <main className="checkout-page min-h-svh text-[#302b26]"><StoreHeader />
    <section className="mx-auto max-w-6xl px-5 pb-16 pt-10 md:pt-14" aria-labelledby="checkout-title">
      <p className="text-xs uppercase tracking-[.2em] text-[#a25360]">Thanh toán khi nhận hoa</p>
      <h1 id="checkout-title" className="art-title mt-2 text-4xl text-[#344b3c] md:text-5xl">Thông tin giao hoa</h1>
      {loading && <p role="status" className="py-12 text-center">Đang tải hồ sơ và phí giao…</p>}
      {!loading && error && !preview && <div className="mt-6 rounded-xl bg-white p-4 text-sm text-[#a25360]"><p role="alert">{error}</p>{initializationFailed && <button className="mt-3 underline" onClick={() => window.location.reload()}>Thử tải lại</button>}</div>}
      {!loading && checkoutSource === "buy-now" && !emptyCart && <p className="mt-6 rounded-xl bg-white p-4 text-sm">Đơn này chỉ gồm mẫu bạn vừa chọn mua ngay. Giỏ hàng của bạn được giữ riêng.</p>}
      {pendingAttempt && <p role="status" className="mt-6 rounded-xl bg-white p-4 text-sm">Kết quả lần gửi trước chưa rõ. Thông tin đơn đang được giữ nguyên; hãy thử gửi lại để lấy kết quả, không sửa nội dung lúc này.</p>}
      {emptyCart && <div className="mt-8 bg-white p-8 text-center"><p>Giỏ hàng đang trống.</p><a className="mt-4 inline-block underline" href="/products">Xem mẫu hoa</a></div>}
      {!loading && !initializationFailed && !emptyCart && <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_360px]">
        <form className="space-y-6" onSubmit={(event) => { event.preventDefault(); void refreshPreview(); }}>
          <section className="checkout-card space-y-4 rounded-2xl p-5 sm:p-7" aria-labelledby="buyer-title">
            <h2 id="buyer-title" className="section-title text-2xl">Người đặt hàng</h2>
            <p className="text-sm">{profile?.fullName} · {profile?.email}</p>
            <label className="block text-sm" htmlFor="buyer-phone">Số điện thoại người đặt <span aria-hidden="true">*</span></label>
            <input id="buyer-phone" value={buyerPhone} onChange={(e) => setBuyerPhone(e.target.value)} inputMode="numeric" autoComplete="tel" pattern="0[0-9]{9}" title="Nhập số điện thoại gồm 10 chữ số và bắt đầu bằng 0." maxLength={10} required disabled={Boolean(pendingAttempt)} className="w-full rounded-xl border border-[#d8ddd8] px-4 py-3 disabled:bg-[#f3f0ea]" placeholder="0901234567" />
            <p className="text-xs text-[#69786f]">Số điện thoại được lưu vào hồ sơ để tiện cho lần đặt sau.</p>
          </section>
          <section className="checkout-card space-y-4 rounded-2xl p-5 sm:p-7" aria-labelledby="recipient-title">
            <h2 id="recipient-title" className="section-title text-2xl">Người nhận</h2>
            <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={recipientIsBuyer} disabled={Boolean(pendingAttempt)} onChange={(e) => setRecipientIsBuyer(e.target.checked)} /> Người nhận là tôi</label>
            <label className="block text-sm" htmlFor="recipient-name">Họ tên người nhận *</label><input id="recipient-name" value={recipientName} onChange={(e) => setRecipientName(e.target.value)} required maxLength={100} disabled={Boolean(pendingAttempt)} className="w-full rounded-xl border border-[#d8ddd8] px-4 py-3 disabled:bg-[#f3f0ea]" />
            <label className="block text-sm" htmlFor="recipient-phone">Số điện thoại người nhận *</label><input id="recipient-phone" value={recipientPhone} onChange={(e) => setRecipientPhone(e.target.value)} inputMode="numeric" pattern="0[0-9]{9}" title="Nhập số điện thoại gồm 10 chữ số và bắt đầu bằng 0." maxLength={10} required disabled={Boolean(pendingAttempt)} className="w-full rounded-xl border border-[#d8ddd8] px-4 py-3 disabled:bg-[#f3f0ea]" />
            <label className="block text-sm" htmlFor="zone">Vùng giao *</label><select id="zone" value={zoneId} onChange={(e) => selectZone(e.target.value)} required disabled={Boolean(pendingAttempt)} className="w-full rounded-xl border border-[#d8ddd8] bg-white px-4 py-3 disabled:bg-[#f3f0ea]"><option value="">Chọn vùng giao</option>{zones.map((zone) => <option key={zone.id} value={zone.id}>{zone.code} · phí {money.format(zone.fee)}</option>)}</select>
            <label className="block text-sm" htmlFor="address">Địa chỉ nhận hoa *</label><textarea id="address" value={address} onChange={(e) => setAddress(e.target.value)} required minLength={5} maxLength={255} disabled={Boolean(pendingAttempt)} className="w-full rounded-xl border border-[#d8ddd8] px-4 py-3 disabled:bg-[#f3f0ea]" rows={3} />
            {recipientIsBuyer && <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" checked={saveDefaultAddress} disabled={Boolean(pendingAttempt)} onChange={(e) => setSaveDefaultAddress(e.target.checked)} /> Lưu địa chỉ này làm địa chỉ mặc định</label>}
            <label className="block text-sm" htmlFor="delivery-date">Ngày giao *</label><input id="delivery-date" type="date" min={bounds.min} max={bounds.max} value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} required disabled={Boolean(pendingAttempt)} className="w-full rounded-xl border border-[#d8ddd8] px-4 py-3 disabled:bg-[#f3f0ea]" />
            {invalidDate && <p role="alert" className="text-sm text-[#a25360]">Ngày giao phải từ hôm nay đến 30 ngày tới.</p>}
            <label className="block text-sm" htmlFor="card-message">Lời nhắn trên thiệp (không bắt buộc)</label><textarea id="card-message" value={cardMessage} onChange={(e) => setCardMessage(e.target.value)} maxLength={500} disabled={Boolean(pendingAttempt)} className="w-full rounded-xl border border-[#d8ddd8] px-4 py-3 disabled:bg-[#f3f0ea]" rows={3} />
            <label className="block text-sm" htmlFor="shop-note">Ghi chú cho cửa hàng (không bắt buộc)</label><textarea id="shop-note" value={shopNote} onChange={(e) => setShopNote(e.target.value)} maxLength={500} disabled={Boolean(pendingAttempt)} className="w-full rounded-xl border border-[#d8ddd8] px-4 py-3 disabled:bg-[#f3f0ea]" rows={3} />
          </section>
          <button type="submit" disabled={previewing || Boolean(pendingAttempt) || !zoneId || invalidDate} className="min-h-12 rounded-full bg-[#253d31] px-6 text-sm font-medium text-white disabled:opacity-50">{previewing ? "Đang tính…" : "Cập nhật tạm tính"}</button>
        </form>
        <aside className="checkout-summary h-fit rounded-2xl p-5 sm:p-7" aria-labelledby="summary-title">
          <h2 id="summary-title" className="section-title text-2xl">Tóm tắt đơn hàng</h2>
          {priceReconfirmation && <section className="mt-5 rounded-xl border border-[#d8ddd8] bg-[#fffdfa] p-4" aria-labelledby="price-change-title">
            <h3 id="price-change-title" className="font-medium">Giá hoặc phí giao đã đổi</h3>
            <p className="mt-2 text-sm">Hãy kiểm tra từng khoản và xác nhận lại, kể cả khi tổng tiền không đổi.</p>
            <ul className="mt-3 divide-y text-sm">{priceReconfirmation.current.lines.map((line) => {
              const old = priceReconfirmation.previous.lines.find((item) => item.productId === line.productId);
              return <li key={line.productId} className="flex justify-between gap-3 py-2"><span>{line.name} × {line.quantity}<small className="block text-[#69786f]">{old ? money.format(old.unitPrice) : "Không có giá cũ"} → {money.format(line.unitPrice)} / bó</small></span><strong>{old ? `${money.format(old.lineTotal)} → ` : ""}{money.format(line.lineTotal)}</strong></li>;
            })}</ul>
            <dl className="mt-3 space-y-2 border-t pt-3 text-sm"><div className="flex justify-between"><dt>Phí giao</dt><dd>{money.format(priceReconfirmation.shippingFeeBefore)} → {money.format(priceReconfirmation.current.shippingFee)}</dd></div><div className="flex justify-between font-semibold"><dt>Tổng COD</dt><dd>{money.format(priceReconfirmation.previous.total)} → {money.format(priceReconfirmation.current.total)}</dd></div></dl>
            <button type="button" onClick={acceptChangedPrices} className="mt-4 min-h-11 rounded-full bg-[#253d31] px-5 text-sm font-medium text-white">Chấp nhận giá và phí mới</button>
          </section>}
          {preview ? <>
            <ul className="mt-5 divide-y divide-[#253d31]/10">{preview.lines.map((line) => <li key={line.productId} className="flex justify-between gap-4 py-3 text-sm"><span>{line.name} × {line.quantity}<small className="block text-[#69786f]">{money.format(line.unitPrice)} / bó</small></span><strong>{money.format(line.lineTotal)}</strong></li>)}</ul>
            <dl className="mt-4 space-y-3 border-t border-[#253d31]/10 pt-4 text-sm"><div className="flex justify-between"><dt>Tiền hoa</dt><dd>{money.format(preview.subtotal)}</dd></div><div className="flex justify-between"><dt>Phí giao</dt><dd>{money.format(preview.shippingFee)}</dd></div><div className="flex justify-between border-t pt-3 text-base font-semibold"><dt>Tổng COD người nhận trả</dt><dd>{money.format(preview.total)}</dd></div></dl>
            {!priceReconfirmation && <button type="button" onClick={() => void placeOrder()} disabled={ordering || previewing || (!pendingAttempt && invalidDate)} className="mt-6 min-h-12 w-full rounded-full bg-[#a25360] px-6 text-sm font-medium text-white disabled:opacity-50">{ordering ? "Đang xác nhận đơn…" : pendingAttempt ? "Gửi lại lần đặt đơn trước" : "Đặt hàng · Thanh toán COD"}</button>}
          </> : <p className="mt-5 text-sm text-[#69786f]">Chọn vùng giao và cập nhật tạm tính để xem giá hiện tại.</p>}
          {previewing && <p role="status" className="mt-4 text-sm">Đang lấy giá và tồn mới nhất…</p>}
          {error && <p role="alert" className="mt-4 text-sm text-[#a25360]">{error}</p>}
          {success && <p role="status" className="mt-4 text-sm text-[#31764e]">{success}</p>}
          <p className="mt-5 border-t pt-4 text-sm">Thanh toán COD: người nhận thanh toán khi nhận hoa.</p>
        </aside>
      </div>}
    </section>
  </main>;
}
