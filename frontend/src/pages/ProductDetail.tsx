import { useEffect, useState } from "react";
import { getAuthState, getStoreProduct, RequestError, type StoreProductDetail } from "../services/api";
import { StoreHeader } from "../layouts/StoreHeader";
import { addToCart } from "../services/cart";
import { saveBuyNowIntent } from "../services/buy-now";

const money = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });

function ProductImage({ imageUrl, name, className = "" }: { imageUrl: string; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <div role="img" aria-label={name} className={`grid place-items-center bg-[#ede4d8] px-6 text-center text-sm text-[#716b64] ${className}`}><span>Ảnh hoa đang được cập nhật</span></div>;
  return <img src={imageUrl} alt={name} onError={() => setFailed(true)} className={className} />;
}

function ProductLinkCard({ product }: { product: StoreProductDetail["related"][number] }) {
  return <a href={`/products/${product.id}`} className="group block overflow-hidden rounded-2xl border border-[#344b3c]/10 bg-white transition-transform duration-200 hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#344b3c]">
    <div className="relative aspect-[4/5] overflow-hidden bg-[#ede4d8]"><ProductImage imageUrl={product.imageUrl} name={product.name} className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]" />{!product.inStock && <span className="absolute left-3 top-3 rounded-full bg-[#344b3c] px-3 py-1.5 text-xs text-white">Hết hàng</span>}</div>
    <div className="p-4"><p className="text-xs text-[#716b64]">{product.category.name}</p><h3 className="product-title mt-1 font-medium">{product.name}</h3><p className="mt-2 text-base font-medium text-[#302b26]">{money.format(product.price)}</p></div>
  </a>;
}

export function ProductDetail({ productId }: { productId: number }) {
  const [product, setProduct] = useState<StoreProductDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notFound, setNotFound] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [cartMessage, setCartMessage] = useState("");
  const [resumeCheckout, setResumeCheckout] = useState(false);
  const [cartIdentityReady, setCartIdentityReady] = useState(false);

  async function load(signal?: AbortSignal) {
    setLoading(true); setError(""); setNotFound(false);
    try {
      const value = await getStoreProduct(productId, signal);
      if (signal?.aborted) return;
      setProduct(value); setQuantity(1);
    } catch (cause) {
      if (signal?.aborted) return;
      setNotFound(cause instanceof RequestError && cause.status === 404);
      setError(cause instanceof RequestError ? cause.message : "Không thể tải mẫu hoa. Vui lòng thử lại.");
    } finally { if (!signal?.aborted) setLoading(false); }
  }

  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [productId]);
  useEffect(() => { void getAuthState().then(() => setCartIdentityReady(true)).catch(() => setCartMessage("Không thể kiểm tra phiên. Vui lòng tải lại trang trước khi thêm giỏ hàng.")); }, []);

  if (loading) return <main className="min-h-svh bg-[#faf7f0] px-5 py-16 text-center text-[#302b26]"><p role="status">Đang tải mẫu hoa…</p></main>;
  if (error || !product) return <main className="grid min-h-svh place-items-center bg-[#faf7f0] px-5 text-center text-[#302b26]"><section><p className="text-xs uppercase tracking-[.2em] text-[#8b5e5b]">{notFound ? "404" : "Nhà Hoa"}</p><h1 className="my-3 section-title text-3xl">{notFound ? "Không tìm thấy mẫu hoa" : "Chưa tải được mẫu hoa"}</h1><p role="alert" className="text-base text-[#716b64]">{error}</p>{!notFound && <button type="button" onClick={() => void load()} className="mt-5 min-h-11 rounded-full border border-[#344b3c]/25 px-5 text-base underline">Thử tải lại</button>}<a href="/products" className="mt-5 block text-base underline">Quay lại bộ sưu tập</a></section></main>;

  const soldOut = !product.inStock;
  function setPositiveQuantity(value: number) { setQuantity(Number.isFinite(value) ? Math.max(1, Math.floor(value)) : 1); }

  return <main className="min-h-svh bg-[#faf7f0] text-[#302b26]">
    <StoreHeader />
    <section className="mx-auto max-w-7xl px-5 pb-12 pt-6 md:pb-16">
      <nav aria-label="Đường dẫn trang" className="mb-7 text-base text-[#716b64]"><a href="/" className="underline underline-offset-4">Trang chủ</a><span className="mx-2" aria-hidden="true">/</span><a href="/products" className="underline underline-offset-4">Mẫu hoa</a><span className="mx-2" aria-hidden="true">/</span><span aria-current="page">{product.name}</span></nav>
      <div className="grid items-start gap-8 md:grid-cols-2 md:gap-12">
        <div className="overflow-hidden rounded-[2rem] border border-[#344b3c]/10 bg-[#ede4d8] shadow-[0_20px_70px_rgba(52,75,60,.10)]"><ProductImage imageUrl={product.imageUrl} name={`Ảnh hoa của ${product.name}`} className="aspect-[4/5] max-h-[760px] w-full object-cover" /></div>
        <div className="flex flex-col justify-center py-3 md:py-10">
          <p className="text-xs uppercase tracking-[.2em] text-[#8b5e5b]">{product.category.name}</p>
          <h1 className="product-title my-4 text-4xl leading-tight md:text-5xl">{product.name}</h1>
          <p className="text-3xl font-medium text-[#344b3c]">{money.format(product.price)}</p>
          <p className="mt-5 text-base leading-7 text-[#514c45]">{product.description}</p>
          <p className={`mt-6 inline-flex w-fit rounded-full px-4 py-2 text-base font-medium ${soldOut ? "bg-[#e8c5c5]/45 text-[#7b4443]" : "bg-[#344b3c]/10 text-[#344b3c]"}`} role="status">{soldOut ? "Hết hàng" : "Còn hàng"}</p>
          <fieldset disabled={soldOut} className="mt-5">
            <legend className="mb-2 text-base font-medium">Số lượng</legend>
            <div className="inline-flex items-center overflow-hidden rounded-full border border-[#344b3c]/20 bg-white">
              <button type="button" aria-label="Giảm số lượng" disabled={soldOut || quantity <= 1} onClick={() => setPositiveQuantity(quantity - 1)} className="min-h-11 min-w-11 disabled:opacity-40">−</button>
              <input type="number" min="1" step="1" aria-label="Số lượng hoa" value={quantity} disabled={soldOut} onChange={(event) => setPositiveQuantity(Number(event.target.value))} className="h-11 w-16 border-x border-[#344b3c]/10 bg-transparent text-center disabled:opacity-50" />
              <button type="button" aria-label="Tăng số lượng" disabled={soldOut} onClick={() => setPositiveQuantity(quantity + 1)} className="min-h-11 min-w-11 disabled:opacity-40">+</button>
            </div>
          </fieldset>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            <button type="button" disabled={soldOut || !cartIdentityReady} onClick={async () => {
              try {
                const state = await getAuthState();
                const userId = state.user?.role === "CUSTOMER" ? state.user.id : null;
                addToCart(userId, product.id, quantity);
                setCartMessage(`${product.name} đã được thêm vào giỏ.`);
              } catch {
                setCartMessage("Không thể kiểm tra phiên hoặc lưu giỏ hàng. Vui lòng thử lại.");
              }
            }} className="min-h-12 rounded-full bg-[#344b3c] px-5 text-base font-medium text-white transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60">Thêm vào giỏ</button>
            <button type="button" disabled={soldOut || !cartIdentityReady} onClick={async () => {
              try {
                const state = await getAuthState();
                const userId = state.user?.role === "CUSTOMER" ? state.user.id : null;
                if (!saveBuyNowIntent({ productId: product.id, quantity }, userId)) {
                  setResumeCheckout(true);
                  setCartMessage("Bạn đang có lần gửi đơn chưa rõ kết quả. Hãy tiếp tục thanh toán trước khi mua mẫu khác.");
                  return;
                }
                setResumeCheckout(false);
                window.location.assign(state.user?.role === "CUSTOMER" ? "/checkout" : "/login?next=%2Fcheckout");
              } catch {
                setResumeCheckout(false);
                setCartMessage("Không thể bắt đầu mua ngay. Vui lòng thử lại.");
              }
            }} className="min-h-12 rounded-full border border-[#344b3c]/30 px-5 text-base font-medium transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-60">Mua ngay</button>
          </div>
          <p className="mt-3 text-sm text-[#716b64]" role="status">{cartMessage || (soldOut ? "Mẫu hoa hiện đã hết hàng." : "Giá và tình trạng được cập nhật khi xem giỏ hàng.")}{resumeCheckout && <> <a className="font-medium underline" href="/checkout">Tiếp tục thanh toán</a></>}</p>
        </div>
      </div>
    </section>
    {product.related.length > 0 && <section className="mx-auto max-w-7xl px-5 pb-16 pt-6" aria-labelledby="related-title"><div className="rounded-3xl border border-[#344b3c]/10 bg-[#ede4d8]/70 p-6 sm:p-8 md:p-10"><p className="text-xs uppercase tracking-[.2em] text-[#8b5e5b]">Cùng danh mục</p><h2 id="related-title" className="section-title mt-2 text-3xl">Có thể bạn cũng thích</h2><p className="mt-2 max-w-2xl text-base leading-7 text-[#514c45]">Một vài lựa chọn cùng sắc hoa, để bạn tìm được lời gửi gắm thật vừa vặn.</p><div className="mt-7 grid grid-cols-2 gap-4 sm:gap-5 lg:grid-cols-4">{product.related.slice(0, 4).map((item) => <ProductLinkCard key={item.id} product={item} />)}</div></div></section>}
    <footer className="bg-[#344b3c] px-5 py-8 text-center text-base text-white/90"><a href="/products" className="underline underline-offset-4">Quay lại bộ sưu tập</a></footer>
  </main>;
}
