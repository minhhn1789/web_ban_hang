import express from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { makeCsrfToken, setCsrfCookie, validateCsrf } from "./csrf.js";
import { apiError, meSuccess, registerSuccess, registrationBody, validationFields } from "./schemas.js";
import { EmailAlreadyExists, registerCustomer } from "./service.js";

const cacheControl = "no-store";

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

function errorResponse(description: string, code: string, message: string, status: number, fields?: Record<string, string>) {
  return response(description, apiError, {
    success: false,
    error: { code, message, ...(fields ? { fields } : {}) },
  });
}

export function createAuthRouter(db: PrismaClient) {
  const router = express.Router();
  router.get("/me", (_req, res) => {
    const csrfToken = makeCsrfToken();
    setCsrfCookie(res, csrfToken);
    res.set("Cache-Control", cacheControl);
    res.json(meSuccess.parse({ success: true, data: { user: null, csrfToken } }));
  });

  router.post("/register", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res)) return;

    const parsed = registrationBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Vui lòng kiểm tra lại thông tin.",
          fields: validationFields(parsed.error, req.body),
        },
      });
      return;
    }
    if (parsed.data.password !== parsed.data.confirmPassword) {
      res.status(422).json({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Vui lòng kiểm tra lại thông tin.",
          fields: { confirmPassword: "Mật khẩu xác nhận không khớp." },
        },
      });
      return;
    }

    try {
      const created = await registerCustomer(db, parsed.data);
      res.status(201).json(registerSuccess.parse({ success: true, data: created }));
    } catch (error) {
      if (error instanceof EmailAlreadyExists) {
        res.status(409).json({
          success: false,
          error: {
            code: "EMAIL_ALREADY_EXISTS",
            message: "Email này đã được đăng ký.",
            fields: { email: "Email này đã được đăng ký." },
          },
        });
        return;
      }
      res.status(500).json({
        success: false,
        error: { code: "INTERNAL_ERROR", message: "Không thể tạo tài khoản lúc này." },
      });
    }
  });
  return router;
}

function documentedError(description: string, code: string, message: string, status: number) {
  return errorResponse(description, code, message, status);
}

export function authOpenApiPaths() {
  const csrfResponse = response("CSRF token", meSuccess, {
    success: true,
    data: { user: null, csrfToken: "signed-token" },
  });
  return {
    "/api/v1/auth/me": {
      get: {
        summary: "Lấy CSRF token cho trang đăng ký",
        responses: {
          200: {
            ...csrfResponse,
            headers: {
              ...csrfResponse.headers,
              "Set-Cookie": {
                description: "Cookie CSRF HttpOnly, SameSite=Lax, thời hạn một giờ.",
                schema: { type: "string" },
              },
            },
          },
        },
      },
    },
    "/api/v1/auth/register": {
      post: {
        summary: "Đăng ký tài khoản khách hàng",
        description: "Yêu cầu X-CSRF-Token nhận từ GET /api/v1/auth/me. Tài khoản mới luôn có vai trò CUSTOMER.",
        parameters: [
          { in: "cookie", name: "NH_CSRF", required: true, schema: { type: "string" }, description: "Cookie CSRF được cấp bởi GET /auth/me." },
          { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
          { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
        ],
        requestBody: {
          required: true,
          content: {
            "application/json": {
              schema: z.toJSONSchema(registrationBody),
              example: {
                fullName: "Nguyễn An", email: "an@example.com", password: "hoa-tuoi-2026", confirmPassword: "hoa-tuoi-2026",
              },
            },
          },
        },
        responses: {
          201: response("Tạo tài khoản thành công", registerSuccess, {
            success: true, data: { id: 1, fullName: "Nguyễn An", email: "an@example.com" },
          }),
          400: documentedError("JSON không hợp lệ", "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", 400),
          403: documentedError("CSRF không hợp lệ", "CSRF_INVALID", "Yêu cầu không hợp lệ.", 403),
          409: response("Email đã tồn tại", apiError, {
            success: false,
            error: {
              code: "EMAIL_ALREADY_EXISTS",
              message: "Email này đã được đăng ký.",
              fields: { email: "Email này đã được đăng ký." },
            },
          }),
          413: documentedError("Yêu cầu quá lớn", "PAYLOAD_TOO_LARGE", "Dữ liệu gửi lên vượt quá giới hạn.", 413),
          422: errorResponse("Dữ liệu không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", 422, {
            fullName: "Họ và tên phải có ít nhất 2 ký tự.",
          }),
          500: documentedError("Lỗi nội bộ", "INTERNAL_ERROR", "Không thể tạo tài khoản lúc này.", 500),
        },
      },
    },
  };
}
