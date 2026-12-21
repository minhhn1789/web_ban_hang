import { useState, type ReactNode } from "react";
import { logoutAdmin, RequestError, type AuthUser } from "../services/api";

const sections = ["Tổng quan", "Sản phẩm", "Danh mục", "Đơn hàng", "Khách hàng", "Phí giao"];

export function AdminShell({ user, csrfToken, children }: { user: AuthUser; csrfToken: string; children?: ReactNode }) {
  const [expanded, setExpanded] = useState(true);
  const [error, setError] = useState("");
  async function logout() {
    try { await logoutAdmin(csrfToken); window.location.replace("/admin/login"); }
    catch (cause) { setError(cause instanceof RequestError ? cause.message : "Không thể đăng xuất lúc này."); }
  }
  return <div className="min-h-svh bg-[#f8f5ef] text-[#253d31] md:flex">
    <aside className={`border-b border-[#d8ddd8] bg-white p-5 md:min-h-svh md:border-b-0 md:border-r ${expanded ? "md:w-64" : "md:w-20"}`}>
      <div className="flex items-center justify-between gap-3"><a href="/admin" className="font-serif text-2xl">{expanded ? "Nhà Hoa" : "NH"}</a>
        <button type="button" aria-label={expanded ? "Thu gọn menu" : "Mở rộng menu"} onClick={() => setExpanded((value) => !value)} className="rounded-lg border px-3 py-2 text-sm">☰</button></div>
      <nav aria-label="Điều hướng quản trị" className="mt-8 grid grid-cols-2 gap-2 md:grid-cols-1">
        {sections.map((section, index) => {
          const href = index === 0 ? "/admin" : `/admin/${["", "products", "categories", "orders", "customers", "shipping"][index]}`;
          return <a key={section} href={href} aria-current={window.location.pathname.replace(/\/$/, "") === href ? "page" : undefined}
            className="rounded-xl px-3 py-3 text-sm hover:bg-[#f8f5ef]">{expanded ? section : section.slice(0, 1)}</a>;
        })}
      </nav>
      <div className="mt-8 border-t border-[#e7e8e2] pt-5"><p className="text-sm">{expanded ? user.fullName : "QT"}</p>
        <button onClick={() => void logout()} className="mt-3 text-sm text-[#a25360] underline">Đăng xuất</button>
      </div>
    </aside>
    <main className="min-w-0 flex-1 p-6 sm:p-10">{children ?? <><p className="text-xs uppercase tracking-[.2em] text-[#a25360]">Khu vực quản trị</p>
      <h1 className="my-4 text-4xl">Tổng quan</h1><p className="max-w-2xl text-sm leading-6 text-[#55665d]">Bảng điều khiển sẽ hiển thị số liệu và đơn hàng gần nhất.</p></>}
      {error && <p role="alert" className="mt-5 text-sm text-[#a25360]">{error}</p>}
    </main>
  </div>;
}
