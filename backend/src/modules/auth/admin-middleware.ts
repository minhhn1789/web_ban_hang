import type { PrismaClient } from "@prisma/client";
import type { RequestHandler } from "express";
import { clearSessionCookie, findActiveSession, findAdminSession, hasSessionCookie } from "./service.js";

export function requireAdmin(db: PrismaClient): RequestHandler {
  return async (req, res, next) => {
    res.set("Cache-Control", "no-store");
    try {
      const session = await findAdminSession(db, req);
      if (session) {
        res.locals.adminSession = session;
        next();
        return;
      }

      const activeSession = hasSessionCookie(req) ? await findActiveSession(db, req) : null;
      if (activeSession?.user.role === "CUSTOMER") {
        res.status(403).json({ success: false, error: { code: "FORBIDDEN", message: "Bạn không có quyền truy cập khu vực quản trị." } });
        return;
      }
      if (hasSessionCookie(req)) clearSessionCookie(req, res);
      res.status(401).json({ success: false, error: { code: "UNAUTHENTICATED", message: "Vui lòng đăng nhập quản trị để tiếp tục." } });
    } catch {
      res.status(503).json({ success: false, error: { code: "DATABASE_UNAVAILABLE", message: "Không thể xác minh phiên đăng nhập." } });
    }
  };
}
