import { useEffect, useState } from "react";
import { getStatus } from "../services/health";

const messages = {
  loading: "Đang kiểm tra kết nối…",
  ready: "Đã kết nối PostgreSQL",
  offline: "Không thể kết nối PostgreSQL.",
  error: "Không thể kết nối máy chủ.",
};

export function Home() {
  const [status, setStatus] = useState<keyof typeof messages>("loading");

  useEffect(() => {
    const controller = new AbortController();
    let timer: number;
    async function check() {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]);
      const result = await getStatus(signal).catch(() => "error" as const);
      if (controller.signal.aborted) return;
      setStatus(result);
      timer = window.setTimeout(check, 5000);
    }
    void check();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  return (
    <main className="grid min-h-svh md:grid-cols-2">
      <div className="bouquet" aria-hidden="true" />
      <section className="flex flex-col justify-center px-[8vw] py-12 md:row-start-1">
        <p className="text-xs uppercase tracking-[.22em] text-[#a25360]">Tiệm hoa tươi</p>
        <h1 className="my-6 leading-tight">Nhà Hoa</h1>
        <p role="status" data-state={status} className="flex items-center gap-3">
          {messages[status]}
        </p>
        <p className="mt-3 text-sm text-[#55665d]">Tự động kiểm tra lại sau mỗi 5 giây.</p>
        <a className="mt-8 w-fit rounded-xl bg-[#253d31] px-5 py-3 text-sm font-medium text-white" href="/register">Tạo tài khoản khách hàng</a>
      </section>
    </main>
  );
}
