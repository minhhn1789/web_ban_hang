import express from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { requireAdmin } from "./auth/admin-middleware.js";
import { validateCsrf } from "./auth/csrf.js";
import { apiError, validationFields } from "./auth/schemas.js";

const cacheControl = "no-store";
const categoryName = z.string({ error: "Vui lòng nhập tên danh mục." }).trim()
  .min(2, "Tên danh mục phải có ít nhất 2 ký tự.")
  .max(100, "Tên danh mục không được quá 100 ký tự.");
const createBody = z.strictObject({ name: categoryName, isVisible: z.boolean().optional() });
const patchBody = z.strictObject({ name: categoryName.optional(), isVisible: z.boolean().optional() })
  .refine((body) => Object.keys(body).length > 0, { message: "Vui lòng chọn thông tin cần cập nhật." });
const listQuery = z.strictObject({
  q: z.string().trim().max(100, "Từ khóa không được quá 100 ký tự.").optional(),
  visible: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().positive().default(1),
});
const categoryData = z.strictObject({ id: z.number().int().positive(), code: z.string(), name: z.string(), isVisible: z.boolean() });
const publicCategory = categoryData.pick({ id: true, code: true, name: true });
const categoryEnvelope = z.strictObject({ success: z.literal(true), data: categoryData });
const categoryListEnvelope = z.strictObject({
  success: z.literal(true), data: z.array(categoryData),
  meta: z.strictObject({ page: z.number().int(), pageSize: z.literal(10), total: z.number().int(), totalPages: z.number().int() }),
});
const publicListEnvelope = z.strictObject({ success: z.literal(true), data: z.array(publicCategory) });

function toCategory(category: { id: number; name: string; isVisible: boolean }) {
  return { id: category.id, code: `DM${String(category.id).padStart(6, "0")}`, name: category.name, isVisible: category.isVisible };
}

function validationError(fields: Record<string, string>) {
  return { success: false, error: { code: "VALIDATION_ERROR", message: "Vui lòng kiểm tra lại thông tin.", fields } };
}

function errorResponse(description: string, code: string, message: string) {
  return { description, content: { "application/json": { schema: z.toJSONSchema(apiError), example: { success: false, error: { code, message } } } } };
}

export function createCategoryRouter(db: PrismaClient) {
  const router = express.Router();
  router.get("/categories", async (_req, res) => {
    res.set("Cache-Control", cacheControl);
    try {
      const categories = await db.category.findMany({ where: { isVisible: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
      res.json(publicListEnvelope.parse({ success: true, data: categories.map(toCategory) }));
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải danh mục lúc này." } });
    }
  });

  const admin = express.Router();
  admin.use(requireAdmin(db));
  admin.get("/", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    const parsed = listQuery.safeParse(req.query);
    if (!parsed.success) {
      res.status(422).json(validationError(validationFields(parsed.error, req.query)));
      return;
    }
    const { q, visible, page } = parsed.data;
    const codeDigits = q?.replace(/^DM/i, "") ?? "";
    const codeId = /^\d+$/.test(codeDigits) && Number.isSafeInteger(Number(codeDigits)) ? Number(codeDigits) : -1;
    const where = {
      ...(visible !== undefined ? { isVisible: visible === "true" } : {}),
      ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" as const } }, { id: codeId }] } : {}),
    };
    try {
      const [items, total] = await Promise.all([
        db.category.findMany({ where, orderBy: [{ createdAt: "desc" }, { id: "desc" }], skip: (page - 1) * 10, take: 10 }),
        db.category.count({ where }),
      ]);
      res.json(categoryListEnvelope.parse({
        success: true, data: items.map(toCategory),
        meta: { page, pageSize: 10, total, totalPages: Math.ceil(total / 10) },
      }));
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải danh mục lúc này." } });
    }
  });

  admin.post("/", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res, true)) return;
    const parsed = createBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json(validationError(validationFields(parsed.error, req.body)));
      return;
    }
    try {
      const item = await db.category.create({ data: { name: parsed.data.name, isVisible: parsed.data.isVisible ?? true } });
      res.status(201).json(categoryEnvelope.parse({ success: true, data: toCategory(item) }));
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tạo danh mục lúc này." } });
    }
  });

  admin.patch("/:id", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res, true)) return;
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    const parsed = patchBody.safeParse(req.body);
    if (!id.success || !parsed.success) {
      res.status(422).json(validationError({
        ...(!id.success ? { id: "Mã danh mục không hợp lệ." } : {}),
        ...(parsed.success ? {} : validationFields(parsed.error, req.body)),
      }));
      return;
    }
    try {
      const exists = await db.category.findUnique({ where: { id: id.data }, select: { id: true } });
      if (!exists) {
        res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy danh mục." } });
        return;
      }
      const updated = await db.category.update({ where: { id: id.data }, data: parsed.data });
      res.json(categoryEnvelope.parse({ success: true, data: toCategory(updated) }));
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể lưu danh mục lúc này." } });
    }
  });
  router.use("/admin/categories", admin);
  return router;
}

