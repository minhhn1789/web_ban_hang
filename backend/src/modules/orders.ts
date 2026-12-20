import express from "express";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { findActiveSession } from "./auth/service.js";
import { validateCsrf } from "./auth/csrf.js";
import { apiError, validationFields } from "./auth/schemas.js";
import { orderCodeForId } from "./order-format.js";
import { transitionOrderStatus } from "./order-status-service.js";

const previewBody = z.strictObject({
  items: z.array(z.strictObject({
    productId: z.number().int().positive(),
    quantity: z.number().int().positive(),
  })).min(1, "Giỏ hàng đang trống.").max(100, "Giỏ hàng có quá nhiều sản phẩm."),
  zoneId: z.number().int().positive("Vui lòng chọn vùng giao."),
});

const previewLine = z.strictObject({
  productId: z.number().int().positive(), code: z.string(), name: z.string(),
  quantity: z.number().int().positive(), unitPrice: z.number().int().positive(), lineTotal: z.number().int().positive(),
});
const previewResponse = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ lines: z.array(previewLine), subtotal: z.number().int().nonnegative(), shippingFee: z.number().int().nonnegative(), total: z.number().int().nonnegative() }),
});
const orderResult = z.strictObject({
  id: z.number().int().positive(), code: z.string(), status: z.enum(["PENDING", "PROCESSING", "SHIPPING", "COMPLETED", "CANCELLED", "DELIVERY_FAILED", "CLOSED_FAILED"]),
  createdAt: z.string().datetime(), deliveryDate: z.string(), buyerName: z.string(), buyerPhone: z.string(), recipientName: z.string(),
  recipientPhone: z.string(), address: z.string(), zoneCode: z.string(), cardMessage: z.string().nullable(), shopNote: z.string().nullable(),
  paymentMethod: z.literal("COD"), subtotal: z.number().int().nonnegative(), shippingFee: z.number().int().nonnegative(), total: z.number().int().nonnegative(),
  lines: z.array(z.object({ productId: z.number().int(), code: z.string(), name: z.string(), unitPrice: z.number().int(), quantity: z.number().int(), lineTotal: z.number().int() })),
  history: z.array(z.object({ status: z.string(), createdAt: z.string().datetime() })),
});
const orderSuccess = z.strictObject({ success: z.literal(true), data: orderResult });
const cancellationBody = z.strictObject({ reason: z.string().trim().max(500).optional() });
const customerOrdersQuery = z.strictObject({ page: z.string().regex(/^[1-9]\d*$/, "Trang đơn hàng không hợp lệ.").optional().default("1").transform(Number).pipe(z.number().int().positive("Trang đơn hàng không hợp lệ.").refine(Number.isSafeInteger, "Trang đơn hàng không hợp lệ.")) });
const orderExample = {
  success: true,
  data: {
    id: 1, code: "DH000001", status: "PENDING", createdAt: "2026-12-16T03:00:00.000Z", deliveryDate: "2026-12-20",
    buyerName: "Nguyễn An", buyerPhone: "0900000000", recipientName: "Nguyễn An", recipientPhone: "0900000000",
    address: "Địa chỉ giao mẫu", zoneCode: "LC", cardMessage: null, shopNote: null, paymentMethod: "COD",
    subtotal: 980000, shippingFee: 30000, total: 1010000,
    lines: [{ productId: 1, code: "SP000001", name: "Hồng Ban Mai", unitPrice: 490000, quantity: 2, lineTotal: 980000 }],
    history: [{ status: "PENDING", createdAt: "2026-12-16T03:00:00.000Z" }],
  },
};
const apiErrorSchema = apiError;
const priceChangedError = z.strictObject({ success: z.literal(false), error: z.strictObject({ code: z.literal("PRICE_CHANGED"), message: z.string(), current: previewResponse.shape.data.nullable() }) });
const createBody = z.strictObject({
  items: z.array(z.strictObject({ productId: z.number().int().positive(), quantity: z.number().int().positive(), expectedUnitPrice: z.number().int().positive() })).min(1).max(100),
  zoneId: z.number().int().positive(), expectedShippingFee: z.number().int().nonnegative(), expectedTotal: z.number().int().nonnegative(),
  recipientName: z.string().trim().min(2).max(100), recipientPhone: z.string().regex(/^0\d{9}$/), address: z.string().trim().min(5).max(255),
  deliveryDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), cardMessage: z.string().max(500).optional().default(""), shopNote: z.string().max(500).optional().default(""), paymentMethod: z.literal("COD"),
});

