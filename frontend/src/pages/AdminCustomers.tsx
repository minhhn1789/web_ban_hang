import { useEffect, useState, type FormEvent } from "react";
import { getAdminCustomer, getAdminCustomers, RequestError, type AdminCustomer, type AdminCustomerDetail } from "../services/api";

function dateLabel(value: string) { return new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(value)); }
function money(value: number) { return new Intl.NumberFormat("vi-VN").format(value) + " ₫"; }
function statusLabel(status: string) {
  return ({ PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", COMPLETED: "Hoàn thành", CANCELLED: "Đã hủy", DELIVERY_FAILED: "Giao thất bại", CLOSED_FAILED: "Đã đóng sau giao thất bại" } as Record<string, string>)[status] ?? status;
}

export function AdminCustomers({ customerId }: { customerId?: number }) {
  return customerId ? <CustomerDetail customerId={customerId} /> : <CustomerList />;
}

function CustomerList() {
  const [items, setItems] = useState<AdminCustomer[]>([]);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [registeredDate, setRegisteredDate] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  async function load() {
    setLoading(true); setError("");
    try {
      const result = await getAdminCustomers({ q: search, registeredDate: registeredDate || undefined, page });
      setItems(result.items); setTotal(result.total); setTotalPages(result.totalPages);
    } catch (cause) { setError(cause instanceof RequestError ? cause.message : "Không thể tải danh sách khách hàng. Vui lòng thử lại."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [search, registeredDate, page]);
  function submit(event: FormEvent<HTMLFormElement>) { event.preventDefault(); setPage(1); setSearch(query.trim()); }

  return <>
    <header className="mb-7 border-b border-[#d9d0c3] pb-6"><p className="text-xs font-medium uppercase tracking-[.2em] text-[#8d5b58]">Nhà Hoa · Chăm sóc khách</p><h1 className="section-title my-2 text-4xl sm:text-5xl">Khách hàng</h1><p className="max-w-2xl text-sm leading-6 text-[#716b64]">Tra cứu hồ sơ và lịch sử mua hàng. Thông tin khách chỉ đọc.</p></header>
    <section aria-label="Danh sách khách hàng" className="rounded-2xl border border-[#e1d8cc] bg-white/90 p-4 shadow-[0_16px_45px_rgba(48,43,38,.06)] sm:p-6">
      <form onSubmit={submit} className="mb-5 flex flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="customer-search">Tìm tên, email hoặc số điện thoại</label>
        <input id="customer-search" value={query} maxLength={100} onChange={event => setQuery(event.target.value)} placeholder="Tên, email hoặc điện thoại…" className="min-w-0 flex-1 rounded-xl border border-[#d9d0c3] bg-[#faf7f0] px-4 py-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" />
        <label className="sr-only" htmlFor="customer-registered-date">Lọc ngày đăng ký</label>
        <input id="customer-registered-date" type="date" value={registeredDate} onChange={event => { setRegisteredDate(event.target.value); setPage(1); }} className="rounded-xl border border-[#d9d0c3] bg-[#faf7f0] px-4 py-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" />
        {registeredDate && <button type="button" onClick={() => { setRegisteredDate(""); setPage(1); }} className="rounded-xl border px-4 py-3 text-sm">Xóa ngày</button>}
        <button className="rounded-xl bg-[#344b3c] px-5 py-3 font-medium text-white transition hover:bg-[#263a2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344b3c]">Tìm kiếm</button>
      </form>
      {loading ? <p role="status" className="py-12 text-center text-sm text-[#55665d]">Đang tải khách hàng…</p>
        : error ? <div className="py-12 text-center"><p role="alert" className="text-sm text-[#a25360]">{error}</p><button type="button" onClick={() => void load()} className="mt-4 rounded-lg border px-4 py-2 text-sm">Thử lại</button></div>
          : items.length === 0 ? <p className="py-12 text-center text-sm text-[#55665d]">Chưa có khách hàng phù hợp.</p>
            : <div className="overflow-x-auto rounded-xl border border-[#e1d8cc]" data-testid="admin-table-scroll"><table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-[#ede4d8] text-xs uppercase tracking-wide text-[#514a42]"><tr><th className="px-4 py-3 font-medium">Khách hàng</th><th className="px-4 py-3 font-medium">Email</th><th className="px-4 py-3 font-medium">Điện thoại</th><th className="px-4 py-3 font-medium">Ngày đăng ký</th><th className="px-4 py-3 text-right">Hồ sơ</th></tr></thead>
              <tbody className="divide-y divide-[#e7e0d7]">{items.map(customer => <tr key={customer.id} className="transition-colors hover:bg-[#faf7f0]"><td className="px-4 py-4 font-medium">{customer.fullName}</td><td className="px-4 py-4">{customer.email}</td><td className="px-4 py-4">{customer.phone ?? "—"}</td><td className="px-4 py-4">{dateLabel(customer.createdAt)}</td><td className="px-4 py-4 text-right"><a className="font-medium text-[#344b3c] underline decoration-[#e8c5c5] underline-offset-4" href={`/admin/customers/${customer.id}`}>Xem chi tiết</a></td></tr>)}</tbody>
            </table></div>}
      {!loading && !error && total > 0 && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm"><p className="text-[#55665d]">{total} khách hàng · Trang {page}/{Math.max(totalPages, 1)}</p><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border px-4 py-2 disabled:opacity-40">Trước</button><button type="button" disabled={page >= totalPages} onClick={() => setPage(value => value + 1)} className="rounded-lg border px-4 py-2 disabled:opacity-40">Tiếp</button></div></div>}
    </section>
  </>;
}

function CustomerDetail({ customerId }: { customerId: number }) {
  const [customer, setCustomer] = useState<AdminCustomerDetail | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function load() {
    setLoading(true); setError("");
    try { setCustomer(await getAdminCustomer(customerId, page)); }
    catch (cause) { setError(cause instanceof RequestError ? cause.message : "Không thể tải hồ sơ khách hàng. Vui lòng thử lại."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [customerId, page]);
  if (loading) return <p role="status" className="py-12 text-sm text-[#55665d]">Đang tải hồ sơ khách hàng…</p>;
  if (error || !customer) return <section><a className="text-sm underline" href="/admin/customers">← Danh sách khách hàng</a><p role="alert" className="mt-6 text-sm text-[#a25360]">{error || "Không tìm thấy khách hàng."}</p><button type="button" onClick={() => void load()} className="mt-4 rounded-lg border px-4 py-2 text-sm">Thử lại</button></section>;
  return <>
    <a className="text-sm underline" href="/admin/customers">← Danh sách khách hàng</a>
    <header className="mt-5"><p className="text-xs font-medium uppercase tracking-[.2em] text-[#8d5b58]">Hồ sơ khách · Chỉ đọc</p><h1 className="section-title my-3 text-4xl sm:text-5xl">{customer.fullName}</h1></header>
    <section aria-label="Thông tin khách hàng" className="mt-6 grid gap-4 rounded-2xl border border-[#e3e4dc] bg-white p-5 text-sm sm:grid-cols-2 sm:p-7">
      <p><span className="block text-xs text-[#55665d]">Email</span><span className="mt-1 block">{customer.email}</span></p>
      <p><span className="block text-xs text-[#55665d]">Điện thoại</span><span className="mt-1 block">{customer.phone ?? "Chưa cung cấp"}</span></p>
      <p><span className="block text-xs text-[#55665d]">Ngày đăng ký</span><span className="mt-1 block">{dateLabel(customer.createdAt)}</span></p>
    </section>
    <section aria-label="Đơn hàng của khách" className="mt-8 rounded-2xl border border-[#e3e4dc] bg-white p-4 sm:p-6"><h2 className="mb-5 text-2xl">Đơn hàng liên quan</h2>
      {customer.orders.length === 0 ? <p className="py-8 text-center text-sm text-[#55665d]">Khách hàng chưa có đơn hàng.</p> : <div className="overflow-x-auto rounded-xl border border-[#e7e8e2]"><table className="w-full min-w-[620px] text-left text-sm"><thead className="bg-[#f8f5ef] text-xs uppercase tracking-wide text-[#55665d]"><tr><th className="px-4 py-3">Mã đơn</th><th className="px-4 py-3">Ngày đặt</th><th className="px-4 py-3">Ngày giao</th><th className="px-4 py-3">Trạng thái</th><th className="px-4 py-3">Tổng tiền</th><th className="px-4 py-3 text-right">Chi tiết</th></tr></thead><tbody className="divide-y divide-[#e7e8e2]">{customer.orders.map(order => <tr key={order.id}><td className="px-4 py-4 font-mono text-xs">{order.code}</td><td className="px-4 py-4">{dateLabel(order.createdAt)}</td><td className="px-4 py-4">{order.deliveryDate}</td><td className="px-4 py-4">{statusLabel(order.status)}</td><td className="px-4 py-4">{money(order.total)}</td><td className="px-4 py-4 text-right"><a className="underline underline-offset-4" href={`/admin/orders/${order.id}`}>Mở đơn</a></td></tr>)}</tbody></table></div>}
      {customer.meta.total > 0 && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm"><p className="text-[#55665d]">{customer.meta.total} đơn · Trang {page}/{Math.max(customer.meta.totalPages, 1)}</p><div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage(value => value - 1)} className="rounded-lg border px-4 py-2 disabled:opacity-40">Trước</button><button type="button" disabled={page >= customer.meta.totalPages} onClick={() => setPage(value => value + 1)} className="rounded-lg border px-4 py-2 disabled:opacity-40">Tiếp</button></div></div>}
    </section>
  </>;
}
