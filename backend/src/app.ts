import express, { type NextFunction, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import swaggerUi from "swagger-ui-express";
import { authOpenApiPaths, createAuthRouter } from "./modules/auth/router.js";
import { createProfileRouter, profileOpenApiPaths } from "./modules/profile/router.js";
import { categoryOpenApiPaths, createCategoryRouter } from "./modules/categories.js";
import { adminAuthOpenApiPaths, createAdminAuthRouter } from "./modules/auth/admin-router.js";
import { z } from "zod";
import { createProductRouter, productOpenApiPaths } from "./modules/products.js";
import { createOrdersRouter, ordersOpenApiPaths } from "./modules/orders.js";
import { adminOrdersOpenApiPaths, createAdminOrdersRouter } from "./modules/admin-orders.js";
import { adminCustomersOpenApiPaths, createAdminCustomersRouter } from "./modules/admin-customers.js";
import { adminShippingOpenApiPaths, createAdminShippingRouter } from "./modules/admin-shipping.js";
import { adminDashboardOpenApiPaths, createAdminDashboardRouter } from "./modules/admin-dashboard.js";

const cacheControl = "no-store";
const readyBody = { success: true, data: { database: "connected" } } as const;
const unavailableBody = {
  success: false,
  error: {
    code: "DATABASE_UNAVAILABLE",
    message: "Không thể kết nối PostgreSQL.",
  },
} as const;

const ready = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ database: z.literal(readyBody.data.database) }),
});
const unavailable = z.strictObject({
  success: z.literal(false),
  error: z.strictObject({
    code: z.literal(unavailableBody.error.code),
    message: z.literal(unavailableBody.error.message),
  }),
});

const shippingZone = z.strictObject({
  id: z.number().int().positive(),
  code: z.enum(["FL", "LC", "TL"]),
  fee: z.number().int().nonnegative(),
});
const shippingZonesReadyBody = z.strictObject({
  success: z.literal(true),
  data: z.array(shippingZone),
});
const shippingZonesUnavailableBody = unavailable;

function response<T extends z.ZodType>(description: string, schema: T, example: z.output<T>) {
  return {
    description,
    headers: {
      "Cache-Control": {
        required: true,
        schema: { type: "string", const: cacheControl },
        example: cacheControl,
      },
    },
    content: { "application/json": { schema: z.toJSONSchema(schema), example } },
  };
}

export function createApp(db: PrismaClient) {
  const app = express();
  // Compose does not publish the API port; Vite is the only ingress and appends its socket peer IP.
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "32kb" }));
  app.use("/api/v1/auth", createAuthRouter(db));
  app.use("/api/v1/profile", createProfileRouter(db));
  app.use("/api/v1/admin/auth", createAdminAuthRouter(db));
  app.use(createProductRouter(db));
  app.use(createOrdersRouter(db));
  app.use(createAdminOrdersRouter(db));
  app.use(createAdminCustomersRouter(db));
  app.use(createAdminShippingRouter(db));
  app.use(createAdminDashboardRouter(db));
  app.use("/api/v1", createCategoryRouter(db));
  const shippingZonesPath = "/api/v1/shipping-zones";
  app.get(shippingZonesPath, async (_req, res) => {
    res.set("Cache-Control", cacheControl);
    let data;
    try {
      data = await db.shippingZone.findMany({
        select: { id: true, code: true, fee: true },
        orderBy: { id: "asc" },
      });
    } catch {
      res.status(503).json(shippingZonesUnavailableBody.parse(unavailableBody));
      return;
    }
    res.json(shippingZonesReadyBody.parse({ success: true, data }));
  });
  const path = "/api/v1/health";
  app.get(path, async (_req, res) => {
    res.set("Cache-Control", cacheControl);
    try {
      await db.$queryRaw`SELECT 1`;
    } catch {
      res.status(503).json(unavailable.parse(unavailableBody));
      return;
    }
    res.json(ready.parse(readyBody));
  });

  if (process.env.NODE_ENV === "development") {
    const spec = {
      openapi: "3.1.0",
      info: { title: "Nhà Hoa", version: "1.0.0" },
      paths: {
        [shippingZonesPath]: {
          get: {
            summary: "Xem phí giao theo vùng",
            responses: {
              200: response("Danh sách ba vùng giao và phí hiện tại", shippingZonesReadyBody, {
                success: true,
                data: [
                  { id: 1, code: "FL", fee: 0 },
                  { id: 2, code: "LC", fee: 0 },
                  { id: 3, code: "TL", fee: 0 },
                ],
              }),
              503: response("Không đọc được vùng giao", shippingZonesUnavailableBody, unavailableBody),
            },
          },
        },
        [path]: {
          get: {
            summary: "Kiểm tra kết nối PostgreSQL",
            responses: {
              200: response("Đã kết nối", ready, readyBody),
              503: response("Mất kết nối", unavailable, unavailableBody),
            },
          },
        },
        ...authOpenApiPaths(),
        ...profileOpenApiPaths(),
        ...adminAuthOpenApiPaths(),
        ...categoryOpenApiPaths(),
        ...productOpenApiPaths(),
        ...ordersOpenApiPaths(),
        ...adminOrdersOpenApiPaths(),
        ...adminCustomersOpenApiPaths(),
        ...adminShippingOpenApiPaths(),
        ...adminDashboardOpenApiPaths(),
      },
    };
    app.get("/api/openapi.json", (_req, res) => res.json(spec));
    app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(spec));
  }

  app.use((error: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    res.set("Cache-Control", cacheControl);
    const cause = error as { status?: unknown; statusCode?: unknown; type?: unknown };
    const status = cause.status ?? cause.statusCode;
    if (status === 400 || cause.type === "entity.parse.failed") {
      res.status(400).json({
        success: false,
        error: { code: "INVALID_JSON", message: "Dữ liệu JSON không hợp lệ." },
      });
      return;
    }
    if (status === 413 || cause.type === "entity.too.large") {
      res.status(413).json({
        success: false,
        error: { code: "PAYLOAD_TOO_LARGE", message: "Dữ liệu gửi lên vượt quá giới hạn." },
      });
      return;
    }
    res.status(500).json({
      success: false,
      error: { code: "INTERNAL_ERROR", message: "Có lỗi xảy ra. Vui lòng thử lại." },
    });
  });

  return app;
}
