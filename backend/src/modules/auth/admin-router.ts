import express from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { makeCsrfToken, setAdminCsrfCookie, validateCsrf } from "./csrf.js";
import { apiError, loginBody, loginSuccess, logoutSuccess, publicUser, validationFields } from "./schemas.js";
import { clearSessionCookie, findActiveSession, hasSessionCookie, InvalidCredentials, loginAdmin, LoginRateLimited, revokeAdminSession, setSessionCookie } from "./service.js";

const cacheControl = "no-store";

function errorResponse(code: string, message: string) {
  return { success: false, error: { code, message } };
}

function validationError(fields: Record<string, string>) {
  return { success: false, error: { code: "VALIDATION_ERROR", message: "Vui lòng kiểm tra lại thông tin.", fields } };
}

export function createAdminAuthRouter(db: PrismaClient) {
  const router = express.Router();

  router.get("/csrf", (_req, res) => {
    const csrfToken = makeCsrfToken();
    setAdminCsrfCookie(_req, res, csrfToken);
    res.set("Cache-Control", cacheControl).json({ success: true, data: { csrfToken } });
  });

  router.get("/me", async (req, res) => {
    try {
      const activeSession = await findActiveSession(db, req);
      const session = activeSession?.user.role === "ADMIN" ? activeSession : null;
      if (!activeSession && hasSessionCookie(req)) clearSessionCookie(req, res);
      res.set("Cache-Control", cacheControl).json({ success: true, data: { user: session?.user ?? null } });
    } catch {
      res.set("Cache-Control", cacheControl).status(503).json(errorResponse("DATABASE_UNAVAILABLE", "Không thể xác minh phiên đăng nhập."));
    }
  });

  router.post("/login", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res, true)) return;
    const parsed = loginBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json(validationError(validationFields(parsed.error, req.body)));
      return;
    }
    try {
      const result = await loginAdmin(db, parsed.data, req.ip ?? req.socket.remoteAddress ?? "unknown");
      const csrfToken = makeCsrfToken();
      setSessionCookie(req, res, result.token, "ADMIN");
      setAdminCsrfCookie(req, res, csrfToken);
      res.json(loginSuccess.parse({ success: true, data: { user: result.user, csrfToken } }));
    } catch (error) {
      if (error instanceof InvalidCredentials) {
        res.status(401).json(errorResponse("INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng."));
      } else if (error instanceof LoginRateLimited) {
        res.set("Retry-After", "900").status(429).json(errorResponse("RATE_LIMITED", "Bạn đã thử đăng nhập quá nhiều lần. Vui lòng đợi 15 phút rồi thử lại."));
      } else {
        res.status(500).json(errorResponse("INTERNAL_ERROR", "Không thể đăng nhập lúc này."));
      }
    }
  });

  router.post("/logout", async (req, res) => {
    res.set("Cache-Control", cacheControl);
    if (!validateCsrf(req, res, true)) return;
    try {
      const activeSession = await findActiveSession(db, req);
      const session = activeSession?.user.role === "ADMIN" ? activeSession : null;
      if (!session) {
        if (!activeSession && hasSessionCookie(req)) clearSessionCookie(req, res);
        res.status(401).json(errorResponse("UNAUTHENTICATED", "Vui lòng đăng nhập quản trị để tiếp tục."));
        return;
      }
      await revokeAdminSession(db, req);
      clearSessionCookie(req, res);
      const csrfToken = makeCsrfToken();
      setAdminCsrfCookie(req, res, csrfToken);
      res.json(logoutSuccess.parse({ success: true, data: { loggedOut: true } }));
    } catch {
      res.status(500).json(errorResponse("INTERNAL_ERROR", "Không thể đăng xuất lúc này."));
    }
  });
  return router;
}

export function adminAuthOpenApiPaths() {
  const csrfToken = z.strictObject({ success: z.literal(true), data: z.strictObject({ csrfToken: z.string() }) });
  const adminUser = z.strictObject({ success: z.literal(true), data: z.strictObject({ user: publicUser.nullable() }) });
  const login = loginBody;
  return {
    "/api/v1/admin/auth/csrf": { get: { summary: "Cấp CSRF riêng cho cửa đăng nhập quản trị", responses: { 200: { description: "CSRF token", content: { "application/json": { schema: z.toJSONSchema(csrfToken) } } } } } },
    "/api/v1/admin/auth/me": { get: { summary: "Kiểm tra phiên ADMIN hiện tại", responses: { 200: { description: "Phiên quản trị", content: { "application/json": { schema: z.toJSONSchema(adminUser) } } } } } },
    "/api/v1/admin/auth/login": {
      post: {
        summary: "Đăng nhập quản trị",
        description: "Chỉ ADMIN đăng nhập được. Lỗi thông tin sai và sai vai trò giống nhau. Phiên hết hạn tuyệt đối sau 8 giờ.",
        parameters: [
          { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" }, description: "Cookie do GET /admin/auth/csrf cấp." },
          { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
          { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
        ],
        requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(login), example: { email: "admin@example.com", password: "hoa-tuoi-2026" } } } },
        responses: {
          200: { description: "Đăng nhập thành công; cookie phiên có Path=/api/v1 và hết hạn sau 8 giờ.", content: { "application/json": { schema: z.toJSONSchema(loginSuccess) } } },
          401: { description: "Email hoặc mật khẩu không đúng", content: { "application/json": { schema: z.toJSONSchema(apiError) } } },
          403: { description: "CSRF_INVALID", content: { "application/json": { schema: z.toJSONSchema(apiError) } } },
          422: { description: "Dữ liệu không hợp lệ", content: { "application/json": { schema: z.toJSONSchema(apiError) } } },
          429: { description: "Quá nhiều lần thử", content: { "application/json": { schema: z.toJSONSchema(apiError) } } },
        },
      },
    },
    "/api/v1/admin/auth/logout": { post: { summary: "Đăng xuất quản trị", parameters: [
      { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" } },
      { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" } },
      { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
      { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
    ], responses: { 200: { description: "Đã đăng xuất", content: { "application/json": { schema: z.toJSONSchema(logoutSuccess) } } }, 401: { description: "UNAUTHENTICATED" }, 403: { description: "CSRF_INVALID" } } } },
  };
}
