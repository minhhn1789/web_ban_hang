import { useCallback, useEffect, useRef, useState } from "react";
import { getStatus } from "../services/health";
import { getShippingZones, type ShippingZone } from "../services/shipping-zones";

const messages = {
  loading: "Đang kiểm tra kết nối…",
  ready: "Đã kết nối PostgreSQL",
  offline: "Không thể kết nối PostgreSQL.",
  error: "Không thể kết nối máy chủ.",
};

export function Home() {
  const [status, setStatus] = useState<keyof typeof messages>("loading");
  const [zones, setZones] = useState<ShippingZone[]>([]);
  const [zonesState, setZonesState] = useState<"loading" | "ready" | "error">("loading");
  const zonesRequest = useRef<AbortController | null>(null);

  const loadZones = useCallback(async () => {
    zonesRequest.current?.abort();
    const controller = new AbortController();
    zonesRequest.current = controller;
    setZonesState("loading");
    try {
      const values = await getShippingZones(controller.signal);
      if (!controller.signal.aborted) {
        setZones(values);
        setZonesState("ready");
      }
    } catch {
      if (!controller.signal.aborted) setZonesState("error");
    }
  }, []);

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

  useEffect(() => {
    void loadZones();
    return () => zonesRequest.current?.abort();
  }, [loadZones]);

  const currency = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" });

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
        <section aria-labelledby="shipping-heading" aria-busy={zonesState === "loading"} className="mt-10">
          <h2 id="shipping-heading" className="text-xl">Phí giao theo vùng</h2>
          {zonesState === "loading" && <p role="status" className="mt-3 text-sm">Đang tải phí giao…</p>}
          {zonesState === "error" && (
            <div className="mt-3">
              <p role="alert" className="text-sm">Không thể tải phí giao. Vui lòng thử lại.</p>
              <button type="button" className="mt-3 underline" onClick={() => void loadZones()}>
                Thử tải lại phí giao
              </button>
            </div>
          )}
          {zonesState === "ready" && (
            <ul className="mt-3 grid gap-2 sm:grid-cols-3">
              {zones.map(zone => (
                <li key={zone.id} className="flex justify-between rounded-lg bg-white/70 px-4 py-3 text-sm">
                  <span className="font-medium">{zone.code}</span>
                  <span>{currency.format(zone.fee)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </section>
    </main>
  );
}
