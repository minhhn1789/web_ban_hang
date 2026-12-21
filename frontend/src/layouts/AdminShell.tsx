import { useState, type ReactNode } from "react";
import { logoutAdmin, RequestError, type AuthUser } from "../services/api";

const sections = [
  { label: "Tổng quan", href: "/admin", icon: "⌂" },
  { label: "Sản phẩm", href: "/admin/products", icon: "✿" },
  { label: "Danh mục", href: "/admin/categories", icon: "▤" },
  { label: "Đơn hàng", href: "/admin/orders", icon: "↗" },
  { label: "Khách hàng", href: "/admin/customers", icon: "♡" },
  { label: "Phí giao", href: "/admin/shipping", icon: "⌁" },
];

export function AdminShell({ user, csrfToken, children }: { user: AuthUser; csrfToken: string; children?: ReactNode }) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(true);
  const [error, setError] = useState("");
  async function logout() {
    try { await logoutAdmin(csrfToken); window.location.replace("/admin/login"); }
    catch (cause) { setError(cause instanceof RequestError ? cause.message : "Không thể đăng xuất lúc này."); }
  }
  const currentPath = window.location.pathname.replace(/\/$/, "") || "/";
  return <div className="min-h-svh bg-[#FAF7F0] text-[#302B26] md:flex">
    <aside className={`z-10 shrink-0 border-b border-[#e3dbcf] bg-white/90 px-4 py-4 md:sticky md:top-0 md:h-svh md:border-b-0 md:border-r md:px-5 md:py-6 ${collapsed ? "md:w-20" : "md:w-64"}`}>
      <div className="flex items-center justify-between gap-3">
        <a href="/admin" aria-label="Nhà Hoa, tổng quan quản trị" className={`text-[#344B3C] ${collapsed ? "md:sr-only" : ""}`}><span className="font-serif text-2xl">Nhà Hoa</span><span className="mt-1 block text-[10px] font-medium uppercase tracking-[.18em] text-[#716b64]">Không gian quản trị</span></a>
        <button type="button" aria-label={mobileOpen ? "Đóng menu quản trị" : "Mở menu quản trị"} aria-expanded={mobileOpen} onClick={() => { setMobileOpen((open) => !open); setCollapsed((value) => !value); }} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#e3dbcf] bg-[#FAF7F0] text-lg text-[#344B3C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344B3C] md:hidden">☰</button>
        <button type="button" aria-label={collapsed ? "Mở rộng menu" : "Thu gọn menu"} onClick={() => setCollapsed((value) => !value)} className="hidden h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#e3dbcf] text-[#344B3C] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344B3C] md:grid">☰</button>
      </div>
      <nav aria-label="Điều hướng quản trị" className={`${mobileOpen ? "grid" : "hidden"} mt-5 grid-cols-2 gap-2 md:mt-9 md:grid-cols-1`}>
        {sections.map((section) => {
          const current = currentPath === section.href || (section.href !== "/admin" && currentPath.startsWith(`${section.href}/`));
          return <a key={section.href} href={section.href} aria-current={current ? "page" : undefined} aria-label={section.label}
            className={`flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344B3C] ${current ? "bg-[#344B3C] text-white" : "text-[#514d47] hover:bg-[#EDE4D8]"}`}>
            <span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center text-lg">{section.icon}</span><span className={collapsed ? "md:sr-only" : ""}>{section.label}</span>
          </a>;
        })}
      </nav>
      <div className="mt-5 flex items-center justify-between gap-3 border-t border-[#eee8df] pt-4 md:mt-8 md:block">
        <div className="min-w-0"><p className={`truncate text-sm font-medium text-[#302B26] ${collapsed ? "md:sr-only" : ""}`}>{user.fullName}</p><p className={`mt-1 text-xs text-[#716b64] ${collapsed ? "md:sr-only" : ""}`}>Quản trị viên</p></div>
        <button type="button" onClick={() => void logout()} className="min-h-10 rounded-lg px-2 text-sm text-[#8c4f55] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344B3C] md:mt-3">Đăng xuất</button>
      </div>
    </aside>
    <main className="min-w-0 flex-1 px-4 py-7 sm:px-7 sm:py-9 lg:px-10">
      {children ?? <><p className="text-xs font-medium uppercase tracking-[.18em] text-[#8c4f55]">Không gian quản trị</p><h1 className="section-title my-3 text-4xl">Tổng quan</h1><p className="max-w-2xl text-base leading-7 text-[#716b64]">Những con số và đơn hàng mới nhất giúp bạn biết cửa hàng đang cần được chăm chút ở đâu.</p></>}
      {error && <p role="alert" className="mt-5 rounded-xl border border-[#e8c5c5] bg-white p-4 text-sm text-[#8c4f55]">{error}</p>}
    </main>
  </div>;
}
