import { useEffect, useState } from "react";
import { getPublicCategories, getStoreProducts, RequestError, type PublicCategory, type StoreProduct } from "../services/api";
import { StoreHeader } from "../layouts/StoreHeader";

const initial = new URLSearchParams(window.location.search);
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

const categoryIntroductions: Record<string, string> = {
  "sinh nhật": "Có những ngày chỉ đến một lần trong năm. Hãy để sắc hoa thay bạn gửi lời chúc mừng thật dịu dàng.",
  "kỷ niệm": "Một bó hoa dịu dàng có thể nhắc ta nhớ về những ngày tháng luôn đáng trân trọng.",
  "chúc mừng": "Tin vui càng thêm ấm áp khi được gửi kèm một bó hoa tươi thắm.",
  "chia buồn": "Khi lời an ủi khó nói thành câu, một bó hoa trang nhã giúp bạn gửi lời sẻ chia.",
  "hoa theo mùa": "Mỗi mùa mang một sắc hoa riêng. Hãy chọn bó hoa đang vào độ dịu dàng nhất.",
};

const fallbackIntroduction = "Khi hoa thay lời muốn nói, mỗi bó hoa được chăm chút để gửi đi một lời thương vừa vặn.";

function getCollectionIntroduction(category?: PublicCategory) {
  if (!category) return { title: "Chọn hoa gửi lời thương", description: fallbackIntroduction };
  const description = categoryIntroductions[category.name.trim().toLocaleLowerCase("vi-VN")] ?? fallbackIntroduction;
  return { title: category.name, description };
}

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
  const selectedCategory = categories.find(category => String(category.id) === categoryId);
  const introduction = getCollectionIntroduction(selectedCategory);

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

  return <main className="min-h-svh bg-[#faf7f0] text-[#302b26]">
    <StoreHeader />
    <section className="collection-banner relative isolate mx-5 max-w-7xl overflow-hidden rounded-3xl border border-[#344b3c]/10 px-6 py-10 sm:mx-auto sm:px-10 sm:py-14 md:px-14 md:py-16" aria-labelledby="products-title">
      <div className="relative max-w-2xl">
        <p className="text-xs font-medium uppercase tracking-[.2em] text-[#8b5e5b]">Bộ sưu tập Nhà Hoa</p>
        <h1 id="products-title" className="art-title my-3 text-4xl leading-tight text-[#344b3c] sm:text-5xl md:text-6xl">{introduction.title}</h1>
        <p className="max-w-xl text-base leading-7 text-[#514c45]">{introduction.description}</p>
      </div>
    </section>
    <section className="mx-auto max-w-7xl px-5 pb-16" aria-label="Danh sách mẫu hoa">
      <form className="collection-filters mb-8 grid gap-3 rounded-2xl border border-[#344b3c]/10 bg-white p-4 shadow-sm sm:p-5 md:grid-cols-2 xl:grid-cols-5" onSubmit={(event) => { event.preventDefault(); update({ q: query }); }}>
        <label className="text-base">Tìm tên hoa<input value={query} onChange={(event) => setQuery(event.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] px-3" placeholder="Ví dụ: hoa hồng" /></label>
        <label className="text-base">Danh mục<select value={categoryId} onChange={(event) => update({ categoryId: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] bg-white px-3"><option value="">Tất cả danh mục</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label className="text-base">Giá từ<input type="number" min="0" value={minPrice} onChange={(event) => update({ minPrice: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] px-3" /></label>
        <label className="text-base">Giá đến<input type="number" min="0" value={maxPrice} onChange={(event) => update({ maxPrice: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] px-3" /></label>
        <label className="text-base">Sắp xếp<select value={sort} onChange={(event) => update({ sort: event.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-[#d8ddd8] bg-white px-3"><option value="newest">Mới nhất</option><option value="priceAsc">Giá thấp đến cao</option><option value="priceDesc">Giá cao đến thấp</option></select></label>
        <div className="flex flex-wrap gap-3 md:col-span-2 xl:col-span-5">
          <button className="min-h-11 rounded-xl bg-[#344b3c] px-5 text-base font-medium text-white">Tìm mẫu hoa</button>
          {(search || categoryId || minPrice || maxPrice || sort !== "newest" || page > 1 || query) && <button type="button" onClick={clearFilters} className="min-h-11 rounded-xl border border-[#d8ddd8] px-5 text-base font-medium text-[#344b3c]">Xóa bộ lọc</button>}
        </div>
      </form>
      {categoriesError && <p role="alert" className="mb-4 text-sm text-[#a25360]">{categoriesError}<button type="button" className="ml-2 underline" onClick={() => void loadCategories()}>Thử tải lại danh mục</button></p>}
      <p className="mb-4 text-base text-[#716b64]">{meta.total} mẫu hoa</p>
      {state === "loading" && <p role="status" className="py-12 text-center">Đang tải mẫu hoa…</p>}
      {state === "error" && <div role="alert" className="rounded-2xl bg-white p-8 text-center"><p>{message}</p><button className="mt-3 underline" onClick={() => window.location.reload()}>Thử tải lại</button></div>}
      {state === "ready" && items.length === 0 && <div className="rounded-2xl bg-white p-12 text-center"><h2 className="font-serif text-2xl">Chưa có mẫu hoa phù hợp</h2><p className="mt-2 text-sm text-[#55665d]">Thử thay đổi từ khóa hoặc bộ lọc.</p></div>}
      {state === "ready" && items.length > 0 && <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{items.map((item) => <a key={item.id} href={`/products/${item.id}`} className="group block overflow-hidden rounded-2xl border border-[#344b3c]/10 bg-white transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344b3c]"><div className="relative aspect-[4/5] overflow-hidden bg-[#ede4d8]"><img src={item.imageUrl} alt={item.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />{!item.inStock && <span className="absolute left-3 top-3 rounded-full bg-[#344b3c] px-3 py-1.5 text-xs text-white">Hết hàng</span>}</div><div className="p-4"><p className="text-xs text-[#716b64]">{item.category.name}</p><h2 className="product-title mt-1 font-medium">{item.name}</h2><p className="mt-2 text-base font-medium text-[#302b26]">{money.format(item.price)}</p></div></a>)}</div>}
      {state === "ready" && meta.totalPages > 1 && <nav aria-label="Phân trang mẫu hoa" className="mt-8 flex items-center justify-center gap-4"><button disabled={page <= 1} onClick={() => { const next = page - 1; setPage(next); writeUrl({ q: search, categoryId, minPrice, maxPrice, sort, page: next }); }} className="min-h-11 rounded-xl border border-[#d8ddd8] px-4 disabled:opacity-40">Trước</button><span>Trang {page} / {meta.totalPages}</span><button disabled={page >= meta.totalPages} onClick={() => { const next = page + 1; setPage(next); writeUrl({ q: search, categoryId, minPrice, maxPrice, sort, page: next }); }} className="min-h-11 rounded-xl border border-[#d8ddd8] px-4 disabled:opacity-40">Sau</button></nav>}
    </section>
  </main>;
}
