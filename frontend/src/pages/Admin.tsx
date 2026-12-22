import { useEffect, useState, type FormEvent } from "react";
import { getAdminAuthState, getAdminDashboard, loginAdmin, RequestError, type AdminAuthState, type AdminDashboard } from "../services/api";
import { AdminShell } from "../layouts/AdminShell";
import { AdminCategories } from "./AdminCategories";
import { AdminProducts } from "./AdminProducts";
import { AdminOrders } from "./AdminOrders";
import { AdminCustomers } from "./AdminCustomers";
import { AdminShipping } from "./AdminShipping";

function AdminLogin() {
  const [auth, setAuth] = useState<AdminAuthState | null>(null);
  const [values, setValues] = useState({ email: "", password: "" });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void getAdminAuthState().then((state) => {
      if (!active) return;
      setAuth(state);
      if (state.user?.role === "ADMIN") window.location.replace("/admin");
    }).catch(() => {
      if (active) setError("Không thể kết nối máy chủ. Vui lòng thử lại.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (!auth) { setError("Không thể xác minh yêu cầu. Vui lòng tải lại trang."); return; }
    setSubmitting(true);
    try {
      const result = await loginAdmin(values, auth.csrfToken);
      if (result.user?.role !== "ADMIN") { setError("Email hoặc mật khẩu không đúng."); return; }
      window.location.assign("/admin");
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : "Không thể đăng nhập. Vui lòng thử lại.");
    } finally { setSubmitting(false); }
  }

  return <main className="min-h-svh bg-[#FAF7F0] px-4 py-6 text-[#302B26] sm:grid sm:place-items-center sm:px-6">
    <section aria-label="Đăng nhập quản trị Nhà Hoa" className="mx-auto grid w-full max-w-5xl overflow-hidden rounded-[1.75rem] border border-[#e6ded2] bg-white shadow-[0_24px_70px_-40px_rgba(48,43,38,.35)] md:grid-cols-[1fr_.9fr]">
      <div className="botanical-hero relative flex min-h-56 flex-col justify-between p-6 sm:min-h-72 sm:p-9 md:min-h-[620px] md:p-11">
        <a className="relative z-[1] w-fit rounded-full bg-white/75 px-4 py-2 text-sm font-medium text-[#344B3C] underline-offset-4 hover:underline" href="/">← Trở về cửa hàng</a>
        <div className="relative z-[1] max-w-md rounded-2xl bg-[#FAF7F0]/85 p-5 backdrop-blur-sm sm:p-7">
          <p className="text-xs font-medium uppercase tracking-[.18em] text-[#8c4f55]">Nhà Hoa · Quản trị</p>
          <h1 className="section-title my-3 text-3xl sm:text-4xl">Chăm chút cửa hàng mỗi ngày</h1>
          <p className="text-sm leading-6 text-[#514d47]">Từ một đơn hoa được gửi đi đến những mẫu mới vừa về, mọi việc bắt đầu bằng một lần kiểm tra nhẹ nhàng.</p>
        </div>
      </div>
      <div className="flex items-center p-6 sm:p-10 md:p-12">
      <div className="mx-auto w-full max-w-md">
      <p className="text-xs font-medium uppercase tracking-[.18em] text-[#8c4f55]">Đăng nhập quản trị</p>
      <h2 className="section-title my-3 text-4xl">Chào mừng trở lại</h2>
      <p className="mb-7 text-sm leading-6 text-[#716b64]">Đăng nhập bằng tài khoản quản trị được cấu hình cho cửa hàng.</p>
      {loading ? <p role="status" className="rounded-xl bg-[#FAF7F0] p-4 text-sm text-[#514d47]">Đang kiểm tra phiên đăng nhập…</p> : <form onSubmit={submit} noValidate className="space-y-5">
        <div><label className="mb-2 block text-sm font-medium" htmlFor="admin-email">Email</label>
          <input id="admin-email" name="email" type="email" autoComplete="username" required value={values.email}
            onChange={(event) => setValues((current) => ({ ...current, email: event.target.value }))}
            className="min-h-12 w-full rounded-xl border border-[#d8ddd8] bg-white px-4 py-3 text-base outline-none focus:border-[#344B3C] focus:ring-2 focus:ring-[#344B3C]/20" /></div>
        <div><label className="mb-2 block text-sm font-medium" htmlFor="admin-password">Mật khẩu</label>
          <input id="admin-password" name="password" type="password" autoComplete="current-password" required value={values.password}
            onChange={(event) => setValues((current) => ({ ...current, password: event.target.value }))}
            className="min-h-12 w-full rounded-xl border border-[#d8ddd8] bg-white px-4 py-3 text-base outline-none focus:border-[#344B3C] focus:ring-2 focus:ring-[#344B3C]/20" /></div>
        {error && <p role="alert" className="rounded-xl border border-[#e8c5c5] bg-[#fff9f8] p-3 text-sm text-[#8c4f55]">{error}</p>}
        <button type="submit" disabled={submitting || loading} className="min-h-12 w-full rounded-xl bg-[#344B3C] px-5 py-3 text-base font-medium text-white transition hover:bg-[#26392d] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344B3C] disabled:cursor-wait disabled:opacity-60">
          {submitting ? "Đang đăng nhập…" : "Đăng nhập quản trị"}
        </button>
      </form>}
      </div>
      </div>
    </section>
  </main>;
}

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const statusNames: Record<string, string> = {
  PENDING: "Chờ xác nhận", PROCESSING: "Đang xử lý", SHIPPING: "Đang giao", COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy", DELIVERY_FAILED: "Giao thất bại", CLOSED_FAILED: "Đã đóng sau giao thất bại",
};

function AdminDashboard() {
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  async function load() {
    setLoading(true);
    setError("");
    try { setDashboard(await getAdminDashboard()); }
    catch (cause) { setError(cause instanceof RequestError ? cause.message : "Không thể tải tổng quan cửa hàng. Vui lòng thử lại."); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, []);
  const metrics = dashboard ? [
    { label: "Doanh thu tiền hàng", value: money.format(dashboard.revenue), note: "Đơn đã hoàn thành, chưa gồm phí giao" },
    { label: "Đơn chờ xác nhận", value: String(dashboard.pendingOrders), note: "Cần kiểm tra và xử lý" },
    { label: "Tổng mẫu hoa", value: String(dashboard.productCount), note: "Bao gồm mẫu đang ẩn" },
    { label: "Mẫu hết hàng", value: String(dashboard.outOfStockCount), note: "Tồn kho bằng 0" },
  ] : [];

  return <>
    <header><p className="text-xs font-medium uppercase tracking-[.18em] text-[#8c4f55]">Nhà Hoa · Quản trị</p>
      <h1 className="section-title my-3 text-4xl sm:text-5xl">Tổng quan</h1><p className="max-w-2xl text-base leading-7 text-[#716b64]">Theo dõi doanh thu tiền hàng, những đơn đang chờ và tình trạng mẫu hoa trong cửa hàng.</p></header>
    {loading && <p role="status" className="mt-8 rounded-2xl border border-[#e6ded2] bg-white p-5 text-sm text-[#514d47]">Đang tải tổng quan…</p>}
    {error && <section aria-label="Lỗi tải tổng quan" className="mt-8 rounded-2xl border border-[#e8c5c5] bg-white p-5">
      <p role="alert" className="text-sm text-[#8c4f55]">{error}</p>
      <button type="button" onClick={() => void load()} className="mt-4 min-h-10 rounded-xl border border-[#d8ddd8] px-4 py-2 text-sm font-medium text-[#344B3C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344B3C]">Thử lại</button>
    </section>}
    {!loading && !error && dashboard && <>
      <section aria-label="Chỉ số cửa hàng" className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric, index) => <article key={metric.label} className={`rounded-2xl border border-[#e6ded2] p-5 ${index === 0 ? "bg-[#344B3C] text-white" : "bg-white text-[#302B26]"}`}>
          <h2 className={`text-sm font-medium ${index === 0 ? "text-white/75" : "text-[#716b64]"}`}>{metric.label}</h2><p className="mt-3 text-2xl font-semibold">{metric.value}</p><p className={`mt-2 text-xs ${index === 0 ? "text-white/70" : "text-[#716b64]"}`}>{metric.note}</p>
        </article>)}
      </section>
      <section aria-labelledby="recent-orders-heading" className="mt-8 rounded-2xl border border-[#e6ded2] bg-white p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 id="recent-orders-heading" className="section-title text-2xl">Đơn hàng mới nhất</h2><p className="mt-1 text-sm text-[#716b64]">Tối đa năm đơn theo thời điểm tạo.</p></div>
          <a className="min-h-10 rounded-lg px-2 py-2 text-sm font-medium text-[#344B3C] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344B3C]" href="/admin/orders">Mở danh sách đơn</a></div>
        {dashboard.recentOrders.length === 0 ? <p className="mt-5 rounded-xl bg-[#FAF7F0] p-5 text-sm text-[#716b64]">Chưa có đơn hàng nào. Đơn mới sẽ xuất hiện tại đây.</p> :
          <ul className="mt-5 divide-y divide-[#eee8df]">
            {dashboard.recentOrders.map((order) => <li key={order.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0 last:pb-0">
              <div><a href={order.href} className="font-medium underline underline-offset-4">{order.code}</a>
                <p className="mt-1 text-sm text-[#55665d]">{order.recipientName} · {new Date(order.createdAt).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short" })}</p></div>
              <div className="text-right"><p className="font-medium">{money.format(order.total)}</p><p className="mt-1 text-xs text-[#55665d]">{statusNames[order.status] ?? order.status}</p></div>
            </li>)}
          </ul>}
      </section>
    </>}
  </>;
}

export function AdminPage({ loginPage, categoriesPage = false, productsPage = false, productCreatePage = false, productEditId, ordersPage = false, orderId, customersPage = false, customerId, shippingPage = false }: { loginPage: boolean; categoriesPage?: boolean; productsPage?: boolean; productCreatePage?: boolean; productEditId?: number; ordersPage?: boolean; orderId?: number; customersPage?: boolean; customerId?: number; shippingPage?: boolean }) {
  const [auth, setAuth] = useState<AdminAuthState | null>(null);
  const [loading, setLoading] = useState(!loginPage);
  useEffect(() => {
    if (loginPage) return;
    let active = true;
    void getAdminAuthState().then((state) => {
      if (!active) return;
      if (state.user?.role === "ADMIN") setAuth(state);
      else window.location.replace("/admin/login");
    }).catch(() => { if (active) window.location.replace("/admin/login"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [loginPage]);
  if (loginPage) return <AdminLogin />;
  if (loading || !auth?.user) return <main className="grid min-h-svh place-items-center bg-[#f8f5ef] text-sm text-[#55665d]">Đang xác minh quyền quản trị…</main>;
  return <AdminShell user={auth.user} csrfToken={auth.csrfToken}>
    {categoriesPage ? <AdminCategories auth={auth} /> : customersPage || customerId ? <AdminCustomers customerId={customerId} /> : shippingPage ? <AdminShipping auth={auth} /> : ordersPage || orderId ? <AdminOrders orderId={orderId} csrfToken={auth.csrfToken} /> : productsPage || productCreatePage || productEditId ? <AdminProducts auth={auth} createPage={productCreatePage} editPage={productEditId !== undefined} productId={productEditId} /> : <AdminDashboard />}
  </AdminShell>;
}
