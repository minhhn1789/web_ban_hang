import express from "express";
import { z } from "zod";
import type { Prisma, PrismaClient } from "@prisma/client";
import { requireAdmin } from "./auth/admin-middleware.js";
import { orderCodeForId } from "./order-format.js";

const querySchema = z.strictObject({
  q: z.string().trim().max(100).optional(),
  registeredDate: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(Math.floor(Number.MAX_SAFE_INTEGER / 10)).default(1),
});
const customerSchema = z.strictObject({ id: z.number().int(), fullName: z.string(), email: z.string(), phone: z.string().nullable(), createdAt: z.string().datetime() });
const orderSchema = z.strictObject({ id: z.number().int(), code: z.string(), status: z.string(), createdAt: z.string().datetime(), deliveryDate: z.string(), total: z.number().int() });
const errorSchema = z.strictObject({ success: z.literal(false), error: z.strictObject({ code: z.string(), message: z.string() }) });
const error = (code: string, message: string) => ({ success: false, error: { code, message } });
const errorResponse = (description: string, code: string, message: string) => ({ description, content: { "application/json": { schema: z.toJSONSchema(errorSchema), example: error(code, message) } } });
const sessionParameter = { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } };
const formatCustomer = (user: { id: number; fullName: string; email: string; phone: string | null; createdAt: Date }) => ({ id: user.id, fullName: user.fullName, email: user.email, phone: user.phone, createdAt: user.createdAt.toISOString() });
const formatOrder = (order: { id: number; status: string; createdAt: Date; deliveryDate: Date; total: number }) => ({ id: order.id, code: orderCodeForId(order.id), status: order.status, createdAt: order.createdAt.toISOString(), deliveryDate: order.deliveryDate.toISOString().slice(0, 10), total: order.total });
const listResponseSchema = z.strictObject({ success: z.literal(true), data: z.array(customerSchema), meta: z.strictObject({ page: z.number().int(), pageSize: z.literal(10), total: z.number().int(), totalPages: z.number().int() }) });
const detailSchema = customerSchema.extend({ orders: z.array(orderSchema), meta: z.strictObject({ page: z.number().int(), pageSize: z.literal(10), total: z.number().int(), totalPages: z.number().int() }) });

