import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import express, { type Response } from "express";
import multer from "multer";
import sharp from "sharp";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { requireAdmin } from "./auth/admin-middleware.js";
import { validateCsrf } from "./auth/csrf.js";
import { apiError, validationFields } from "./auth/schemas.js";

const cacheControl = "no-store";
const maxFileSize = 5 * 1024 * 1024;
const imageDirectory = () => process.env.PRODUCT_IMAGE_DIR || "/app/images";
const productFieldValidators = {
  name: z.string({ error: "Vui lòng nhập tên mẫu hoa." }).trim().min(2, "Tên mẫu phải có ít nhất 2 ký tự.").max(150, "Tên mẫu không được quá 150 ký tự."),
  categoryId: z.coerce.number().int().positive("Vui lòng chọn danh mục."),
  description: z.string({ error: "Vui lòng nhập mô tả mẫu hoa." }).trim().min(1, "Vui lòng nhập mô tả mẫu hoa.").max(5000, "Mô tả không được quá 5.000 ký tự."),
  price: z.coerce.number().int().positive("Giá phải là số nguyên dương.").max(2147483647, "Giá vượt quá giới hạn lưu trữ."),
  stock: z.coerce.number().int().nonnegative("Tồn kho phải là số nguyên không âm.").max(2147483647, "Tồn kho vượt quá giới hạn lưu trữ."),
  boolean: z.preprocess((value) => value === true ? "true" : value === false ? "false" : value, z.enum(["true", "false"]).transform((value) => value === "true")),
};
const productFields = z.strictObject({
  name: productFieldValidators.name,
  categoryId: productFieldValidators.categoryId,
  description: productFieldValidators.description,
  price: productFieldValidators.price,
  stock: productFieldValidators.stock,
  isVisible: productFieldValidators.boolean,
  isFeatured: productFieldValidators.boolean,
});
const patchValueFields = z.strictObject({
  name: productFieldValidators.name.optional(),
  categoryId: productFieldValidators.categoryId.optional(),
  description: productFieldValidators.description.optional(),
  price: productFieldValidators.price.optional(),
  stock: productFieldValidators.stock.optional(),
  isVisible: productFieldValidators.boolean.optional(),
  isFeatured: productFieldValidators.boolean.optional(),
});
const productPatch = z.strictObject({
  version: z.coerce.number().int().positive("Phiên bản mẫu không hợp lệ."),
  ...patchValueFields.shape,
}).refine((value) => Object.keys(value).some((key) => key !== "version"), "Vui lòng thay đổi ít nhất một thông tin hoặc chọn ảnh mới.");
const productResponse = z.strictObject({
  id: z.number().int().positive(), code: z.string(), categoryId: z.number().int().positive(), categoryName: z.string(),
  name: z.string(), description: z.string(), imageKey: z.string(), imageUrl: z.string(), price: z.number().int().positive(),
  stock: z.number().int().nonnegative(), isVisible: z.boolean(), isFeatured: z.boolean(), version: z.number().int().positive(),
  createdAt: z.string(), updatedAt: z.string(),
});
const productEnvelope = z.strictObject({ success: z.literal(true), data: productResponse });
const productListEnvelope = z.strictObject({
  success: z.literal(true), data: z.array(productResponse),
  meta: z.strictObject({ page: z.number().int(), pageSize: z.literal(10), total: z.number().int(), totalPages: z.number().int() }),
});
const listQuery = z.strictObject({
  q: z.string().trim().max(100, "Từ khóa không được quá 100 ký tự.").optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  visible: z.enum(["true", "false"]).optional(),
  outOfStock: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().positive().default(1),
});
const publicListQuery = z.strictObject({
  q: z.string().trim().max(100, "Từ khóa không được quá 100 ký tự.").optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  minPrice: z.coerce.number().int().nonnegative().optional(),
  maxPrice: z.coerce.number().int().nonnegative().optional(),
  sort: z.enum(["newest", "priceAsc", "priceDesc"]).default("newest"),
  featured: z.enum(["true", "false"]).optional(),
  page: z.coerce.number().int().positive().default(1),
}).refine((value) => value.minPrice === undefined || value.maxPrice === undefined || value.minPrice <= value.maxPrice, {
  message: "Giá từ không được lớn hơn giá đến.", path: ["minPrice"],
});
const publicProduct = z.strictObject({
  id: z.number().int().positive(), code: z.string(), name: z.string(), price: z.number().int().positive(),
  imageUrl: z.string(), category: z.strictObject({ id: z.number().int().positive(), name: z.string() }),
  inStock: z.boolean(), isFeatured: z.boolean(),
});
const publicProductPage = z.strictObject({
  success: z.literal(true), data: z.array(publicProduct),
  meta: z.strictObject({ page: z.number().int(), pageSize: z.literal(12), total: z.number().int(), totalPages: z.number().int() }),
});
const publicProductDetail = z.strictObject({
  success: z.literal(true), data: publicProduct.extend({
    description: z.string(), related: z.array(publicProduct).max(4),
  }),
});
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: maxFileSize, files: 1, fields: 10 } });

