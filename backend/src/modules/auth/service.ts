import { Prisma, type PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import { createHash, randomBytes } from "node:crypto";
import type { Request, Response } from "express";

export const customerSessionSeconds = 7 * 24 * 60 * 60;
const sessionCookieName = "NH_SESSION";
const failedAttemptLimit = 5;
const rateWindowMilliseconds = 15 * 60 * 1000;
const failedAttempts = new Map<string, { count: number; resetAt: number }>();
const dummyPasswordHash = await argon2.hash("not-a-real-account-password", {
  type: argon2.argon2id, memoryCost: 65_536, timeCost: 3, parallelism: 1,
});

export class EmailAlreadyExists extends Error {}
export class InvalidCredentials extends Error {}
export class LoginRateLimited extends Error {}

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

export function setSessionCookie(request: Request, response: Response, token: string) {
  const secure = secureCookie(request) ? "; Secure" : "";
  response.append("Set-Cookie", `${sessionCookieName}=${token}; Path=/api/v1; Max-Age=${customerSessionSeconds}; HttpOnly; SameSite=Lax${secure}`);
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
  return entry.count;
}

export async function loginCustomer(db: PrismaClient, input: { email: string; password: string }, ip: string) {
  if (failedAttempts.size > 10_000) {
    const now = Date.now();
    for (const [key, entry] of failedAttempts) if (entry.resetAt <= now) failedAttempts.delete(key);
  }
  const email = input.email.trim().toLowerCase();
  const keys = rateKey(ip || "unknown", email);
  const now = Date.now();
  if (keys.some((key) => currentCount(key, now) >= failedAttemptLimit)) throw new LoginRateLimited();

  const user = await db.user.findUnique({
    where: { email },
    select: { id: true, fullName: true, email: true, passwordHash: true, role: true },
  });
  const passwordMatches = await argon2.verify(user?.passwordHash ?? dummyPasswordHash, input.password).catch(() => false);
  if (!user || user.role !== "CUSTOMER" || !passwordMatches) {
    for (const key of keys) {
      const existing = failedAttempts.get(key);
      if (!existing || existing.resetAt <= now) failedAttempts.set(key, { count: 1, resetAt: now + rateWindowMilliseconds });
      else existing.count += 1;
    }
    throw new InvalidCredentials();
  }

  for (const key of keys) failedAttempts.delete(key);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now + customerSessionSeconds * 1000);
  await db.session.create({ data: { userId: user.id, tokenHash: hashSessionToken(token), expiresAt } });
  return {
    user: { id: user.id, fullName: user.fullName, email: user.email, role: user.role },
    token,
  };
}

export async function revokeCustomerSession(db: PrismaClient, request: Request) {
  const token = cookieValue(request, sessionCookieName);
  if (token) await db.session.deleteMany({ where: { tokenHash: hashSessionToken(token) } });
}