function error(code: string, message: string, fields?: Record<string, string>) {
  return { success: false, error: { code, message, ...(fields ? { fields } : {}) } };
}

function hasPrismaCode(cause: unknown, code: string) {
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === code;
}

async function withSerializableRetry<T>(run: () => Promise<T>) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try { return await run(); }
    catch (cause) {
      if (!hasPrismaCode(cause, "P2034") || attempt === 2) throw cause;
    }
  }
  throw new Error("SERIALIZATION_RETRY_EXHAUSTED");
}

async function orderDetail(db: PrismaClient, id: number, userId: number) {
  const order = await db.order.findFirst({ where: { id, userId }, include: { items: { orderBy: { id: "asc" } }, history: { orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } });
  if (!order) throw new Error("NOT_FOUND");
  return {
    id: order.id, code: orderCodeForId(order.id), status: order.status,
    createdAt: order.createdAt.toISOString(), deliveryDate: order.deliveryDate.toISOString().slice(0, 10),
    buyerName: order.buyerName, buyerPhone: order.buyerPhone, recipientName: order.recipientName,
    recipientPhone: order.recipientPhone, address: order.address, zoneCode: order.zoneCode,
    cardMessage: order.cardMessage, shopNote: order.shopNote, paymentMethod: order.paymentMethod,
    subtotal: order.subtotal, shippingFee: order.shippingFee, total: order.total,
    lines: order.items.map((line) => ({ productId: line.productId, code: line.productCode, name: line.productName, unitPrice: line.unitPrice, quantity: line.quantity, lineTotal: line.lineTotal })),
    history: order.history.map((event) => ({ status: event.toStatus, createdAt: event.createdAt.toISOString() })),
  };
}

export function createOrdersRouter(db: PrismaClient) {
  const router = express.Router();
  router.post("/api/v1/orders/preview", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!validateCsrf(req, res)) return;
    let session;
    try { session = await findActiveSession(db, req); }
    catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể xác minh phiên đăng nhập.")); return; }
    if (!session) { res.status(401).json(error("UNAUTHENTICATED", "Vui lòng đăng nhập để tiếp tục.")); return; }
    if (session.user.role !== "CUSTOMER") { res.status(403).json(error("FORBIDDEN", "Chỉ khách hàng được xem trước đơn hàng.")); return; }

    const parsed = previewBody.safeParse(req.body);
    if (!parsed.success) { res.status(422).json(error("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", validationFields(parsed.error, req.body))); return; }

    const quantities = new Map<number, number>();
    for (const item of parsed.data.items) quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
    if ([...quantities.values()].some((quantity) => !Number.isSafeInteger(quantity))) {
      res.status(422).json(error("VALIDATION_ERROR", "Tổng số lượng sản phẩm vượt quá giới hạn.", { items: "Vui lòng giảm số lượng." })); return;
    }
    try {
      const zone = await db.shippingZone.findUnique({ where: { id: parsed.data.zoneId }, select: { id: true, fee: true } });
      if (!zone) { res.status(422).json(error("VALIDATION_ERROR", "Vui lòng chọn vùng giao hợp lệ.", { zoneId: "Vùng giao không tồn tại." })); return; }

      const ids = [...quantities.keys()];
      const products = await db.product.findMany({
        where: { id: { in: ids } },
        include: { category: { select: { name: true, isVisible: true } } },
      });
      const byId = new Map(products.map((product) => [product.id, product]));
      const lines = [];
      for (const [index, productId] of ids.entries()) {
        const product = byId.get(productId);
        if (!product || !product.isVisible || !product.category.isVisible) {
          res.status(409).json(error("PRODUCT_UNAVAILABLE", "Một hoặc nhiều mẫu hoa không còn được bán.", { [`items.${index}.productId`]: "Mẫu hoa không khả dụng." })); return;
        }
        const quantity = quantities.get(productId)!;
        if (product.stock < quantity) {
          res.status(409).json(error("OUT_OF_STOCK", "Sản phẩm không đủ số lượng.", { [`items.${index}.quantity`]: "Vui lòng giảm số lượng trước khi tiếp tục." })); return;
        }
        const lineTotal = product.price * quantity;
        if (!Number.isSafeInteger(lineTotal)) { res.status(422).json(error("VALIDATION_ERROR", "Tổng tiền vượt quá giới hạn.")); return; }
        lines.push({ productId, code: `SP${String(product.id).padStart(6, "0")}`, name: product.name, quantity, unitPrice: product.price, lineTotal });
      }
      const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
      const total = subtotal + zone.fee;
      if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(total)) { res.status(422).json(error("VALIDATION_ERROR", "Tổng tiền vượt quá giới hạn.")); return; }
      res.json(previewResponse.parse({ success: true, data: { lines, subtotal, shippingFee: zone.fee, total } }));
    } catch {
      res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể tính trước đơn hàng lúc này."));
    }
  });
  router.post("/api/v1/orders", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!validateCsrf(req, res)) return;
    const session = await findActiveSession(db, req).catch(() => null);
    if (!session) { res.status(401).json(error("UNAUTHENTICATED", "Vui lòng đăng nhập để đặt hàng.")); return; }
    if (session.user.role !== "CUSTOMER") { res.status(403).json(error("FORBIDDEN", "Chỉ khách hàng được đặt hàng.")); return; }
    const key = req.get("Idempotency-Key")?.trim();
    if (!key || key.length > 100) { res.status(422).json(error("VALIDATION_ERROR", "Thiếu khóa xác nhận đơn hàng.", { idempotencyKey: "Vui lòng tải lại trang và thử lại." })); return; }
    const parsed = createBody.safeParse(req.body);
    if (!parsed.success) { res.status(422).json(error("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", validationFields(parsed.error, req.body))); return; }
    const input = parsed.data;
    const quotes = new Map<number, number>();
    const quantities = new Map<number, number>();
    for (const line of input.items) {
      const expectedPrice = quotes.get(line.productId);
      if (expectedPrice !== undefined && expectedPrice !== line.expectedUnitPrice) {
        res.status(422).json(error("VALIDATION_ERROR", "Các dòng sản phẩm trùng nhau phải có cùng giá xem trước.", { items: "Vui lòng cập nhật lại giỏ hàng." })); return;
      }
      quotes.set(line.productId, line.expectedUnitPrice);
      quantities.set(line.productId, (quantities.get(line.productId) ?? 0) + line.quantity);
    }
    const canonical = { ...input, items: [...quantities].sort(([a], [b]) => a - b).map(([productId, quantity]) => ({ productId, quantity, expectedUnitPrice: input.items.find((x) => x.productId === productId)!.expectedUnitPrice })) };
    const requestHash = createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
    try {
      const existing = await db.order.findUnique({ where: { userId_idempotencyKey: { userId: session.user.id, idempotencyKey: key } }, include: { items: true } });
      if (existing) {
        if (existing.requestHash !== requestHash) { res.status(409).json(error("IDEMPOTENCY_CONFLICT", "Mã xác nhận này đã được dùng cho nội dung đơn khác.")); return; }
        res.status(200).json({ success: true, data: await orderDetail(db, existing.id, session.user.id) }); return;
      }
      const now = new Date();
      const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
      const date = new Date(`${input.deliveryDate}T00:00:00.000Z`);
      const max = new Date(`${today}T00:00:00.000Z`); max.setUTCDate(max.getUTCDate() + 30);
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== input.deliveryDate || input.deliveryDate < today || date > max) { res.status(422).json(error("VALIDATION_ERROR", "Ngày giao phải từ hôm nay đến 30 ngày tới.", { deliveryDate: "Chọn ngày giao hợp lệ." })); return; }
      const result = await withSerializableRetry(() => db.$transaction(async (tx) => {
        const zone = await tx.shippingZone.findUnique({ where: { id: input.zoneId } });
        if (!zone) throw new Error("ZONE_INVALID");
        const products = await tx.product.findMany({ where: { id: { in: [...quantities.keys()] } }, include: { category: true } });
        const map = new Map(products.map((p) => [p.id, p]));
        const lines = [...quantities].sort(([a], [b]) => a - b).map(([productId, quantity]) => {
          const product = map.get(productId);
          if (!product || !product.isVisible || !product.category.isVisible) throw new Error("PRODUCT_UNAVAILABLE");
          if (product.price !== canonical.items.find((x) => x.productId === productId)?.expectedUnitPrice || zone.fee !== input.expectedShippingFee) throw new Error("PRICE_CHANGED");
          const lineTotal = product.price * quantity;
          if (!Number.isSafeInteger(lineTotal)) throw new Error("PRICE_CHANGED");
          return { product, quantity, lineTotal };
        });
        const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
        if (subtotal + zone.fee !== input.expectedTotal) throw new Error("PRICE_CHANGED");
        const customer = await tx.user.findUniqueOrThrow({ where: { id: session.user.id } });
        if (!customer.phone) throw new Error("BUYER_PHONE_REQUIRED");
        for (const line of lines) {
          const updated = await tx.product.updateMany({ where: { id: line.product.id, stock: { gte: line.quantity }, isVisible: true, version: line.product.version }, data: { stock: { decrement: line.quantity }, version: { increment: 1 } } });
          if (!updated.count) throw new Error("OUT_OF_STOCK");
        }
        const order = await tx.order.create({ data: {
          userId: customer.id, zoneId: zone.id, zoneCode: zone.code, buyerName: customer.fullName, buyerPhone: customer.phone,
          recipientName: input.recipientName, recipientPhone: input.recipientPhone, address: input.address, deliveryDate: date,
          cardMessage: input.cardMessage || null, shopNote: input.shopNote || null, paymentMethod: "COD", subtotal, shippingFee: zone.fee, total: subtotal + zone.fee, idempotencyKey: key, requestHash,
          items: { create: lines.map(({ product, quantity, lineTotal }) => ({ productId: product.id, productCode: `SP${String(product.id).padStart(6, "0")}`, productName: product.name, unitPrice: product.price, quantity, lineTotal })) },
          history: { create: { actorId: customer.id, fromStatus: null, toStatus: "PENDING" } },
        } });
        return order;
      }, { isolationLevel: "Serializable" }));
      res.status(201).json({ success: true, data: await orderDetail(db, result.id, session.user.id) });
    } catch (cause) {
      const code = cause instanceof Error ? cause.message : "";
      const existing = await db.order.findUnique({ where: { userId_idempotencyKey: { userId: session.user.id, idempotencyKey: key } } }).catch(() => null);
      if (existing) { if (existing.requestHash === requestHash) { res.status(200).json({ success: true, data: await orderDetail(db, existing.id, session.user.id) }); return; } res.status(409).json(error("IDEMPOTENCY_CONFLICT", "Mã xác nhận này đã được dùng cho nội dung đơn khác.")); return; }
      if (code === "OUT_OF_STOCK") { res.status(409).json(error(code, "Sản phẩm không đủ số lượng.")); return; }
      if (code === "PRODUCT_UNAVAILABLE") { res.status(409).json(error(code, "Một hoặc nhiều mẫu hoa không còn được bán.")); return; }
      if (code === "PRICE_CHANGED") {
        const [zone, products] = await Promise.all([
          db.shippingZone.findUnique({ where: { id: input.zoneId } }),
          db.product.findMany({ where: { id: { in: [...quantities.keys()] } }, include: { category: { select: { name: true, isVisible: true } } } }),
        ]);
        const byId = new Map(products.map((product) => [product.id, product]));
        const lines = [...quantities].map(([productId, quantity]) => {
          const product = byId.get(productId);
          if (!product || !product.isVisible || !product.category.isVisible) return null;
          return { productId, code: `SP${String(product.id).padStart(6, "0")}`, name: product.name, quantity, unitPrice: product.price, lineTotal: product.price * quantity };
        }).filter((line): line is NonNullable<typeof line> => line !== null);
        const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
        res.status(409).json({ success: false, error: { code, message: "Giá hoặc phí giao đã thay đổi. Vui lòng xem lại đơn.", current: zone ? { lines, subtotal, shippingFee: zone.fee, total: subtotal + zone.fee } : null } }); return;
      }
      if (code === "BUYER_PHONE_REQUIRED") { res.status(422).json(error("VALIDATION_ERROR", "Vui lòng bổ sung số điện thoại người đặt.")); return; }
      if (code === "ZONE_INVALID") { res.status(422).json(error("VALIDATION_ERROR", "Vui lòng chọn vùng giao hợp lệ.")); return; }
      if (hasPrismaCode(cause, "P2034")) { res.status(409).json(error("ORDER_CONFLICT", "Đơn hàng vừa có thay đổi đồng thời. Vui lòng thử lại.")); return; }
      res.status(503).json(error("DATABASE_UNAVAILABLE", "Chưa thể xác nhận đơn hàng lúc này. Giỏ hàng được giữ lại để bạn thử lại."));
    }
  });
  router.get("/api/v1/orders/:id", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const session = await findActiveSession(db, req).catch(() => null);
    if (!session || session.user.role !== "CUSTOMER") { res.status(401).json(error("UNAUTHENTICATED", "Vui lòng đăng nhập để xem đơn hàng.")); return; }
    const id = Number(req.params.id);
    const order = Number.isSafeInteger(id) && id > 0 ? await orderDetail(db, id, session.user.id).catch(() => null) : null;
    if (!order) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
    res.json({ success: true, data: order });
  });
  router.post("/api/v1/orders/:id/cancel", async (req, res) => {
    res.set("Cache-Control", "no-store");
    if (!validateCsrf(req, res)) return;
    const session = await findActiveSession(db, req).catch(() => null);
    if (!session) { res.status(401).json(error("UNAUTHENTICATED", "Vui lòng đăng nhập để hủy đơn.")); return; }
    if (session.user.role !== "CUSTOMER") { res.status(403).json(error("FORBIDDEN", "Chỉ khách hàng được hủy đơn của mình.")); return; }
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
    const body = cancellationBody.safeParse(req.body ?? {});
    if (!body.success) { res.status(422).json(error("VALIDATION_ERROR", "Lý do hủy đơn không hợp lệ.")); return; }
    try {
      const result = await transitionOrderStatus(db, { orderId: id.data, userId: session.user.id, actorId: session.user.id, expectedStatus: "PENDING", status: "CANCELLED", reason: body.data.reason });
      if (!result.ok) {
        const messages = { NOT_FOUND: "Không tìm thấy đơn hàng.", INVALID_TRANSITION: "Không thể hủy đơn ở trạng thái hiện tại.", STALE_ORDER: "Đơn hàng đã thay đổi. Vui lòng tải lại." };
        res.status(result.kind === "NOT_FOUND" ? 404 : 409).json(error(result.kind, messages[result.kind]));
        return;
      }
      res.json({ success: true, data: await orderDetail(db, id.data, session.user.id) });
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể hủy đơn hàng lúc này.")); }
  });
  router.get("/api/v1/orders", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const session = await findActiveSession(db, req).catch(() => null);
    if (!session || session.user.role !== "CUSTOMER") { res.status(401).json(error("UNAUTHENTICATED", "Vui lòng đăng nhập để xem đơn hàng.")); return; }
    const query = customerOrdersQuery.safeParse({ page: req.query.page });
    if (!query.success) { res.status(422).json(error("VALIDATION_ERROR", "Trang đơn hàng không hợp lệ.")); return; }
    const page = query.data.page;
    try {
      const pageSize = 10;
      const where = { userId: session.user.id };
      const [orders, total] = await Promise.all([
        db.order.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize, select: { id: true, status: true, createdAt: true, deliveryDate: true, total: true } }),
        db.order.count({ where }),
      ]);
      res.json({ success: true, data: orders.map((order) => ({ id: order.id, code: orderCodeForId(order.id), status: order.status, createdAt: order.createdAt.toISOString(), deliveryDate: order.deliveryDate.toISOString().slice(0, 10), total: order.total })), meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) } });
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể tải lịch sử đơn hàng lúc này.")); }
  });
  return router;
}

