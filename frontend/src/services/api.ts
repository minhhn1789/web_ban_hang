export type RegistrationInput = {
  fullName: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type AuthUser = { id: number; fullName: string; email: string; role: "CUSTOMER" | "ADMIN" };
export type AuthState = { user: AuthUser | null; csrfToken: string };
export type CustomerProfile = {
  id: number;
  fullName: string;
  email: string;
  phone: string | null;
  defaultAddress: string | null;
  defaultZoneId: number | null;
};
export type ProfileInput = {
  fullName: string;
  phone: string;
  defaultAddress: string | null;
  defaultZoneId: number | null;
};

export type ApiError = {
  code: string;
  message: string;
  fields?: Record<string, string>;
  current?: OrderPreview | null;
};

export class RequestError extends Error {
  constructor(public readonly status: number, public readonly apiError: ApiError) {
    super(apiError.message);
  }
}

async function readJson(response: Response) {
  const body: unknown = await response.json();
  if (response.ok) return body;
  const parsed = body as { error?: ApiError };
  throw new RequestError(response.status, parsed.error ?? {
    code: "REQUEST_FAILED",
    message: "Không thể gửi yêu cầu. Vui lòng thử lại.",
  });
}

export async function registerCustomer(input: RegistrationInput) {
  const csrfResponse = await fetch("/api/v1/auth/me", { credentials: "same-origin", cache: "no-store" });
  const csrfBody = await readJson(csrfResponse) as { data: { csrfToken: string } };
  const response = await fetch("/api/v1/auth/register", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfBody.data.csrfToken },
    body: JSON.stringify(input),
  });
  return readJson(response) as Promise<{ success: true; data: { id: number; fullName: string; email: string } }>;
}

export async function getAuthState(): Promise<AuthState> {
  const response = await fetch("/api/v1/auth/me", { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: AuthState };
  return body.data;
}

export async function loginCustomer(input: { email: string; password: string }, csrfToken: string): Promise<AuthState> {
  const response = await fetch("/api/v1/auth/login", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(input),
  });
  const body = await readJson(response) as { data: AuthState };
  return body.data;
}

export async function logoutCustomer(csrfToken: string) {
  const response = await fetch("/api/v1/auth/logout", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "X-CSRF-Token": csrfToken },
  });
  return readJson(response) as Promise<{ success: true; data: { loggedOut: true } }>;
}

export async function changeCustomerPassword(input: { currentPassword: string; newPassword: string; confirmPassword: string }, csrfToken: string) {
  const response = await fetch("/api/v1/auth/change-password", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(input),
  });
  return readJson(response) as Promise<{ success: true; data: { loggedOut: true } }>;
}

export async function getCustomerProfile(): Promise<CustomerProfile> {
  const response = await fetch("/api/v1/profile", { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: CustomerProfile };
  return body.data;
}

async function patchCustomerProfile(input: Partial<ProfileInput>, csrfToken: string): Promise<CustomerProfile> {
  const response = await fetch("/api/v1/profile", {
    method: "PATCH",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(input),
  });
  const body = await readJson(response) as { data: CustomerProfile };
  return body.data;
}

export function updateCustomerProfile(input: ProfileInput, csrfToken: string): Promise<CustomerProfile> {
  return patchCustomerProfile(input, csrfToken);
}

export async function updateCustomerPhone(phone: string, csrfToken: string): Promise<CustomerProfile> {
  return patchCustomerProfile({ phone }, csrfToken);
}

export type OrderPreview = {
  lines: Array<{ productId: number; code: string; name: string; quantity: number; unitPrice: number; lineTotal: number }>;
  subtotal: number; shippingFee: number; total: number;
};

export async function previewOrder(input: { items: Array<{ productId: number; quantity: number }>; zoneId: number }, csrfToken: string): Promise<OrderPreview> {
  const response = await fetch("/api/v1/orders/preview", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(input),
  });
  const body = await readJson(response) as { data: OrderPreview };
  return body.data;
}

export type CreatedOrder = {
  id: number; code: string; status: string; createdAt: string; deliveryDate: string; buyerName: string;
  buyerPhone: string; recipientName: string; recipientPhone: string; address: string; zoneCode: string;
  cardMessage: string | null; shopNote: string | null; paymentMethod: "COD"; subtotal: number; shippingFee: number; total: number;
  lines: Array<{ productId: number; code: string; name: string; unitPrice: number; quantity: number; lineTotal: number }>;
  history: Array<{ status: string; createdAt: string }>;
};

export type CreateOrderInput = {
  items: Array<{ productId: number; quantity: number; expectedUnitPrice: number }>;
  zoneId: number; expectedShippingFee: number; expectedTotal: number; recipientName: string;
  recipientPhone: string; address: string; deliveryDate: string; cardMessage: string; shopNote: string; paymentMethod: "COD";
};

