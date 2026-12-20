import express from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { requireAdmin } from "./auth/admin-middleware.js";
import { orderCodeForId } from "./order-format.js";

const cacheControl = "no-store";
const recentOrderSchema = z.strictObject({
  id: z.number().int().positive(),
  code: z.string(),
  status: z.enum(["PENDING", "PROCESSING", "SHIPPING", "COMPLETED", "CANCELLED", "DELIVERY_FAILED", "CLOSED_FAILED"]),
  createdAt: z.string().datetime(),
  recipientName: z.string(),
  total: z.number().int().nonnegative(),
  href: z.string(),
});
const dashboardData = z.strictObject({
  revenue: z.number().int().nonnegative(),
  pendingOrders: z.number().int().nonnegative(),
  productCount: z.number().int().nonnegative(),
  outOfStockCount: z.number().int().nonnegative(),
  recentOrders: z.array(recentOrderSchema).max(5),
});
const dashboardResponse = z.strictObject({ success: z.literal(true), data: dashboardData });
const errorResponse = z.strictObject({ success: z.literal(false), error: z.strictObject({ code: z.string(), message: z.string() }) });
const unavailable = { success: false as const, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải tổng quan cửa hàng lúc này." } };

export function createAdminDashboardRouter(db: PrismaClient) {
  const router = express.Router();
  router.use("/api/v1/admin/dashboard", requireAdmin(db));
  router.get("/api/v1/admin/dashboard", async (_req, res) => {
    res.set("Cache-Control", cacheControl);
    try {
      const [completed, pendingOrders, productCount, outOfStockCount, recentOrders] = await Promise.all([
        db.order.aggregate({ where: { status: "COMPLETED" }, _sum: { subtotal: true } }),
        db.order.count({ where: { status: "PENDING" } }),
        db.product.count(),
        db.product.count({ where: { stock: 0 } }),
        db.order.findMany({
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 5,
          select: { id: true, status: true, createdAt: true, recipientName: true, total: true },
        }),
      ]);
      const data = dashboardData.parse({
        revenue: completed._sum.subtotal ?? 0,
        pendingOrders,
        productCount,
        outOfStockCount,
        recentOrders: recentOrders.map((order) => ({
          ...order,
          code: orderCodeForId(order.id),
          createdAt: order.createdAt.toISOString(),
          href: `/admin/orders/${order.id}`,
        })),
      });
      res.json(dashboardResponse.parse({ success: true, data }));
    } catch {
      res.status(503).json(errorResponse.parse(unavailable));
    }
  });
  return router;
}

export function adminDashboardOpenApiPaths() {
  const error = { success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải tổng quan cửa hàng lúc này." } };
  return {
    "/api/v1/admin/dashboard": {
      get: {
        summary: "Xem tổng quan cửa hàng",
        description: "Doanh thu chỉ cộng subtotal của đơn COMPLETED; phí giao không được tính. Tổng số mẫu gồm mẫu đang ẩn.",
        parameters: [{ in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } }],
        responses: {
          200: { description: "Số liệu tổng quan và tối đa năm đơn gần nhất", content: { "application/json": { schema: z.toJSONSchema(dashboardResponse), example: { success: true, data: { revenue: 980000, pendingOrders: 1, productCount: 20, outOfStockCount: 2, recentOrders: [{ id: 42, code: orderCodeForId(42), status: "PENDING", createdAt: "2026-12-20T09:00:00.000Z", recipientName: "Nguyễn An", total: 1010000, href: "/admin/orders/42" }] } } } } },
          401: { description: "Cần đăng nhập quản trị", content: { "application/json": { schema: z.toJSONSchema(errorResponse), example: { success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập quản trị để tiếp tục." } } } } },
          403: { description: "Không đủ quyền", content: { "application/json": { schema: z.toJSONSchema(errorResponse), example: { success: false, error: { code: "FORBIDDEN", message: "Bạn không có quyền truy cập khu vực quản trị." } } } } },
          503: { description: "Không đọc được dữ liệu tổng quan", content: { "application/json": { schema: z.toJSONSchema(errorResponse), example: error } } },
        },
      },
    },
  };
}
