import express from "express";
import { z } from "zod";
import type { PrismaClient } from "@prisma/client";
import { getOrIssueCsrfToken, makeCsrfToken, setCsrfCookie, validateCsrf } from "./csrf.js";
import { apiError, changePasswordBody, loginBody, loginSuccess, logoutSuccess, meSuccess, publicUser, registerSuccess, registrationBody, validationFields } from "./schemas.js";
import { changeCustomerPassword, clearSessionCookie, CurrentPasswordInvalid, EmailAlreadyExists, findActiveSession, findCustomerSession, hasSessionCookie, InvalidCredentials, loginCustomer, LoginRateLimited, registerCustomer, revokeCustomerSession, setSessionCookie } from "./service.js";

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

function validationError(fields: Record<string, string>) {
  return {
    success: false,
    error: {
      code: "VALIDATION_ERROR",
      message: "Vui lòng kiểm tra lại thông tin.",
      fields,
    },
  };
}

export function createAuthRouter(db: PrismaClient) {
  const router = express.Router();
  router.get("/me", async (req, res) => {
    let user: z.output<typeof publicUser> | null = null;
    try {
      const session = await findActiveSession(db, req);
      user = session?.user.role === "CUSTOMER" ? session.user : null;
      if (!session && hasSessionCookie(req)) clearSessionCookie(req, res);
    } catch {
      res.set("Cache-Control", cacheControl).status(503).json({
        success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể xác minh phiên đăng nhập." },
      });
      return;
    }
    const csrfToken = getOrIssueCsrfToken(req, res);
    res.set("Cache-Control", cacheControl);
    res.json(meSuccess.parse({ success: true, data: { user, csrfToken } }));
  });

  router.post("/login", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res)) return;
    const parsed = loginBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json(validationError(validationFields(parsed.error, req.body)));
      return;
    }
    try {
      const result = await loginCustomer(db, parsed.data, req.ip ?? req.socket.remoteAddress ?? "unknown");
      const csrfToken = makeCsrfToken();
      setSessionCookie(req, res, result.token);
      setCsrfCookie(req, res, csrfToken);
      res.json(loginSuccess.parse({ success: true, data: { user: result.user, csrfToken } }));
    } catch (error) {
      if (error instanceof InvalidCredentials) {
        res.status(401).json({ success: false, error: { code: "INVALID_CREDENTIALS", message: "Email hoặc mật khẩu không đúng." } });
        return;
      }
      if (error instanceof LoginRateLimited) {
        res.set("Retry-After", "900").status(429).json({ success: false, error: {
          code: "RATE_LIMITED", message: "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.",
        } });
        return;
      }
      res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: "Không thể đăng nhập lúc này." } });
    }
  });

  router.post("/logout", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res)) return;
    try {
      const session = await findCustomerSession(db, req);
      if (!session) {
        if (hasSessionCookie(req)) clearSessionCookie(req, res);
        res.status(401).json({ success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập để tiếp tục." } });
        return;
      }
      await revokeCustomerSession(db, req);
      clearSessionCookie(req, res);
      const csrfToken = makeCsrfToken();
      setCsrfCookie(req, res, csrfToken);
      res.json(logoutSuccess.parse({ success: true, data: { loggedOut: true } }));
    } catch {
      res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: "Không thể đăng xuất lúc này." } });
    }
  });

  router.post("/change-password", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res)) return;
    const parsed = changePasswordBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json(validationError(validationFields(parsed.error, req.body)));
      return;
    }
    if (parsed.data.newPassword !== parsed.data.confirmPassword) {
      res.status(422).json(validationError({ confirmPassword: "Mật khẩu xác nhận không khớp." }));
      return;
    }
    try {
      const session = await findCustomerSession(db, req);
      if (!session) {
        if (hasSessionCookie(req)) clearSessionCookie(req, res);
        res.status(401).json({ success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập để tiếp tục." } });
        return;
      }
      await changeCustomerPassword(db, session.userId, parsed.data.currentPassword, parsed.data.newPassword);
      clearSessionCookie(req, res);
      const csrfToken = makeCsrfToken();
      setCsrfCookie(req, res, csrfToken);
      res.json(logoutSuccess.parse({ success: true, data: { loggedOut: true } }));
    } catch (error) {
      if (error instanceof CurrentPasswordInvalid) {
        res.status(401).json({ success: false, error: { code: "CURRENT_PASSWORD_INVALID", message: "Mật khẩu hiện tại không đúng." } });
        return;
      }
      res.status(500).json({ success: false, error: { code: "INTERNAL_ERROR", message: "Không thể đổi mật khẩu lúc này." } });
    }
  });

  router.post("/register", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res)) return;

    const parsed = registrationBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json(validationError(validationFields(parsed.error, req.body)));
      return;
    }
    if (parsed.data.password !== parsed.data.confirmPassword) {
      res.status(422).json(validationError({ confirmPassword: "Mật khẩu xác nhận không khớp." }));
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
        summary: "Đọc người dùng phiên hiện tại và cấp hoặc dùng lại token CSRF hợp lệ",
        responses: {
          200: {
            ...csrfResponse,
            headers: {
              ...csrfResponse.headers,
              "Set-Cookie": {
                description: "Cookie CSRF HttpOnly, SameSite=Lax, thời hạn một giờ; cookie mới được cấp khi chưa có token hợp lệ.",
                schema: { type: "string" },
              },
            },
          },
          500: documentedError("Lỗi nội bộ", "INTERNAL_ERROR", "Không thể cấp token CSRF lúc này.", 500),
          503: documentedError("Không thể xác minh phiên", "DATABASE_UNAVAILABLE", "Không thể xác minh phiên đăng nhập.", 503),
        },
      },
    },
    "/api/v1/auth/login": {
      post: {
        summary: "Đăng nhập khách hàng",
        description: "Chỉ tài khoản CUSTOMER có thể đăng nhập. Giới hạn 5 lần sai trong 15 phút theo IP và email chuẩn hóa.",
        parameters: [
          { in: "cookie", name: "NH_CSRF", required: true, schema: { type: "string" } },
          { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
          { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
        ],
        requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(loginBody), example: { email: "customer@example.test", password: "replace-with-local-test-password" } } } },
        responses: {
          200: {
            ...response("Đăng nhập thành công", loginSuccess, { success: true, data: {
              user: { id: 1, fullName: "Nguyễn An", email: "an@example.com", role: "CUSTOMER" }, csrfToken: "rotated-csrf-token",
            } }),
            headers: {
              "Cache-Control": { required: true, schema: { type: "string", const: cacheControl }, example: cacheControl },
              "Set-Cookie": { description: "Phiên HttpOnly, SameSite=Lax, hết hạn tuyệt đối sau 7 ngày; Secure khi HTTPS.", schema: { type: "string" } },
            },
          },
          400: documentedError("JSON không hợp lệ", "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", 400),
          401: documentedError("Email hoặc mật khẩu không đúng", "INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng.", 401),
          403: documentedError("CSRF không hợp lệ", "CSRF_INVALID", "Yêu cầu không hợp lệ.", 403),
          413: documentedError("Yêu cầu quá lớn", "PAYLOAD_TOO_LARGE", "Dữ liệu gửi lên vượt quá giới hạn.", 413),
          422: documentedError("Dữ liệu không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", 422),
          429: {
            ...documentedError("Thử đăng nhập quá nhiều", "RATE_LIMITED", "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại.", 429),
            headers: {
              "Cache-Control": { required: true, schema: { type: "string", const: cacheControl }, example: cacheControl },
              "Retry-After": { required: true, schema: { type: "string" }, example: "900" },
            },
          },
          500: documentedError("Lỗi nội bộ", "INTERNAL_ERROR", "Không thể đăng nhập lúc này.", 500),
        },
      },
    },
    "/api/v1/auth/change-password": {
      post: {
        summary: "Đổi mật khẩu khách hàng và thu hồi mọi phiên",
        description: "Khi thành công, cập nhật mật khẩu và thu hồi mọi phiên trong cùng giao dịch. Yêu cầu CSRF và Origin cùng nguồn.",
        parameters: [
          { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
          { in: "cookie", name: "NH_CSRF", required: true, schema: { type: "string" } },
          { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
          { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
        ],
        requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(changePasswordBody), example: { currentPassword: "mat-khau-cu", newPassword: "hoa-tuoi-moi-2026", confirmPassword: "hoa-tuoi-moi-2026" } } } },
        responses: {
          200: {
            ...response("Đổi mật khẩu thành công; mọi phiên đã bị thu hồi", logoutSuccess, { success: true, data: { loggedOut: true } }),
            headers: {
              "Cache-Control": { required: true, schema: { type: "string", const: cacheControl }, example: cacheControl },
              "Set-Cookie": { description: "Xóa cookie NH_SESSION tại Path=/api/v1 (Max-Age=0); xoay cookie CSRF.", schema: { type: "string" } },
            },
          },
          401: {
            ...documentedError("Mật khẩu hiện tại sai hoặc phiên không hợp lệ", "CURRENT_PASSWORD_INVALID", "Mật khẩu hiện tại không đúng.", 401),
            content: { "application/json": { schema: z.toJSONSchema(apiError), examples: {
              currentPasswordInvalid: { value: { success: false, error: { code: "CURRENT_PASSWORD_INVALID", message: "Mật khẩu hiện tại không đúng." } } },
              unauthenticated: { value: { success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập để tiếp tục." } } },
            } } },
          },
          403: documentedError("CSRF không hợp lệ", "CSRF_INVALID", "Yêu cầu không hợp lệ.", 403),
          422: documentedError("Dữ liệu không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", 422),
          500: documentedError("Lỗi nội bộ", "INTERNAL_ERROR", "Không thể đổi mật khẩu lúc này.", 500),
        },
      },
    },
    "/api/v1/auth/logout": {
      post: {
        summary: "Đăng xuất khách hàng",
        description: "Thu hồi phiên hiện tại, xóa cookie phiên và cấp CSRF token mới.",
        parameters: [
          { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
          { in: "cookie", name: "NH_CSRF", required: true, schema: { type: "string" } },
          { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
          { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
        ],
        responses: {
          200: { ...response("Đã đăng xuất", logoutSuccess, { success: true, data: { loggedOut: true } }), headers: {
            "Cache-Control": { required: true, schema: { type: "string", const: cacheControl }, example: cacheControl },
            "Set-Cookie": { description: "Xóa cookie phiên và thay token CSRF.", schema: { type: "string" } },
          } },
          400: documentedError("JSON không hợp lệ", "INVALID_JSON", "Dữ liệu JSON không hợp lệ.", 400),
          401: documentedError("Phiên đăng nhập không còn hợp lệ", "UNAUTHENTICATED", "Vui lòng đăng nhập để tiếp tục.", 401),
          403: documentedError("CSRF không hợp lệ", "CSRF_INVALID", "Yêu cầu không hợp lệ.", 403),
          413: documentedError("Yêu cầu quá lớn", "PAYLOAD_TOO_LARGE", "Dữ liệu gửi lên vượt quá giới hạn.", 413),
          500: documentedError("Lỗi nội bộ", "INTERNAL_ERROR", "Không thể đăng xuất lúc này.", 500),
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
                fullName: "Nguyễn An", email: "customer@example.test", password: "replace-with-local-test-password", confirmPassword: "replace-with-local-test-password",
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
          413: documentedError("Yêu cầu quá lớn", "PAYLOAD_TOO_LARGE", "Dữ liệu gửi lên vượt quá giới hạn.", 413),
          409: response("Email đã tồn tại", apiError, {
            success: false,
            error: {
              code: "EMAIL_ALREADY_EXISTS",
              message: "Email này đã được đăng ký.",
              fields: { email: "Email này đã được đăng ký." },
            },
          }),
          422: errorResponse("Dữ liệu không hợp lệ", "VALIDATION_ERROR", "Vui lòng kiểm tra lại thông tin.", 422, {
            fullName: "Họ và tên phải có ít nhất 2 ký tự.",
          }),
          500: documentedError("Lỗi nội bộ", "INTERNAL_ERROR", "Không thể tạo tài khoản lúc này.", 500),
        },
      },
    },
  };
}
