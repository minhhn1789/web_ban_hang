import { useEffect, useState } from "react";
import { getPublicCategories, getStoreProducts, RequestError, type PublicCategory, type StoreProduct } from "../services/api";

const initial = new URLSearchParams(window.location.search);
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

function writeUrl(values: { q: string; categoryId: string; minPrice: string; maxPrice: string; sort: string; page: number }) {
  const params = new URLSearchParams();
  if (values.q) params.set("q", values.q);
  if (values.categoryId) params.set("categoryId", values.categoryId);
  if (values.minPrice) params.set("minPrice", values.minPrice);
  if (values.maxPrice) params.set("maxPrice", values.maxPrice);
  if (values.sort !== "newest") params.set("sort", values.sort);
  if (values.page > 1) params.set("page", String(values.page));
  window.history.replaceState(null, "", `/products${params.size ? `?${params}` : ""}`);
}

export function Products() {
  const [items, setItems] = useState<StoreProduct[]>([]);
  const [query, setQuery] = useState(initial.get("q") ?? "");
  const [search, setSearch] = useState(initial.get("q") ?? "");
  const [categoryId, setCategoryId] = useState(initial.get("categoryId") ?? "");
  const [minPrice, setMinPrice] = useState(initial.get("minPrice") ?? "");
  const [maxPrice, setMaxPrice] = useState(initial.get("maxPrice") ?? "");
  const [sort, setSort] = useState(initial.get("sort") ?? "newest");
  const [page, setPage] = useState(Math.max(1, Number(initial.get("page")) || 1));
  const [meta, setMeta] = useState({ total: 0, totalPages: 0 });
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [categoriesError, setCategoriesError] = useState("");
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState("loading"); setMessage("");
    getStoreProducts({ q: search, categoryId: categoryId ? Number(categoryId) : undefined, minPrice: minPrice ? Number(minPrice) : undefined, maxPrice: maxPrice ? Number(maxPrice) : undefined, sort: sort as "newest" | "priceAsc" | "priceDesc", page }, controller.signal)
      .then((result) => { setItems(result.items); setMeta({ total: result.total, totalPages: result.totalPages }); setState("ready"); })
      .catch((error: unknown) => { if (controller.signal.aborted) return; setMessage(error instanceof RequestError ? error.message : "Không thể tải mẫu hoa. Vui lòng thử lại."); setState("error"); });
    return () => controller.abort();
  }, [search, categoryId, minPrice, maxPrice, sort, page]);

  async function loadCategories() {
    setCategoriesError("");
    try { setCategories(await getPublicCategories()); }
    catch { setCategoriesError("Không thể tải danh mục. Vui lòng thử lại."); }
  }

  useEffect(() => { void loadCategories(); }, []);

  function update(next: Partial<{ q: string; categoryId: string; minPrice: string; maxPrice: string; sort: string }>) {
    const values = { q: search, categoryId, minPrice, maxPrice, sort, ...next };
    setSearch(values.q); setCategoryId(values.categoryId); setMinPrice(values.minPrice); setMaxPrice(values.maxPrice); setSort(values.sort); setPage(1);
    writeUrl({ ...values, page: 1 });
  }

  function clearFilters() {
    setQuery("");
    update({ q: "", categoryId: "", minPrice: "", maxPrice: "", sort: "newest" });
  }

  return <main className="min-h-svh bg-[#f8f5ef] text-[#253d31]">
    <header className="border-b border-[#253d31]/10 bg-[#f8f5ef]"><nav className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5" aria-label="Điều hướng chính"><a href="/" className="font-serif text-2xl">Nhà Hoa</a><div className="flex gap-5 text-sm"><a className="underline underline-offset-4" href="/products">Mẫu hoa</a><a href="/login">Tài khoản</a></div></nav></header>
    <section className="mx-auto max-w-7xl px-5 pb-8 pt-12" aria-labelledby="products-title"><p className="text-xs uppercase tracking-[.2em] text-[#a25360]">Bộ sưu tập Nhà Hoa</p><h1 id="products-title" className="my-3 text-4xl md:text-6xl">Chọn hoa gửi lời thương</h1><p className="max-w-xl text-sm leading-6 text-[#55665d]">Mỗi mẫu được chuẩn bị theo đúng thiết kế trong ảnh. Chọn bó hoa phù hợp với dịp bạn muốn gửi gắm.</p></section>
    <section className="mx-auto max-w-7xl px-5 pb-16" aria-label="Danh sách mẫu hoa">
      <form className="mb-8 grid gap-3 rounded-2xl border border-[#253d31]/10 bg-white p-4 md:grid-cols-2 xl:grid-cols-5" onSubmit={(event) => { event.preventDefault(); update({ q: query }); }}>
        <label className="text-sm">Tìm tên hoa<input value={query} onChange={(event) => setQuery(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] px-3" placeholder="Ví dụ: hoa hồng" /></label>
        <label className="text-sm">Danh mục<select value={categoryId} onChange={(event) => update({ categoryId: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] bg-white px-3"><option value="">Tất cả danh mục</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-sm">Giá từ<input type="number" min="0" value={minPrice} onChange={(event) => update({ minPrice: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] px-3" /></label>
        <label className="text-sm">Giá đến<input type="number" min="0" value={maxPrice} onChange={(event) => update({ maxPrice: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] px-3" /></label>
        <label className="text-sm">Sắp xếp<select value={sort} onChange={(event) => update({ sort: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] bg-white px-3"><option value="newest">Mới nhất</option><option value="priceAsc">Giá thấp đến cao</option><option value="priceDesc">Giá cao đến thấp</option></select></label>
        <div className="flex flex-wrap gap-3 md:col-span-2 xl:col-span-5">
          <button className="min-h-11 rounded-xl bg-[#253d31] px-5 text-sm font-medium text-white">Tìm mẫu hoa</button>
          {(search || categoryId || minPrice || maxPrice || sort !== "newest" || page > 1 || query) && <button type="button" onClick={clearFilters} className="min-h-11 rounded-xl border border-[#d8ddd8] px-5 text-sm font-medium text-[#253d31]">Xóa bộ lọc</button>}
        </div>
      </form>
      {categoriesError && <p role="alert" className="mb-4 text-sm text-[#a25360]">{categoriesError}<button type="button" className="ml-2 underline" onClick={() => void loadCategories()}>Thử tải lại danh mục</button></p>}
      <p className="mb-4 text-sm text-[#55665d]">{meta.total} mẫu hoa</p>
      {state === "loading" && <p role="status" className="py-12 text-center">Đang tải mẫu hoa…</p>}
      {state === "error" && <div role="alert" className="rounded-2xl bg-white p-8 text-center"><p>{message}</p><button className="mt-3 underline" onClick={() => window.location.reload()}>Thử tải lại</button></div>}
      {state === "ready" && items.length === 0 && <div className="rounded-2xl bg-white p-12 text-center"><h2 className="font-serif text-2xl">Chưa có mẫu hoa phù hợp</h2><p className="mt-2 text-sm text-[#55665d]">Thử thay đổi từ khóa hoặc bộ lọc.</p></div>}
      {state === "ready" && items.length > 0 && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{items.map((item) => <a key={item.id} href={`/products/${item.id}`} className="group block overflow-hidden rounded-2xl bg-white transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a25360]"><div className="relative aspect-[4/5] overflow-hidden bg-[#eee9df]"><img src={item.imageUrl} alt={item.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />{!item.inStock && <span className="absolute left-3 top-3 rounded-full bg-[#253d31] px-3 py-1.5 text-xs text-white">Hết hàng</span>}</div><div className="p-4"><p className="text-xs text-[#69786f]">{item.category.name}</p><h2 className="mt-1 font-medium">{item.name}</h2><p className="mt-2 text-sm font-medium">{money.format(item.price)}</p></div></a>)}</div>}
      {state === "ready" && meta.totalPages > 1 && <nav aria-label="Phân trang mẫu hoa" className="mt-8 flex items-center justify-center gap-4"><button disabled={page <= 1} onClick={() => { const next = page - 1; setPage(next); writeUrl({ q: search, categoryId, minPrice, maxPrice, sort, page: next }); }} className="min-h-11 rounded-xl border border-[#d8ddd8] px-4 disabled:opacity-40">Trước</button><span>Trang {page} / {meta.totalPages}</span><button disabled={page >= meta.totalPages} onClick={() => { const next = page + 1; setPage(next); writeUrl({ q: search, categoryId, minPrice, maxPrice, sort, page: next }); }} className="min-h-11 rounded-xl border border-[#d8ddd8] px-4 disabled:opacity-40">Sau</button></nav>}
    </section>
  </main>;
}
