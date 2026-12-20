import express from "express";
import { z } from "zod";
import type { Prisma, PrismaClient } from "@prisma/client";
import { requireAdmin } from "./auth/admin-middleware.js";
import { orderCodeForId } from "./order-format.js";
import { transitionOrderStatus } from "./order-status-service.js";

const querySchema = z.strictObject({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["PENDING", "PROCESSING", "SHIPPING", "COMPLETED", "CANCELLED", "DELIVERY_FAILED", "CLOSED_FAILED"]).optional(),
  orderedDate: z.iso.date().optional(),
  deliveryDate: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(Math.floor(Number.MAX_SAFE_INTEGER / 10)).default(1),
});

const error = (code: string, message: string) => ({ success: false, error: { code, message } });
const summarySchema = z.strictObject({ id: z.number().int(), code: z.string(), status: z.string(), createdAt: z.string().datetime(), deliveryDate: z.string(), buyerName: z.string(), buyerPhone: z.string(), recipientName: z.string(), recipientPhone: z.string(), total: z.number().int() });
const detailSchema = summarySchema.extend({ address: z.string(), zoneCode: z.string(), cardMessage: z.string().nullable(), shopNote: z.string().nullable(), paymentMethod: z.string(), subtotal: z.number().int(), shippingFee: z.number().int(), lines: z.array(z.strictObject({ productId: z.number().int(), code: z.string(), name: z.string(), quantity: z.number().int(), unitPrice: z.number().int(), lineTotal: z.number().int() })), history: z.array(z.strictObject({ status: z.string(), fromStatus: z.string().nullable(), createdAt: z.string().datetime(), actor: z.strictObject({ id: z.number().int(), fullName: z.string(), role: z.string() }), reason: z.string().nullable(), internalNote: z.string().nullable(), restocked: z.boolean().nullable() })) });
const statusTransitionSchema = z.strictObject({ expectedStatus: z.enum(["PENDING", "PROCESSING"]), status: z.enum(["PROCESSING", "SHIPPING"]), internalNote: z.string().trim().max(500).optional() });
const orderDetailInclude = { items: { orderBy: { id: "asc" } }, history: { include: { actor: { select: { id: true, fullName: true, role: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } satisfies Prisma.OrderInclude;
type AdminOrderDetail = Prisma.OrderGetPayload<{ include: typeof orderDetailInclude }>;
function formatSummary(order: { id: number; status: string; createdAt: Date; deliveryDate: Date; buyerName: string; buyerPhone: string; recipientName: string; recipientPhone: string; total: number }) {
  return { id: order.id, code: orderCodeForId(order.id), status: order.status, createdAt: order.createdAt.toISOString(), deliveryDate: order.deliveryDate.toISOString().slice(0, 10), buyerName: order.buyerName, buyerPhone: order.buyerPhone, recipientName: order.recipientName, recipientPhone: order.recipientPhone, total: order.total };
}
function formatDetail(order: AdminOrderDetail) {
  return { ...formatSummary(order), address: order.address, zoneCode: order.zoneCode, cardMessage: order.cardMessage, shopNote: order.shopNote, paymentMethod: order.paymentMethod, subtotal: order.subtotal, shippingFee: order.shippingFee, lines: order.items.map((line) => ({ productId: line.productId, code: line.productCode, name: line.productName, quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: line.lineTotal })), history: order.history.map((event) => ({ status: event.toStatus, fromStatus: event.fromStatus, createdAt: event.createdAt.toISOString(), actor: { id: event.actor.id, fullName: event.actor.fullName, role: event.actor.role }, reason: event.reason, internalNote: event.internalNote, restocked: event.restocked })) };
}
const errorSchema = z.strictObject({ success: z.literal(false), error: z.strictObject({ code: z.string(), message: z.string() }) });
const errorResponse = (description: string, code: string, message: string) => ({ description, content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error(code, message) } } });
const sessionParameter = { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } };

export function createAdminOrdersRouter(db: PrismaClient) {
  const router = express.Router();
  router.use(requireAdmin(db));
  router.get("/api/v1/admin/orders", async (req, res) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) { res.status(422).json(error("VALIDATION_ERROR", "Bộ lọc đơn hàng không hợp lệ.")); return; }
    const { q, status, orderedDate, deliveryDate, page } = parsed.data;
    const dayStart = (value: string) => new Date(`${value}T00:00:00+07:00`);
    const codeId = q && /^DH\d+$/i.test(q) ? Number(q.slice(2)) : NaN;
    const searchableOrderId = Number.isSafeInteger(codeId) ? codeId : undefined;
    try {
      const where: Prisma.OrderWhereInput = {
          ...(status ? { status } : {}),
          ...(orderedDate ? { createdAt: { gte: dayStart(orderedDate), lt: new Date(dayStart(orderedDate).getTime() + 86_400_000) } } : {}),
          ...(deliveryDate ? { deliveryDate: new Date(`${deliveryDate}T00:00:00.000Z`) } : {}),
          ...(q ? { OR: [
            { buyerName: { contains: q, mode: "insensitive" } }, { buyerPhone: { contains: q } },
            { recipientName: { contains: q, mode: "insensitive" } }, { recipientPhone: { contains: q } },
            ...(searchableOrderId !== undefined ? [{ id: searchableOrderId }] : []),
          ] } : {}),
      };
      const [orders, total] = await Promise.all([
        db.order.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 10, take: 10 }),
        db.order.count({ where }),
      ]);
      const data = orders.map(formatSummary);
      res.json(z.strictObject({ success: z.literal(true), data: z.array(summarySchema), meta: z.strictObject({ page: z.number().int(), pageSize: z.literal(10), total: z.number().int(), totalPages: z.number().int() }) }).parse({ success: true, data, meta: { page, pageSize: 10, total, totalPages: Math.ceil(total / 10) } }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể tải danh sách đơn hàng lúc này.")); }
  });
  router.get("/api/v1/admin/orders/:id", async (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
    try {
      const order = await db.order.findUnique({ where: { id: id.data }, include: orderDetailInclude });
      if (!order) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
      res.json(z.strictObject({ success: z.literal(true), data: detailSchema }).parse({ success: true, data: formatDetail(order) }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể tải chi tiết đơn hàng lúc này.")); }
  });
  router.patch("/api/v1/admin/orders/:id/status", async (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
    const body = statusTransitionSchema.safeParse(req.body);
    if (!body.success) { res.status(422).json(error("VALIDATION_ERROR", "Thông tin chuyển trạng thái không hợp lệ.")); return; }
    try {
      const result = await transitionOrderStatus(db, { orderId: id.data, actorId: res.locals.adminSession.user.id, ...body.data });
      if (!result.ok) {
        const messages = { NOT_FOUND: "Không tìm thấy đơn hàng.", INVALID_TRANSITION: "Không thể chuyển sang trạng thái đã chọn.", STALE_ORDER: "Đơn hàng đã thay đổi. Vui lòng tải lại." };
        res.status(result.kind === "NOT_FOUND" ? 404 : 409).json(error(result.kind, messages[result.kind]));
        return;
      }
      const order = await db.order.findUnique({ where: { id: id.data }, include: orderDetailInclude });
      if (!order) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
      res.json(z.strictObject({ success: z.literal(true), data: detailSchema }).parse({ success: true, data: formatDetail(order) }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể cập nhật trạng thái đơn hàng lúc này.")); }
  });
  router.patch("/api/v1/admin/orders/:id/status", async (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
    const body = statusTransitionSchema.safeParse(req.body);
    if (!body.success) { res.status(422).json(error("VALIDATION_ERROR", "Thông tin chuyển trạng thái không hợp lệ.")); return; }
    try {
      const result = await transitionOrderStatus(db, { orderId: id.data, actorId: res.locals.adminSession.user.id, ...body.data });
      if (!result.ok) {
        const messages = { NOT_FOUND: "Không tìm thấy đơn hàng.", INVALID_TRANSITION: "Không thể chuyển sang trạng thái đã chọn.", STALE_ORDER: "Đơn hàng đã thay đổi. Vui lòng tải lại." };
        res.status(result.kind === "NOT_FOUND" ? 404 : 409).json(error(result.kind, messages[result.kind]));
        return;
      }
      const order = await db.order.findUnique({ where: { id: id.data }, include: orderDetailInclude });
      if (!order) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
      res.json(z.strictObject({ success: z.literal(true), data: detailSchema }).parse({ success: true, data: formatDetail(order) }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể cập nhật trạng thái đơn hàng lúc này.")); }
  });
  return router;
}

export function adminOrdersOpenApiPaths() {
  const query = { q: { type: "string" }, status: { type: "string", enum: ["PENDING", "PROCESSING", "SHIPPING", "COMPLETED", "CANCELLED", "DELIVERY_FAILED", "CLOSED_FAILED"] }, orderedDate: { type: "string", format: "date" }, deliveryDate: { type: "string", format: "date" }, page: { type: "integer", minimum: 1 } };
  const listSchema = z.strictObject({ success: z.literal(true), data: z.array(summarySchema), meta: z.strictObject({ page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int() }) });
  const detailSuccess = z.strictObject({ success: z.literal(true), data: detailSchema });
  const authParams = [sessionParameter];
  return {
    "/api/v1/admin/orders": { get: { summary: "Tra cứu đơn quản trị", parameters: [...authParams, ...Object.entries(query).map(([name, schema]) => ({ in: "query", name, required: false, schema }))], responses: {
      200: { description: "Danh sách đơn phân trang", content: { "application/json": { schema: z.toJSONSchema(listSchema), example: { success: true, data: [{ id: 1, code: "DH000001", status: "PENDING", createdAt: "2026-12-20T03:00:00.000Z", deliveryDate: "2026-12-22", buyerName: "Nguyễn An", buyerPhone: "0900000000", recipientName: "Trần Bình", recipientPhone: "0911111111", total: 490000 }], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } } } },
      401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị."), 403: errorResponse("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền quản trị."), 422: errorResponse("Bộ lọc không hợp lệ", "VALIDATION_ERROR", "Bộ lọc đơn hàng không hợp lệ."), 503: errorResponse("Cơ sở dữ liệu không khả dụng", "DATABASE_UNAVAILABLE", "Không thể tải danh sách đơn hàng lúc này."),
    } } },
    "/api/v1/admin/orders/{id}": { get: { summary: "Chi tiết đơn quản trị và lịch sử đầy đủ", parameters: [...authParams, { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }], responses: {
      200: { description: "Chi tiết đơn", content: { "application/json": { schema: z.toJSONSchema(detailSuccess), example: { success: true, data: { id: 1, code: "DH000001", status: "PENDING", createdAt: "2026-12-20T03:00:00.000Z", deliveryDate: "2026-12-22", buyerName: "Nguyễn An", buyerPhone: "0900000000", recipientName: "Trần Bình", recipientPhone: "0911111111", total: 490000, address: "123 Đường Hoa", zoneCode: "LC", cardMessage: "Chúc mừng", shopNote: "Gói cẩn thận", paymentMethod: "COD", subtotal: 490000, shippingFee: 0, lines: [{ productId: 1, code: "SP000001", name: "Bó hồng", quantity: 1, unitPrice: 490000, lineTotal: 490000 }], history: [{ status: "PENDING", fromStatus: null, createdAt: "2026-12-20T03:00:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: null, internalNote: null, restocked: null }] } } } } },
      401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị."), 403: errorResponse("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền quản trị."), 404: errorResponse("Không tìm thấy đơn hàng", "NOT_FOUND", "Không tìm thấy đơn hàng."), 503: errorResponse("Cơ sở dữ liệu không khả dụng", "DATABASE_UNAVAILABLE", "Không thể tải chi tiết đơn hàng lúc này."),
    } } },
    "/api/v1/admin/orders/{id}/status": { patch: { summary: "Chuyển đơn từ PENDING đến PROCESSING hoặc từ PROCESSING đến SHIPPING", parameters: [...authParams, { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }, { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(statusTransitionSchema), example: { expectedStatus: "PENDING", status: "PROCESSING", internalNote: "Đã xác nhận thông tin đặt hoa." } } } }, responses: {
      200: { description: "Đơn đã chuyển trạng thái", content: { "application/json": { schema: z.toJSONSchema(z.strictObject({ success: z.literal(true), data: detailSchema })), example: { success: true, data: { id: 1, code: "DH000001", status: "PROCESSING", createdAt: "2026-12-20T03:00:00.000Z", deliveryDate: "2026-12-22", buyerName: "Nguyễn An", buyerPhone: "0900000000", recipientName: "Trần Bình", recipientPhone: "0911111111", total: 490000, address: "123 Đường Hoa", zoneCode: "LC", cardMessage: "Chúc mừng", shopNote: "Gói cẩn thận", paymentMethod: "COD", subtotal: 490000, shippingFee: 0, lines: [{ productId: 1, code: "SP000001", name: "Bó hồng", quantity: 1, unitPrice: 490000, lineTotal: 490000 }], history: [{ status: "PENDING", fromStatus: null, createdAt: "2026-12-20T02:55:00.000Z", actor: { id: 3, fullName: "Nguyễn An", role: "CUSTOMER" }, reason: null, internalNote: null, restocked: null }, { status: "PROCESSING", fromStatus: "PENDING", createdAt: "2026-12-20T03:00:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: null, internalNote: "Đã xác nhận thông tin đơn.", restocked: null }] } } } } },
      401: { description: "Chưa đăng nhập", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("UNAUTHENTICATED", "Vui lòng đăng nhập quản trị.") } } },
      403: { description: "Không đủ quyền", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("FORBIDDEN", "Bạn không có quyền quản trị.") } } },
      404: { description: "Không tìm thấy đơn", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("NOT_FOUND", "Không tìm thấy đơn hàng.") } } },
      409: { description: "Trạng thái dự kiến đã cũ hoặc bước chuyển không hợp lệ", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("STALE_ORDER", "Đơn hàng đã thay đổi. Vui lòng tải lại.") } } },
      422: { description: "Thông tin không hợp lệ", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("VALIDATION_ERROR", "Thông tin chuyển trạng thái không hợp lệ.") } } },
      503: { description: "Cơ sở dữ liệu không khả dụng", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("DATABASE_UNAVAILABLE", "Không thể cập nhật trạng thái đơn hàng lúc này.") } } },
    } } },
    "/api/v1/admin/orders/{id}/status": { patch: { summary: "Xác nhận hoặc chuyển đơn sang giao", parameters: [...authParams, { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }, { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } }], requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(statusTransitionSchema), example: { expectedStatus: "PENDING", status: "PROCESSING", internalNote: "Đã xác nhận thông tin đơn." } } } }, responses: {
      200: { description: "Đơn đã chuyển trạng thái", content: { "application/json": { schema: z.toJSONSchema(z.strictObject({ success: z.literal(true), data: detailSchema })) } } },
      401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị."), 403: errorResponse("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền quản trị."), 404: errorResponse("Không tìm thấy đơn", "NOT_FOUND", "Không tìm thấy đơn hàng."), 409: errorResponse("Trạng thái đã cũ hoặc bước chuyển không hợp lệ", "STALE_ORDER", "Đơn hàng đã thay đổi. Vui lòng tải lại."), 422: errorResponse("Thông tin không hợp lệ", "VALIDATION_ERROR", "Thông tin chuyển trạng thái không hợp lệ."), 503: errorResponse("Cơ sở dữ liệu không khả dụng", "DATABASE_UNAVAILABLE", "Không thể cập nhật trạng thái đơn hàng lúc này."),
    } } },
  };
}
