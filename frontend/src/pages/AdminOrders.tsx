import { useEffect, useState, type FormEvent } from "react";
import { getAdminOrder, getAdminOrders, patchAdminOrderRecipient, patchAdminOrderStatus, RequestError } from "../services/api";
import type { AdminOrder, AdminOrderPage } from "../services/api";

const labels: Record<string, string> = { PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", COMPLETED: "Hoàn thành", CANCELLED: "Đã hủy", DELIVERY_FAILED: "Giao thất bại", CLOSED_FAILED: "Đã đóng sau giao thất bại" };
function isEditableOrderStatus(status: string): status is "PENDING" | "PROCESSING" { return status === "PENDING" || status === "PROCESSING"; }
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });
const date = (value: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));
const dateTime = (value: string) => new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value));

export function AdminOrders({ orderId, csrfToken }: { orderId?: number; csrfToken: string }) {
  const initial = new URLSearchParams(window.location.search);
  const [q, setQ] = useState(initial.get("q") ?? "");
  const [status, setStatus] = useState(initial.get("status") ?? "");
  const [orderedDate, setOrderedDate] = useState(initial.get("orderedDate") ?? "");
  const [deliveryDate, setDeliveryDate] = useState(initial.get("deliveryDate") ?? "");
  const [page, setPage] = useState<AdminOrderPage | null>(null);
  const [order, setOrder] = useState<AdminOrder | null>(null);
  const [error, setError] = useState("");
  const [transitionError, setTransitionError] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [cancelReason, setCancelReason] = useState("");
  const [deliveryFailureReason, setDeliveryFailureReason] = useState("");
  const [closeFailedReason, setCloseFailedReason] = useState("");
  const [closeFailedRestock, setCloseFailedRestock] = useState<boolean | null>(null);
  const [closeFailedDialogOpen, setCloseFailedDialogOpen] = useState(false);
  const [recipientName, setRecipientName] = useState("");
  const [recipientPhone, setRecipientPhone] = useState("");
  const [recipientAddress, setRecipientAddress] = useState("");
  const [transitioning, setTransitioning] = useState(false);
  const [loading, setLoading] = useState(true);
  async function load(listPage = 1) {
    setLoading(true); setError("");
    try {
      if (orderId) {
        const detail = await getAdminOrder(orderId);
        setOrder(detail); setRecipientName(detail.recipientName); setRecipientPhone(detail.recipientPhone); setRecipientAddress(detail.address);
      }
      else setPage(await getAdminOrders({ q, status: status || undefined, orderedDate: orderedDate || undefined, deliveryDate: deliveryDate || undefined, page: listPage }));
    } catch (cause) { setError(cause instanceof RequestError ? cause.message : "Không thể tải đơn hàng lúc này."); }
    finally { setLoading(false); }
  }
  async function transitionTo(status: "PROCESSING" | "SHIPPING" | "CANCELLED" | "COMPLETED" | "DELIVERY_FAILED" | "CLOSED_FAILED", restock?: boolean) {
    if (!order) return;
    const expectedStatus = status === "COMPLETED" || status === "DELIVERY_FAILED" ? order.status === "SHIPPING" ? "SHIPPING" : null
      : status === "CLOSED_FAILED" && order.status === "DELIVERY_FAILED" ? "DELIVERY_FAILED"
      : status === "SHIPPING" && order.status === "DELIVERY_FAILED" ? "DELIVERY_FAILED"
      : isEditableOrderStatus(order.status) ? order.status : null;
    if (!expectedStatus) return;
    if (status === "CANCELLED" && !cancelReason.trim()) { setTransitionError("Vui lòng nhập lý do hủy."); return; }
    if (status === "DELIVERY_FAILED" && !deliveryFailureReason.trim()) { setTransitionError("Vui lòng nhập lý do giao thất bại."); return; }
    if (status === "CLOSED_FAILED" && !closeFailedReason.trim()) { setTransitionError("Vui lòng nhập lý do đóng đơn giao thất bại."); return; }
    if (status === "CLOSED_FAILED" && restock === undefined) { setTransitionError("Vui lòng chọn có hoàn tồn đơn hàng hay không."); return; }
    const confirmation = status === "COMPLETED" ? `Xác nhận đã thu đủ COD ${money.format(order.total)} (đã gồm phí giao)?` : status === "CANCELLED" ? "Xác nhận hủy đơn và hoàn tồn?" : status === "DELIVERY_FAILED" ? "Xác nhận ghi nhận lần giao này thất bại?" : status === "PROCESSING" ? "Xác nhận bắt đầu xử lý đơn này?" : expectedStatus === "DELIVERY_FAILED" ? "Xác nhận giao lại đơn này?" : "Xác nhận chuyển đơn sang đang giao?";
    if (status !== "CLOSED_FAILED" && !window.confirm(confirmation)) return;
    setTransitioning(true); setTransitionError("");
    try {
      setOrder(await patchAdminOrderStatus(order.id, { expectedStatus, status, reason: status === "CANCELLED" ? cancelReason.trim() : status === "DELIVERY_FAILED" ? deliveryFailureReason.trim() : status === "CLOSED_FAILED" ? closeFailedReason.trim() : undefined, internalNote: internalNote.trim() || undefined, paidConfirmed: status === "COMPLETED" ? true : undefined, restock: status === "CLOSED_FAILED" ? restock : undefined }, csrfToken));
      setInternalNote("");
      setCancelReason("");
      setDeliveryFailureReason("");
      setCloseFailedReason("");
      setCloseFailedRestock(null);
      setCloseFailedDialogOpen(false);
    } catch (cause) {
      setTransitionError(cause instanceof RequestError ? cause.message : "Không thể cập nhật trạng thái đơn hàng lúc này.");
      if (cause instanceof RequestError && cause.status === 409) await load();
    } finally { setTransitioning(false); }
  }
  async function saveRecipient(event: FormEvent) {
    event.preventDefault();
    if (!order || !isEditableOrderStatus(order.status) || !window.confirm("Lưu thông tin người nhận mới cho đơn này?")) return;
    setTransitioning(true); setTransitionError("");
    try {
      setOrder(await patchAdminOrderRecipient(order.id, { expectedStatus: order.status, recipientName, recipientPhone, address: recipientAddress }, csrfToken));
    } catch (cause) {
      setTransitionError(cause instanceof RequestError ? cause.message : "Không thể cập nhật người nhận lúc này.");
      if (cause instanceof RequestError && cause.status === 409) await load();
    } finally { setTransitioning(false); }
  }
  function navigateListPage(nextPage: number) {
    const params = new URLSearchParams(window.location.search);
    params.set("page", String(nextPage));
    window.history.replaceState(null, "", `${window.location.pathname}?${params}`);
    void load(nextPage);
  }
  useEffect(() => { void load(Number(initial.get("page") || 1)); }, [orderId]);
  function submit(event: FormEvent) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim()); if (status) params.set("status", status); if (orderedDate) params.set("orderedDate", orderedDate); if (deliveryDate) params.set("deliveryDate", deliveryDate);
    params.set("page", "1"); window.history.replaceState(null, "", `${window.location.pathname}?${params}`); void load(1);
  }
  return <section>
    <header className="mb-6 border-b border-[#d9d0c3] pb-6"><p className="text-xs font-medium uppercase tracking-[.2em] text-[#8d5b58]">Nhà Hoa · Vận hành</p><h1 className="section-title my-2 text-4xl sm:text-5xl">{orderId ? "Chi tiết đơn hàng" : "Tra cứu đơn"}</h1>{!orderId && <p className="max-w-2xl text-sm leading-6 text-[#716b64]">Theo dõi đơn từ lúc xác nhận đến khi giao xong. Thông tin hiển thị theo đơn đã chốt.</p>}</header>
    {orderId && <a className="inline-flex min-h-11 items-center rounded-full border border-[#d9d0c3] px-4 text-sm font-medium text-[#344b3c] transition hover:bg-[#ede4d8]" href="/admin/orders">← Danh sách đơn</a>}
    {loading && <p role="status" className="mt-5 rounded-2xl border border-[#e1d8cc] bg-white/90 p-5">Đang tải đơn hàng…</p>}
    {error && <div role="alert" className="mt-5 space-y-2 rounded-2xl border border-[#e8c5c5] bg-[#fbf0f0] p-5 text-[#8d4f53]"><p>{error}</p><button className="font-medium underline underline-offset-4" onClick={() => void load(page?.page ?? 1)}>Thử lại</button></div>}
    {!orderId && !loading && !error && <><form onSubmit={submit} className="my-6 grid gap-3 rounded-2xl border border-[#e1d8cc] bg-white/90 p-4 shadow-[0_16px_45px_rgba(48,43,38,.06)] sm:grid-cols-2 lg:grid-cols-5">
      <label className="text-sm font-medium">Từ khóa<input className="mt-1 w-full rounded-lg border border-[#d9d0c3] bg-[#faf7f0] p-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" value={q} onChange={e => setQ(e.target.value)} placeholder="Mã, tên, điện thoại" /></label>
      <label className="text-sm font-medium">Trạng thái<select className="mt-1 w-full rounded-lg border border-[#d9d0c3] bg-[#faf7f0] p-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" value={status} onChange={e => setStatus(e.target.value)}><option value="">Tất cả</option>{Object.entries(labels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label className="text-sm font-medium">Ngày đặt<input type="date" className="mt-1 w-full rounded-lg border border-[#d9d0c3] bg-[#faf7f0] p-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" value={orderedDate} onChange={e => setOrderedDate(e.target.value)} /></label>
      <label className="text-sm font-medium">Ngày giao<input type="date" className="mt-1 w-full rounded-lg border border-[#d9d0c3] bg-[#faf7f0] p-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} /></label>
      <button className="min-h-11 self-end rounded-lg bg-[#344b3c] px-4 py-3 font-medium text-white transition hover:bg-[#263a2e]">Lọc đơn</button>
    </form>
    {page && (page.items.length ? <><div className="overflow-x-auto rounded-2xl border border-[#e1d8cc] bg-white/90 shadow-[0_16px_45px_rgba(48,43,38,.06)]" data-testid="admin-table-scroll"><table className="w-full min-w-[760px] text-left text-sm"><thead className="bg-[#ede4d8] text-[#514a42]"><tr className="border-b border-[#e1d8cc]"><th className="p-4">Mã / ngày đặt</th><th className="p-4">Người đặt</th><th className="p-4">Người nhận</th><th className="p-4">Ngày giao</th><th className="p-4">Trạng thái</th><th className="p-4">Tổng</th></tr></thead><tbody>{page.items.map(item => <tr key={item.id} className="border-b border-[#eee8e0] last:border-0 hover:bg-[#faf7f0]"><td className="p-4"><a className="font-medium text-[#344b3c] underline decoration-[#e8c5c5] underline-offset-4" href={`/admin/orders/${item.id}`}>{item.code}</a><span className="block text-xs">{date(item.createdAt)}</span></td><td className="p-4">{item.buyerName}<span className="block text-xs">{item.buyerPhone}</span></td><td className="p-4">{item.recipientName}<span className="block text-xs">{item.recipientPhone}</span></td><td className="p-4">{date(item.deliveryDate)}</td><td className="p-4"><span className="inline-flex rounded-full bg-[#ede4d8] px-3 py-1 text-xs font-medium">{labels[item.status] ?? item.status}</span></td><td className="p-4">{money.format(item.total)}</td></tr>)}</tbody></table></div><nav aria-label="Phân trang đơn" className="mt-4 flex items-center justify-between"><button disabled={page.page <= 1} onClick={() => navigateListPage(page.page - 1)} className="min-h-11 rounded-lg border border-[#d9d0c3] px-4 py-2 text-[#344b3c] disabled:opacity-50">Trang trước</button><span>Trang {page.page} / {Math.max(1,page.totalPages)}</span><button disabled={page.page >= page.totalPages} onClick={() => navigateListPage(page.page + 1)} className="min-h-11 rounded-lg border border-[#d9d0c3] px-4 py-2 text-[#344b3c] disabled:opacity-50">Trang sau</button></nav></> : <p>Không có đơn phù hợp.</p>)}</>}
    {!loading && !error && order && <div className="mt-6 space-y-5 rounded-2xl border border-[#e1d8cc] bg-white/90 p-5 shadow-[0_16px_45px_rgba(48,43,38,.06)] sm:p-7"><div className="grid gap-3 sm:grid-cols-2"><p>Mã đơn: <strong>{order.code}</strong></p><p>Trạng thái: <strong>{labels[order.status] ?? order.status}</strong></p><p>Ngày đặt: {date(order.createdAt)}</p><p>Ngày giao: {date(order.deliveryDate)}</p><p>Người đặt: {order.buyerName} · {order.buyerPhone}</p><p>Người nhận: {order.recipientName} · {order.recipientPhone}</p><p className="sm:col-span-2">Địa chỉ: {order.address} ({order.zoneCode})</p><p className="sm:col-span-2">Lời thiệp: {order.cardMessage || "Không có"}</p><p className="sm:col-span-2">Ghi chú cửa hàng: {order.shopNote || "Không có"}</p></div><h2 className="section-title text-2xl font-semibold">Sản phẩm</h2><ul className="divide-y">{order.lines.map(line => <li key={line.productId} className="flex justify-between gap-4 py-3">{line.name} × {line.quantity} · {money.format(line.unitPrice)}<strong>{money.format(line.lineTotal)}</strong></li>)}</ul><p className="text-right">Tiền hàng {money.format(order.subtotal)} · Phí giao {money.format(order.shippingFee)}<br /><strong>Tổng COD {money.format(order.total)}</strong></p>{order.paidAt && <p className="text-right text-sm">Đã thu đủ COD lúc {dateTime(order.paidAt)}</p>}
      {(order.status === "PENDING" || order.status === "PROCESSING") && <><form onSubmit={saveRecipient} className="space-y-3 rounded-xl border border-[#d9d0c3] p-4"><h2 className="text-lg font-semibold">Sửa người nhận</h2><div className="grid gap-3 sm:grid-cols-2"><label className="text-sm">Tên người nhận<input required minLength={2} maxLength={100} className="mt-1 w-full rounded-lg border p-2" value={recipientName} onChange={event => setRecipientName(event.target.value)} /></label><label className="text-sm">Điện thoại<input required inputMode="numeric" pattern="0[0-9]{9}" maxLength={10} className="mt-1 w-full rounded-lg border p-2" value={recipientPhone} onChange={event => setRecipientPhone(event.target.value)} /></label></div><label className="block text-sm">Địa chỉ<input required minLength={5} maxLength={255} className="mt-1 w-full rounded-lg border p-2" value={recipientAddress} onChange={event => setRecipientAddress(event.target.value)} /></label><button disabled={transitioning} className="rounded-lg border px-4 py-2 disabled:opacity-50">{transitioning ? "Đang lưu…" : "Lưu người nhận"}</button></form><section aria-label="Cập nhật trạng thái đơn" className="space-y-3 rounded-xl border border-[#d9d0c3] p-4"><label className="block text-sm">Ghi chú nội bộ (không bắt buộc)<textarea className="mt-1 w-full rounded-lg border p-2" rows={2} maxLength={500} value={internalNote} onChange={event => setInternalNote(event.target.value)} /></label><label className="block text-sm">Lý do hủy (bắt buộc khi hủy)<textarea className="mt-1 w-full rounded-lg border p-2" rows={2} maxLength={500} value={cancelReason} onChange={event => setCancelReason(event.target.value)} /></label>{transitionError && <p role="alert" className="text-sm text-[#8d4f53]">{transitionError}</p>}<div className="flex flex-wrap gap-2"><button disabled={transitioning} onClick={() => void transitionTo(order.status === "PENDING" ? "PROCESSING" : "SHIPPING")} className="rounded-lg bg-[#344b3c] px-4 py-2 text-white disabled:opacity-50">{transitioning ? "Đang cập nhật…" : order.status === "PENDING" ? "Xác nhận và xử lý" : "Chuyển sang đang giao"}</button><button disabled={transitioning} onClick={() => void transitionTo("CANCELLED")} className="rounded-lg border border-[#a25360] px-4 py-2 text-[#8d4f53] disabled:opacity-50">Hủy đơn</button></div></section></>}
      {order.status === "SHIPPING" && <section aria-label="Hoàn thành và xác nhận thu tiền" className="space-y-3 rounded-xl border border-[#d9d0c3] p-4"><p className="text-sm">Tổng COD cần thu (đã gồm phí giao): <strong>{money.format(order.total)}</strong></p>{transitionError && <p role="alert" className="text-sm text-[#8d4f53]">{transitionError}</p>}<button disabled={transitioning} onClick={() => void transitionTo("COMPLETED")} className="rounded-lg bg-[#344b3c] px-4 py-2 text-white disabled:opacity-50">{transitioning ? "Đang cập nhật…" : "Xác nhận đã thu đủ COD"}</button></section>}
      {order.status === "SHIPPING" && <section aria-label="Ghi nhận giao thất bại" className="space-y-3 rounded-xl border border-[#d9d0c3] p-4"><label className="block text-sm">Lý do giao thất bại (bắt buộc)<textarea className="mt-1 w-full rounded-lg border p-2" rows={2} maxLength={500} value={deliveryFailureReason} onChange={event => setDeliveryFailureReason(event.target.value)} /></label>{transitionError && <p role="alert" className="text-sm text-[#8d4f53]">{transitionError}</p>}<button disabled={transitioning} onClick={() => void transitionTo("DELIVERY_FAILED")} className="rounded-lg border border-[#a25360] px-4 py-2 text-[#8d4f53] disabled:opacity-50">Ghi nhận giao thất bại</button></section>}
      {order.status === "DELIVERY_FAILED" && <section aria-label="Giao lại hoặc đóng đơn thất bại" className="space-y-3 rounded-xl border border-[#d9d0c3] p-4"><p className="text-sm">Đơn chưa hoàn thành và chưa ghi nhận thu COD. Có thể giao lại hoặc đóng đơn.</p>{transitionError && <p role="alert" className="text-sm text-[#8d4f53]">{transitionError}</p>}<button disabled={transitioning} onClick={() => void transitionTo("SHIPPING")} className="rounded-lg bg-[#344b3c] px-4 py-2 text-white disabled:opacity-50">{transitioning ? "Đang cập nhật…" : "Giao lại"}</button><button disabled={transitioning} onClick={() => { setCloseFailedReason(""); setCloseFailedRestock(null); setTransitionError(""); setCloseFailedDialogOpen(true); }} className="ml-2 rounded-lg border border-[#a25360] px-4 py-2 text-[#8d4f53] disabled:opacity-50">Đóng đơn giao thất bại</button>
        {closeFailedDialogOpen && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="presentation"><section role="dialog" aria-modal="true" aria-labelledby="close-failed-title" className="w-full max-w-lg space-y-4 rounded-2xl bg-white p-6 shadow-xl"><h2 id="close-failed-title" className="text-xl font-semibold">Đóng đơn giao thất bại</h2><p className="text-sm">Đơn sẽ kết thúc và không tính doanh thu. Hãy chọn cách xử lý tồn kho.</p><fieldset className="space-y-3"><legend className="mb-2 text-sm font-medium">Xử lý tồn kho (bắt buộc)</legend><label className="flex items-start gap-2 text-sm"><input type="radio" name="close-failed-restock" checked={closeFailedRestock === true} onChange={() => setCloseFailedRestock(true)} /><span>Hoàn tồn toàn đơn: cộng lại {order.lines.reduce((sum, line) => sum + line.quantity, 0)} bó hoa</span></label><label className="flex items-start gap-2 text-sm"><input type="radio" name="close-failed-restock" checked={closeFailedRestock === false} onChange={() => setCloseFailedRestock(false)} /><span>Không hoàn tồn</span></label></fieldset><label className="block text-sm">Lý do đóng đơn (bắt buộc)<textarea required className="mt-1 w-full rounded-lg border p-2" rows={3} maxLength={500} value={closeFailedReason} onChange={event => setCloseFailedReason(event.target.value)} /></label>{transitionError && <p role="alert" className="text-sm text-[#8d4f53]">{transitionError}</p>}<div className="flex justify-end gap-2"><button disabled={transitioning} onClick={() => setCloseFailedDialogOpen(false)} className="rounded-lg border px-4 py-2 disabled:opacity-50">Quay lại</button><button disabled={transitioning} onClick={() => void transitionTo("CLOSED_FAILED", closeFailedRestock ?? undefined)} className="rounded-lg bg-[#344b3c] px-4 py-2 text-white disabled:opacity-50">{transitioning ? "Đang đóng đơn…" : "Xác nhận đóng đơn"}</button></div></section></div>}
      </section>}
      <h2 className="section-title text-2xl font-semibold">Lịch sử trạng thái</h2><ol className="space-y-3">{order.history.map((event,index) => <li key={`${event.createdAt}-${index}`} className="border-l-2 border-[#a25360] pl-4"><strong>{labels[event.status] ?? event.status}</strong><span className="ml-2 text-sm">{date(event.createdAt)} · {event.actor.fullName} ({event.actor.role})</span>{event.reason && <p className="text-sm">Lý do: {event.reason}</p>}{event.internalNote && <p className="text-sm">Ghi chú nội bộ: {event.internalNote}</p>}{event.restocked !== null && <p className="text-sm">Hoàn tồn: {event.restocked ? "Có" : "Không"}</p>}</li>)}</ol></div>}
  </section>;
}
