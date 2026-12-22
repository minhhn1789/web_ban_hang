import { createRoot } from "react-dom/client";
import { Home } from "./pages/Home";
import { Login } from "./pages/Login";
import { Register } from "./pages/Register";
import { Account } from "./pages/Account";
import { AdminPage } from "./pages/Admin";
import { Products } from "./pages/Products";
import { ProductDetail } from "./pages/ProductDetail";
import { Cart } from "./pages/Cart";
import { Checkout } from "./pages/Checkout";
import { OrderSuccess } from "./pages/OrderSuccess";
import { CustomerOrders } from "./pages/CustomerOrders";
import { NotFound } from "./pages/NotFound";
import "./style.css";

const path = window.location.pathname.replace(/\/$/, "") || "/";

const categoriesPage = path === "/admin/categories";
const shippingPage = path === "/admin/shipping";
const productsPage = path === "/admin/products";
const productCreatePage = path === "/admin/products/create";
const productEditMatch = path.match(/^\/admin\/products\/([1-9]\d*)\/edit$/);
const adminOrderMatch = path.match(/^\/admin\/orders\/([1-9]\d*)$/);
const customerIdMatch = path.match(/^\/admin\/customers\/([1-9]\d*)$/);
const customersPage = path === "/admin/customers";
const adminPage = path === "/admin/login" || path === "/admin" || categoriesPage || shippingPage || productsPage || productCreatePage || Boolean(productEditMatch) || path === "/admin/orders" || Boolean(adminOrderMatch) || customersPage || Boolean(customerIdMatch);
const productDetailMatch = path.match(/^\/products\/([1-9]\d*)$/);
const orderSuccessMatch = path.match(/^\/orders\/([1-9]\d*)\/success$/);
const customerOrderMatch = path.match(/^\/account\/orders\/([1-9]\d*)$/);
const adminNotFound = path.startsWith("/admin/") && !adminPage;
document.title = path === "/admin/login" ? "Nhà Hoa · Đăng nhập quản trị" : customersPage || customerIdMatch ? "Nhà Hoa · Khách hàng" : categoriesPage ? "Nhà Hoa · Danh mục" : shippingPage ? "Nhà Hoa · Phí giao" : adminPage ? "Nhà Hoa · Quản trị" : path === "/products" ? "Nhà Hoa · Mẫu hoa" : productDetailMatch ? "Nhà Hoa · Chi tiết mẫu hoa" : path === "/cart" ? "Nhà Hoa · Giỏ hàng" : path === "/checkout" ? "Nhà Hoa · Thanh toán COD" : path === "/register" ? "Nhà Hoa · Đăng ký" : path === "/login" ? "Nhà Hoa · Đăng nhập" : path === "/account" ? "Nhà Hoa · Hồ sơ" : path === "/" ? "Nhà Hoa" : adminNotFound ? "Nhà Hoa · Không tìm thấy trang quản trị" : "Nhà Hoa · Không tìm thấy trang";
createRoot(document.getElementById("root")!).render(
  adminPage ? <AdminPage loginPage={path === "/admin/login"} categoriesPage={categoriesPage} shippingPage={shippingPage} productsPage={productsPage} productCreatePage={productCreatePage} productEditId={productEditMatch ? Number(productEditMatch[1]) : undefined} ordersPage={path === "/admin/orders"} orderId={adminOrderMatch ? Number(adminOrderMatch[1]) : undefined} customersPage={customersPage} customerId={customerIdMatch ? Number(customerIdMatch[1]) : undefined} />
    : adminNotFound ? <NotFound admin />
    : path === "/register" ? <Register />
    : path === "/login" ? <Login />
      : path === "/account" ? <Account />
      : path === "/account/orders" ? <CustomerOrders />
      : customerOrderMatch ? <CustomerOrders orderId={Number(customerOrderMatch[1])} />
      : path === "/cart" ? <Cart />
      : path === "/checkout" ? <Checkout />
      : orderSuccessMatch ? <OrderSuccess orderId={Number(orderSuccessMatch[1])} />
      : path === "/products" ? <Products />
      : productDetailMatch ? <ProductDetail productId={Number(productDetailMatch[1])} />
      : path === "/" ? <Home /> : (
          <NotFound />
        ),
);
