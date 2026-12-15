import express from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { validateCsrf } from "../auth/csrf.js";
import { apiError, profilePatchBody, profileSuccess, validationFields } from "../auth/schemas.js";
import { findActiveSession } from "../auth/service.js";

const cacheControl = "no-store";
const profileSelect = { id: true, fullName: true, email: true, phone: true, defaultAddress: true, defaultZoneId: true } as const;

function response<T extends z.ZodType>(description: string, schema: T, example: z.output<T>) {
  return {
    description,
    headers: { "Cache-Control": { required: true, schema: { type: "string", const: cacheControl }, example: cacheControl } },
    content: { "application/json": { schema: z.toJSONSchema(schema), example } },
  };
}

function errorResponse(description: string, code: string, message: string, status: number) {
  return response(description, apiError, { success: false, error: { code, message } });
}

function validationError(fields: Record<string, string>) {
  return { success: false, error: { code: "VALIDATION_ERROR", message: "Vui lòng kiểm tra lại thông tin.", fields } };
}

export function createProfileRouter(db: PrismaClient) {
  const router = express.Router();

  router.get("/", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    try {
      const session = await findActiveSession(db, req);
      if (!session) {
        res.status(401).json({ success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập để tiếp tục." } });
        return;
      }
      if (session.user.role !== "CUSTOMER") {
        res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Chỉ khách hàng được xem hồ sơ này." } });
        return;
      }
      const user = await db.user.findUniqueOrThrow({
        where: { id: session.user.id },
        select: profileSelect,
      });
      res.json(profileSuccess.parse({ success: true, data: user }));
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể tải hồ sơ lúc này." } });
    }
  });

  router.patch("/", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res)) return;
    let session;
    try {
      session = await findActiveSession(db, req);
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể xác minh phiên đăng nhập." } });
      return;
    }
    if (!session) {
      res.status(401).json({ success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập để tiếp tục." } });
      return;
    }
    if (session.user.role !== "CUSTOMER") {
      res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Chỉ khách hàng được sửa hồ sơ này." } });
      return;
    }

    const parsed = profilePatchBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json(validationError(validationFields(parsed.error, req.body)));
      return;
    }
    if (Object.keys(parsed.data).length === 0) {
      res.status(422).json(validationError({ request: "Vui lòng nhập thông tin cần cập nhật." }));
      return;
    }

    try {
      const current = await db.user.findUniqueOrThrow({
        where: { id: session.user.id },
        select: profileSelect,
      });
      const defaultAddress = parsed.data.defaultAddress === undefined ? current.defaultAddress : parsed.data.defaultAddress;
      const defaultZoneId = parsed.data.defaultZoneId === undefined ? current.defaultZoneId : parsed.data.defaultZoneId;
      if ((defaultAddress === null) !== (defaultZoneId === null)) {
        res.status(422).json(validationError({
          ...(defaultAddress === null ? { defaultAddress: "Vui lòng nhập địa chỉ mặc định cùng vùng giao." } : {}),
          ...(defaultZoneId === null ? { defaultZoneId: "Vui lòng chọn vùng giao hợp lệ cho địa chỉ." } : {}),
        }));
        return;
      }
      if (defaultZoneId !== null && defaultZoneId !== undefined) {
        const zone = await db.shippingZone.findUnique({ where: { id: defaultZoneId }, select: { id: true } });
        if (!zone) {
          res.status(422).json(validationError({ defaultZoneId: "Vui lòng chọn vùng giao hợp lệ cho địa chỉ." }));
          return;
        }
      }
      const updated = await db.user.update({
        where: { id: current.id },
        data: {
          ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
          ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
          ...(parsed.data.defaultAddress !== undefined ? { defaultAddress: parsed.data.defaultAddress } : {}),
          ...(parsed.data.defaultZoneId !== undefined ? { defaultZoneId: parsed.data.defaultZoneId } : {}),
        },
        select: profileSelect,
      });
      res.json(profileSuccess.parse({ success: true, data: updated }));
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể lưu hồ sơ lúc này." } });
    }
  });

  return router;
}

export function profileOpenApiPaths() {
  const example = { success: true as const, data: {
    id: 1, fullName: "Nguyễn An", email: "an@example.com", phone: "0901234567",
    defaultAddress: "12 Đường Hoa, Phường 1", defaultZoneId: 1,
  } };
  return {
    "/api/v1/profile": {
      get: {
        summary: "Xem hồ sơ khách hàng hiện tại",
        parameters: [{ in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } }],
        responses: {
          200: response("Hồ sơ khách hàng", profileSuccess, example),
          401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập để tiếp tục.", 401),
          403: errorResponse("Không phải tài khoản khách hàng", "FORBIDDEN", "Chỉ khách hàng được xem hồ sơ này.", 403),
          503: errorResponse("Không thể tải hồ sơ", "DATABASE_UNAVAILABLE", "Không thể tải hồ sơ lúc này.", 503),
        },
      },
      patch: {
        summary: "Cập nhật hồ sơ khách hàng hiện tại",
        description: "Chỉ nhận các trường được liệt kê; email và vai trò không thể thay đổi. Yêu cầu CSRF và Origin cùng nguồn.",
        parameters: [
          { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
          { in: "cookie", name: "NH_CSRF", required: true, schema: { type: "string" } },
          { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
          { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
        ],
        requestBody: { required: true, content: { "application/json": {
          schema: z.toJSONSchema(profilePatchBody),
          example: { fullName: "Nguyễn An", phone: "0901234567", defaultAddress: "12 Đường Hoa, Phường 1", defaultZoneId: 1 },
        } } },
        responses: {
          200: response("Hồ sơ đã cập nhật", profileSuccess, example),
          401: errorResponse("Chưa đăng nhập", "UNAUTHENTICATED", "Vui lòng đăng nhập để tiếp tục.", 401),
          403: {
            description: "CSRF thiếu hoặc sai, hoặc tài khoản không phải khách hàng",
            headers: { "Cache-Control": { required: true, schema: { type: "string", const: cacheControl }, example: cacheControl } },
            content: { "application/json": {
              schema: z.toJSONSchema(apiError),
              examples: {
                csrfInvalid: { summary: "CSRF thiếu hoặc sai", value: { success: false, error: { code: "CSRF_INVALID", message: "Yêu cầu không hợp lệ." } } },
                forbidden: { summary: "Vai trò không được phép", value: { success: false, error: { code: "FORBIDDEN", message: "Chỉ khách hàng được sửa hồ sơ này." } } },
              },
            } },
          },
          422: response("Dữ liệu hồ sơ không hợp lệ", apiError, { success: false, error: {
            code: "VALIDATION_ERROR", message: "Vui lòng kiểm tra lại thông tin.",
            fields: { phone: "Số điện thoại phải gồm 10 chữ số và bắt đầu bằng 0." },
          } }),
          503: errorResponse("Không thể lưu hồ sơ", "DATABASE_UNAVAILABLE", "Không thể lưu hồ sơ lúc này.", 503),
        },
      },
    },
  };
}
