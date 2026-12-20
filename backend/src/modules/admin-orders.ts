import express from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { requireAdmin } from "./auth/admin-middleware.js";

const querySchema = z.strictObject({
  q: z.string().trim().max(100).optional(),
  status: z.enum(["PENDING", "PROCESSING", "SHIPPING", "COMPLETED", "CANCELLED", "DELIVERY_FAILED", "CLOSED_FAILED"]).optional(),
  orderedDate: z.iso.date().optional(),
  deliveryDate: z.iso.date().optional(),
  page: z.coerce.number().int().positive().default(1),
});

const error = (code: string, message: string) => ({ success: false, error: { code, message } });
const codeFor = (id: number) => `DH${String(id).padStart(6, "0")}`;
const summarySchema = z.strictObject({ id: z.number().int(), code: z.string(), status: z.string(), createdAt: z.string().datetime(), deliveryDate: z.string(), buyerName: z.string(), buyerPhone: z.string(), recipientName: z.string(), recipientPhone: z.string(), total: z.number().int() });
const detailSchema = summarySchema.extend({ address: z.string(), zoneCode: z.string(), cardMessage: z.string().nullable(), shopNote: z.string().nullable(), paymentMethod: z.string(), subtotal: z.number().int(), shippingFee: z.number().int(), lines: z.array(z.strictObject({ productId: z.number().int(), code: z.string(), name: z.string(), quantity: z.number().int(), unitPrice: z.number().int(), lineTotal: z.number().int() })), history: z.array(z.strictObject({ status: z.string(), fromStatus: z.string().nullable(), createdAt: z.string().datetime(), actor: z.strictObject({ id: z.number().int(), fullName: z.string(), role: z.string() }), reason: z.string().nullable(), internalNote: z.string().nullable(), restocked: z.boolean().nullable() })) });

export function createAdminOrdersRouter(db: PrismaClient) {
  const router = express.Router();
  router.use(requireAdmin(db));
  router.get("/api/v1/admin/orders", async (req, res) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) { res.status(422).json(error("VALIDATION_ERROR", "Bộ lọc đơn hàng không hợp lệ.")); return; }
    const { q, status, orderedDate, deliveryDate, page } = parsed.data;
    const dayStart = (value: string) => new Date(`${value}T00:00:00+07:00`);
    try {
      const orders = await db.order.findMany({
        where: {
          ...(status ? { status } : {}),
          ...(orderedDate ? { createdAt: { gte: dayStart(orderedDate), lt: new Date(dayStart(orderedDate).getTime() + 86_400_000) } } : {}),
          ...(deliveryDate ? { deliveryDate: new Date(`${deliveryDate}T00:00:00.000Z`) } : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      const normalized = q?.toLocaleLowerCase();
      const matches = normalized ? orders.filter((order) => {
        const code = codeFor(order.id).toLocaleLowerCase();
        return code.includes(normalized) || order.buyerName.toLocaleLowerCase().includes(normalized) || order.buyerPhone.includes(q!) || order.recipientName.toLocaleLowerCase().includes(normalized) || order.recipientPhone.includes(q!);
      }) : orders;
      const total = matches.length;
      const data = matches.slice((page - 1) * 10, page * 10).map((order) => ({
        id: order.id, code: codeFor(order.id), status: order.status, createdAt: order.createdAt.toISOString(), deliveryDate: order.deliveryDate.toISOString().slice(0, 10),
        buyerName: order.buyerName, buyerPhone: order.buyerPhone, recipientName: order.recipientName, recipientPhone: order.recipientPhone, total: order.total,
      }));
      res.json(z.strictObject({ success: z.literal(true), data: z.array(summarySchema), meta: z.strictObject({ page: z.number().int(), pageSize: z.literal(10), total: z.number().int(), totalPages: z.number().int() }) }).parse({ success: true, data, meta: { page, pageSize: 10, total, totalPages: Math.ceil(total / 10) } }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể tải danh sách đơn hàng lúc này.")); }
  });
  router.get("/api/v1/admin/orders/:id", async (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
    try {
      const order = await db.order.findUnique({ where: { id: id.data }, include: { items: { orderBy: { id: "asc" } }, history: { include: { actor: { select: { id: true, fullName: true, role: true } } }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } } });
      if (!order) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy đơn hàng.")); return; }
      res.json(z.strictObject({ success: z.literal(true), data: detailSchema }).parse({ success: true, data: {
        id: order.id, code: codeFor(order.id), status: order.status, createdAt: order.createdAt.toISOString(), deliveryDate: order.deliveryDate.toISOString().slice(0, 10),
        buyerName: order.buyerName, buyerPhone: order.buyerPhone, recipientName: order.recipientName, recipientPhone: order.recipientPhone,
        address: order.address, zoneCode: order.zoneCode, cardMessage: order.cardMessage, shopNote: order.shopNote, paymentMethod: order.paymentMethod,
        subtotal: order.subtotal, shippingFee: order.shippingFee, total: order.total,
        lines: order.items.map((line) => ({ productId: line.productId, code: line.productCode, name: line.productName, quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: line.lineTotal })),
        history: order.history.map((event) => ({ status: event.toStatus, fromStatus: event.fromStatus, createdAt: event.createdAt.toISOString(), actor: { id: event.actor.id, fullName: event.actor.fullName, role: event.actor.role }, reason: event.reason, internalNote: event.internalNote, restocked: event.restocked })),
      } }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể tải chi tiết đơn hàng lúc này.")); }
  });
  return router;
}

export function adminOrdersOpenApiPaths() {
  const query = { q: { type: "string" }, status: { type: "string", enum: ["PENDING", "PROCESSING", "SHIPPING", "COMPLETED", "CANCELLED", "DELIVERY_FAILED", "CLOSED_FAILED"] }, orderedDate: { type: "string", format: "date" }, deliveryDate: { type: "string", format: "date" }, page: { type: "integer", minimum: 1 } };
  const listSchema = z.strictObject({ success: z.literal(true), data: z.array(summarySchema), meta: z.strictObject({ page: z.number().int(), pageSize: z.number().int(), total: z.number().int(), totalPages: z.number().int() }) });
  return {
    "/api/v1/admin/orders": { get: { summary: "Tra cứu đơn quản trị", parameters: Object.entries(query).map(([name, schema]) => ({ in: "query", name, required: false, schema })), responses: { 200: { description: "Danh sách đơn phân trang", content: { "application/json": { schema: z.toJSONSchema(listSchema) } } }, 401: { description: "Chưa đăng nhập quản trị", content: { "application/json": { schema: z.toJSONSchema(z.object({ success: z.literal(false), error: z.object({ code: z.string(), message: z.string() }) })) } } }, 403: { description: "Không đủ quyền" }, 422: { description: "Bộ lọc không hợp lệ" }, 503: { description: "Cơ sở dữ liệu không khả dụng" } } } },
    "/api/v1/admin/orders/{id}": { get: { summary: "Chi tiết đơn quản trị và lịch sử đầy đủ", parameters: [{ in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }], responses: { 200: { description: "Chi tiết đơn", content: { "application/json": { schema: z.toJSONSchema(z.strictObject({ success: z.literal(true), data: detailSchema })) } } }, 401: { description: "Chưa đăng nhập quản trị" }, 403: { description: "Không đủ quyền" }, 404: { description: "Không tìm thấy đơn hàng" }, 503: { description: "Cơ sở dữ liệu không khả dụng" } } } },
  };
}
