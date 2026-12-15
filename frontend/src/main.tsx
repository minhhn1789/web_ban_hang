import { createRoot } from "react-dom/client";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { Account } from "./pages/Account";
import "./style.css";

const path = window.location.pathname.replace(/\/$/, "") || "/";
document.title = path === "/register" ? "Nhà Hoa · Đăng ký" : path === "/login" ? "Nhà Hoa · Đăng nhập" : path === "/account" ? "Nhà Hoa · Hồ sơ" : path === "/" ? "Nhà Hoa" : "Nhà Hoa · Không tìm thấy trang";
createRoot(document.getElementById("root")!).render(
  path === "/register" ? <Register />
    : path === "/login" ? <Login />
      : path === "/account" ? <Account />
      : path === "/" ? <Home /> : (
          <main className="grid min-h-svh place-items-center bg-[#f8f5ef] px-5 text-center text-[#253d31]">
            <section>
              <p className="text-xs uppercase tracking-[.22em] text-[#a25360]">404</p>
              <h1 className="my-3 text-4xl">Không tìm thấy trang</h1>
              <a className="text-sm underline" href="/">Về trang chủ</a>
            </section>
          </main>
        ),
);