function response(description: string, schema: z.ZodType, example: unknown) {
  return { description, headers: { "Cache-Control": { required: true, schema: { type: "string", const: "no-store" }, example: "no-store" } }, content: { "application/json": { schema: z.toJSONSchema(schema), example } } };
}

function responseExamples(description: string, schema: z.ZodType, examples: Record<string, { summary: string; value: unknown }>) {
  return { description, headers: { "Cache-Control": { required: true, schema: { type: "string", const: "no-store" }, example: "no-store" } }, content: { "application/json": { schema: z.toJSONSchema(schema), examples } } };
}

export function ordersOpenApiPaths() {
  return {
    "/api/v1/orders": { get: {
      summary: "Danh sách đơn của khách hiện tại",
      parameters: [{ in: "query", name: "page", required: false, schema: { type: "integer", minimum: 1, default: 1 } }],
      responses: {
        200: response("Các đơn thuộc phiên khách hàng hiện tại", z.object({ success: z.literal(true), data: z.array(z.object({ id: z.number().int(), code: z.string(), status: z.string(), createdAt: z.string().datetime(), deliveryDate: z.string(), total: z.number().int() })), meta: z.object({ page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int() }) }), { success: true, data: [{ id: 1, code: "DH000001", status: "PENDING", createdAt: orderExample.data.createdAt, deliveryDate: orderExample.data.deliveryDate, total: orderExample.data.total }], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } }),
        401: response("Chưa đăng nhập", apiErrorSchema, error("UNAUTHENTICATED", "Vui lòng đăng nhập để xem đơn hàng.")),
        422: response("Trang không hợp lệ", apiErrorSchema, error("VALIDATION_ERROR", "Trang đơn hàng không hợp lệ.")),
        503: response("Cơ sở dữ liệu không khả dụng", apiErrorSchema, error("DATABASE_UNAVAILABLE", "Không thể tải lịch sử đơn hàng lúc này.")),
      },
    }, post: {
      summary: "Tạo đơn COD với khóa chống gửi trùng",
      parameters: [
        { in: "header", name: "Idempotency-Key", required: true, schema: { type: "string", maxLength: 100 } },
        { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
        { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
      ],
      requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(createBody), example: { items: [{ productId: 1, quantity: 2, expectedUnitPrice: 490000 }], zoneId: 1, expectedShippingFee: 30000, expectedTotal: 1010000, recipientName: "Nguyễn An", recipientPhone: "0900000000", address: "Địa chỉ giao mẫu", deliveryDate: "2026-12-20", cardMessage: "Chúc mừng sinh nhật!", shopNote: "", paymentMethod: "COD" } } } },
      responses: {
        201: response("Đơn đã được tạo, trừ tồn và ghi lịch sử", orderSuccess, orderExample),
        200: response("Trả lại chi tiết đơn đã tạo cho cùng khách và nội dung", orderSuccess, orderExample),
        401: response("Chưa đăng nhập", apiErrorSchema, error("UNAUTHENTICATED", "Vui lòng đăng nhập để đặt hàng.")),
        409: responseExamples("Tồn kho, giá hoặc khóa bị xung đột", z.union([apiErrorSchema, priceChangedError]), {
          outOfStock: { summary: "Tồn không đủ", value: error("OUT_OF_STOCK", "Sản phẩm không đủ số lượng.") },
          priceChanged: { summary: "Giá hoặc phí đã thay đổi", value: { success: false, error: { code: "PRICE_CHANGED", message: "Giá hoặc phí giao đã thay đổi. Vui lòng xem lại đơn.", current: { lines: [{ productId: 1, code: "SP000001", name: "Hồng Ban Mai", quantity: 2, unitPrice: 500000, lineTotal: 1000000 }], subtotal: 1000000, shippingFee: 30000, total: 1030000 } } } },
          orderConflict: { summary: "Đang có yêu cầu cùng lúc", value: error("ORDER_CONFLICT", "Đơn hàng vừa có thay đổi đồng thời. Vui lòng thử lại.") },
          idempotencyConflict: { summary: "Khóa đã dùng cho nội dung khác", value: error("IDEMPOTENCY_CONFLICT", "Mã xác nhận này đã được dùng cho nội dung đơn khác.") },
        }),
        422: response("Dữ liệu không hợp lệ", apiErrorSchema, error("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.")),
      },
    } },
    "/api/v1/orders/{id}": { get: {
      summary: "Đọc chi tiết đơn của khách hiện tại",
      parameters: [{ in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }],
      responses: { 200: response("Chi tiết đơn và thông tin COD", orderSuccess, orderExample), 401: response("Chưa đăng nhập", apiErrorSchema, error("UNAUTHENTICATED", "Vui lòng đăng nhập để xem đơn hàng.")), 404: response("Không tìm thấy đơn của khách hiện tại", apiErrorSchema, error("NOT_FOUND", "Không tìm thấy đơn hàng.")) },
    } },
    "/api/v1/orders/{id}/cancel": { post: {
      summary: "Khách hủy đơn đang chờ xác nhận",
      parameters: [
        { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
        { in: "cookie", name: "NH_CSRF", required: true, schema: { type: "string" } },
        { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } },
        { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
        { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
      ],
      requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(cancellationBody), example: { reason: "Tôi muốn đổi mẫu hoa." } } } },
      responses: {
        200: response("Đơn đã hủy và hoàn tồn", orderSuccess, { ...orderExample, data: { ...orderExample.data, status: "CANCELLED", history: [...orderExample.data.history, { status: "CANCELLED", createdAt: "2026-12-16T04:00:00.000Z" }] } }),
        401: response("Chưa đăng nhập", apiErrorSchema, error("UNAUTHENTICATED", "Vui lòng đăng nhập để hủy đơn.")),
        403: responseExamples("Sai vai trò hoặc CSRF không hợp lệ", apiErrorSchema, {
          forbidden: { summary: "Sai vai trò", value: error("FORBIDDEN", "Chỉ khách hàng được hủy đơn của mình.") },
          csrfInvalid: { summary: "CSRF thiếu hoặc sai", value: error("CSRF_INVALID", "Yêu cầu không hợp lệ. Vui lòng tải lại trang và thử lại.") },
        }),
        404: response("Không tìm thấy đơn của khách hiện tại", apiErrorSchema, error("NOT_FOUND", "Không tìm thấy đơn hàng.")),
        409: responseExamples("Đơn không còn ở trạng thái chờ hoặc bước chuyển không hợp lệ", apiErrorSchema, {
          staleOrder: { summary: "Đơn đã thay đổi", value: error("STALE_ORDER", "Đơn hàng đã thay đổi. Vui lòng tải lại.") },
          invalidTransition: { summary: "Không thể hủy đơn", value: error("INVALID_TRANSITION", "Không thể hủy đơn ở trạng thái hiện tại.") },
        }),
        422: response("Lý do không hợp lệ", apiErrorSchema, error("VALIDATION_ERROR", "Lý do hủy đơn không hợp lệ.")),
        503: response("Cơ sở dữ liệu không khả dụng", apiErrorSchema, error("DATABASE_UNAVAILABLE", "Không thể hủy đơn hàng lúc này.")),
      },
    } },
    "/api/v1/orders/preview": { post: {
    summary: "Tính trước đơn COD mà không tạo đơn hoặc trừ tồn",
    description: "Yêu cầu phiên CUSTOMER, cookie NH_SESSION, CSRF hợp lệ và Origin cùng nguồn. Giá và phí luôn đọc từ PostgreSQL.",
    parameters: [
      { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
      { in: "cookie", name: "NH_CSRF", required: true, schema: { type: "string" } },
      { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
      { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
    ],
    requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(previewBody), example: { items: [{ productId: 1, quantity: 2 }], zoneId: 1 } } } },
    responses: {
      200: response("Tổng đơn hiện tại", previewResponse, { success: true, data: { lines: [{ productId: 1, code: "SP000001", name: "Hồng Ban Mai", quantity: 2, unitPrice: 490000, lineTotal: 980000 }], subtotal: 980000, shippingFee: 30000, total: 1010000 } }),
      401: response("Chưa đăng nhập", apiErrorSchema, error("UNAUTHENTICATED", "Vui lòng đăng nhập để tiếp tục.")),
      403: responseExamples("Sai vai trò hoặc CSRF không hợp lệ", apiErrorSchema, {
        forbidden: { summary: "Tài khoản không có quyền khách hàng", value: error("FORBIDDEN", "Chỉ khách hàng được xem trước đơn hàng.") },
        csrfInvalid: { summary: "CSRF thiếu hoặc sai", value: error("CSRF_INVALID", "Yêu cầu không hợp lệ. Vui lòng tải lại trang và thử lại.") },
      }),
      409: responseExamples("Mẫu ẩn hoặc không đủ tồn", apiErrorSchema, {
        outOfStock: { summary: "Tồn không đủ", value: error("OUT_OF_STOCK", "Sản phẩm không đủ số lượng.", { "items.0.quantity": "Vui lòng giảm số lượng trước khi tiếp tục." }) },
        productUnavailable: { summary: "Mẫu hoặc danh mục đã ẩn", value: error("PRODUCT_UNAVAILABLE", "Một hoặc nhiều mẫu hoa không còn được bán.", { "items.0.productId": "Mẫu hoa không khả dụng." }) },
      }),
      422: response("Dữ liệu không hợp lệ", apiErrorSchema, error("VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.")),
      503: response("Không thể đọc dữ liệu hiện tại", apiErrorSchema, error("DATABASE_UNAVAILABLE", "Không thể tính trước đơn hàng lúc này.")),
    },
  } } };
}
