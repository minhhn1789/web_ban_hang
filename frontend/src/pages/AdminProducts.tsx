import { useEffect, useState, type FormEvent } from "react";
import {
  createAdminProduct, getAdminCategories, getAdminProduct, getAdminProducts, RequestError, updateAdminProduct,
  type AdminAuthState, type Category, type Product,
} from "../services/api";

const money = new Intl.NumberFormat("vi-VN");
const initialParams = new URLSearchParams(window.location.search);
type ProductFormField = "name" | "category" | "description" | "price" | "stock" | "image";
type ProductFieldErrors = Partial<Record<ProductFormField, string>>;
const maxProductValue = 2147483647;

function updateListUrl(filters: { q: string; categoryId: string; visible: string; outOfStock: string; page: number }) {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.categoryId) params.set("categoryId", filters.categoryId);
  if (filters.visible) params.set("visible", filters.visible);
  if (filters.outOfStock) params.set("outOfStock", filters.outOfStock);
  if (filters.page > 1) params.set("page", String(filters.page));
  const query = params.toString();
  window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
}

export function AdminProducts({ auth, createPage = false, editPage = false, productId }: { auth: AdminAuthState; createPage?: boolean; editPage?: boolean; productId?: number }) {
  const [items, setItems] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [page, setPage] = useState(() => Math.max(1, Number(initialParams.get("page")) || 1));
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [query, setQuery] = useState(() => initialParams.get("q") ?? "");
  const [search, setSearch] = useState(() => initialParams.get("q") ?? "");
  const [filterCategoryId, setFilterCategoryId] = useState(() => initialParams.get("categoryId") ?? "");
  const [filterVisible, setFilterVisible] = useState(() => ["true", "false"].includes(initialParams.get("visible") ?? "") ? initialParams.get("visible")! : "");
  const [filterOutOfStock, setFilterOutOfStock] = useState(() => ["true", "false"].includes(initialParams.get("outOfStock") ?? "") ? initialParams.get("outOfStock")! : "");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ProductFieldErrors>({});
  const [conflictError, setConflictError] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [success, setSuccess] = useState(() => new URLSearchParams(window.location.search).get("created") ?? new URLSearchParams(window.location.search).get("updated") ?? "");
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("0");
  const [image, setImage] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [isVisible, setVisible] = useState(true);
  const [isFeatured, setFeatured] = useState(false);
  const [currentProduct, setCurrentProduct] = useState<Product | null>(null);
  const [editLoading, setEditLoading] = useState(editPage);
  const [visibilitySavingId, setVisibilitySavingId] = useState<number | null>(null);

  async function loadCategories() {
    setCategoryError("");
    try {
      const first = await getAdminCategories({ page: 1 });
      const all = [...first.items];
      for (let current = 2; current <= first.totalPages; current += 1) all.push(...(await getAdminCategories({ page: current })).items);
      setCategories(all);
    } catch (cause) {
      setCategoryError(cause instanceof RequestError ? cause.message : "Không thể tải danh mục.");
    }
  }

  async function load() {
    setLoading(true); setError("");
    try {
      const result = await getAdminProducts({
        q: search, categoryId: filterCategoryId ? Number(filterCategoryId) : undefined,
        visible: filterVisible ? filterVisible === "true" : undefined,
        outOfStock: filterOutOfStock ? filterOutOfStock === "true" : undefined, page,
      });
      setItems(result.items); setTotal(result.total); setTotalPages(result.totalPages);
    } catch (cause) {
      setError(cause instanceof RequestError ? cause.message : "Không thể tải mẫu hoa. Vui lòng thử lại.");
    } finally { setLoading(false); }
  }
  useEffect(() => { if (!createPage && !editPage) void load(); }, [search, filterCategoryId, filterVisible, filterOutOfStock, page, createPage, editPage]);
  useEffect(() => { if (!createPage && !editPage) void loadCategories(); }, [createPage, editPage]);
  useEffect(() => {
    if (!createPage || editPage) return;
    let active = true;
    void (async () => {
      try {
        const first = await getAdminCategories({ page: 1 });
        const all = [...first.items];
        for (let current = 2; current <= first.totalPages; current += 1) all.push(...(await getAdminCategories({ page: current })).items);
        if (active) { setCategories(all); if (all[0]) setCategoryId(String(all[0].id)); }
      } catch (cause) { if (active) setError(cause instanceof RequestError ? cause.message : "Không thể tải danh mục."); }
    })();
    return () => { active = false; };
  }, [createPage, editPage]);
  useEffect(() => {
    if (!editPage || !productId) return;
    let active = true;
    void (async () => {
      setEditLoading(true); setError("");
      try {
        const [product, first] = await Promise.all([getAdminProduct(productId), getAdminCategories({ page: 1 })]);
        const all = [...first.items];
        for (let current = 2; current <= first.totalPages; current += 1) all.push(...(await getAdminCategories({ page: current })).items);
        if (!active) return;
        setCurrentProduct(product); setCategories(all); setName(product.name); setCategoryId(String(product.categoryId));
        setDescription(product.description); setPrice(String(product.price)); setStock(String(product.stock));
        setVisible(product.isVisible); setFeatured(product.isFeatured);
      } catch (cause) { if (active) setError(cause instanceof RequestError ? cause.message : "Không thể tải mẫu hoa. Vui lòng thử lại."); }
      finally { if (active) setEditLoading(false); }
    })();
    return () => { active = false; };
  }, [editPage, productId]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  function chooseImage(file: File | null) {
    if (preview) URL.revokeObjectURL(preview);
    setImage(file);
    setPreview(file ? URL.createObjectURL(file) : "");
    setFieldErrors((current) => ({ ...current, image: undefined }));
  }
  function clearFieldError(field: ProductFormField) {
    setFieldErrors((current) => current[field] ? { ...current, [field]: undefined } : current);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setFieldErrors({}); setConflictError("");
    const nextErrors: ProductFieldErrors = {};
    const trimmedName = name.trim();
    const trimmedDescription = description.trim();
    const numericPrice = Number(price);
    const numericStock = Number(stock);
    if (trimmedName.length < 2) nextErrors.name = "Tên mẫu phải có ít nhất 2 ký tự.";
    else if (trimmedName.length > 150) nextErrors.name = "Tên mẫu không được quá 150 ký tự.";
    if (!categories.some((item) => item.id === Number(categoryId))) nextErrors.category = "Vui lòng chọn một danh mục hợp lệ.";
    if (!trimmedDescription) nextErrors.description = "Vui lòng nhập mô tả mẫu hoa.";
    else if (trimmedDescription.length > 5000) nextErrors.description = "Mô tả không được quá 5.000 ký tự.";
    if (!Number.isSafeInteger(numericPrice) || numericPrice <= 0) nextErrors.price = "Giá phải là số nguyên dương.";
    else if (numericPrice > maxProductValue) nextErrors.price = "Giá vượt quá giới hạn lưu trữ.";
    if (!Number.isSafeInteger(numericStock) || numericStock < 0) nextErrors.stock = "Tồn kho phải là số nguyên không âm.";
    else if (numericStock > maxProductValue) nextErrors.stock = "Tồn kho vượt quá giới hạn lưu trữ.";
    if (createPage && !image) nextErrors.image = "Vui lòng chọn một ảnh JPG, PNG hoặc WebP.";
    else if (image && !["image/jpeg", "image/png", "image/webp"].includes(image.type)) nextErrors.image = "Ảnh phải là JPG, PNG hoặc WebP.";
    else if (image && image.size > 5 * 1024 * 1024) nextErrors.image = "Ảnh không được vượt quá 5 MB.";
    if (Object.keys(nextErrors).length) { setFieldErrors(nextErrors); return; }
    setSaving(true);
    try {
      const product = editPage && currentProduct
        ? await updateAdminProduct(currentProduct.id, { version: currentProduct.version, name, categoryId: Number(categoryId), description, price: Number(price), stock: Number(stock), image, isVisible, isFeatured }, auth.csrfToken)
        : await createAdminProduct({ name, categoryId: Number(categoryId), description, price: Number(price), stock: Number(stock), image: image!, isVisible, isFeatured }, auth.csrfToken);
      window.location.assign(`/admin/products?${editPage ? "updated" : "created"}=${encodeURIComponent(product.code)}`);
    } catch (cause) {
      if (cause instanceof RequestError && cause.apiError.code === "STALE_PRODUCT") setConflictError("Mẫu hoa vừa được thay đổi. Tải lại biểu mẫu để xem dữ liệu mới rồi thử lưu lại.");
      else if (cause instanceof RequestError && cause.apiError.fields) {
        const mapped: ProductFieldErrors = {};
        const fieldNames: Record<string, ProductFormField> = { name: "name", categoryId: "category", description: "description", price: "price", stock: "stock", image: "image" };
        for (const [field, message] of Object.entries(cause.apiError.fields)) {
          const formField = fieldNames[field];
          if (formField) mapped[formField] = message;
        }
        if (Object.keys(mapped).length) setFieldErrors(mapped);
        else setError(cause.message);
      }
      else if (cause instanceof RequestError && ["IMAGE_TOO_LARGE", "INVALID_IMAGE_UPLOAD", "UNSUPPORTED_MEDIA_TYPE"].includes(cause.apiError.code)) {
        setFieldErrors({ image: cause.message });
      }
      else if (cause instanceof RequestError) setError(cause.message);
      else setError(editPage ? "Không thể lưu mẫu hoa. Vui lòng thử lại." : "Không thể tạo mẫu hoa. Vui lòng thử lại.");
    } finally { setSaving(false); }
  }
  async function toggleVisibility(product: Product) {
    setVisibilitySavingId(product.id); setError(""); setSuccess("");
    try {
      await updateAdminProduct(product.id, { version: product.version, isVisible: !product.isVisible }, auth.csrfToken);
      setSuccess(`${product.code} đã ${product.isVisible ? "ẩn" : "hiện"}.`);
      await load();
    } catch (cause) {
      if (cause instanceof RequestError && cause.apiError.code === "STALE_PRODUCT") {
        await load();
        setError("Mẫu hoa vừa được thay đổi. Danh sách đã tải lại; vui lòng thử thao tác thêm lần nữa.");
      } else setError(cause instanceof RequestError ? cause.message : "Không thể cập nhật trạng thái mẫu hoa.");
    } finally { setVisibilitySavingId(null); }
  }

  if (createPage || editPage) return <section className="admin-catalog-page mx-auto max-w-5xl">
    <a href="/admin/products" className="admin-back-link">← Trở về bộ sưu tập</a>
    <header className="admin-catalog-heading mt-6">
      <div><p className="admin-eyebrow">Nhà Hoa · Kho mẫu</p>
        <h1 className="section-title mt-2 text-4xl sm:text-5xl">{editPage ? "Chăm chút mẫu hoa" : "Thêm mẫu hoa mới"}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-[#716b64]">{editPage ? "Cập nhật thông tin bán hàng. Ảnh hiện tại vẫn được giữ nếu bạn chưa chọn ảnh khác." : "Ghi lại những điều khách cần biết để chọn đúng bó hoa."}</p></div>
      {editPage && currentProduct && <div className="admin-record-chip"><span>Mã mẫu</span><strong>{currentProduct.code}</strong><span>Phiên bản {currentProduct.version}</span></div>}
    </header>
    <div className="admin-form-note mt-6"><span aria-hidden="true">✿</span><p>{editPage ? "Khi số liệu thay đổi ở nơi khác, biểu mẫu sẽ báo để bạn tải dữ liệu mới trước khi lưu." : "Mỗi mẫu dùng một ảnh đại diện. Ảnh được chuyển WebP sau khi tải lên thành công."}</p></div>
    {editLoading ? <p role="status" className="py-10 text-sm">Đang tải mẫu hoa…</p> : error && !currentProduct && editPage ? <div role="alert" className="admin-feedback admin-feedback-error">{error}<button className="ml-3 underline" onClick={() => window.location.reload()}>Thử tải lại</button></div> : <form onSubmit={submit} noValidate className="admin-product-form mt-5 grid gap-7 md:grid-cols-[minmax(0,1fr)_290px]">
      <div className="space-y-5">
        <div className="admin-form-section"><p className="admin-form-kicker">01 · Thông tin mẫu</p><div className="mt-5 space-y-5">
        <div><label className="mb-2 block text-sm font-medium" htmlFor="product-name">Tên mẫu hoa</label><input id="product-name" required maxLength={150} value={name} aria-invalid={Boolean(fieldErrors.name)} aria-describedby={fieldErrors.name ? "product-name-error" : undefined} onChange={(e) => { setName(e.target.value); clearFieldError("name"); }} className="admin-field w-full rounded-xl border border-[#d8ddd8] px-4 py-3" />{fieldErrors.name && <p id="product-name-error" role="alert" className="mt-2 text-sm text-[#a25360]">{fieldErrors.name}</p>}</div>
        <div><label className="mb-2 block text-sm font-medium" htmlFor="product-category">Danh mục</label><select id="product-category" required value={categoryId} aria-invalid={Boolean(fieldErrors.category)} aria-describedby={fieldErrors.category ? "product-category-error" : undefined} onChange={(e) => { setCategoryId(e.target.value); clearFieldError("category"); }} className="admin-field w-full rounded-xl border border-[#d8ddd8] bg-white px-4 py-3"><option value="">Chọn danh mục</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}{item.isVisible ? "" : " (đang ẩn)"}</option>)}</select>{fieldErrors.category && <p id="product-category-error" role="alert" className="mt-2 text-sm text-[#a25360]">{fieldErrors.category}</p>}{categories.length === 0 && <p className="mt-2 text-xs text-[#a25360]">Hãy tạo danh mục trước khi thêm mẫu.</p>}</div>
        <div><label className="mb-2 block text-sm font-medium" htmlFor="product-description">Mô tả</label><textarea id="product-description" required maxLength={5000} rows={5} value={description} aria-invalid={Boolean(fieldErrors.description)} aria-describedby={fieldErrors.description ? "product-description-error" : undefined} onChange={(e) => { setDescription(e.target.value); clearFieldError("description"); }} className="admin-field w-full rounded-xl border border-[#d8ddd8] px-4 py-3" />{fieldErrors.description && <p id="product-description-error" role="alert" className="mt-2 text-sm text-[#a25360]">{fieldErrors.description}</p>}</div></div></div>
        <div className="admin-form-section"><p className="admin-form-kicker">02 · Giá và số lượng</p><div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div><label className="mb-2 block text-sm font-medium" htmlFor="product-price">Giá bán (₫)</label><input id="product-price" required min="1" max={maxProductValue} step="1" type="number" value={price} aria-invalid={Boolean(fieldErrors.price)} aria-describedby={fieldErrors.price ? "product-price-error" : undefined} onChange={(e) => { setPrice(e.target.value); clearFieldError("price"); }} className="admin-field w-full rounded-xl border border-[#d8ddd8] px-4 py-3" />{fieldErrors.price && <p id="product-price-error" role="alert" className="mt-2 text-sm text-[#a25360]">{fieldErrors.price}</p>}</div>
          <div><label className="mb-2 block text-sm font-medium" htmlFor="product-stock">Tồn kho</label><input id="product-stock" required min="0" max={maxProductValue} step="1" type="number" value={stock} aria-invalid={Boolean(fieldErrors.stock)} aria-describedby={fieldErrors.stock ? "product-stock-error" : undefined} onChange={(e) => { setStock(e.target.value); clearFieldError("stock"); }} className="admin-field w-full rounded-xl border border-[#d8ddd8] px-4 py-3" />{fieldErrors.stock && <p id="product-stock-error" role="alert" className="mt-2 text-sm text-[#a25360]">{fieldErrors.stock}</p>}</div>
        </div><fieldset className="mt-5 flex flex-wrap gap-x-6 gap-y-3 border-t border-[#e9e3da] pt-5 text-sm"><legend className="sr-only">Trạng thái mẫu</legend><label className="flex items-center gap-2"><input type="checkbox" checked={isVisible} onChange={(e) => setVisible(e.target.checked)} />Hiển thị mẫu</label><label className="flex items-center gap-2"><input type="checkbox" checked={isFeatured} onChange={(e) => setFeatured(e.target.checked)} />Nổi bật</label></fieldset></div>
      </div>
        <aside className="admin-image-panel"><p className="admin-form-kicker">03 · Ảnh đại diện</p><label htmlFor="product-image" className="mb-2 mt-5 block text-sm font-medium">Ảnh mẫu hoa</label><div className="admin-image-frame">{preview || currentProduct ? <img src={preview || currentProduct!.imageUrl} alt={preview ? "Xem trước ảnh mẫu hoa" : "Ảnh mẫu hoa hiện tại"} className="h-full w-full object-cover" /> : <div className="px-6 text-center"><span className="admin-image-mark" aria-hidden="true">✿</span><p className="mt-3 text-sm">Ảnh JPG, PNG hoặc WebP</p><p className="mt-1 text-xs text-[#716b64]">Dung lượng tối đa 5 MB</p></div>}</div>
        <input id="product-image" type="file" accept="image/jpeg,image/png,image/webp" required={createPage} aria-invalid={Boolean(fieldErrors.image)} aria-describedby={fieldErrors.image ? "product-image-error" : undefined} onChange={(e) => chooseImage(e.currentTarget.files?.[0] ?? null)} className="mt-4 block w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[#e9eee9] file:px-3 file:py-2" />
        {fieldErrors.image && <p id="product-image-error" role="alert" className="mt-2 text-sm text-[#a25360]">{fieldErrors.image}</p>}
        {image && <p className="mt-2 break-all text-xs text-[#69786f]">{image.name} · {(image.size / 1024 / 1024).toFixed(2)} MB</p>}<p className="mt-4 text-xs leading-5 text-[#716b64]">Ảnh hiện tại chỉ được thay sau khi ảnh mới tải lên thành công.</p></aside>
      {error && <p role="alert" className="admin-feedback admin-feedback-error md:col-span-2">{error}</p>}
      {conflictError && <div role="alert" className="admin-feedback admin-feedback-warning md:col-span-2"><span>{conflictError}</span><button type="button" className="ml-2 underline" onClick={() => window.location.reload()}>Tải lại biểu mẫu</button></div>}
      <div className="admin-form-actions flex flex-wrap justify-end gap-3 md:col-span-2"><a href="/admin/products" className="rounded-xl border border-[#d8ddd8] px-5 py-3 text-sm">Hủy</a><button disabled={saving || categories.length === 0} className="rounded-xl bg-[#344b3c] px-5 py-3 text-sm font-medium text-white transition hover:bg-[#253d31] disabled:opacity-50">{saving ? "Đang lưu…" : "Lưu mẫu hoa"}</button></div>
    </form>}
  </section>;

  return <section className="admin-catalog-page">
    <header className="admin-catalog-heading"><div><p className="admin-eyebrow">Nhà Hoa · Bộ sưu tập</p><h1 className="section-title mt-2 text-4xl sm:text-5xl">Mẫu hoa</h1><p className="mt-3 text-sm text-[#716b64]">{total} mẫu trong cửa hàng · Quản lý giá, tồn kho và trạng thái bán</p></div><a href="/admin/products/create" className="admin-primary-action">+ Thêm mẫu hoa</a></header>
    {success && <p role="status" className="mt-5 rounded-xl bg-[#e9eee9] p-4 text-sm">{success.includes(" đã ") ? success : `Đã ${new URLSearchParams(window.location.search).has("updated") ? "cập nhật" : "tạo"} mẫu hoa ${success}.`}</p>}
    <form onSubmit={(e) => {
      e.preventDefault();
      const nextSearch = query.trim();
      setPage(1); setSearch(nextSearch);
      updateListUrl({ q: nextSearch, categoryId: filterCategoryId, visible: filterVisible, outOfStock: filterOutOfStock, page: 1 });
    }} className="admin-filter-panel my-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="flex gap-2 sm:col-span-2 xl:col-span-4"><label className="sr-only" htmlFor="product-search">Tìm theo tên hoặc mã mẫu</label><input id="product-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Tìm theo tên hoặc mã mẫu" className="min-w-0 flex-1 rounded-xl border border-[#d8ddd8] bg-white px-4 py-3 text-sm" /><button className="rounded-xl border border-[#d8ddd8] bg-white px-4 py-3 text-sm">Tìm</button></div>
      <div><label className="mb-1 block text-xs font-medium text-[#55665d]" htmlFor="product-category-filter">Danh mục</label><select id="product-category-filter" value={filterCategoryId} onChange={(e) => {
        const next = e.target.value; setFilterCategoryId(next); setPage(1);
        updateListUrl({ q: search, categoryId: next, visible: filterVisible, outOfStock: filterOutOfStock, page: 1 });
      }} className="w-full rounded-xl border border-[#d8ddd8] bg-white px-3 py-3 text-sm"><option value="">Tất cả danh mục</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.name}{item.isVisible ? "" : " (đang ẩn)"}</option>)}</select></div>
      <div><label className="mb-1 block text-xs font-medium text-[#55665d]" htmlFor="product-visibility-filter">Trạng thái hiển thị</label><select id="product-visibility-filter" value={filterVisible} onChange={(e) => {
        const next = e.target.value; setFilterVisible(next); setPage(1);
        updateListUrl({ q: search, categoryId: filterCategoryId, visible: next, outOfStock: filterOutOfStock, page: 1 });
      }} className="w-full rounded-xl border border-[#d8ddd8] bg-white px-3 py-3 text-sm"><option value="">Tất cả trạng thái</option><option value="true">Đang hiển thị</option><option value="false">Đang ẩn</option></select></div>
      <div><label className="mb-1 block text-xs font-medium text-[#55665d]" htmlFor="product-stock-filter">Tình trạng tồn kho</label><select id="product-stock-filter" value={filterOutOfStock} onChange={(e) => {
        const next = e.target.value; setFilterOutOfStock(next); setPage(1);
        updateListUrl({ q: search, categoryId: filterCategoryId, visible: filterVisible, outOfStock: next, page: 1 });
      }} className="w-full rounded-xl border border-[#d8ddd8] bg-white px-3 py-3 text-sm"><option value="">Tất cả tồn kho</option><option value="true">Hết hàng</option><option value="false">Còn hàng</option></select></div>
      {categoryError && <p role="alert" className="text-sm text-[#a25360] sm:col-span-2 xl:col-span-4">{categoryError}<button type="button" className="ml-2 underline" onClick={() => void loadCategories()}>Thử tải lại danh mục</button></p>}
    </form>
    {error && <div role="alert" className="rounded-xl bg-white p-5 text-sm text-[#a25360]">{error}<button className="ml-3 underline" onClick={() => void load()}>Thử lại</button></div>}
    {loading ? <p role="status" className="py-10 text-sm">Đang tải mẫu hoa…</p> : !error && items.length === 0 ? <div className="admin-empty-state">Chưa có mẫu hoa phù hợp.</div> : !error && <div data-testid="admin-table-scroll" className="admin-table-scroll"><table className="w-full min-w-[800px] text-left text-sm"><thead><tr><th>Mẫu hoa</th><th>Danh mục</th><th>Giá</th><th>Tồn</th><th>Trạng thái</th><th>Thao tác</th></tr></thead><tbody>{items.map((item) => <tr key={item.id}><td><div className="flex items-center gap-3"><img src={item.imageUrl} alt="" className="h-14 w-14 rounded-xl object-cover" /><div><p className="font-medium text-[#302b26]">{item.name}</p><p className="mt-1 text-xs text-[#716b64]">{item.code}</p></div></div></td><td>{item.categoryName}</td><td className="whitespace-nowrap font-medium">{money.format(item.price)} ₫</td><td><span className={item.stock === 0 ? "admin-stock-zero" : "admin-stock-count"}>{item.stock}</span></td><td><span className={`admin-status ${item.isVisible ? "is-visible" : "is-hidden"}`}>{item.isVisible ? "Đang hiển thị" : "Đang ẩn"}</span>{item.isFeatured && <span className="admin-featured-tag">Nổi bật</span>}</td><td><div className="flex gap-3 whitespace-nowrap"><a className="admin-row-link" href={`/admin/products/${item.id}/edit`}>Sửa</a><button type="button" disabled={visibilitySavingId === item.id} onClick={() => void toggleVisibility(item)} className="admin-row-button disabled:opacity-50">{visibilitySavingId === item.id ? "Đang lưu…" : item.isVisible ? "Ẩn" : "Hiện"}</button></div></td></tr>)}</tbody></table></div>}
    {!loading && totalPages > 1 && <nav aria-label="Phân trang mẫu hoa" className="mt-5 flex items-center justify-end gap-3 text-sm"><button disabled={page <= 1} onClick={() => { const next = page - 1; setPage(next); updateListUrl({ q: search, categoryId: filterCategoryId, visible: filterVisible, outOfStock: filterOutOfStock, page: next }); }} className="rounded-lg border px-3 py-2 disabled:opacity-40">Trước</button><span>Trang {page} / {totalPages}</span><button disabled={page >= totalPages} onClick={() => { const next = page + 1; setPage(next); updateListUrl({ q: search, categoryId: filterCategoryId, visible: filterVisible, outOfStock: filterOutOfStock, page: next }); }} className="rounded-lg border px-3 py-2 disabled:opacity-40">Sau</button></nav>}
  </section>;
}
