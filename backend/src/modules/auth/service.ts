import { Prisma, type PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import type { Request, Response } from "express";

export const customerSessionSeconds = 7 * 24 * 60 * 60;
export const adminSessionSeconds = 8 * 60 * 60;
const sessionCookieName = "NH_SESSION";
const failedAttemptLimit = 5;
const rateWindowMilliseconds = 15 * 60 * 1000;
const failedAttempts = new Map<string, { count: number; reserved: number; resetAt: number }>();
const dummyPasswordHash = await argon2.hash("not-a-real-account-password", {
  type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1,
});

export class EmailAlreadyExists extends Error {}
export class InvalidCredentials extends Error {}
export class LoginRateLimited extends Error {}
export class CurrentPasswordInvalid extends Error {}

export async function registerCustomer(
  db: PrismaClient,
  input: { fullName: string; email: string; password: string },
) {
  try {
    return await db.user.create({
      data: {
        fullName: input.fullName,
        email: input.email.trim().toLowerCase(),
        passwordHash: await argon2.hash(input.password, {
          type: argon2.argon2id,
          memoryCost: 65_536,
          timeCost: 3,
          parallelism: 1,
        }),
        role: "CUSTOMER",
      },
      select: { id: true, fullName: true, email: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new EmailAlreadyExists();
    }
    throw error;
  }
}

function hashSessionToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function cookieValue(request: Request, name: string) {
  const prefix = `${name}=`;
  return request.headers.cookie?.split(";").map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
}

export function hasSessionCookie(request: Request) {
  return cookieValue(request, sessionCookieName) !== undefined;
}

function secureCookie(request: Request) {
  return request.secure || process.env.APP_ORIGIN?.startsWith("https://") === true;
}

export function setSessionCookie(request: Request, response: Response, token: string, role: "CUSTOMER" | "ADMIN" = "CUSTOMER") {
  const secure = secureCookie(request) ? "; Secure" : "";
  const maxAge = role === "ADMIN" ? adminSessionSeconds : customerSessionSeconds;
  response.append("Set-Cookie", `${sessionCookieName}=${token}; Path=/api/v1; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`);
}

export function clearSessionCookie(request: Request, response: Response) {
  const secure = secureCookie(request) ? "; Secure" : "";
  response.append("Set-Cookie", `${sessionCookieName}=; Path=/api/v1; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
}

export async function findActiveSession(db: PrismaClient, request: Request) {
  const token = cookieValue(request, sessionCookieName);
  if (!token || !/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  const session = await db.session.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: { user: { select: { id: true, fullName: true, email: true, role: true } } },
  });
  if (!session || session.expiresAt <= new Date()) {
    if (session) await db.session.delete({ where: { id: session.id } });
    return null;
  }
  return session;
}

export async function findCustomerSession(db: PrismaClient, request: Request) {
  const session = await findActiveSession(db, request);
  return session?.user.role === "CUSTOMER" ? session : null;
}

function rateKey(ip: string, email: string) {
  return [`ip:${ip}`, `email:${email}`];
}

function currentCount(key: string, now: number) {
  const entry = failedAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.delete(key);
    return 0;
  }
  return entry.count + entry.reserved;
}

function reserveAttempt(keys: string[], now: number) {
  if (keys.some((key) => currentCount(key, now) >= failedAttemptLimit)) return null;
  const reservations: Array<{ key: string; entry: { count: number; reserved: number; resetAt: number } }> = [];
  for (const key of keys) {
    let entry = failedAttempts.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, reserved: 1, resetAt: now + rateWindowMilliseconds };
      failedAttempts.set(key, entry);
    } else entry.reserved += 1;
    reservations.push({ key, entry });
  }
  let completed = false;
  const complete = (outcome: "failed" | "succeeded" | "released") => {
    if (completed) return;
    completed = true;
    for (const { key, entry } of reservations) {
      if (entry.resetAt <= Date.now()) {
        if (failedAttempts.get(key) === entry) failedAttempts.delete(key);
        continue;
      }
      entry.reserved = Math.max(0, entry.reserved - 1);
      if (outcome === "failed") entry.count += 1;
      if (outcome === "succeeded" && key === keys[1]) entry.count = 0;
      if (entry.count + entry.reserved === 0 && failedAttempts.get(key) === entry) failedAttempts.delete(key);
    }
  };
  return {
    fail: () => complete("failed"),
    succeed: () => complete("succeeded"),
    release: () => complete("released"),
  };
}

async function loginUser(db: PrismaClient, input: { email: string; password: string }, ip: string, role: "CUSTOMER" | "ADMIN") {
  if (failedAttempts.size > 10_000) {
    const now = Date.now();
    for (const [key, entry] of failedAttempts) if (entry.resetAt <= now) failedAttempts.delete(key);
  }
  const email = input.email.trim().toLowerCase();
  const keys = rateKey(ip || "unknown", email);
  const now = Date.now();
  const reservation = reserveAttempt(keys, now);
  if (!reservation) throw new LoginRateLimited();

  try {
    const user = await db.user.findUnique({
      where: { email },
      select: { id: true, fullName: true, email: true, passwordHash: true, role: true },
    });
    const passwordMatches = await argon2.verify(user?.passwordHash ?? dummyPasswordHash, input.password).catch(() => false);
    if (!user || user.role !== role || !passwordMatches) throw new InvalidCredentials();

    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(now + (role === "ADMIN" ? adminSessionSeconds : customerSessionSeconds) * 1000);
    await db.session.create({ data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt } });
    reservation.succeed();
    return {
      user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role },
      token,
    };
  } catch (error) {
    if (error instanceof InvalidCredentials) reservation.fail();
    else reservation.release();
    throw error;
  }
}

export function loginCustomer(db: PrismaClient, input: { email: string; password: string }, ip: string) {
  return loginUser(db, input, ip, "CUSTOMER");
}

export function loginAdmin(db: PrismaClient, input: { email: string; password: string }, ip: string) {
  return loginUser(db, input, ip, "ADMIN");
}

export async function changeCustomerPassword(db: PrismaClient, userId: number, currentPassword: string, newPassword: string) {
  const newHash = await argon2.hash(newPassword, { type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1 });
  return db.$transaction(async (tx) => {
    const user = await tx.user.findUnique({ where: { id: userId }, select: { passwordHash: true } });
    if (!user || !await argon2.verify(user.passwordHash, currentPassword).catch(() => false)) throw new CurrentPasswordInvalid();
    await tx.user.update({ where: { id: userId }, data: { passwordHash: newHash } });
    await tx.session.deleteMany({ where: { userId } });
  });
}

export async function revokeCustomerSession(db: PrismaClient, request: Request) {
  const token = cookieValue(request, sessionCookieName);
  if (token) await db.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
}

export const revokeAdminSession = revokeCustomerSession;

export async function findAdminSession(db: PrismaClient, request: Request) {
  const session = await findActiveSession(db, request);
  return session?.user.role === "ADMIN" ? session : null;
}
