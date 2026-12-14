import express from "express";
import type { PrismaClient } from "@prisma/client";
import swaggerUi from "swagger-ui-express";
import { z } from "zod";

const ready = z.strictObject({
  success: z.literal(true),
  data: z.strictObject({ database: z.literal("connected") }),
});

const unavailable = z.strictObject({
  success: z.literal(false),
  error: z.strictObject({
    code: z.literal("DATABASE_UNAVAILABLE"),
    message: z.literal("Không thể kết nối PostgreSQL."),
  }),
});

function response(description: string, schema: z.ZodType) {
  return { description, content: { "application/json": { schema: z.toJSONSchema(schema) } } };
}

export function createApp(db: PrismaClient) {
  const app = express();
  const path = "/api/v1/health";
  app.get(path, async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await db.$queryRaw`SELECT 1`;
    } catch {
      res.status(503).json(unavailable.parse({
        success: false,
        error: { code: "DATABASE_UNAVAILABLE", message: "Không thể kết nối PostgreSQL." },
      }));
      return;
    }
    res.json(ready.parse({ success: true, data: { database: "connected" } }));
  });
  if (process.env.NODE_ENV === "development") {
    const spec = {
      openapi: "3.1.0",
      info: { title: "Nhà Hoa", version: "1.0.0" },
      paths: {
        [path]: {
          get: {
            summary: "Kiểm tra kết nối PostgreSQL",
            responses: {
              200: response("Đã kết nối", ready),
              503: response("Mất kết nối", unavailable),
            },
          },
        },
      },
    };
    app.get("/api/openapi.json", (_req, res) => res.json(spec));
    app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(spec));
  }
  return app;
}
