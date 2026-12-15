import { PrismaClient } from "@prisma/client";
import { bootstrapAdminFromEnvironment } from "./bootstrap-admin.js";

const db = new PrismaClient();
try {
  const admin = await bootstrapAdminFromEnvironment(db);
  console.log(`Tài khoản quản trị sẵn sàng: ${admin.email}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Không thể khởi tạo tài khoản quản trị.");
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
