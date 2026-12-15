export function LoginPlaceholder() {
  const registered = sessionStorage.getItem("nh-registration-success") === "1";
  if (registered) sessionStorage.removeItem("nh-registration-success");
  return (
    <main className="min-h-svh bg-[#f8f5ef] px-5 py-10 text-[#253d31] sm:grid sm:place-items-center">
      <section className="mx-auto w-full max-w-lg rounded-3xl bg-white p-6 text-center shadow-sm sm:p-10">
        <a className="text-sm text-[#55665d] underline-offset-4 hover:underline" href="/">← Nhà Hoa</a>
        <p className="mt-8 text-xs uppercase tracking-[.22em] text-[#a25360]">Tài khoản khách hàng</p>
        <h1 className="my-4 text-4xl">Đăng nhập</h1>
        <p role="status" className="text-sm leading-6 text-[#55665d]">
          {registered
            ? "Tài khoản của bạn đã được tạo thành công. Trang đăng nhập đang được hoàn thiện."
            : "Trang đăng nhập đang được hoàn thiện."}
        </p>
        <a className="mt-8 inline-block rounded-xl bg-[#253d31] px-5 py-3 text-sm font-medium text-white" href="/register">Tạo tài khoản khác</a>
      </section>
    </main>
  );
}
