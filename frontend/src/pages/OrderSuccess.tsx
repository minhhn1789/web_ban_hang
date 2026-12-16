import { useEffect, useState } from "react";
import { getAuthState, getOrder, RequestError, type CreatedOrder } from "../services/api";
import { StoreHeader } from "../layouts/StoreHeader";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const date = new Intl.DateTimeFormat("vi-VN", { dateStyle: "long", timeZone: "Asia/Ho_Chi_Minh" });

export function OrderSuccess({ orderId }: { orderId: number }) {
  const [order, setOrder] = useState<CreatedOrder | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void getAuthState().then((auth) => {
      if (!auth.user || auth.user.role !== "CUSTOMER") { window.location.replace(`/login?next=${encodeURIComponent(`/orders/${orderId}/success`)}`); return; }
      return getOrder(orderId);
    }).then((value) => { if (active && value) setOrder(value); }).catch((cause) => {
      if (active) setError(cause instanceof RequestError && cause.status === 404 ? "Không tìm thấy đơn hàng của bạn." : "Không thể tải thông tin đơn hàng. Vui lòng thử lại.");
    });
    return () => { active = false; };
  }, [orderId]);
  return <main className="min-h-svh bg-[#f8f5ef] text-[#253d31]"><StoreHeader /><section className="mx-auto max-w-3xl px-5 py-12">
    {error && <p role="alert" className="rounded-xl bg-white p-5 text-[#a25360]">{error}</p>}
    {!order && !error && <p role="status">Đang tải xác nhận đơn…</p>}
    {order && <><p className="text-xs uppercase tracking-[.2em] text-[#a25360]">Đặt hàng thành công</p><h1 className="mt-2 font-serif text-4xl">Cảm ơn bạn đã đặt hoa</h1><p className="mt-3">Mã đơn <strong>{order.code}</strong> · Chờ xác nhận</p>
      <div className="mt-8 rounded-2xl bg-white p-6"><h2 className="font-serif text-2xl">Thông tin giao hoa</h2><p className="mt-3">Giao ngày {date.format(new Date(`${order.deliveryDate}T12:00:00+07:00`))} · {order.zoneCode}</p><p>{order.recipientName} · {order.recipientPhone}</p><p>{order.address}</p>
        <ul className="mt-5 divide-y">{order.lines.map((line) => <li key={line.productId} className="flex justify-between gap-4 py-3"><span>{line.name} × {line.quantity}</span><strong>{money.format(line.lineTotal)}</strong></li>)}</ul>
        <dl className="mt-4 border-t pt-4"><div className="flex justify-between"><dt>Tiền hoa</dt><dd>{money.format(order.subtotal)}</dd></div><div className="flex justify-between"><dt>Phí giao</dt><dd>{money.format(order.shippingFee)}</dd></div><div className="mt-2 flex justify-between text-lg font-semibold"><dt>Người nhận trả COD</dt><dd>{money.format(order.total)}</dd></div></dl>
      </div><div className="mt-6 flex gap-5 text-sm"><a className="underline" href="/products">Tiếp tục mua hoa</a><a className="underline" href={`/account/orders/${order.id}`}>Xem chi tiết đơn</a></div></>}
  </section></main>;
}
