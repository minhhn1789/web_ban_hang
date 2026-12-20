import { useEffect, useState } from "react";
import { cancelCustomerOrder, getAuthState, getCustomerOrders, getOrder, RequestError } from "../services/api";
import type { CreatedOrder, CustomerOrderPage, CustomerOrderSummary } from "../services/api";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const statuses: Record<string, string> = { PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", COMPLETED: "Hoàn thành", CANCELLED: "Đã hủy", DELIVERY_FAILED: "Giao thất bại", CLOSED_FAILED: "Đã đóng sau giao thất bại" };
const date = (value: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));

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
  return <main className="min-h-svh bg-[#f8f5ef] px-5 py-10 text-[#253d31]"><section className="mx-auto max-w-4xl rounded-3xl bg-white p-6 shadow-sm sm:p-10">
    <a className="text-sm underline" href="/account">← Tài khoản</a><h1 className="my-6 text-3xl">{heading}</h1>
    {loading && <p role="status">Đang tải đơn hàng…</p>}
    {error && <div role="alert" className="space-y-3 text-[#a25360]"><p>{error}</p><button className="underline" onClick={() => void load()}>Thử tải lại</button></div>}
    {!loading && !error && !orderId && page && (page.items.length ? <><ul className="divide-y divide-[#e7e8e2]">{page.items.map((item: CustomerOrderSummary) => <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-5"><div><a className="font-semibold underline" href={`/account/orders/${item.id}`}>{item.code}</a><p className="mt-1 text-sm">Đặt {date(item.createdAt)} · Giao {date(item.deliveryDate)}</p><p className="mt-1 text-sm">{statuses[item.status] ?? item.status}</p></div><strong>{money.format(item.total)}</strong></li>)}</ul><nav aria-label="Phân trang đơn hàng" className="mt-6 flex items-center justify-between"><button className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={page.page <= 1 || loading} onClick={() => void load(page.page - 1)}>Trang trước</button><span className="text-sm">Trang {page.page} / {Math.max(1, page.totalPages)}</span><button className="rounded-lg border px-4 py-2 disabled:opacity-50" disabled={page.page >= page.totalPages || loading} onClick={() => void load(page.page + 1)}>Trang sau</button></nav></> : <p>Chưa có đơn hàng.</p>)}
    {!loading && !error && order && <><div className="grid gap-2 rounded-2xl bg-[#f8f5ef] p-5 text-sm sm:grid-cols-2"><p>Mã đơn: <strong>{order.code}</strong></p><p>Trạng thái: <strong>{statuses[order.status] ?? order.status}</strong></p><p>Ngày giao: {date(order.deliveryDate)}</p><p>Thanh toán: Người nhận trả COD</p><p>Người nhận: {order.recipientName}</p><p>Điện thoại: {order.recipientPhone}</p><p className="sm:col-span-2">Địa chỉ: {order.address} ({order.zoneCode})</p></div>
      {order.status === "PENDING" && <section className="mt-5 space-y-3 rounded-xl border border-[#d8ddd8] p-4"><label className="block text-sm">Lý do hủy (không bắt buộc)<textarea className="mt-1 w-full rounded-lg border p-2" rows={2} maxLength={500} value={cancelReason} onChange={event => setCancelReason(event.target.value)} /></label>{cancelError && <p role="alert" className="text-[#a25360]">{cancelError}</p>}<button disabled={cancelling} onClick={() => void cancelOrder()} className="rounded-lg border border-[#a25360] px-4 py-2 text-[#a25360] disabled:opacity-50">{cancelling ? "Đang hủy…" : "Hủy đơn"}</button></section>}
      <h2 className="mt-7 text-xl font-semibold">Tiến trình đơn</h2><ol className="mt-3 space-y-2">{order.history.map((event, index) => <li key={`${event.createdAt}-${index}`} className="border-l-2 border-[#a25360] pl-4"><strong>{statuses[event.status] ?? event.status}</strong><span className="ml-3 text-sm text-[#69786f]">{date(event.createdAt)}</span></li>)}</ol>
      <h2 className="mt-7 text-xl font-semibold">Sản phẩm</h2><ul className="mt-2 divide-y">{order.lines.map(line => <li key={line.productId} className="flex justify-between gap-4 py-3"><span>{line.name} × {line.quantity}<small className="block">{money.format(line.unitPrice)} / bó</small></span><strong>{money.format(line.lineTotal)}</strong></li>)}</ul><p className="mt-4 text-right text-lg font-semibold">Tổng COD: {money.format(order.total)}</p>
    </>}
  </section></main>;
}
