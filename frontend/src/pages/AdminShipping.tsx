import { useEffect, useState } from "react";
import {
  getAdminShippingZones, RequestError, updateAdminShippingFee,
  type AdminAuthState, type AdminShippingZone,
} from "../services/api";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

export function AdminShipping({ auth }: { auth: AdminAuthState }) {
  const [zones, setZones] = useState<AdminShippingZone[]>([]);
  const [fees, setFees] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [message, setMessage] = useState("");
  const [saveError, setSaveError] = useState("");

  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const current = await getAdminShippingZones();
      setZones(current);
      setFees(Object.fromEntries(current.map((zone) => [zone.id, String(zone.fee)])));
    } catch (cause) {
      setLoadError(cause instanceof RequestError ? cause.message : "Không thể tải phí giao. Vui lòng thử lại.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, []);

  async function save(zone: AdminShippingZone) {
    setMessage(""); setSaveError("");
    const value = fees[zone.id] ?? "";
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) > 2_147_483_647) {
      setSaveError(`Phí giao ${zone.code} phải là số nguyên từ 0 đến 2.147.483.647 đồng.`);
      return;
    }
    setSavingId(zone.id);
    try {
      const updated = await updateAdminShippingFee(zone.id, Number(value), auth.csrfToken);
      setZones((current) => current.map((item) => item.id === updated.id ? updated : item));
      setFees((current) => ({ ...current, [updated.id]: String(updated.fee) }));
      setMessage(`Đã lưu phí giao ${updated.code}: ${money.format(updated.fee)}. Mức phí này áp dụng cho đơn mới.`);
    } catch (cause) {
      setSaveError(cause instanceof RequestError ? cause.message : "Không thể lưu phí giao. Vui lòng thử lại.");
    } finally { setSavingId(null); }
  }

  return <>
    <header>
      <p className="text-xs font-medium uppercase tracking-[.2em] text-[#8d5b58]">Nhà Hoa · Vận hành</p>
      <h1 className="section-title my-2 text-4xl sm:text-5xl">Phí giao</h1>
      <p className="max-w-2xl text-sm leading-6 text-[#716b64]">Điều chỉnh phí cho từng vùng. Mức mới áp dụng cho đơn tạo sau khi lưu; các đơn đã chốt vẫn giữ nguyên mức phí ban đầu.</p>
    </header>

    {loading && <p role="status" className="mt-8 rounded-2xl border border-[#e1d8cc] bg-white/90 p-5">Đang tải phí giao…</p>}
    {loadError && <section className="mt-8 rounded-2xl border border-[#e1d8cc] bg-white/90 p-5" aria-label="Lỗi tải phí giao">
      <p role="alert" className="text-sm text-[#a25360]">{loadError}</p>
      <button type="button" onClick={() => void load()} className="mt-4 rounded-xl border px-4 py-2 text-sm font-medium">Thử lại</button>
    </section>}
    {!loading && !loadError && <section aria-label="Phí giao theo vùng" className="mt-8 grid gap-4 lg:grid-cols-3">
      {zones.map((zone) => <form key={zone.id} onSubmit={(event) => { event.preventDefault(); void save(zone); }} className="rounded-2xl border border-[#e1d8cc] bg-white/90 p-5 shadow-[0_16px_45px_rgba(48,43,38,.06)] transition-shadow hover:shadow-[0_20px_55px_rgba(48,43,38,.10)] sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div><h2 className="section-title text-2xl font-semibold">Vùng {zone.code}</h2><p className="mt-1 text-sm text-[#716b64]">Mã vùng giao</p></div>
          <span className="rounded-full bg-[#ede4d8] px-3 py-1 text-xs font-medium text-[#514a42]">{money.format(zone.fee)}</span>
        </div>
        <label htmlFor={`shipping-fee-${zone.code}`} className="mb-2 mt-6 block text-sm font-medium">Phí giao (VND)</label>
        <input id={`shipping-fee-${zone.code}`} name="fee" type="number" min="0" max="2147483647" step="1" inputMode="numeric" required
          value={fees[zone.id] ?? ""} onChange={(event) => setFees((current) => ({ ...current, [zone.id]: event.target.value }))}
          aria-describedby={`shipping-help-${zone.code}`} className="w-full rounded-xl border border-[#d9d0c3] bg-[#faf7f0] px-4 py-3 outline-none focus:border-[#344b3c] focus:ring-2 focus:ring-[#344b3c]/15" />
        <p id={`shipping-help-${zone.code}`} className="mt-2 text-xs text-[#716b64]">Nhập số nguyên không âm; 0 đồng được chấp nhận.</p>
        <button type="submit" disabled={savingId !== null} className="mt-5 w-full rounded-xl bg-[#344b3c] px-5 py-3 font-medium text-white transition hover:bg-[#263a2e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344b3c] disabled:cursor-wait disabled:opacity-60">
          {savingId === zone.id ? "Đang lưu…" : "Lưu phí giao"}
        </button>
      </form>)}
    </section>}
    {message && <p role="status" className="mt-5 rounded-xl border border-[#d6e0d4] bg-[#edf3eb] p-4 text-sm text-[#344b3c]">{message}</p>}
    {saveError && <p role="alert" className="mt-5 rounded-xl border border-[#e8c5c5] bg-[#fbf0f0] p-4 text-sm text-[#8d4f53]">{saveError}</p>}
  </>;
}
