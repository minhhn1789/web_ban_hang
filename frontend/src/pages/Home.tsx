import { useCallback, useEffect, useState } from "react";
import { getPublicCategories, getStoreProducts, RequestError, type PublicCategory, type StoreProduct } from "../services/api";
import { StoreHeader } from "../layouts/StoreHeader";

type CatalogState = "loading" | "ready" | "error";
const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

function ProductCard({ product }: { product: StoreProduct }) {
  return <a href={`/products/${product.id}`} className="group block overflow-hidden rounded-2xl bg-white shadow-[0_12px_35px_rgba(37,61,49,.07)] transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#a25360]">
    <div className="relative aspect-[4/5] overflow-hidden bg-[#eee9df]">
      <img src={product.imageUrl} alt={product.name} loading="lazy" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />
      {!product.inStock && <span className="absolute left-3 top-3 rounded-full bg-[#253d31] px-3 py-1.5 text-xs text-white">Hết hàng</span>}
    </div>
    <div className="p-4">
      <p className="text-xs text-[#69786f]">{product.category.name}</p>
      <h3 className="mt-1 font-medium">{product.name}</h3>
      <p className="mt-2 text-sm font-medium">{money.format(product.price)}</p>
    </div>
  </a>;
}

export function Home() {
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [featured, setFeatured] = useState<StoreProduct[]>([]);
  const [newest, setNewest] = useState<StoreProduct[]>([]);
  const [catalogState, setCatalogState] = useState<CatalogState>("loading");
  const [catalogError, setCatalogError] = useState("");

  const loadCatalog = useCallback(async (signal?: AbortSignal) => {
    setCatalogState("loading");
    setCatalogError("");
    try {
      const [categoryItems, featuredPage, newestPage] = await Promise.all([
        getPublicCategories(),
        getStoreProducts({ featured: true, page: 1 }, signal),
        getStoreProducts({ sort: "newest", page: 1 }, signal),
      ]);
      if (signal?.aborted) return;
      setCategories(categoryItems);
      setFeatured(featuredPage.items.slice(0, 8));
      setNewest(newestPage.items.slice(0, 8));
      setCatalogState("ready");
    } catch (cause) {
      if (signal?.aborted) return;
      setCatalogError(cause instanceof RequestError ? cause.message : "Không thể tải nội dung cửa hàng. Vui lòng thử lại.");
      setCatalogState("error");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void loadCatalog(controller.signal);
    return () => controller.abort();
  }, [loadCatalog]);

  return <main className="min-h-svh bg-[#faf7f0] text-[#302b26]">
    <StoreHeader />

    <section className="botanical-hero relative isolate overflow-hidden">
      <div className="mx-auto grid min-h-[480px] max-w-7xl items-center px-5 py-16 md:min-h-[570px] md:grid-cols-[1.1fr_.9fr] md:gap-12 md:py-20">
        <div data-enter>
          <p className="text-xs font-medium uppercase tracking-[.22em] text-[#8b5e5b]">Tiệm hoa tươi · Nhà Hoa</p>
          <h1 className="art-title my-6 max-w-2xl text-5xl leading-[1.14] text-[#344b3c] sm:text-6xl md:text-7xl">Gửi một chút dịu dàng</h1>
          <p className="max-w-lg text-base leading-7 text-[#514c45] md:text-lg">Có những điều ta muốn nói thật khẽ. Một bó hoa được chăm chút sẵn sẽ thay bạn gửi lời thương đến người mình quý.</p>
          <a href="/products" className="mt-8 inline-flex min-h-12 items-center rounded-full bg-[#344b3c] px-6 text-base font-medium text-white transition-transform hover:-translate-y-0.5 motion-reduce:transform-none motion-reduce:transition-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#8b5e5b]">Khám phá bộ sưu tập</a>
        </div>
        <div className="pointer-events-none absolute bottom-4 right-5 hidden text-right text-xs italic tracking-wide text-[#514c45]/75 md:block">Mỗi mùa hoa, một lời thương</div>
      </div>
    </section>

    {catalogState === "loading" && <p role="status" className="mx-auto max-w-7xl px-5 py-12 text-center text-sm">Đang tải mẫu hoa…</p>}
    {catalogState === "error" && <div className="mx-auto max-w-7xl px-5 py-10 text-center"><p role="alert" className="text-sm text-[#a25360]">{catalogError}</p><button type="button" onClick={() => void loadCatalog()} className="mt-3 min-h-11 rounded-full border border-[#253d31]/30 px-5 text-sm underline">Thử tải lại</button></div>}

    {catalogState === "ready" && categories.length > 0 && <section className="mx-auto max-w-7xl px-5 py-14 md:py-20" aria-labelledby="categories-title">
      <div className="rounded-3xl border border-[#344b3c]/10 bg-[#ede4d8]/70 p-6 sm:p-8"><div className="flex items-end justify-between gap-4"><div><p className="text-xs uppercase tracking-[.2em] text-[#8b5e5b]">Chọn theo dịp</p><h2 id="categories-title" className="section-title mt-2 text-3xl md:text-4xl">Danh mục hoa</h2><p className="mt-2 max-w-xl text-sm leading-6 text-[#716b64]">Từ lời chúc mừng rạng rỡ đến một lần hỏi thăm thật dịu dàng.</p></div><a href="/products" className="shrink-0 text-sm underline underline-offset-4">Xem tất cả</a></div>
      <div className="mt-7 flex flex-wrap gap-3">{categories.map((category) => <a key={category.id} href={`/products?categoryId=${category.id}`} className="inline-flex min-h-11 items-center rounded-full border border-[#344b3c]/20 bg-[#faf7f0] px-5 text-sm transition-colors hover:bg-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344b3c]">{category.name}<span className="ml-2 text-xs text-[#8b5e5b]" aria-hidden="true">↗</span></a>)}</div></div>
    </section>}

    {catalogState === "ready" && featured.length > 0 && <section className="bg-white/55 py-14 md:py-20" aria-labelledby="featured-title">
      <div className="mx-auto max-w-7xl px-5"><p className="text-xs uppercase tracking-[.2em] text-[#8b5e5b]">Được tiệm tuyển chọn</p><div className="flex items-end justify-between gap-4"><div><h2 id="featured-title" className="section-title mt-2 text-3xl md:text-4xl">Hoa nổi bật</h2><p className="mt-2 text-sm leading-6 text-[#716b64]">Những đóa hoa được chọn để thay bạn mở lời.</p></div><a href="/products" className="text-sm underline underline-offset-4">Xem tất cả</a></div>
        <div className="mt-7 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">{featured.map((product) => <ProductCard key={product.id} product={product} />)}</div>
      </div>
    </section>}

    {catalogState === "ready" && newest.length > 0 && <section className="mx-auto max-w-7xl px-5 py-14 md:py-20" aria-labelledby="newest-title">
      <div className="rounded-3xl border border-[#344b3c]/10 bg-[#e8c5c5]/25 p-6 sm:p-8"><p className="text-xs uppercase tracking-[.2em] text-[#8b5e5b]">Mới trong cửa hàng</p><div className="flex items-end justify-between gap-4"><div><h2 id="newest-title" className="section-title mt-2 text-3xl md:text-4xl">Mẫu hoa mới nhất</h2><p className="mt-2 text-sm leading-6 text-[#716b64]">Một sắc hoa mới, cho những khoảnh khắc đang chờ được nhớ.</p></div><a href="/products" className="shrink-0 text-sm underline underline-offset-4">Xem tất cả</a></div>
      <div className="mt-7 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">{newest.map((product) => <ProductCard key={product.id} product={product} />)}</div></div>
    </section>}

    {catalogState === "ready" && categories.length === 0 && featured.length === 0 && newest.length === 0 && <div className="mx-auto max-w-7xl px-5 py-16 text-center"><h2 className="font-serif text-3xl">Cửa hàng đang chuẩn bị bộ sưu tập</h2><p className="mt-3 text-sm text-[#55665d]">Bạn có thể quay lại xem hoa sau nhé.</p></div>}

    <footer className="bg-[#253d31] text-[#f8f5ef]">
      <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 md:grid-cols-[1fr_auto_auto] md:items-start">
        <div><a href="/" className="font-serif text-2xl">Nhà Hoa</a><p className="mt-3 max-w-sm text-sm leading-6 text-white/75">Những mẫu hoa được chuẩn bị sẵn, giao trong thành phố.</p></div>
        <div><h2 className="text-sm font-medium">Khám phá</h2><a className="mt-3 block min-h-11 py-2 text-sm text-white/75 underline underline-offset-4" href="/products">Bộ sưu tập</a></div>
        <div><h2 className="text-sm font-medium">Tài khoản</h2><a className="mt-3 block min-h-11 py-2 text-sm text-white/75 underline underline-offset-4" href="/login">Đăng nhập</a></div>
      </div>
      <div className="border-t border-white/15"><p className="mx-auto max-w-7xl px-5 py-4 text-xs text-white/60">© Nhà Hoa</p></div>
    </footer>
  </main>;
}