export function categoryOpenApiPaths() {
  const publicEnvelope = z.strictObject({ success: z.literal(true), data: z.array(publicCategory) });
  const pageExample = { success: true as const, data: [{ id: 1, code: "DM000001", name: "Sinh nhật", isVisible: true }], meta: { page: 1, pageSize: 10 as const, total: 1, totalPages: 1 } };
  const itemExample = { success: true as const, data: { id: 1, code: "DM000001", name: "Sinh nhật", isVisible: true } };
  const error = (desc: string, code: string, message: string) => errorResponse(desc, code, message);
  const csrfParameters = [
    { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
    { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" } },
    { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
    { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
  ];
  const authErrors = {
    401: error("Cần đăng nhập quản trị", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị để tiếp tục."),
    403: error("Không đủ quyền hoặc CSRF sai", "FORBIDDEN", "Yêu cầu không hợp lệ."),
  };
  const forbiddenOrCsrf = {
    description: "Không đủ quyền quản trị hoặc yêu cầu CSRF/Origin không hợp lệ",
    content: { "application/json": { schema: z.toJSONSchema(apiError), examples: {
      forbidden: { summary: "Phiên không có quyền ADMIN", value: { success: false, error: { code: "FORBIDDEN", message: "Bạn không có quyền truy cập khu vực quản trị." } } },
      csrfInvalid: { summary: "CSRF hoặc Origin không hợp lệ", value: { success: false, error: { code: "CSRF_INVALID", message: "Yêu cầu không hợp lệ." } } },
    } } },
  };
  return {
    "/api/v1/categories": { get: { summary: "Xem danh mục đang hiển thị", responses: {
      200: { description: "Danh mục công khai", content: { "application/json": { schema: z.toJSONSchema(publicEnvelope), example: { success: true, data: [{ id: 1, code: "DM000001", name: "Sinh nhật" }] } } } },
      503: error("Không đọc được danh mục", "DATABASE_UNAVAILABLE", "Không thể tải danh mục lúc này."),
    } } },
    "/api/v1/admin/categories": {
      get: { summary: "Tìm và lọc danh mục quản trị", parameters: [
        { in: "query", name: "q", schema: { type: "string", maxLength: 100 } },
        { in: "query", name: "visible", schema: { type: "string", enum: ["true", "false"] } },
        { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
      ], responses: {
        200: { description: "Danh sách 10 danh mục mỗi trang", content: { "application/json": { schema: z.toJSONSchema(categoryListEnvelope), example: pageExample } } },
        ...authErrors,
        422: error("Tham số không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin."),
        503: error("Không đọc được danh mục", "DATABASE_UNAVAILABLE", "Không thể tải danh mục lúc này."),
      } },
      post: { summary: "Tạo danh mục", parameters: csrfParameters,
        requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(createBody), example: { name: "Sinh nhật", isVisible: true } } } },
        responses: {
          201: { description: "Danh mục đã tạo", content: { "application/json": { schema: z.toJSONSchema(categoryEnvelope), example: itemExample } } },
          401: authErrors[401], 403: forbiddenOrCsrf,
          422: error("Tên không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin."),
          503: error("Không tạo được danh mục", "DATABASE_UNAVAILABLE", "Không thể tạo danh mục lúc này."),
        } },
    },
    "/api/v1/admin/categories/{id}": { patch: { summary: "Sửa tên hoặc trạng thái danh mục", parameters: [
      { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } }, ...csrfParameters,
    ], requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(patchBody), example: { isVisible: false } } } }, responses: {
      200: { description: "Danh mục đã cập nhật", content: { "application/json": { schema: z.toJSONSchema(categoryEnvelope), example: itemExample } } },
      401: authErrors[401], 403: forbiddenOrCsrf,
      404: error("Không tìm thấy danh mục", "NOT_FOUND", "Không tìm thấy danh mục."),
      422: error("Dữ liệu không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin."),
      503: error("Không lưu được danh mục", "DATABASE_UNAVAILABLE", "Không thể lưu danh mục lúc này."),
    } } },
  };
}