function validationError(fields: Record<string, string>) {
  return { success: false, error: { code: "VALIDATION_ERROR", message: "Vui lòng kiểm tra lại thông tin.", fields } };
}
function sendUnavailable(res: Response) {
  return res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải hoặc lưu mẫu hoa lúc này." } });
}
function productCode(id: number) { return `SP${String(id).padStart(6, "0")}`; }
function formatProduct(item: { id: number; categoryId: number; category: { name: string }; name: string; description: string; imageKey: string; price: number; stock: number; isVisible: boolean; isFeatured: boolean; version: number; createdAt: Date; updatedAt: Date }) {
  return {
    id: item.id, code: productCode(item.id), categoryId: item.categoryId, categoryName: item.category.name,
    name: item.name, description: item.description, imageKey: item.imageKey, imageUrl: `/images/${item.imageKey}`,
    price: item.price, stock: item.stock, isVisible: item.isVisible, isFeatured: item.isFeatured, version: item.version,
    createdAt: item.createdAt.toISOString(), updatedAt: item.updatedAt.toISOString(),
  };
}
function errorPayload(description: string, code: string, message: string) {
  return { description, content: { "application/json": { schema: z.toJSONSchema(apiError), example: { success: false, error: { code, message } } } } };
}
const adminForbiddenOrCsrf = {
  description: "Phiên không có quyền quản trị hoặc CSRF/Origin không hợp lệ",
  content: { "application/json": {
    schema: z.toJSONSchema(apiError),
    examples: {
      forbidden: { summary: "Phiên không có quyền ADMIN", value: { success: false, error: { code: "FORBIDDEN", message: "Bạn không có quyền truy cập khu vực quản trị." } } },
      csrfInvalid: { summary: "CSRF hoặc Origin không hợp lệ", value: { success: false, error: { code: "CSRF_INVALID", message: "Yêu cầu không hợp lệ." } } },
    },
  } },
};

