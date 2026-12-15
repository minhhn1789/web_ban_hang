import { useEffect, useState } from "react";
import { getAuthState, type AuthState } from "../services/api";
import { logoutAndClearAuth } from "../services/logout";
import { readCart, subscribeToCart } from "../services/cart";

export function StoreHeader() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  const [count, setCount] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    const updateCount = (userId: number | null) => setCount(readCart(userId).reduce((sum, line) => sum + line.quantity, 0));
    const onCartChange = () => updateCount(auth?.user?.role === "CUSTOMER" ? auth.user.id : null);
    const onAuthChange = (event: Event) => {
      const next = (event as CustomEvent<AuthState | null>).detail ?? null;
      if (active) { setAuth(next); updateCount(next?.user?.role === "CUSTOMER" ? next.user.id : null); }
    };
    void getAuthState().then((value) => { if (active) { setAuth(value); updateCount(value.user?.role === "CUSTOMER" ? value.user.id : null); } }).catch(() => { if (active) updateCount(null); });
    window.addEventListener("nha-hoa:auth-change", onAuthChange);
    const unsubscribe = subscribeToCart(onCartChange);
    return () => { active = false; window.removeEventListener("nha-hoa:auth-change", onAuthChange); unsubscribe(); };
  }, [auth?.user?.id]);

  async function logout() {
    setError("");
    await logoutAndClearAuth(auth, (value) => {
      setAuth(value);
      window.dispatchEvent(new CustomEvent("nha-hoa:auth-change", { detail: value }));
    }, setError, "Không thể đăng xuất. Vui lòng thử lại.");
  }

  return <header className="border-b border-[#253d31]/10 bg-[#f8f5ef]">
    <nav className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-5 py-4 sm:py-5" aria-label="Điều hướng chính">
      <a href="/" className="font-serif text-2xl" aria-label="Nhà Hoa, trang chủ">Nhà Hoa</a>
      <div className="flex items-center gap-3 text-sm sm:gap-6">
        <a className="underline underline-offset-4" href="/products">Tìm hoa</a>
        <a className="relative inline-flex min-h-11 items-center gap-2" href="/cart" aria-label={`Giỏ hàng, ${count} sản phẩm`}>
          <span aria-hidden="true">Giỏ</span><span className="inline-grid min-h-6 min-w-6 place-items-center rounded-full bg-[#253d31] px-1.5 text-xs text-white" aria-hidden="true">{count}</span>
        </a>
        {auth?.user?.role === "CUSTOMER" ? <><a className="hidden sm:inline" href="/account">Tài khoản</a><button type="button" onClick={() => void logout()} className="underline">Đăng xuất</button></> : <a href="/login">Đăng nhập</a>}
      </div>
    </nav>
    {error && <p role="alert" className="mx-auto max-w-7xl px-5 pb-3 text-sm text-[#a25360]">{error}</p>}
  </header>;
}
