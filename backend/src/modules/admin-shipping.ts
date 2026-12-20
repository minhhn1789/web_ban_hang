import express from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { requireAdmin } from "./auth/admin-middleware.js";
import { validateCsrf } from "./auth/csrf.js";
import { apiError, validationFields } from "./auth/schemas.js";

const cacheControl = "no-store";
const zoneCodes = ["FL", "LC", "TL"] as const;
const zoneId = z.coerce.number().int().positive();
const feeBody = z.strictObject({
  fee: z.number({ error: "Phí giao phải là số nguyên không âm." }).int("Phí giao phải là số nguyên không âm.")
    .nonnegative("Phí giao phải là số nguyên không âm.")
    .max(2_147_483_647, "Phí giao không được vượt quá 2.147.483.647 đồng."),
});
const zoneData = z.strictObject({ id: z.number().int().positive(), code: z.enum(zoneCodes), fee: z.number().int().nonnegative() });
const listResponse = z.strictObject({ success: z.literal(true), data: z.array(zoneData).length(3) });
const itemResponse = z.strictObject({ success: z.literal(true), data: zoneData });

function validationError(fields: Record<string, string>) {
  return { success: false, error: { code: "VALIDATION_ERROR", message: "Vui lòng kiểm tra lại thông tin.", fields } };
}

function errorResponse(description: string, code: string, message: string) {
  return { description, content: { "application/json": { schema: z.toJSONSchema(apiError), example: { success: false, error: { code, message } } } } };
}

export function createAdminShippingRouter(db: PrismaClient) {
  const router = express.Router();
  router.use("/api/v1/admin/shipping-zones", requireAdmin(db));
  router.get("/api/v1/admin/shipping-zones", async (_req, res) => {
    res.set("Cache-Control", cacheControl);
    try {
      const zones = await db.shippingZone.findMany({ where: { code: { in: [...zoneCodes] } } });
      const order = new Map(zoneCodes.map((code, index) => [code, index]));
      zones.sort((a, b) => order.get(a.code as typeof zoneCodes[number])! - order.get(b.code as typeof zoneCodes[number])!);
      res.json(listResponse.parse({ success: true, data: zones.map(({ id, code, fee }) => ({ id, code, fee })) }));
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải phí giao lúc này." } });
    }
  });
  router.patch("/api/v1/admin/shipping-zones/:id", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res, true)) return;
    const id = zoneId.safeParse(req.params.id);
    const parsed = feeBody.safeParse(req.body);
    if (!id.success || !parsed.success) {
      res.status(422).json(validationError({
        ...(!id.success ? { id: "Mã vùng giao không hợp lệ." } : {}),
        ...(parsed.success ? {} : validationFields(parsed.error, req.body)),
      }));
      return;
    }
    try {
      const zone = await db.shippingZone.findUnique({ where: { id: id.data }, select: { id: true, code: true } });
      if (!zone || !zoneCodes.includes(zone.code as typeof zoneCodes[number])) {
        res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy vùng giao." } });
        return;
      }
      const updated = await db.shippingZone.update({ where: { id: id.data }, data: { fee: parsed.data.fee }, select: { id: true, code: true, fee: true } });
      res.json(itemResponse.parse({ success: true, data: updated }));
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể lưu phí giao lúc này." } });
    }
  });
  return router;
}

export function adminShippingOpenApiPaths() {
  const csrfParameters = [
    { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
    { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" } },
    { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
    { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
  ];
  const zoneExample = { success: true as const, data: [{ id: 1, code: "FL" as const, fee: 0 }, { id: 2, code: "LC" as const, fee: 30000 }, { id: 3, code: "TL" as const, fee: 0 }] };
  const itemExample = { success: true as const, data: { id: 2, code: "LC" as const, fee: 30000 } };
  return {
    "/api/v1/admin/shipping-zones": {
      get: { summary: "Xem phí giao ba vùng trong quản trị", parameters: [{ in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } }], responses: {
        200: { description: "Phí hiện tại theo thứ tự FL, LC, TL", content: { "application/json": { schema: z.toJSONSchema(listResponse), example: zoneExample } } },
        401: errorResponse("Cần đăng nhập quản trị", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị để tiếp tục."),
        403: errorResponse("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền truy cập khu vực quản trị."),
        503: errorResponse("Không tải được phí giao", "DATABASE_UNAVAILABLE", "Không thể tải phí giao lúc này."),
      } },
    },
    "/api/v1/admin/shipping-zones/{id}": {
      patch: { summary: "Cập nhật phí một vùng giao", description: "Chỉ thay đổi fee. Phí mới chỉ áp dụng với đơn được tạo sau khi lưu.", parameters: [
        { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }, ...csrfParameters,
      ], requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(feeBody), example: { fee: 30000 } } } }, responses: {
        200: { description: "Phí giao đã lưu", content: { "application/json": { schema: z.toJSONSchema(itemResponse), example: itemExample } } },
        401: errorResponse("Cần đăng nhập quản trị", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị để tiếp tục."),
        403: errorResponse("Không đủ quyền hoặc CSRF sai", "CSRF_INVALID", "Yêu cầu không hợp lệ."),
        404: errorResponse("Không tìm thấy vùng giao", "NOT_FOUND", "Không tìm thấy vùng giao."),
        422: errorResponse("Phí không hợp lệ", "VALIDATION_ERROR", "Phí giao phải là số nguyên không âm."),
        503: errorResponse("Không lưu được phí giao", "DATABASE_UNAVAILABLE", "Không thể lưu phí giao lúc này."),
      } },
    },
  };
}