export async function createOrder(input: CreateOrderInput, idempotencyKey: string, csrfToken: string): Promise<CreatedOrder> {
  const response = await fetch("/api/v1/orders", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken, "Idempotency-Key": idempotencyKey },
    body: JSON.stringify(input),
  });
  const body = await readJson(response) as { data: CreatedOrder };
  return body.data;
}

export async function getOrder(id: number): Promise<CreatedOrder> {
  const response = await fetch(`/api/v1/orders/${id}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: CreatedOrder };
  return body.data;
}

export async function cancelCustomerOrder(id: number, reason: string | undefined, csrfToken: string): Promise<CreatedOrder> {
  const response = await fetch(`/api/v1/orders/${id}/cancel`, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify(reason ? { reason } : {}) });
  const body = await readJson(response) as { data: CreatedOrder };
  return body.data;
}

export type CustomerOrderSummary = Pick<CreatedOrder, "id" | "code" | "status" | "createdAt" | "deliveryDate" | "total">;
export type CustomerOrderPage = { items: CustomerOrderSummary[]; page: number; pageSize: number; total: number; totalPages: number };
export async function getCustomerOrders(page = 1): Promise<CustomerOrderPage> {
  const response = await fetch(`/api/v1/orders?page=${page}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: CustomerOrderSummary[]; meta: Omit<CustomerOrderPage, "items"> };
  return { items: body.data, ...body.meta };
}

