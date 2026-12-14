import request from "supertest";
import { expect, test } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";

test("GET /api/v1/health đọc được PostgreSQL thử nghiệm", async () => {
  const db = new PrismaClient();
  try {
    const response = await request(createApp(db)).get("/api/v1/health").expect(200);
    expect(response.body).toEqual({ success: true, data: { database: "connected" } });
  } finally {
    await db.$disconnect();
  }
});

test("Mất kết nối PostgreSQL trả 503 và không lộ thông tin cấu hình", async () => {
  const db = new PrismaClient({
    datasourceUrl: "postgresql://test:dummy@127.0.0.1:1/test?connect_timeout=1",
  });
  try {
    const response = await request(createApp(db)).get("/api/v1/health").expect(503);
    expect(response.body).toEqual({
      success: false,
      error: { code: "DATABASE_UNAVAILABLE", message: "Không thể kết nối PostgreSQL." },
    });
  } finally {
    await db.$disconnect();
  }
});
