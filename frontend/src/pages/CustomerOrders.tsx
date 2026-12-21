import { useEffect, useState } from "react";
import { cancelCustomerOrder, getAuthState, getCustomerOrders, getOrder, RequestError } from "../services/api";
import type { CreatedOrder, CustomerOrderPage, CustomerOrderSummary } from "../services/api";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const statuses: Record<string, string> = { PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", COMPLETED: "Hoàn thành", CANCELLED: "Đã hủy", DELIVERY_FAILED: "Giao thất bại", CLOSED_FAILED: "Đã đóng sau giao thất bại" };
const date = (value: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));

function StatusBadge({ status }: { status: string }) {
  const label = statuses[status] ?? status;
  const tone = status === "COMPLETED" ? "bg-[#e5efe5] text-[#315e42]" : status === "CANCELLED" || status.includes("FAILED") ? "bg-[#f5e7e4] text-[#914c50]" : "bg-[#f2eddf] text-[#806632]";
  return <span className={`inline-flex min-h-7 items-center rounded-full px-3 text-xs font-medium ${tone}`}>{label}</span>;
}

export function CustomerOrders({ orderId }: { orderId?: number }) {
  const [page, setPage] = useState<CustomerOrderPage | null>(null);
  const [order, setOrder] = useState<CreatedOrder | null>(null);
  const [error, setError] = useState("");
  const [csrfToken, setCsrfToken] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [loading, setLoading] = useState(true);

  async function load(listPage = 1) {
    setLoading(true); setError("");
    try {
      const auth = await getAuthState();
      if (!auth.user || auth.user.role !== "CUSTOMER") { window.location.replace(`/login?next=${encodeURIComponent(window.location.pathname)}`); return; }
      setCsrfToken(auth.csrfToken);
      if (orderId) setOrder(await getOrder(orderId)); else setPage(await getCustomerOrders(listPage));
    } catch (cause) { setError(cause instanceof RequestError && cause.status === 404 ? "Không tìm thấy đơn hàng." : "Không thể tải đơn hàng lúc này."); }
    finally { setLoading(false); }
  }

  async function cancelOrder() {
    if (!order || order.status !== "PENDING" || !window.confirm("Bạn có chắc muốn hủy đơn hàng này? Tồn kho sẽ được hoàn lại.")) return;
    setCancelling(true); setCancelError("");
    try { setOrder(await cancelCustomerOrder(order.id, cancelReason.trim() || undefined, csrfToken)); setCancelReason(""); }
    catch (cause) { setCancelError(cause instanceof RequestError ? cause.message : "Không thể hủy đơn hàng lúc này."); }
    finally { setCancelling(false); }
  }

  useEffect(() => { void load(); }, [orderId]);
  const heading = orderId ? "Chi tiết đơn hàng" : "Lịch sử mua hàng";
  return <main className="min-h-svh bg-[#faf7f0] text-[#302b26]">
    <div className="mx-auto max-w-7xl px-5 pb-16 pt-7 sm:pt-10">
      <a className="text-sm text-[#59675e] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8b5e5b]" href="/account">← Tài khoản</a>
      <header className="botanical-hero relative mt-5 overflow-hidden rounded-[2rem] px-6 py-9 sm:px-10 sm:py-12">
        <p className="text-xs font-medium uppercase tracking-[.22em] text-[#8b5e5b]">Nhà Hoa · Hành trình mỗi đơn</p>
        <h1 className="art-title mt-2 text-5xl leading-tight text-[#344b3c] sm:text-6xl">{heading}</h1>
        <p className="mt-2 max-w-xl text-sm leading-6 text-[#514c45] sm:text-base">{orderId ? "Thông tin được giữ nguyên theo đơn hàng bạn đã đặt." : "Những bó hoa và lời nhắn đã được gửi đi, gói lại trong từng dấu mốc."}</p>
      </header>
      <section className="mx-auto mt-6 max-w-5xl rounded-3xl border border-[#e8e1d7] bg-white p-5 shadow-[0_18px_50px_rgba(48,43,38,.045)] sm:p-8" aria-label={heading}>
        {loading && <p role="status" className="text-sm text-[#59675e]">Đang tải đơn hàng…</p>}
        {error && <div role="alert" className="space-y-3 text-sm text-[#a25360]"><p>{error}</p><button className="min-h-10 underline underline-offset-4" onClick={() => void load()}>Thử tải lại</button></div>}
        {!loading && !error && !orderId && page && (page.items.length ? <>
          <ul className="divide-y divide-[#eee9e1]">
            {page.items.map((item: CustomerOrderSummary) => <li key={item.id} className="grid gap-3 py-5 sm:grid-cols-[1fr_auto] sm:items-center">
              <div>
                <a className="font-medium text-[#344b3c] underline decoration-[#344b3c]/35 underline-offset-4 hover:decoration-[#344b3c] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#8b5e5b]" href={`/account/orders/${item.id}`}>{item.code}</a>
                <p className="mt-2 text-sm text-[#69766f]">Đặt {date(item.createdAt)} <span aria-hidden="true">·</span> Giao {date(item.deliveryDate)}</p>
                <div className="mt-2"><StatusBadge status={item.status} /></div>
              </div>
              <div className="flex items-center justify-between gap-4 sm:block sm:text-right"><span className="text-xs uppercase tracking-wider text-[#69766f] sm:block">Tổng đơn</span><strong className="mt-1 block text-lg text-[#344b3c]">{money.format(item.total)}</strong></div>
            </li>)}
          </ul>
          <nav aria-label="Phân trang đơn hàng" className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#eee9e1] pt-5">
            <button className="min-h-11 rounded-full border border-[#344b3c]/25 px-4 text-sm disabled:cursor-not-allowed disabled:opacity-45" disabled={page.page <= 1 || loading} onClick={() => void load(page.page - 1)}>Trang trước</button>
            <span className="text-sm text-[#69766f]">Trang {page.page} / {Math.max(1, page.totalPages)}</span>
            <button className="min-h-11 rounded-full border border-[#344b3c]/25 px-4 text-sm disabled:cursor-not-allowed disabled:opacity-45" disabled={page.page >= page.totalPages || loading} onClick={() => void load(page.page + 1)}>Trang sau</button>
          </nav>
        </> : <div className="py-8 text-center sm:py-12"><p className="art-title text-3xl text-[#344b3c]">Mỗi hành trình bắt đầu bằng một đóa hoa</p><p className="mt-2 text-sm text-[#69766f]">Tài khoản của bạn chưa có đơn hàng nào.</p><a href="/products" className="mt-5 inline-flex min-h-11 items-center rounded-full bg-[#344b3c] px-5 text-sm font-medium text-white">Khám phá mẫu hoa</a></div>)}
        {!loading && !error && order && <>
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#eee9e1] pb-5"><div><p className="text-xs uppercase tracking-[.16em] text-[#8b5e5b]">Mã đơn</p><p className="mt-1 text-xl font-medium text-[#344b3c]">{order.code}</p></div><StatusBadge status={order.status} /></div>
          <section className="mt-5 grid gap-4 rounded-2xl bg-[#f7f4ed] p-5 text-sm sm:grid-cols-2" aria-label="Thông tin giao hoa">
            <p><span className="text-[#69766f]">Ngày giao</span><strong className="mt-1 block">{date(order.deliveryDate)}</strong></p>
            <p><span className="text-[#69766f]">Thanh toán</span><strong className="mt-1 block">Người nhận trả COD</strong></p>
            <p><span className="text-[#69766f]">Người nhận</span><strong className="mt-1 block">{order.recipientName}</strong></p>
            <p><span className="text-[#69766f]">Điện thoại</span><strong className="mt-1 block">{order.recipientPhone}</strong></p>
            <p className="sm:col-span-2"><span className="text-[#69766f]">Địa chỉ giao</span><strong className="mt-1 block">{order.address} ({order.zoneCode})</strong></p>
          </section>
          {order.status === "PENDING" && <section className="mt-5 rounded-2xl border border-[#ead7d4] bg-[#fffaf8] p-4 sm:p-5" aria-labelledby="cancel-title">
            <h2 id="cancel-title" className="section-title text-2xl">Cần đổi ý về đơn hàng?</h2>
            <label className="mt-4 block text-sm font-medium" htmlFor="cancelReason">Lý do hủy <span className="font-normal text-[#69766f]">(không bắt buộc)</span></label>
            <textarea id="cancelReason" className="mt-2 min-h-24 w-full rounded-xl border border-[#e2d8d1] bg-white p-3 text-sm outline-none focus:border-[#8b5e5b] focus:ring-2 focus:ring-[#8b5e5b]/15" rows={2} maxLength={500} value={cancelReason} onChange={event => setCancelReason(event.target.value)} />
            {cancelError && <p role="alert" className="mt-3 text-sm text-[#a25360]">{cancelError}</p>}
            <button disabled={cancelling} onClick={() => void cancelOrder()} className="mt-4 min-h-11 rounded-full border border-[#a25360] px-5 text-sm font-medium text-[#914c50] disabled:opacity-60">{cancelling ? "Đang hủy…" : "Hủy đơn"}</button>
          </section>}
          <section className="mt-7" aria-labelledby="timeline-title"><h2 id="timeline-title" className="section-title text-2xl">Tiến trình đơn</h2><ol className="mt-4 space-y-4">{order.history.map((event, index) => <li key={`${event.createdAt}-${index}`} className="flex gap-3"><span aria-hidden="true" className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#a25360] ring-4 ring-[#a25360]/10" /><div><strong className="text-sm">{statuses[event.status] ?? event.status}</strong><span className="ml-2 text-xs text-[#69766f]">{date(event.createdAt)}</span></div></li>)}</ol></section>
          <section className="mt-7" aria-labelledby="items-title"><h2 id="items-title" className="section-title text-2xl">Hoa đã chọn</h2><ul className="mt-3 divide-y divide-[#eee9e1]">{order.lines.map(line => <li key={line.productId} className="flex flex-wrap justify-between gap-3 py-4"><div><strong className="font-medium">{line.name}</strong><p className="mt-1 text-sm text-[#69766f]">{money.format(line.unitPrice)} / bó <span aria-hidden="true">·</span> Số lượng {line.quantity}</p></div><strong>{money.format(line.lineTotal)}</strong></li>)}</ul>
            <dl className="ml-auto mt-4 max-w-sm space-y-2 border-t border-[#eee9e1] pt-4 text-sm"><div className="flex justify-between gap-4"><dt className="text-[#69766f]">Tiền hoa</dt><dd>{money.format(order.subtotal)}</dd></div><div className="flex justify-between gap-4"><dt className="text-[#69766f]">Phí giao hàng</dt><dd>{money.format(order.shippingFee)}</dd></div><div className="flex justify-between gap-4 border-t border-[#eee9e1] pt-3 text-base"><dt className="font-medium">Tổng COD</dt><dd className="font-semibold text-[#344b3c]">{money.format(order.total)}</dd></div></dl>
          </section>
        </>}
      </section>
    </div>
  </main>;
}