export type AdminAuthState = { user: AuthUser | null; csrfToken: string };
export type AdminShippingZone = { id: number; code: "FL" | "LC" | "TL"; fee: number };
export type AdminDashboardOrder = { id: number; code: string; status: string; createdAt: string; recipientName: string; total: number; href: string };
export type AdminDashboard = { revenue: number; pendingOrders: number; productCount: number; outOfStockCount: number; recentOrders: AdminDashboardOrder[] };
export async function getAdminDashboard(): Promise<AdminDashboard> {
  const response = await fetch("/api/v1/admin/dashboard", { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: AdminDashboard };
  return body.data;
}

export async function getAdminShippingZones(): Promise<AdminShippingZone[]> {
  const response = await fetch("/api/v1/admin/shipping-zones", { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: AdminShippingZone[] };
  return body.data;
}
export async function updateAdminShippingFee(id: number, fee: number, csrfToken: string): Promise<AdminShippingZone> {
  const response = await fetch(`/api/v1/admin/shipping-zones/${id}`, {
    method: "PATCH", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify({ fee }),
  });
  const body = await readJson(response) as { data: AdminShippingZone };
  return body.data;
}
export type AdminOrderSummary = { id: number; code: string; status: string; createdAt: string; deliveryDate: string; buyerName: string; buyerPhone: string; recipientName: string; recipientPhone: string; total: number };
export type AdminOrder = AdminOrderSummary & { address: string; zoneCode: string; cardMessage: string | null; shopNote: string | null; paymentMethod: string; paidAt: string | null; subtotal: number; shippingFee: number; lines: Array<{ productId: number; code: string; name: string; quantity: number; unitPrice: number; lineTotal: number }>; history: Array<{ status: string; fromStatus: string | null; createdAt: string; actor: { id: number; fullName: string; role: string }; reason: string | null; internalNote: string | null; restocked: boolean | null }> };
export type AdminOrderPage = { items: AdminOrderSummary[]; page: number; pageSize: number; total: number; totalPages: number };
export async function getAdminOrders(input: { q?: string; status?: string; orderedDate?: string; deliveryDate?: string; page: number }): Promise<AdminOrderPage> {
  const params = new URLSearchParams({ page: String(input.page) });
  for (const key of ["q", "status", "orderedDate", "deliveryDate"] as const) if (input[key]) params.set(key, input[key]!);
  const response = await fetch(`/api/v1/admin/orders?${params}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: AdminOrderSummary[]; meta: Omit<AdminOrderPage, "items"> };
  return { items: body.data, ...body.meta };
}
export async function getAdminOrder(id: number): Promise<AdminOrder> {
  const response = await fetch(`/api/v1/admin/orders/${id}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: AdminOrder };
  return body.data;
}
export async function patchAdminOrderRecipient(id: number, input: { expectedStatus: "PENDING" | "PROCESSING"; recipientName: string; recipientPhone: string; address: string }, csrfToken: string): Promise<AdminOrder> {
  const response = await fetch(`/api/v1/admin/orders/${id}/recipient`, { method: "PATCH", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify(input) });
  const body = await readJson(response) as { data: AdminOrder };
  return body.data;
}
export async function patchAdminOrderStatus(id: number, input: { expectedStatus: "PENDING" | "PROCESSING" | "SHIPPING" | "DELIVERY_FAILED"; status: "PROCESSING" | "SHIPPING" | "CANCELLED" | "COMPLETED" | "DELIVERY_FAILED" | "CLOSED_FAILED"; reason?: string; internalNote?: string; paidConfirmed?: true; restock?: boolean }, csrfToken: string): Promise<AdminOrder> {
  const response = await fetch(`/api/v1/admin/orders/${id}/status`, { method: "PATCH", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify(input) });
  const body = await readJson(response) as { data: AdminOrder };
  return body.data;
}
export type AdminCustomer = { id: number; fullName: string; email: string; phone: string | null; createdAt: string };
export type AdminCustomerOrder = { id: number; code: string; status: string; createdAt: string; deliveryDate: string; total: number };
export type AdminCustomerPage = { items: AdminCustomer[]; page: number; pageSize: number; total: number; totalPages: number };
export type AdminCustomerDetail = AdminCustomer & { orders: AdminCustomerOrder[]; meta: Omit<AdminCustomerPage, "items"> };
export async function getAdminCustomers(input: { q?: string; registeredDate?: string; page: number }): Promise<AdminCustomerPage> {
  const params = new URLSearchParams({ page: String(input.page) });
  if (input.q) params.set("q", input.q);
  if (input.registeredDate) params.set("registeredDate", input.registeredDate);
  const response = await fetch(`/api/v1/admin/customers?${params}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: AdminCustomer[]; meta: Omit<AdminCustomerPage, "items"> };
  return { items: body.data, ...body.meta };
}
export async function getAdminCustomer(id: number, page = 1): Promise<AdminCustomerDetail> {
  const response = await fetch(`/api/v1/admin/customers/${id}?page=${page}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: AdminCustomerDetail };
  return body.data;
}
export type Category = { id: number; code: string; name: string; isVisible: boolean };
export type PublicCategory = Pick<Category, "id" | "code" | "name">;
export type CategoryPage = { items: Category[]; page: number; pageSize: number; total: number; totalPages: number };
export type Product = {
  id: number; code: string; categoryId: number; categoryName: string; name: string; description: string;
  imageKey: string; imageUrl: string; price: number; stock: number; isVisible: boolean;
  isFeatured: boolean; version: number; createdAt: string; updatedAt: string;
};
export type ProductPage = { items: Product[]; page: number; pageSize: number; total: number; totalPages: number };
export type StoreProduct = { id: number; code: string; name: string; price: number; imageUrl: string; category: { id: number; name: string }; inStock: boolean; isFeatured: boolean };
export type StoreProductDetail = StoreProduct & { description: string; related: StoreProduct[] };
export type StoreProductPage = { items: StoreProduct[]; page: number; pageSize: number; total: number; totalPages: number };

export async function getStoreProducts(input: { q?: string; categoryId?: number; minPrice?: number; maxPrice?: number; sort?: "newest" | "priceAsc" | "priceDesc"; featured?: boolean; page: number }, signal?: AbortSignal): Promise<StoreProductPage> {
  const params = new URLSearchParams({ page: String(input.page) });
  if (input.q) params.set("q", input.q);
  if (input.categoryId) params.set("categoryId", String(input.categoryId));
  if (input.minPrice !== undefined) params.set("minPrice", String(input.minPrice));
  if (input.maxPrice !== undefined) params.set("maxPrice", String(input.maxPrice));
  if (input.sort) params.set("sort", input.sort);
  if (input.featured !== undefined) params.set("featured", String(input.featured));
  const response = await fetch(`/api/v1/products?${params}`, { credentials: "same-origin", cache: "no-store", signal });
  const body = await readJson(response) as { data: StoreProduct[]; meta: Omit<StoreProductPage, "items"> };
  return { items: body.data, ...body.meta };
}

export async function getStoreProduct(id: number, signal?: AbortSignal): Promise<StoreProductDetail> {
  const response = await fetch(`/api/v1/products/${id}`, { credentials: "same-origin", cache: "no-store", signal });
  const body = await readJson(response) as { data: StoreProductDetail };
  return body.data;
}

export async function getPublicCategories(): Promise<PublicCategory[]> {
  const response = await fetch("/api/v1/categories", { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: PublicCategory[] };
  return body.data;
}

export async function getAdminCategories(input: { q?: string; visible?: boolean; page: number }): Promise<CategoryPage> {
  const params = new URLSearchParams({ page: String(input.page) });
  if (input.q) params.set("q", input.q);
  if (input.visible !== undefined) params.set("visible", String(input.visible));
  const response = await fetch(`/api/v1/admin/categories?${params}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: Category[]; meta: Omit<CategoryPage, "items"> };
  return { items: body.data, ...body.meta };
}

export async function createAdminCategory(input: { name: string; isVisible: boolean }, csrfToken: string): Promise<Category> {
  const response = await fetch("/api/v1/admin/categories", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify(input),
  });
  const body = await readJson(response) as { data: Category };
  return body.data;
}

export async function updateAdminCategory(id: number, input: { name?: string; isVisible?: boolean }, csrfToken: string): Promise<Category> {
  const response = await fetch(`/api/v1/admin/categories/${id}`, {
    method: "PATCH", credentials: "same-origin", cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken }, body: JSON.stringify(input),
  });
  const body = await readJson(response) as { data: Category };
  return body.data;
}

export async function getAdminProducts(input: { q?: string; categoryId?: number; visible?: boolean; outOfStock?: boolean; page: number }): Promise<ProductPage> {
  const params = new URLSearchParams({ page: String(input.page) });
  if (input.q) params.set("q", input.q);
  if (input.categoryId !== undefined) params.set("categoryId", String(input.categoryId));
  if (input.visible !== undefined) params.set("visible", String(input.visible));
  if (input.outOfStock !== undefined) params.set("outOfStock", String(input.outOfStock));
  const response = await fetch(`/api/v1/admin/products?${params}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: Product[]; meta: Omit<ProductPage, "items"> };
  return { items: body.data, ...body.meta };
}

export async function createAdminProduct(input: {
  name: string; categoryId: number; description: string; price: number; stock: number;
  image: File; isVisible: boolean; isFeatured: boolean;
}, csrfToken: string): Promise<Product> {
  const form = new FormData();
  form.set("name", input.name);
  form.set("categoryId", String(input.categoryId));
  form.set("description", input.description);
  form.set("price", String(input.price));
  form.set("stock", String(input.stock));
  form.set("isVisible", String(input.isVisible));
  form.set("isFeatured", String(input.isFeatured));
  form.set("image", input.image);
  const response = await fetch("/api/v1/admin/products", {
    method: "POST", credentials: "same-origin", cache: "no-store",
    headers: { "X-CSRF-Token": csrfToken }, body: form,
  });
  const body = await readJson(response) as { data: Product };
  return body.data;
}

export async function getAdminProduct(id: number): Promise<Product> {
  const response = await fetch(`/api/v1/admin/products/${id}`, { credentials: "same-origin", cache: "no-store" });
  const body = await readJson(response) as { data: Product };
  return body.data;
}

export async function updateAdminProduct(id: number, input: {
  version: number; name?: string; categoryId?: number; description?: string; price?: number; stock?: number;
  image?: File | null; isVisible?: boolean; isFeatured?: boolean;
}, csrfToken: string): Promise<Product> {
  const { image, ...fields } = input;
  let requestBody: BodyInit;
  const headers: Record<string, string> = { "X-CSRF-Token": csrfToken };
  if (image) {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.set(key, String(value));
    form.set("image", image);
    requestBody = form;
  } else {
    headers["Content-Type"] = "application/json";
    requestBody = JSON.stringify(fields);
  }
  const response = await fetch(`/api/v1/admin/products/${id}`, { method: "PATCH", credentials: "same-origin", cache: "no-store", headers, body: requestBody });
  const responseBody = await readJson(response) as { data: Product };
  return responseBody.data;
}

export async function getAdminAuthState(): Promise<AdminAuthState> {
  const [csrfResponse, sessionResponse] = await Promise.all([
    fetch("/api/v1/admin/auth/csrf", { credentials: "same-origin", cache: "no-store" }),
    fetch("/api/v1/admin/auth/me", { credentials: "same-origin", cache: "no-store" }),
  ]);
  const csrfBody = await readJson(csrfResponse) as { data: { csrfToken: string } };
  if (sessionResponse.status === 401 || sessionResponse.status === 403) {
    return { user: null, csrfToken: csrfBody.data.csrfToken };
  }
  const sessionBody = await readJson(sessionResponse) as { data: { user: AuthUser } };
  return { user: sessionBody.data.user, csrfToken: csrfBody.data.csrfToken };
}

export async function loginAdmin(input: { email: string; password: string }, csrfToken: string): Promise<AdminAuthState> {
  const response = await fetch("/api/v1/admin/auth/login", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
    body: JSON.stringify(input),
  });
  const body = await readJson(response) as { data: AdminAuthState };
  return body.data;
}

export async function logoutAdmin(csrfToken: string) {
  const response = await fetch("/api/v1/admin/auth/logout", {
    method: "POST",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "X-CSRF-Token": csrfToken },
  });
  return readJson(response) as Promise<{ success: true; data: { loggedOut: true } }>;
}

export function safeInternalDestination(requested: string | null) {
  if (!requested || !requested.startsWith("/") || requested.startsWith("//") || requested.includes("\\")) return "/";
  try {
    const destination = new URL(requested, window.location.origin);
    return destination.origin === window.location.origin ? `${destination.pathname}${destination.search}${destination.hash}` : "/";
  } catch {
    return "/";
  }
}
