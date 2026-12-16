import express from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { findActiveSession } from "./auth/service.js";
import { validateCsrf } from "./auth/csrf.js";
import { apiError, validationFields } from "./auth/schemas.js";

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
const apiErrorSchema = apiError;

function error(code: string, message: string, fields?: Record<string, string>) {
  return { success: false, error: { code, message, ...(fields ? { fields } : {}) } };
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
  return router;
}

function response(description: string, schema: z.ZodType, example: unknown) {
  return { description, headers: { "Cache-Control": { required: true, schema: { type: "string", const: "no-store" }, example: "no-store" } }, content: { "application/json": { schema: z.toJSONSchema(schema), example } } };
}

function responseExamples(description: string, schema: z.ZodType, examples: Record<string, { summary: string; value: unknown }>) {
  return { description, headers: { "Cache-Control": { required: true, schema: { type: "string", const: "no-store" }, example: "no-store" } }, content: { "application/json": { schema: z.toJSONSchema(schema), examples } } };
}

export function ordersOpenApiPaths() {
  return { "/api/v1/orders/preview": { post: {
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