export function createProductRouter(db: PrismaClient) {
  const router = express.Router();
  router.get("/api/v1/products", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    const parsed = publicListQuery.safeParse(req.query);
    if (!parsed.success) { res.status(422).json(validationError(validationFields(parsed.error, req.query))); return; }
    const { q, categoryId, minPrice, maxPrice, sort, featured, page } = parsed.data;
    try {
      const products = await db.product.findMany({
        where: { isVisible: true, category: { isVisible: true }, ...(categoryId ? { categoryId } : {}),
          ...(minPrice !== undefined || maxPrice !== undefined ? { price: { ...(minPrice !== undefined ? { gte: minPrice } : {}), ...(maxPrice !== undefined ? { lte: maxPrice } : {}) } } : {}),
          ...(featured !== undefined ? { isFeatured: featured === "true" } : {}) },
        include: { category: { select: { id: true, name: true } } },
      });
      const normalize = (value: string) => value.toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
      const term = q ? normalize(q) : "";
      const filtered = products.filter((item) => !term || normalize(item.name).includes(term) || normalize(productCode(item.id)).includes(term));
      const order = sort === "priceAsc" ? (a: typeof filtered[number], b: typeof filtered[number]) => a.price - b.price || a.id - b.id
        : sort === "priceDesc" ? (a: typeof filtered[number], b: typeof filtered[number]) => b.price - a.price || a.id - b.id
          : (a: typeof filtered[number], b: typeof filtered[number]) => b.createdAt.getTime() - a.createdAt.getTime() || b.id - a.id;
      filtered.sort(order);
      const items = filtered.slice((page - 1) * 12, page * 12).map((item) => ({
        id: item.id, code: productCode(item.id), name: item.name, price: item.price, imageUrl: `/images/${item.imageKey}`,
        category: item.category, inStock: item.stock > 0, isFeatured: item.isFeatured,
      }));
      res.json(publicProductPage.parse({ success: true, data: items, meta: { page, pageSize: 12, total: filtered.length, totalPages: Math.ceil(filtered.length / 12) } }));
    } catch { sendUnavailable(res); }
  });
  router.get("/api/v1/products/:id", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy mẫu hoa." } }); return; }
    try {
      const product = await db.product.findFirst({
        where: { id: id.data, isVisible: true, category: { isVisible: true } },
        include: { category: { select: { id: true, name: true } } },
      });
      if (!product) { res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy mẫu hoa." } }); return; }
      const related = await db.product.findMany({
        where: { categoryId: product.categoryId, id: { not: product.id }, isVisible: true, category: { isVisible: true } },
        include: { category: { select: { id: true, name: true } } },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 4,
      });
      const toPublicCard = (item: typeof product) => ({
        id: item.id, code: productCode(item.id), name: item.name, price: item.price, imageUrl: `/images/${item.imageKey}`,
        category: item.category, inStock: item.stock > 0, isFeatured: item.isFeatured,
      });
      res.json(publicProductDetail.parse({ success: true, data: { ...toPublicCard(product), description: product.description, related: related.map(toPublicCard) } }));
    } catch { sendUnavailable(res); }
  });
  router.get("/images/:key", async (req, res) => {
    res.set("Cache-Control", "public, max-age=31536000, immutable");
    if (!/^[0-9a-f-]{36}\.webp$/.test(req.params.key)) {
      res.status(404).end(); return;
    }
    try {
      const product = await db.product.findFirst({ where: { imageKey: req.params.key }, select: { id: true } });
      if (!product) { res.status(404).end(); return; }
      res.type("image/webp");
      createReadStream(join(imageDirectory(), req.params.key)).on("error", () => { if (!res.headersSent) res.status(404).end(); }).pipe(res);
    } catch { res.status(503).end(); }
  });

  const admin = express.Router();
  admin.use(requireAdmin(db));
  admin.get("/", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    const parsed = listQuery.safeParse(req.query);
    if (!parsed.success) { res.status(422).json(validationError(validationFields(parsed.error, req.query))); return; }
    const { q, categoryId, visible, outOfStock, page } = parsed.data;
    try {
      const where = {
        ...(categoryId ? { categoryId } : {}),
        ...(visible !== undefined ? { isVisible: visible === "true" } : {}),
        ...(outOfStock !== undefined ? { stock: outOfStock === "true" ? 0 : { gt: 0 } } : {}),
      };
      const all = await db.product.findMany({ where, include: { category: { select: { name: true } } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }] });
      const term = q?.toLocaleLowerCase();
      const matches = term ? all.filter((item) => item.name.toLocaleLowerCase().includes(term) || productCode(item.id).toLocaleLowerCase().includes(term)) : all;
      const items = matches.slice((page - 1) * 10, page * 10);
      res.json(productListEnvelope.parse({ success: true, data: items.map(formatProduct), meta: { page, pageSize: 10, total: matches.length, totalPages: Math.ceil(matches.length / 10) } }));
    } catch { sendUnavailable(res); }
  });
  admin.get("/:id", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy mẫu hoa." } }); return; }
    try {
      const product = await db.product.findUnique({ where: { id: id.data }, include: { category: { select: { name: true } } } });
      if (!product) { res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy mẫu hoa." } }); return; }
      res.json(productEnvelope.parse({ success: true, data: formatProduct(product) }));
    } catch { sendUnavailable(res); }
  });
  admin.post("/", (req, res, next) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res, true)) return;
    upload.single("image")(req, res, (error: unknown) => {
      if (error) {
        const code = (error as { code?: string }).code;
        const tooLarge = code === "LIMIT_FILE_SIZE";
        res.status(tooLarge ? 413 : 422).json({ success: false, error: {
          code: tooLarge ? "IMAGE_TOO_LARGE" : "INVALID_IMAGE_UPLOAD",
          message: tooLarge ? "Ảnh không được vượt quá 5 MB." : code === "LIMIT_UNEXPECTED_FILE" ? "Chỉ được tải lên một ảnh." : "Không thể nhận ảnh. Vui lòng chọn một ảnh hợp lệ.",
        } });
        return;
      }
      next();
    });
  }, async (req, res) => {
    const parsed = productFields.safeParse(req.body);
    if (!parsed.success) { res.status(422).json(validationError(validationFields(parsed.error, req.body))); return; }
    if (!req.file) { res.status(422).json(validationError({ image: "Vui lòng chọn một ảnh JPG, PNG hoặc WebP." })); return; }
    const input = parsed.data;
    const { categoryId, ...productData } = input;
    let output: Buffer;
    try {
      const metadata = await sharp(req.file.buffer, { failOn: "error", limitInputPixels: 40_000_000 }).metadata();
      if (!metadata.width || !metadata.height || !["jpeg", "png", "webp"].includes(metadata.format || "")) {
        res.status(415).json({ success: false, error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Ảnh phải là tệp JPG, PNG hoặc WebP hợp lệ." } }); return;
      }
      output = await sharp(req.file.buffer, { failOn: "error", limitInputPixels: 40_000_000 })
        .rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
    } catch {
      res.status(415).json({ success: false, error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Ảnh phải là tệp JPG, PNG hoặc WebP hợp lệ và đọc được." } }); return;
    }
    let category;
    try {
      category = await db.category.findUnique({ where: { id: categoryId }, select: { id: true } });
    } catch { sendUnavailable(res); return; }
    if (!category) { res.status(422).json(validationError({ categoryId: "Danh mục không tồn tại." })); return; }
    const imageKey = `${randomUUID()}.webp`;
    const filePath = join(imageDirectory(), imageKey);
    try {
      await mkdir(imageDirectory(), { recursive: true });
      await writeFile(filePath, output, { flag: "wx" });
    } catch { sendUnavailable(res); return; }
    try {
      const product = await db.product.create({
        data: { ...productData, imageKey, category: { connect: { id: categoryId } } },
        include: { category: { select: { name: true } } },
      });
      res.status(201).json(productEnvelope.parse({ success: true, data: formatProduct(product) }));
    } catch {
      await unlink(filePath).catch(() => undefined);
      sendUnavailable(res);
    }
  });
  admin.patch("/:id", (req, res, next) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res, true)) return;
    if (!req.is("multipart/form-data")) { next(); return; }
    upload.single("image")(req, res, (error: unknown) => {
      if (error) {
        const code = (error as { code?: string }).code;
        const tooLarge = code === "LIMIT_FILE_SIZE";
        res.status(tooLarge ? 413 : 422).json({ success: false, error: {
          code: tooLarge ? "IMAGE_TOO_LARGE" : "INVALID_IMAGE_UPLOAD",
          message: tooLarge ? "Ảnh không được vượt quá 5 MB." : code === "LIMIT_UNEXPECTED_FILE" ? "Chỉ được tải lên một ảnh." : "Không thể nhận ảnh. Vui lòng chọn một ảnh hợp lệ.",
        } });
        return;
      }
      next();
    });
  }, async (req, res) => {
    const id = z.coerce.number().int().positive().safeParse(req.params.id);
    if (!id.success) { res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy mẫu hoa." } }); return; }
    const parsed = productPatch.safeParse(req.body);
    if (!parsed.success) { res.status(422).json(validationError(validationFields(parsed.error, req.body))); return; }
    if (!req.file && !Object.keys(req.body).some((key) => key !== "version")) {
      res.status(422).json(validationError({ image: "Vui lòng thay đổi ít nhất một thông tin hoặc chọn ảnh mới." })); return;
    }
    const { version, ...fields } = parsed.data;
    let oldImageKey: string;
    try {
      const current = await db.product.findUnique({ where: { id: id.data }, select: { imageKey: true } });
      if (!current) { res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy mẫu hoa." } }); return; }
      oldImageKey = current.imageKey;
    } catch { sendUnavailable(res); return; }
    let categoryId: number | undefined;
    if (fields.categoryId !== undefined) {
      categoryId = fields.categoryId;
      try {
        const category = await db.category.findUnique({ where: { id: categoryId }, select: { id: true } });
        if (!category) { res.status(422).json(validationError({ categoryId: "Danh mục không tồn tại." })); return; }
      } catch { sendUnavailable(res); return; }
    }
    let imageOutput: Buffer | undefined;
    if (req.file) {
      try {
        const metadata = await sharp(req.file.buffer, { failOn: "error", limitInputPixels: 40_000_000 }).metadata();
        if (!metadata.width || !metadata.height || !["jpeg", "png", "webp"].includes(metadata.format || "")) {
          res.status(415).json({ success: false, error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Ảnh phải là tệp JPG, PNG hoặc WebP hợp lệ." } }); return;
        }
        imageOutput = await sharp(req.file.buffer, { failOn: "error", limitInputPixels: 40_000_000 })
          .rotate().resize({ width: 1200, height: 1200, fit: "inside", withoutEnlargement: true }).webp().toBuffer();
      } catch {
        res.status(415).json({ success: false, error: { code: "UNSUPPORTED_MEDIA_TYPE", message: "Ảnh phải là tệp JPG, PNG hoặc WebP hợp lệ và đọc được." } }); return;
      }
    }
    const newImageKey = imageOutput ? `${randomUUID()}.webp` : undefined;
    const newFilePath = newImageKey ? join(imageDirectory(), newImageKey) : undefined;
    if (newFilePath && imageOutput) {
      try {
        await mkdir(imageDirectory(), { recursive: true });
        await writeFile(newFilePath, imageOutput, { flag: "wx" });
      } catch { await unlink(newFilePath).catch(() => undefined); sendUnavailable(res); return; }
    }
    let updateCount: number;
    try {
      const result = await db.product.updateMany({
        where: { id: id.data, version },
        data: { ...fields, ...(categoryId !== undefined ? { categoryId } : {}), ...(newImageKey ? { imageKey: newImageKey } : {}), version: { increment: 1 } },
      });
      updateCount = result.count;
    } catch {
      if (newFilePath) await unlink(newFilePath).catch(() => undefined);
      sendUnavailable(res); return;
    }
    if (updateCount === 0) {
      if (newFilePath) await unlink(newFilePath).catch(() => undefined);
      try {
        const exists = await db.product.findUnique({ where: { id: id.data }, select: { id: true } });
        if (!exists) { res.status(404).json({ success: false, error: { code: "NOT_FOUND", message: "Không tìm thấy mẫu hoa." } }); return; }
      } catch { sendUnavailable(res); return; }
      res.status(409).json({ success: false, error: { code: "STALE_PRODUCT", message: "Mẫu hoa đã được thay đổi. Vui lòng tải lại biểu mẫu trước khi lưu." } }); return;
    }
    try {
      const product = await db.product.findUniqueOrThrow({ where: { id: id.data }, include: { category: { select: { name: true } } } });
      if (newImageKey) {
        const otherReferences = await db.product.count({ where: { imageKey: oldImageKey } });
        if (otherReferences === 0) await unlink(join(imageDirectory(), oldImageKey)).catch(() => undefined);
      }
      res.json(productEnvelope.parse({ success: true, data: formatProduct(product) }));
    } catch { sendUnavailable(res); }
  });
  router.use("/api/v1/admin/products", admin);
  return router;
}

export function productOpenApiPaths() {
  const publicExample = { success: true, data: [{ id: 1, code: "SP000001", name: "Bó hồng đỏ", price: 490000, imageUrl: "/images/123e4567-e89b-12d3-a456-426614174000.webp", category: { id: 1, name: "Sinh nhật" }, inStock: true, isFeatured: false }], meta: { page: 1, pageSize: 12, total: 1, totalPages: 1 } };
  const example = { success: true as const, data: {
    id: 1, code: "SP000001", categoryId: 1, categoryName: "Sinh nhật", name: "Bó hồng đỏ", description: "Hoa tươi giao trong ngày.",
    imageKey: "123e4567-e89b-12d3-a456-426614174000.webp", imageUrl: "/images/123e4567-e89b-12d3-a456-426614174000.webp",
    price: 490000, stock: 7, isVisible: true, isFeatured: false, version: 1, createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(),
  } };
  const pageExample = { success: true as const, data: [example.data], meta: { page: 1, pageSize: 10 as const, total: 1, totalPages: 1 } };
  const csrfParameters = [
    { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
    { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" } },
    { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
    { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
  ];
  const productIdParameter = { in: "path", name: "id", required: true, schema: { type: "integer", minimum: 1 } };
  const patchProperties = {
    version: { type: "integer", minimum: 1 }, name: { type: "string", minLength: 2, maxLength: 150 }, categoryId: { type: "integer", minimum: 1 },
    description: { type: "string", minLength: 1, maxLength: 5000 }, price: { type: "integer", minimum: 1, maximum: 2147483647 },
    stock: { type: "integer", minimum: 0, maximum: 2147483647 }, isVisible: { type: "boolean" }, isFeatured: { type: "boolean" },
  };
  const multipartPatchProperties = {
    version: { type: "string", pattern: "^[1-9]\\d*$" }, name: patchProperties.name, categoryId: { type: "string" },
    description: patchProperties.description, price: { type: "string" }, stock: { type: "string" }, image: { type: "string", format: "binary" },
    isVisible: { type: "string", enum: ["true", "false"] }, isFeatured: { type: "string", enum: ["true", "false"] },
  };
  return {
    "/api/v1/products": { get: { summary: "Tìm và lọc mẫu hoa công khai", parameters: [
      { in: "query", name: "q", schema: { type: "string", maxLength: 100 } },
      { in: "query", name: "categoryId", schema: { type: "integer", minimum: 1 } },
      { in: "query", name: "minPrice", schema: { type: "integer", minimum: 0 } },
      { in: "query", name: "maxPrice", schema: { type: "integer", minimum: 0 } },
      { in: "query", name: "sort", schema: { type: "string", enum: ["newest", "priceAsc", "priceDesc"], default: "newest" } },
      { in: "query", name: "featured", schema: { type: "string", enum: ["true", "false"] } },
      { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
    ], responses: {
      200: { description: "Danh sách 12 mẫu đang hiển thị, không có số tồn", content: { "application/json": { schema: z.toJSONSchema(publicProductPage), example: publicExample } } },
      422: errorPayload("Tham số không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin."),
      503: errorPayload("Không tải được mẫu", "DATABASE_UNAVAILABLE", "Không thể tải mẫu hoa lúc này."),
    } } },
    "/api/v1/products/{id}": { get: { summary: "Đọc chi tiết mẫu hoa công khai", parameters: [productIdParameter], responses: {
      200: { description: "Chi tiết mẫu hoa cùng tối đa bốn mẫu liên quan; không trả số tồn", content: { "application/json": { schema: z.toJSONSchema(publicProductDetail), example: { success: true, data: { ...publicExample.data[0], description: "Bó hoa hồng tươi, gói giấy kraft.", related: [] } } } } },
      404: errorPayload("Không tìm thấy mẫu", "NOT_FOUND", "Không tìm thấy mẫu hoa."),
      503: errorPayload("Không tải được mẫu", "DATABASE_UNAVAILABLE", "Không thể tải mẫu hoa lúc này."),
    } } },
    "/api/v1/admin/products": {
      get: { summary: "Tìm và lọc mẫu hoa quản trị", parameters: [
        { in: "query", name: "q", schema: { type: "string", maxLength: 100 } },
        { in: "query", name: "categoryId", schema: { type: "integer", minimum: 1 } },
        { in: "query", name: "visible", schema: { type: "string", enum: ["true", "false"] } },
        { in: "query", name: "outOfStock", schema: { type: "string", enum: ["true", "false"] } },
        { in: "query", name: "page", schema: { type: "integer", minimum: 1, default: 1 } },
      ], responses: {
        200: { description: "Danh sách 10 mẫu mỗi trang", content: { "application/json": { schema: z.toJSONSchema(productListEnvelope), example: pageExample } } },
        401: errorPayload("Cần đăng nhập quản trị", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị để tiếp tục."),
        403: errorPayload("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền truy cập khu vực quản trị."),
        422: errorPayload("Tham số không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin."),
        503: errorPayload("Không đọc được mẫu", "DATABASE_UNAVAILABLE", "Không thể tải mẫu hoa lúc này."),
      } },
      post: { summary: "Tạo mẫu hoa cùng một ảnh đã xử lý", parameters: csrfParameters,
        requestBody: {
          required: true,
          content: {
            "multipart/form-data": {
              schema: {
                type: "object", required: ["name", "categoryId", "description", "price", "stock", "image", "isVisible", "isFeatured"],
                properties: {
                  name: { type: "string", minLength: 2, maxLength: 150 }, categoryId: { type: "string" },
                  description: { type: "string", maxLength: 5000 }, price: { type: "string" }, stock: { type: "string" },
                  image: { type: "string", format: "binary" }, isVisible: { type: "string", enum: ["true", "false"] }, isFeatured: { type: "string", enum: ["true", "false"] },
                },
              },
              encoding: { image: { contentType: "image/jpeg, image/png, image/webp" } },
            },
          },
        },
        responses: {
          201: { description: "Mẫu hoa đã tạo", content: { "application/json": { schema: z.toJSONSchema(productEnvelope), example } } },
          401: errorPayload("Cần đăng nhập quản trị", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị để tiếp tục."),
          403: adminForbiddenOrCsrf,
          413: errorPayload("Ảnh quá lớn", "IMAGE_TOO_LARGE", "Ảnh không được vượt quá 5 MB."),
          415: errorPayload("Định dạng ảnh không được hỗ trợ", "UNSUPPORTED_MEDIA_TYPE", "Ảnh phải là tệp JPG, PNG hoặc WebP hợp lệ."),
          422: errorPayload("Dữ liệu hoặc ảnh không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin."),
          503: errorPayload("Không lưu được mẫu", "DATABASE_UNAVAILABLE", "Không thể tải hoặc lưu mẫu hoa lúc này."),
        } },
    },
    "/api/v1/admin/products/{id}": {
      get: { summary: "Đọc mẫu hoa để sửa", parameters: [productIdParameter], responses: {
        200: { description: "Dữ liệu đầy đủ cho biểu mẫu quản trị", content: { "application/json": { schema: z.toJSONSchema(productEnvelope), example } } },
        401: errorPayload("Cần đăng nhập quản trị", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị để tiếp tục."),
        403: errorPayload("Không đủ quyền", "FORBIDDEN", "Bạn không có quyền truy cập khu vực quản trị."),
        404: errorPayload("Không tìm thấy mẫu", "NOT_FOUND", "Không tìm thấy mẫu hoa."),
        503: errorPayload("Không đọc được mẫu", "DATABASE_UNAVAILABLE", "Không thể tải mẫu hoa lúc này."),
      } },
      patch: { summary: "Sửa thông tin mẫu hoa với kiểm soát phiên bản", parameters: [productIdParameter, ...csrfParameters], requestBody: {
        required: true, content: {
          "application/json": { schema: { type: "object", required: ["version"], properties: patchProperties, additionalProperties: false } },
          "multipart/form-data": { schema: { type: "object", required: ["version"], properties: { ...multipartPatchProperties }, additionalProperties: false }, encoding: { image: { contentType: "image/jpeg, image/png, image/webp" } } },
        },
      }, responses: {
        200: { description: "Mẫu hoa đã cập nhật và tăng version", content: { "application/json": { schema: z.toJSONSchema(productEnvelope), example } } },
        401: errorPayload("Cần đăng nhập quản trị", "UNAUTHENTICATED", "Vui lòng đăng nhập quản trị để tiếp tục."),
        403: adminForbiddenOrCsrf,
        404: errorPayload("Không tìm thấy mẫu", "NOT_FOUND", "Không tìm thấy mẫu hoa."),
        409: errorPayload("Mẫu đã được cập nhật nơi khác", "STALE_PRODUCT", "Mẫu hoa đã được thay đổi. Vui lòng tải lại biểu mẫu trước khi lưu."),
        413: errorPayload("Ảnh quá lớn", "IMAGE_TOO_LARGE", "Ảnh không được vượt quá 5 MB."),
        415: errorPayload("Định dạng ảnh không được hỗ trợ", "UNSUPPORTED_MEDIA_TYPE", "Ảnh phải là tệp JPG, PNG hoặc WebP hợp lệ."),
        422: errorPayload("Dữ liệu hoặc ảnh không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin."),
        503: errorPayload("Không lưu được mẫu", "DATABASE_UNAVAILABLE", "Không thể tải hoặc lưu mẫu hoa lúc này."),
      } },
    },
    "/images/{key}": {
      get: {
        summary: "Tải ảnh WebP đã xử lý của mẫu hoa",
        parameters: [{ in: "path", name: "key", required: true, schema: { type: "string", pattern: "^[0-9a-f-]{36}\\.webp$" } }],
        responses: {
          200: { description: "Ảnh WebP đã xử lý", content: { "image/webp": { schema: { type: "string", format: "binary" } } }, headers: { "Cache-Control": { schema: { type: "string" } } } },
          404: { description: "Không tìm thấy ảnh" },
        },
      },
    },
  };
}