export function createAdminCustomersRouter(db: PrismaClient) {
  const router = express.Router();
  router.use("/api/v1/admin/customers", requireAdmin(db));
  router.get("/api/v1/admin/customers", async (req, res) => {
    const parsed = querySchema.safeParse(req.query);
    if (!parsed.success) { res.status(422).json(error("VALIDATION_ERROR", "Bộ lọc khách hàng không hợp lệ.")); return; }
    const { q, registeredDate, page } = parsed.data;
    try {
      const registeredAt = registeredDate ? new Date(`${registeredDate}T00:00:00+07:00`) : undefined;
      const where: Prisma.UserWhereInput = {
        role: "CUSTOMER",
        ...(registeredAt ? { createdAt: { gte: registeredAt, lt: new Date(registeredAt.getTime() + 86_400_000) } } : {}),
        ...(q ? { OR: [
          { fullName: { contains: q, mode: "insensitive" } },
          { email: { contains: q, mode: "insensitive" } },
          { phone: { contains: q } },
        ] } : {}),
      };
      const [users, total] = await Promise.all([
        db.user.findMany({ where, select: { id: true, fullName: true, email: true, phone: true, createdAt: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 10, take: 10 }),
        db.user.count({ where }),
      ]);
      res.json(listResponseSchema.parse({ success: true, data: users.map(formatCustomer), meta: { page, pageSize: 10, total, totalPages: Math.ceil(total / 10) } }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể tải danh sách khách hàng lúc này.")); }
  });
  router.get("/api/v1/admin/customers/:id", async (req, res) => {
    const parsedId = z.coerce.number().int().positive().safeParse(req.params.id);
    const parsedQuery = z.strictObject({ page: querySchema.shape.page }).safeParse(req.query);
    if (!parsedId.success) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy khách hàng.")); return; }
    if (!parsedQuery.success) { res.status(422).json(error("VALIDATION_ERROR", "Trang lịch sử mua hàng không hợp lệ.")); return; }
    const { page } = parsedQuery.data;
    try {
      const user = await db.user.findFirst({ where: { id: parsedId.data, role: "CUSTOMER" }, select: { id: true, fullName: true, email: true, phone: true, createdAt: true } });
      if (!user) { res.status(404).json(error("NOT_FOUND", "Không tìm thấy khách hàng.")); return; }
      const where = { userId: user.id };
      const [orders, total] = await Promise.all([
        db.order.findMany({ where, select: { id: true, status: true, createdAt: true, deliveryDate: true, total: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 10, take: 10 }),
        db.order.count({ where }),
      ]);
      res.json(z.strictObject({ success: z.literal(true), data: detailSchema }).parse({ success: true, data: { ...formatCustomer(user), orders: orders.map(formatOrder), meta: { page, pageSize: 10, total, totalPages: Math.ceil(total / 10) } } }));
    } catch { res.status(503).json(error("DATABASE_UNAVAILABLE", "Không thể tải hồ sơ khách hàng lúc này.")); }
  });
  return router;
}

export function adminCustomersOpenApiPaths() {
  const query = [
    { in: "query", name: "q", required: false, schema: { type: "string", maxLength: 100 }, description: "Tìm tên, email hoặc điện thoại trước khi phân trang." },
    { in: "query", name: "registeredDate", required: false, schema: { type: "string", format: "date" }, description: "Ngày đăng ký theo giờ cửa hàng UTC+07:00." },
    { in: "query", name: "page", required: false, schema: { type: "integer", minimum: 1, default: 1 } },
  ];
  const listExample = { success: true, data: [{ id: 2, fullName: "Nguyễn An", email: "an@example.test", phone: "0900000000", createdAt: "2026-12-20T03:00:00.000Z" }], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } };
  const detailExample = { success: true, data: { ...listExample.data[0], orders: [{ id: 1, code: "DH000001", status: "COMPLETED", createdAt: "2026-12-20T03:00:00.000Z", deliveryDate: "2026-12-22", total: 520000 }], meta: { page: 1, pageSize: 10, total: 1, totalPages: 1 } } };
  return {
    "/api/v1/admin/customers": { get: { summary: "Tra cứu khách hàng", description: "Chỉ liệt kê CUSTOMER. Tìm kiếm và lọc ngày đăng ký được áp dụng trước khi lấy trang 10 dòng. Không trả dữ liệu xác thực.", parameters: [sessionParameter, ...query], responses: {
      200: { description: "Khách hàng khớp bộ lọc", content: { "application/json": { schema: z.toJSONSchema(listResponseSchema), example: listExample } } },
      401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị."), 403: errorResponse("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền quản trị."), 422: errorResponse("Bộ lọc sai", "VALIDATION_ERROR", "Bộ lọc khách hàng không hợp lệ."), 503: errorResponse("Cơ sở dữ liệu không khả dụng", "DATABASE_UNAVAILABLE", "Không thể tải danh sách khách hàng lúc này."),
    } } },
    "/api/v1/admin/customers/{id}": { get: { summary: "Xem hồ sơ khách hàng và đơn liên quan", parameters: [sessionParameter, { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }, { in: "query", name: "page", required: false, schema: { type: "integer", minimum: 1, default: 1 } }], responses: {
      200: { description: "Hồ sơ và lịch sử đơn chỉ đọc", content: { "application/json": { schema: z.toJSONSchema(z.strictObject({ success: z.literal(true), data: detailSchema })), example: detailExample } } },
      401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị."), 403: errorResponse("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền quản trị."), 404: errorResponse("Không tìm thấy", "NOT_FOUND", "Không tìm thấy khách hàng."), 422: errorResponse("Trang sai", "VALIDATION_ERROR", "Trang lịch sử mua hàng không hợp lệ."), 503: errorResponse("Cơ sở dữ liệu không khả dụng", "DATABASE_UNAVAILABLE", "Không thể tải hồ sơ khách hàng lúc này."),
    } } },
  };
}
