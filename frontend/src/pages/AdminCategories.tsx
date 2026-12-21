import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  createAdminCategory, getAdminCategories, RequestError, updateAdminCategory,
  type AdminAuthState, type Category,
} from "../services/api";

type Props = { auth: AdminAuthState };

export function AdminCategories({ auth }: Props) {
  const [items, setItems] = useState<Category[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [visibility, setVisibility] = useState("all");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [successMessage, setSuccessMessage] = useState("");
  const [editing, setEditing] = useState<Category | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [confirming, setConfirming] = useState<Category | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [name, setName] = useState("");
  const [visible, setVisible] = useState(true);
  const [formError, setFormError] = useState("");
  const [fieldError, setFieldError] = useState("");
  const [saving, setSaving] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (dialogOpen && !dialog.open) dialog.showModal();
    if (!dialogOpen && dialog.open) dialog.close();
  }, [dialogOpen]);
  useEffect(() => {
    const dialog = confirmRef.current;
    if (!dialog) return;
    if (confirmOpen && !dialog.open) dialog.showModal();
    if (!confirmOpen && dialog.open) dialog.close();
  }, [confirmOpen]);

  async function load() {
    setLoading(true);
    setLoadError("");
    try {
      const result = await getAdminCategories({ q: search, page, ...(visibility === "all" ? {} : { visible: visibility === "visible" }) });
      setItems(result.items);
      setTotal(result.total);
      setTotalPages(result.totalPages);
    } catch (cause) {
      setLoadError(cause instanceof RequestError ? cause.message : "Không thể tải danh mục. Vui lòng thử lại.");
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [search, visibility, page]);

  function openCreate() {
    setEditing(null); setName(""); setVisible(true); setFormError(""); setFieldError(""); setDialogOpen(true);
  }
  function openEdit(category: Category) {
    setEditing(category); setName(category.name); setVisible(category.isVisible); setFormError(""); setFieldError(""); setDialogOpen(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(""); setFieldError("");
    const normalized = name.trim();
    if (normalized.length < 2 || normalized.length > 100) {
      setFieldError("Tên danh mục phải có từ 2 đến 100 ký tự sau khi bỏ khoảng trắng thừa.");
      return;
    }
    setSaving(true);
    try {
      const action = editing ? "đã cập nhật" : "đã tạo";
      if (editing) await updateAdminCategory(editing.id, { name: normalized }, auth.csrfToken);
      else await createAdminCategory({ name: normalized, isVisible: visible }, auth.csrfToken);
      setDialogOpen(false);
      setSuccessMessage(`Danh mục ${action} thành công.`);
      await load();
    } catch (cause) {
      if (cause instanceof RequestError) {
        setFormError(cause.message);
        setFieldError(cause.apiError.fields?.name ?? "");
      } else setFormError("Không thể lưu danh mục. Vui lòng thử lại.");
    } finally { setSaving(false); }
  }

  async function changeVisibility() {
    if (!confirming) return;
    setSaving(true);
    setFormError("");
    try {
      await updateAdminCategory(confirming.id, { isVisible: !confirming.isVisible }, auth.csrfToken);
      setSuccessMessage(`Đã ${confirming.isVisible ? "ẩn" : "hiện"} danh mục thành công.`);
      setConfirmOpen(false); setConfirming(null);
      await load();
    } catch (cause) {
      setFormError(cause instanceof RequestError ? cause.message : "Không thể cập nhật trạng thái danh mục.");
    } finally { setSaving(false); }
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setPage(1); setSearch(query.trim());
  }

  return <>
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs uppercase tracking-[.2em] text-[#a25360]">Cửa hàng</p>
        <h1 className="my-3 text-4xl">Danh mục</h1>
        <p className="text-sm text-[#55665d]">Ẩn danh mục sẽ ngừng hiển thị các mẫu thuộc nhóm này.</p></div>
      <button type="button" onClick={openCreate} className="rounded-xl bg-[#253d31] px-5 py-3 font-medium text-white transition hover:bg-[#334d3f]">Thêm danh mục</button>
    </header>

    <section aria-label="Danh sách danh mục" className="mt-8 rounded-2xl border border-[#e3e4dc] bg-white p-4 sm:p-6">
      <form onSubmit={submitSearch} className="mb-5 flex flex-col gap-3 lg:flex-row">
        <label className="sr-only" htmlFor="category-search">Tìm theo tên hoặc mã danh mục</label>
        <input id="category-search" value={query} maxLength={100} onChange={(event) => setQuery(event.target.value)} placeholder="Tìm tên hoặc mã DM…"
          className="min-w-0 flex-1 rounded-xl border border-[#d8ddd8] bg-[#fffdfa] px-4 py-3 outline-none focus:border-[#253d31] focus:ring-2 focus:ring-[#253d31]/15" />
        <label className="sr-only" htmlFor="category-visibility">Lọc trạng thái hiển thị</label>
        <select id="category-visibility" value={visibility} onChange={(event) => { setVisibility(event.target.value); setPage(1); }}
          className="rounded-xl border border-[#d8ddd8] bg-[#fffdfa] px-4 py-3 outline-none focus:ring-2 focus:ring-[#253d31]/15">
          <option value="all">Tất cả trạng thái</option><option value="visible">Đang hiển thị</option><option value="hidden">Đang ẩn</option>
        </select>
        <button className="rounded-xl border border-[#253d31] px-5 py-3 font-medium hover:bg-[#f8f5ef]">Tìm kiếm</button>
      </form>

      {successMessage && <p role="status" className="mb-4 text-sm text-[#31764e]">{successMessage}</p>}
      {loading ? <p role="status" className="py-12 text-center text-sm text-[#55665d]">Đang tải danh mục…</p>
        : loadError ? <div className="py-12 text-center"><p role="alert" className="text-sm text-[#a25360]">{loadError}</p>
          <button type="button" onClick={() => void load()} className="mt-4 rounded-lg border px-4 py-2 text-sm">Thử lại</button></div>
          : items.length === 0 ? <p className="py-12 text-center text-sm text-[#55665d]">Chưa có danh mục phù hợp.</p>
            : <div className="overflow-x-auto rounded-xl border border-[#e7e8e2]">
              <table className="w-full min-w-[620px] text-left text-sm">
                <thead className="bg-[#f8f5ef] text-xs uppercase tracking-wide text-[#55665d]"><tr>
                  <th className="px-4 py-3 font-medium">Mã danh mục</th><th className="px-4 py-3 font-medium">Tên</th>
                  <th className="px-4 py-3 font-medium">Trạng thái</th><th className="px-4 py-3 text-right font-medium">Thao tác</th>
                </tr></thead>
                <tbody className="divide-y divide-[#e7e8e2]">{items.map((category) => <tr key={category.id}>
                  <td className="px-4 py-4 font-mono text-xs">{category.code}</td><td className="px-4 py-4 font-medium">{category.name}</td>
                  <td className="px-4 py-4"><span className={category.isVisible ? "text-[#31764e]" : "text-[#856223]"}>{category.isVisible ? "Đang hiển thị" : "Đang ẩn"}</span></td>
                  <td className="px-4 py-4 text-right"><button type="button" onClick={() => openEdit(category)} className="rounded-lg px-3 py-2 underline underline-offset-4">Sửa</button>
                    <button type="button" onClick={() => { setConfirming(category); setFormError(""); setConfirmOpen(true); }} className="rounded-lg px-3 py-2 text-[#a25360] underline underline-offset-4">
                      {category.isVisible ? "Ẩn" : "Hiện"}</button></td>
                </tr>)}</tbody>
              </table>
            </div>}

      {!loading && !loadError && total > 0 && <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
        <p className="text-[#55665d]">{total} danh mục · Trang {page}/{Math.max(totalPages, 1)}</p>
        <div className="flex gap-2"><button type="button" disabled={page <= 1} onClick={() => setPage((current) => current - 1)} className="rounded-lg border px-4 py-2 disabled:opacity-40">Trước</button>
          <button type="button" disabled={page >= totalPages} onClick={() => setPage((current) => current + 1)} className="rounded-lg border px-4 py-2 disabled:opacity-40">Tiếp</button></div>
      </div>}
    </section>

    <dialog ref={dialogRef} onClose={() => setDialogOpen(false)} aria-labelledby="category-dialog-title" className="m-auto w-[min(94vw,34rem)] rounded-2xl p-0 text-[#253d31] shadow-2xl backdrop:bg-[#17251d]/45">
      <form onSubmit={save} noValidate className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-3"><div><p className="text-xs uppercase tracking-[.18em] text-[#a25360]">Danh mục</p>
          <h2 id="category-dialog-title" className="mt-2 text-2xl font-medium">{editing ? "Sửa danh mục" : "Thêm danh mục"}</h2></div>
          <button type="button" aria-label="Đóng hộp thoại" onClick={() => setDialogOpen(false)} className="rounded-lg px-3 py-2 text-xl">×</button></div>
        {editing && <p className="mt-5 font-mono text-xs text-[#55665d]">Mã {editing.code}</p>}
        <div className="mt-5"><label htmlFor="category-name" className="mb-2 block text-sm font-medium">Tên danh mục</label>
          <input id="category-name" autoFocus value={name} maxLength={100} onChange={(event) => setName(event.target.value)} aria-invalid={Boolean(fieldError)} aria-describedby={fieldError ? "category-name-error" : undefined}
            className="w-full rounded-xl border border-[#d8ddd8] bg-[#fffdfa] px-4 py-3 outline-none focus:border-[#253d31] focus:ring-2 focus:ring-[#253d31]/15" />
          <p className="mt-1 text-xs text-[#68776e]">Từ 2 đến 100 ký tự.</p>
          {fieldError && <p id="category-name-error" role="alert" className="mt-2 text-sm text-[#a25360]">{fieldError}</p>}</div>
        {!editing && <label className="mt-5 flex items-center gap-3 text-sm"><input type="checkbox" checked={visible} onChange={(event) => setVisible(event.target.checked)} className="size-4 accent-[#253d31]" />Hiển thị danh mục ngay</label>}
        {formError && <p role="alert" className="mt-4 text-sm text-[#a25360]">{formError}</p>}
        <div className="mt-7 flex justify-end gap-3"><button type="button" onClick={() => setDialogOpen(false)} className="rounded-xl border px-4 py-3">Hủy</button>
          <button type="submit" disabled={saving} className="rounded-xl bg-[#253d31] px-5 py-3 font-medium text-white disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu danh mục"}</button></div>
      </form>
    </dialog>

    <dialog ref={confirmRef} onClose={() => setConfirmOpen(false)} aria-labelledby="category-confirm-title" className="m-auto w-[min(94vw,30rem)] rounded-2xl p-0 text-[#253d31] shadow-2xl backdrop:bg-[#17251d]/45">
      <div className="p-6 sm:p-8"><p className="text-xs uppercase tracking-[.18em] text-[#a25360]">Xác nhận</p>
        <h2 id="category-confirm-title" className="mt-2 text-2xl font-medium">{confirming?.isVisible ? "Ẩn danh mục này?" : "Hiện danh mục này?"}</h2>
        <p className="mt-3 text-sm leading-6 text-[#55665d]">{confirming?.isVisible
          ? `Các mẫu trong “${confirming.name}” sẽ không còn xuất hiện trong cửa hàng. Trạng thái hiển thị riêng của từng mẫu được giữ nguyên.`
          : `“${confirming?.name}” sẽ xuất hiện lại trong cửa hàng; trạng thái riêng của từng mẫu vẫn được giữ nguyên.`}</p>
        {formError && <p role="alert" className="mt-4 text-sm text-[#a25360]">{formError}</p>}
        <div className="mt-7 flex justify-end gap-3"><button type="button" onClick={() => setConfirmOpen(false)} className="rounded-xl border px-4 py-3">Quay lại</button>
          <button type="button" disabled={saving} onClick={() => void changeVisibility()} className="rounded-xl bg-[#253d31] px-5 py-3 font-medium text-white disabled:opacity-50">{saving ? "Đang cập nhật…" : confirming?.isVisible ? "Ẩn danh mục" : "Hiện danh mục"}</button></div>
      </div>
    </dialog>
  </>;
}
