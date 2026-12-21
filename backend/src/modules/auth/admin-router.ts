import express from "express";
import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { getOrIssueCsrfToken, makeCsrfToken, setAdminCsrfCookie, validateCsrf } from "./csrf.js";
import { apiError, loginBody, loginSuccess, logoutSuccess, publicUser, validationFields } from "./schemas.js";
import { clearSessionCookie, findActiveSession, hasSessionCookie, InvalidCredentials, loginAdmin, LoginRateLimited, revokeAdminSession, setSessionCookie } from "./service.js";
import { requireAdmin } from "./admin-middleware.js";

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
    const csrfToken = getOrIssueCsrfToken(_req, res, true);
    res.set("Cache-Control", cacheControl).json({ success: true, data: { csrfToken } });
  });

  router.get("/me", requireAdmin(db), (_req, res) => {
    res.json({ success: true, data: { user: res.locals.adminSession.user } });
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
  const adminUser = z.strictObject({ success: z.literal(true), data: z.strictObject({ user: publicUser }) });
  const login = loginBody;
  const error = z.toJSONSchema(apiError);
  const errorResponse = (code: string, description: string) => ({
    description,
    content: { "application/json": { schema: error, example: { success: false, error: { code, message: description } } } },
  });
  const setCookieHeader = (description: string) => ({
    "Set-Cookie": { description, schema: { type: "string" } },
  });
  return {
    "/api/v1/admin/auth/csrf": { get: { summary: "Cấp hoặc dùng lại CSRF riêng hợp lệ cho cửa đăng nhập quản trị", responses: {
      200: { description: "CSRF token", headers: setCookieHeader("Cookie HttpOnly NH_ADMIN_CSRF; Path=/api/v1/admin; Max-Age=3600; SameSite=Lax (thêm Secure khi HTTPS); chỉ cấp cookie mới khi chưa có token hợp lệ."), content: { "application/json": { schema: z.toJSONSchema(csrfToken) } } },
      500: errorResponse("INTERNAL_ERROR", "Không thể cấp CSRF token."),
    } } },
    "/api/v1/admin/auth/me": { get: { summary: "Kiểm tra phiên ADMIN hiện tại", parameters: [
      { in: "cookie", name: "NH_SESSION", required: false, schema: { type: "string" }, description: "Cookie phiên Path=/api/v1." },
    ], responses: {
      200: { description: "Phiên ADMIN còn hiệu lực", content: { "application/json": { schema: z.toJSONSchema(adminUser) } } },
      401: errorResponse("UNAUTHENTICATED", "Chưa đăng nhập quản trị hoặc phiên đã hết hạn."),
      403: errorResponse("FORBIDDEN", "Phiên hiện tại không có quyền quản trị."),
      503: errorResponse("DATABASE_UNAVAILABLE", "Không thể xác minh phiên đăng nhập."),
    } } },
    "/api/v1/admin/auth/login": {
      post: {
        summary: "Đăng nhập quản trị",
        description: "Chỉ ADMIN đăng nhập được. Lỗi thông tin sai và sai vai trò giống nhau. Phiên hết hạn tuyệt đối sau 8 giờ.",
        parameters: [
          { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" }, description: "Cookie HttpOnly, Path=/api/v1/admin, do GET /admin/auth/csrf cấp." },
          { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
          { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
        ],
        requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(login), example: { email: "admin@example.test", password: "replace-with-local-test-password" } } } },
        responses: {
          200: { description: "Đăng nhập thành công.", headers: setCookieHeader("Set NH_SESSION HttpOnly tại Path=/api/v1 trong 8 giờ và NH_ADMIN_CSRF HttpOnly tại Path=/api/v1/admin; SameSite=Lax (thêm Secure khi HTTPS)."), content: { "application/json": { schema: z.toJSONSchema(loginSuccess) } } },
          401: errorResponse("INVALID_CREDENTIALS", "Email hoặc mật khẩu không đúng."),
          403: errorResponse("CSRF_INVALID", "Yêu cầu CSRF không hợp lệ."),
          422: errorResponse("VALIDATION_ERROR", "Dữ liệu không hợp lệ."),
          429: errorResponse("RATE_LIMITED", "Quá nhiều lần thử."),
          500: errorResponse("INTERNAL_ERROR", "Không thể đăng nhập lúc này."),
        },
      },
    },
    "/api/v1/admin/auth/logout": { post: { summary: "Đăng xuất quản trị", parameters: [
      { in: "cookie", name: "NH_SESSION", required: true, schema: { type: "string" }, description: "Cookie phiên HttpOnly, Path=/api/v1." },
      { in: "cookie", name: "NH_ADMIN_CSRF", required: true, schema: { type: "string" }, description: "Cookie HttpOnly, Path=/api/v1/admin." },
      { in: "header", name: "X-CSRF-Token", required: true, schema: { type: "string" } },
      { in: "header", name: "Origin", required: true, schema: { type: "string", format: "uri" } },
    ], responses: {
      200: { description: "Đã đăng xuất", headers: setCookieHeader("Xóa NH_SESSION tại Path=/api/v1 (Max-Age=0) và xoay NH_ADMIN_CSRF tại Path=/api/v1/admin (Max-Age=3600); cookie HttpOnly, SameSite=Lax."), content: { "application/json": { schema: z.toJSONSchema(logoutSuccess) } } },
      401: errorResponse("UNAUTHENTICATED", "Chưa đăng nhập quản trị hoặc phiên đã hết hạn."),
      403: errorResponse("CSRF_INVALID", "Yêu cầu CSRF không hợp lệ."),
      500: errorResponse("INTERNAL_ERROR", "Không thể đăng xuất lúc này."),
    } } },
  };
}
