import { createRoot } from "react-dom/client";
import { Home } from "./pages/Home";
import { LoginPlaceholder } from "./pages/LoginPlaceholder";
import { Register } from "./pages/Register";
import "./style.css";

const path = window.location.pathname.replace(/\/$/, "") || "/";
document.title = path === "/register" ? "Nhà Hoa · Đăng ký" : path === "/login" ? "Nhà Hoa · Đăng nhập" : "Nhà Hoa";
createRoot(document.getElementById("root")!).render(path === "/register" ? <Register /> : path === "/login" ? <LoginPlaceholder /> : <Home />);
