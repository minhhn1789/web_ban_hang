import { Prisma, type PrismaClient } from "@prisma/client";
import argon2 from "argon2";

export class AdminEmailOwnedByCustomer extends Error {}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export async function bootstrapAdmin(db: PrismaClient, input: { email: string; password: string }) {
  const email = normalizeEmail(input.email);
  if (!email || !input.password || input.password.length < 10) {
    throw new Error("Cấu hình ADMIN_EMAIL và ADMIN_PASSWORD không hợp lệ (mật khẩu cần ít nhất 10 ký tự).");
  }

  const existing = await db.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.role !== "ADMIN") throw new AdminEmailOwnedByCustomer(`Không thể khởi tạo admin: email ${email} đang thuộc khách hàng.`);
    return { id: existing.id, fullName: existing.fullName, email: existing.email, role: existing.role };
  }

  const passwordHash = await argon2.hash(input.password, {
    type: argon2.argon2id,
    memoryCost: 65_536,
    timeCost: 3,
    parallelism: 1,
  });
  try {
    const admin = await db.user.create({
      data: { fullName: "Quản trị Nhà Hoa", email, passwordHash, role: "ADMIN" },
      select: { id: true, fullName: true, email: true, role: true },
    });
    return admin;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const concurrent = await db.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
      if (concurrent?.role === "ADMIN") return concurrent;
      if (concurrent) throw new AdminEmailOwnedByCustomer(`Không thể khởi tạo admin: email ${email} đang thuộc khách hàng.`);
    }
    throw error;
  }
}

export async function bootstrapAdminFromEnvironment(db: PrismaClient) {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) throw new Error("Cấu hình thiếu ADMIN_EMAIL hoặc ADMIN_PASSWORD.");
  return bootstrapAdmin(db, { email, password });
}
