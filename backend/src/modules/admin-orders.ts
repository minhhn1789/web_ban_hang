import express from "express";
import { z } from "zod";
import type { Prisma, PrismaClient } from "@prisma/client";
import { requireAdmin } from "./auth/admin-middleware.js";
import { validateCsrf } from "./auth/csrf.js";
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
const detailSchema = summarySchema.extend({ address: z.string(), zoneCode: z.string(), cardMessage: z.string().nullable(), shopNote: z.string().nullable(), paymentMethod: z.string(), paidAt: z.string().datetime().nullable(), subtotal: z.number().int(), shippingFee: z.number().int(), lines: z.array(z.strictObject({ productId: z.number().int(), code: z.string(), name: z.string(), quantity: z.number().int(), unitPrice: z.number().int(), lineTotal: z.number().int() })), history: z.array(z.strictObject({ status: z.string(), fromStatus: z.string().nullable(), createdAt: z.string().datetime(), actor: z.strictObject({ id: z.number().int(), fullName: z.string(), role: z.string() }), reason: z.string().nullable(), internalNote: z.string().nullable(), restocked: z.boolean().nullable() })) });
const statusTransitionSchema = z.strictObject({ expectedStatus: z.enum(["PENDING", "PROCESSING", "SHIPPING", "DELIVERY_FAILED"]), status: z.enum(["PROCESSING", "SHIPPING", "CANCELLED", "COMPLETED", "DELIVERY_FAILED", "CLOSED_FAILED"]), reason: z.string().trim().max(500).optional(), internalNote: z.string().trim().max(500).optional(), paidConfirmed: z.boolean().optional(), restock: z.boolean().optional() });
const recipientUpdateSchema = z.strictObject({ expectedStatus: z.enum(["PENDING", "PROCESSING"]), recipientName: z.string().trim().min(2).max(100), recipientPhone: z.string().regex(/^0\d{9}$/, "Số điện thoại gồm 10 chữ số và bắt đầu bằng 0."), address: z.string().trim().min(5).max(255) });
const orderDetailInclude = { items: { orderBy: { id: "asc" } }, history: { include: { actor: { select: { id: true, fullName: true, role: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } satisfies Prisma.OrderInclude;
type AdminOrderDetail = Prisma.OrderGetPayload<{ include: typeof orderDetailInclude }>;
function formatSummary(order: { id: number; status: string; createdAt: Date; deliveryDate: Date; buyerName: string; buyerPhone: string; recipientName: string; recipientPhone: string; total: number }) {
  return { id: order.id, code: orderCodeForId(order.id), status: order.status, createdAt: order.createdAt.toISOString(), deliveryDate: order.deliveryDate.toISOString().slice(0, 10), buyerName: order.buyerName, buyerPhone: order.buyerPhone, recipientName: order.recipientName, recipientPhone: order.recipientPhone, total: order.total };
}
function formatDetail(order: AdminOrderDetail) {
  return { ...formatSummary(order), address: order.address, zoneCode: order.zoneCode, cardMessage: order.cardMessage, shopNote: order.shopNote, paymentMethod: order.paymentMethod, paidAt: order.paidAt?.toISOString() ?? null, subtotal: order.subtotal, shippingFee: order.shippingFee, lines: order.items.map((line) => ({ productId: line.productId, code: line.productCode, name: line.productName, quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: line.lineTotal })), history: order.history.map((event) => ({ status: event.toStatus, fromStatus: event.fromStatus, createdAt: event.createdAt.toISOString(), actor: { id: event.actor.id, fullName: event.actor.fullName, role: event.actor.role }, reason: event.reason, internalNote: event.internalNote, restocked: event.restocked })) };
}
const errorSchema = z.strictObject({ success: z.literal(false), error: z.strictObject({ code: z.string(), message: z.string() }) });
const errorResponse = (description: string, code: string, message: string) => ({ description, content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error(code, message) } } });
const errorResponseExamples = (description: string, examples: Record<string, { summary: string; value: ReturnType<typeof error> }>) => ({ description, content: { "application/json": { schema: z.toJSONSchema(errorSchema), examples } } });
const responseExamples = (description: string, schema: z.ZodType, examples: Record<string, { summary: string; value: unknown }>) => ({ description, content: { "application/json": { schema: z.toJSONSchema(schema), examples } } });
const sessionParameter = { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } };

export function createAdminOrdersRouter(db: PrismaClient) {
  const router = express.Router();
  router.use("/api/v1/admin/orders", requireAdmin(db));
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
    if (!validateCsrf(req, res, true)) return;
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
    const body = statusTransitionSchema.safeParse(req.body);
    if (!body.success) { res.status(422).json(error("VALIDATION_ERROR", "Thông tin chuyển trạng thái không hợp lệ.")); return; }
    if (body.data.status === "CANCELLED" && !body.data.reason) { res.status(422).json(error("VALIDATION_ERROR", "Admin phải nhập lý do hủy.")); return; }
    if (body.data.status === "DELIVERY_FAILED" && !body.data.reason) { res.status(422).json(error("VALIDATION_ERROR", "Admin phải nhập lý do giao thất bại.")); return; }
    if (body.data.status === "CLOSED_FAILED" && !body.data.reason) { res.status(422).json(error("VALIDATION_ERROR", "Admin phải nhập lý do đóng đơn giao thất bại.")); return; }
    if (body.data.status === "CLOSED_FAILED" && body.data.restock === undefined) { res.status(422).json(error("VALIDATION_ERROR", "Vui lòng chọn có hoàn tồn đơn hàng hay không.")); return; }
    if (body.data.status !== "CLOSED_FAILED" && body.data.restock !== undefined) { res.status(422).json(error("VALIDATION_ERROR", "Chỉ chọn hoàn tồn khi đóng đơn giao thất bại.")); return; }
    if (body.data.status === "COMPLETED" && body.data.paidConfirmed !== true) { res.status(422).json(error("VALIDATION_ERROR", "Cần xác nhận đã thu đủ COD.")); return; }
    if (body.data.status !== "COMPLETED" && body.data.paidConfirmed !== undefined) { res.status(422).json(error("VALIDATION_ERROR", "Chỉ xác nhận thu COD khi hoàn thành đơn.")); return; }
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
  router.patch("/api/v1/admin/orders/:id/recipient", async (req, res) => {
    if (!validateCsrf(req, res, true)) return;
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
    const body = recipientUpdateSchema.safeParse(req.body);
    if (!body.success) { res.status(422).json(error("VALIDATION_ERROR", "Thông tin người nhận không hợp lệ.")); return; }
    try {
      const updated = await db.order.updateMany({
        where: { id: id.data, status: body.data.expectedStatus },
        data: { recipientName: body.data.recipientName, recipientPhone: body.data.recipientPhone, address: body.data.address },
      });
      if (updated.count !== 1) {
        const exists = await db.order.findUnique({ where: { id: id.data }, select: { id: true } });
        res.status(exists ? 409 : 404).json(error(exists ? "STALE_ORDER" : "NOT_FOUND", exists ? "Đơn hàng đã chuyển trạng thái. Vui lòng tải lại." : "Không tìm thấy đơn hàng."));
        return;
      }
      const order = await db.order.findUnique({ where: { id: id.data }, include: orderDetailInclude });
      if (!order) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
      res.json(z.strictObject({ success: z.literal(true), data: detailSchema }).parse({ success: true, data: formatDetail(order) }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể cập nhật người nhận lúc này.")); }
  });
  return router;
}

export function adminOrdersOpenApiPaths() {
  const query = { q: { type: "string" }, status: { type: "string", enum: ["PENDING", "PROCESSING", "SHIPPING", "COMPLETED", "CANCELLED", "DELIVERY_FAILED", "CLOSED_FAILED"] }, orderedDate: { type: "string", format: "date" }, deliveryDate: { type: "string", format: "date" }, page: { type: "integer", minimum: 1 } };
  const listSchema = z.strictObject({ success: z.literal(true), data: z.array(summarySchema), meta: z.strictObject({ page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int() }) });
  const detailSuccess = z.strictObject({ success: z.literal(true), data: detailSchema });
  const statusResponseBase = { id: 1, code: "DH000001", createdAt: "2026-12-20T03:00:00.000Z", deliveryDate: "2026-12-22", buyerName: "Nguyễn An", buyerPhone: "0900000000", recipientName: "Trần Bình", recipientPhone: "0911111111", total: 490000, address: "123 Đường Hoa", zoneCode: "LC", cardMessage: "Chúc mừng", shopNote: "Gói cẩn thận", paymentMethod: "COD", subtotal: 490000, shippingFee: 0, lines: [{ productId: 1, code: "SP000001", name: "Bó hồng", quantity: 1, unitPrice: 490000, lineTotal: 490000 }] };
  const statusResponseExamples = {
    cancelled: { summary: "Đơn bị hủy", value: { success: true, data: { ...statusResponseBase, status: "CANCELLED", paidAt: null, history: [{ status: "PENDING", fromStatus: null, createdAt: "2026-12-20T02:55:00.000Z", actor: { id: 3, fullName: "Nguyễn An", role: "CUSTOMER" }, reason: null, internalNote: null, restocked: null }, { status: "CANCELLED", fromStatus: "PENDING", createdAt: "2026-12-20T03:00:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: "Khách yêu cầu hủy đơn.", internalNote: "Đã gọi xác nhận.", restocked: true }] } } },
    completed: { summary: "Đã xác nhận thu đủ COD", value: { success: true, data: { ...statusResponseBase, status: "COMPLETED", paidAt: "2026-12-20T03:05:00.000Z", history: [{ status: "SHIPPING", fromStatus: "PROCESSING", createdAt: "2026-12-20T03:00:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: null, internalNote: null, restocked: null }, { status: "COMPLETED", fromStatus: "SHIPPING", createdAt: "2026-12-20T03:05:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: null, internalNote: null, restocked: null }] } } },
    deliveryFailed: { summary: "Giao thất bại, đơn chưa thu COD", value: { success: true, data: { ...statusResponseBase, status: "DELIVERY_FAILED", paidAt: null, history: [{ status: "SHIPPING", fromStatus: "PROCESSING", createdAt: "2026-12-20T03:00:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: null, internalNote: null, restocked: null }, { status: "DELIVERY_FAILED", fromStatus: "SHIPPING", createdAt: "2026-12-20T03:05:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: "Không liên lạc được người nhận.", internalNote: null, restocked: null }] } } },
    closedFailed: { summary: "Đóng đơn giao thất bại và hoàn tồn", value: { success: true, data: { ...statusResponseBase, status: "CLOSED_FAILED", paidAt: null, history: [{ status: "DELIVERY_FAILED", fromStatus: "SHIPPING", createdAt: "2026-12-20T03:05:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: "Không liên lạc được người nhận.", internalNote: null, restocked: null }, { status: "CLOSED_FAILED", fromStatus: "DELIVERY_FAILED", createdAt: "2026-12-20T03:10:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: "Người nhận không thể nhận đơn.", internalNote: null, restocked: true }] } } },
  };
  const authParams = [sessionParameter];
  return {
    "/api/v1/admin/orders": { get: { summary: "Tra cứu đơn quản trị", parameters: [...authParams, ...Object.entries(query).map(([name, schema]) => ({ in: "query", name, required: false, schema }))], responses: {
      200: { description: "Danh sách đơn phân trang", content: { "application/json": { schema: z.toJSONSchema(listSchema), example: { success: true, data: [{ id: 1, code: "DH000001", status: "PENDING", createdAt: "2026-12-20T03:00:00.000Z", deliveryDate: "2026-12-22", buyerName: "Nguyễn An", buyerPhone: "0900000000", recipientName: "Trần Bình", recipientPhone: "0911111111", total: 490000 }], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } } } },
      401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị."), 403: errorResponse("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền quản trị."), 422: errorResponse("Bộ lọc không hợp lệ", "VALIDATION_ERROR", "Bộ lọc đơn hàng không hợp lệ."), 503: errorResponse("Cơ sở dữ liệu không khả dụng", "DATABASE_UNAVAILABLE", "Không thể tải danh sách đơn hàng lúc này."),
    } } },
    "/api/v1/admin/orders/{id}": { get: { summary: "Chi tiết đơn quản trị và lịch sử đầy đủ", parameters: [...authParams, { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }], responses: {
      200: { description: "Chi tiết đơn", content: { "application/json": { schema: z.toJSONSchema(detailSuccess), example: { success: true, data: { id: 1, code: "DH000001", status: "PENDING", createdAt: "2026-12-20T03:00:00.000Z", deliveryDate: "2026-12-22", buyerName: "Nguyễn An", buyerPhone: "0900000000", recipientName: "Trần Bình", recipientPhone: "0911111111", total: 490000, address: "123 Đường Hoa", zoneCode: "LC", cardMessage: "Chúc mừng", shopNote: "Gói cẩn thận", paymentMethod: "COD", paidAt: null, subtotal: 490000, shippingFee: 0, lines: [{ productId: 1, code: "SP000001", name: "Bó hồng", quantity: 1, unitPrice: 490000, lineTotal: 490000 }], history: [{ status: "PENDING", fromStatus: null, createdAt: "2026-12-20T03:00:00.000Z", actor: { id: 1, fullName: "Admin Hoa", role: "ADMIN" }, reason: null, internalNote: null, restocked: null }] } } } } },
      401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị."), 403: errorResponse("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền quản trị."), 404: errorResponse("Không tìm thấy đơn hàng", "NOT_FOUND", "Không tìm thấy đơn hàng."), 503: errorResponse("Cơ sở dữ liệu không khả dụng", "DATABASE_UNAVAILABLE", "Không thể tải chi tiết đơn hàng lúc này."),
    } } },
    "/api/v1/admin/orders/{id}/status": { patch: { summary: "Chuyển trạng thái, xác nhận COD, giao thất bại, giao lại hoặc đóng đơn", description: "Admin bắt buộc nhập reason khi status=CANCELLED, DELIVERY_FAILED hoặc CLOSED_FAILED, restock kiểu boolean (kể cả false) khi status=CLOSED_FAILED, và paidConfirmed=true khi status=COMPLETED. DELIVERY_FAILED chỉ được giao lại về SHIPPING tối đa hai lần. Đóng thất bại là trạng thái cuối, không ghi doanh thu; nếu restock=true thì hoàn tồn toàn đơn cùng lúc chuyển trạng thái. Cập nhật yêu cầu cookie phiên, cookie CSRF, X-CSRF-Token và Origin cùng nguồn.", parameters: [...authParams, { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" } }, { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }, { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } }, { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } }], requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(statusTransitionSchema), examples: { cancel: { summary: "Hủy đơn", value: { expectedStatus: "PENDING", status: "CANCELLED", reason: "Khách yêu cầu hủy đơn.", internalNote: "Đã gọi xác nhận." } }, deliveryFailed: { summary: "Ghi nhận giao thất bại", value: { expectedStatus: "SHIPPING", status: "DELIVERY_FAILED", reason: "Không liên lạc được người nhận." } }, retryDelivery: { summary: "Giao lại đơn", value: { expectedStatus: "DELIVERY_FAILED", status: "SHIPPING" } }, closeFailed: { summary: "Đóng đơn giao thất bại, không hoàn tồn", value: { expectedStatus: "DELIVERY_FAILED", status: "CLOSED_FAILED", reason: "Người nhận không thể nhận đơn.", restock: false } }, complete: { summary: "Xác nhận đã thu đủ COD", value: { expectedStatus: "SHIPPING", status: "COMPLETED", paidConfirmed: true } } } } } }, responses: {
      200: { description: "Đơn đã chuyển trạng thái hoặc hủy", content: { "application/json": { schema: z.toJSONSchema(z.strictObject({ success: z.literal(true), data: detailSchema })), examples: statusResponseExamples } } },
      401: { description: "Chưa đăng nhập", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("UNAUTHENTICATED", "Vui lòng đăng nhập quản trị.") } } },
      403: responseExamples("Không đủ quyền hoặc CSRF không hợp lệ", errorSchema, { forbidden: { summary: "Không đủ quyền", value: error("FORBIDDEN", "Bạn không có quyền quản trị.") }, csrfInvalid: { summary: "CSRF thiếu hoặc sai", value: error("CSRF_INVALID", "Yêu cầu không hợp lệ. Vui lòng tải lại trang và thử lại.") } }),
      404: { description: "Không tìm thấy đơn", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("NOT_FOUND", "Không tìm thấy đơn hàng.") } } },
      409: responseExamples("Trạng thái cũ hoặc bước chuyển không hợp lệ", errorSchema, { staleOrder: { summary: "Đơn đã thay đổi", value: error("STALE_ORDER", "Đơn hàng đã thay đổi. Vui lòng tải lại.") }, invalidTransition: { summary: "Bước chuyển không hợp lệ", value: error("INVALID_TRANSITION", "Không thể chuyển sang trạng thái đã chọn.") } }),
      422: { description: "Thông tin không hợp lệ", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("VALIDATION_ERROR", "Thông tin chuyển trạng thái không hợp lệ.") } } },
      503: { description: "Cơ sở dữ liệu không khả dụng", content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error("DATABASE_UNAVAILABLE", "Không thể cập nhật trạng thái đơn hàng lúc này.") } } },
    } } },
    "/api/v1/admin/orders/{id}/recipient": { patch: { summary: "Sửa người nhận trước giao", description: "Chỉ cập nhật khi trạng thái hiện tại khớp expectedStatus là PENDING hoặc PROCESSING. Không thay vùng, sản phẩm, giá hoặc hồ sơ khách.", parameters: [...authParams, { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" } }, { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }, { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } }, { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } }], requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(recipientUpdateSchema), example: { expectedStatus: "PENDING", recipientName: "Người nhận mới", recipientPhone: "0987654321", address: "12 Đường Hoa mới" } } } }, responses: {
      200: { description: "Đơn đã cập nhật người nhận", content: { "application/json": { schema: z.toJSONSchema(z.strictObject({ success: z.literal(true), data: detailSchema })) } } },
      401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị."), 403: errorResponseExamples("Không đủ quyền hoặc CSRF sai", { forbidden: { summary: "Không đủ quyền", value: error("FORBIDDEN", "Bạn không có quyền quản trị.") }, csrfInvalid: { summary: "CSRF thiếu hoặc sai", value: error("CSRF_INVALID", "Yêu cầu không hợp lệ. Vui lòng tải lại trang và thử lại.") } }), 404: errorResponse("Không tìm thấy đơn", "NOT_FOUND", "Không tìm thấy đơn hàng."), 409: errorResponse("Trạng thái đã đổi", "STALE_ORDER", "Đơn hàng đã chuyển trạng thái. Vui lòng tải lại."), 422: errorResponse("Dữ liệu người nhận không hợp lệ", "VALIDATION_ERROR", "Thông tin người nhận không hợp lệ."), 503: errorResponse("Cơ sở dữ liệu không khả dụng", "DATABASE_UNAVAILABLE", "Không thể cập nhật người nhận lúc này."),
    } } },
  };
}
