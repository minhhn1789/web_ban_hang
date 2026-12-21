import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { Request, Response } from "express";

const cookieName = "NH_CSRF";
const adminCookieName = "NH_ADMIN_CSRF";
const lifetimeSeconds = 60 * 60;

function secret() {
  const value = process.env.SESSION_SECRET;
  if (value && Buffer.byteLength(value) >= 32) return value;
  if (!value && process.env.NODE_ENV !== "production") return "development-only-session-secret-change-me";
  throw new Error("SESSION_SECRET phải có ít nhất 32 byte.");
}

function signature(payload: string) {
  return createHmac("sha256", secret()).update(payload).digest("base64url");
}

export function makeCsrfToken() {
  const payload = `${Math.floor(Date.now() / 1000)}.${randomBytes(24).toString("base64url")}`;
  return `${payload}.${signature(payload)}`;
}

function validCsrfToken(token: string) {
  const [issuedAt, nonce, signed, ...extra] = token.split(".");
  if (!issuedAt || !nonce || !signed || extra.length || !/^\d+$/.test(issuedAt)) return false;
  const timestamp = Number(issuedAt);
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(timestamp) || timestamp > now + 60 || now - timestamp > lifetimeSeconds) return false;
  const expected = Buffer.from(signature(`${issuedAt}.${nonce}`));
  const received = Buffer.from(signed);
  return received.length === expected.length && timingSafeEqual(received, expected);
}

function setCookie(request: Request, response: Response, token: string, name: string, path: string) {
  const secure = request.secure || process.env.APP_ORIGIN?.startsWith("https://") ? "; Secure" : "";
  response.append("Set-Cookie", `${name}=${token}; Path=${path}; Max-Age=${lifetimeSeconds}; HttpOnly; SameSite=Lax${secure}`);
}

export function setCsrfCookie(request: Request, response: Response, token: string) {
  setCookie(request, response, token, cookieName, "/api/v1");
}

export function setAdminCsrfCookie(request: Request, response: Response, token: string) {
  setCookie(request, response, token, adminCookieName, "/api/v1/admin");
}

function readCsrfCookie(request: Request, admin: boolean) {
  const prefix = `${admin ? adminCookieName : cookieName}=`;
  return request.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
}

export function getOrIssueCsrfToken(request: Request, response: Response, admin = false) {
  const existing = readCsrfCookie(request, admin);
  if (existing && validCsrfToken(existing)) return existing;
  const token = makeCsrfToken();
  if (admin) setAdminCsrfCookie(request, response, token);
  else setCsrfCookie(request, response, token);
  return token;
}

export function validateCsrf(request: Request, response: Response, admin = false) {
  const expectedOrigin = process.env.APP_ORIGIN;
  const origin = request.get("origin");
  let originsMatch = false;
  if (expectedOrigin && origin) {
    try {
      originsMatch = new URL(origin).origin === new URL(expectedOrigin).origin;
    } catch {
      originsMatch = false;
    }
  }
  const cookieToken = readCsrfCookie(request, admin);
  const headerToken = request.get("X-CSRF-Token");
  if (originsMatch && cookieToken && headerToken && cookieToken === headerToken && validCsrfToken(headerToken)) return true;
  response.status(403).json({
    success: false,
    error: { code: "CSRF_INVALID", message: "Yêu cầu không hợp lệ. Vui lòng tải lại trang và thử lại." },
  });
  return false;
}
