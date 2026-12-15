import express, { type NextFunction, type Request, type Response } from "express";
import type { PrismaClient } from "@prisma/client";
import swaggerUi from "swagger-ui-express";
import { authOpenApiPaths, createAuthRouter } from "./modules/auth/router.js";
import { z } from "zod";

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
  app.use(express.json({ limit: "32kb" }));
  app.use("/api/v1/auth", createAuthRouter(db));

  app.get("/api/v1/health", async (_req, res) => {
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
    const path = "/api/v1/health";
    const spec = {
      openapi: "3.1.0",
      info: { title: "Nhà Hoa", version: "1.0.0" },
      paths: {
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
