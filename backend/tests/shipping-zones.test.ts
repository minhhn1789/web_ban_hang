import request from "supertest";
import { afterEach, expect, test, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { createApp } from "../src/app.js";
import { seedShippingZones } from "../src/shipping.js";

afterEach(() => vi.unstubAllEnvs());

test("Seed vùng giao lần hai giữ phí đã chỉnh", async () => {
  const db = new PrismaClient();
  try {
    await expect(db.$transaction(async tx => {
      await seedShippingZones(tx);
      await tx.shippingZone.update({ where: { code: "LC" }, data: { fee: 30000 } });
      await seedShippingZones(tx);
      const zones = await tx.shippingZone.findMany({ orderBy: { code: "asc" } });
      expect(zones.map(({ code, fee }) => ({ code, fee }))).toEqual([
        { code: "FL", fee: 0 },
        { code: "LC", fee: 30000 },
        { code: "TL", fee: 0 },
      ]);
      throw new Error("rollback test data");
    })).rejects.toThrow("rollback test data");
  } finally {
    await db.$disconnect();
  }
});

test("GET /api/v1/shipping-zones trả ba vùng phí và OpenAPI cùng hợp đồng", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const db = new PrismaClient();
  try {
    const response = await request(createApp(db))
      .get("/api/v1/shipping-zones")
      .expect(200)
      .expect("Cache-Control", "no-store");
    expect(response.body).toEqual({
      success: true,
      data: [
        { id: expect.any(Number), code: "FL", fee: 0 },
        { id: expect.any(Number), code: "LC", fee: 0 },
        { id: expect.any(Number), code: "TL", fee: 0 },
      ],
    });

    const spec = await request(createApp(db)).get("/api/openapi.json").expect(200);
    const documented = spec.body.paths["/api/v1/shipping-zones"].get.responses[200];
    const example = documented.content["application/json"].example as {
      data: Array<{ id: number; code: string; fee: number }>;
    };
    const liveZones = response.body.data as typeof example.data;
    expect(example.data.map(({ code, fee }) => ({ code, fee }))).toEqual(
      liveZones.map(({ code, fee }) => ({ code, fee })),
    );
    for (const zone of example.data) {
      expect(zone.id).toEqual(expect.any(Number));
      expect(zone.id).toBeGreaterThan(0);
    }
    expect(documented.headers["Cache-Control"].schema.const).toBe(response.headers["cache-control"]);
  } finally {
    await db.$disconnect();
  }
});

test("GET /api/v1/shipping-zones trả lỗi tiếng Việt khi PostgreSQL không khả dụng", async () => {
  vi.stubEnv("NODE_ENV", "development");
  const db = new PrismaClient({
    datasourceUrl: "postgresql://test:dummy@127.0.0.1:1/test?connect_timeout=1",
  });
  try {
    const response = await request(createApp(db))
      .get("/api/v1/shipping-zones")
      .expect(503)
      .expect("Cache-Control", "no-store");
    expect(response.body).toEqual({
      success: false,
      error: { code: "DATABASE_UNAVAILABLE", message: "Không thể kết nối PostgreSQL." },
    });

    const spec = await request(createApp(db)).get("/api/openapi.json").expect(200);
    expect(spec.body.paths["/api/v1/shipping-zones"].get.responses[503].content["application/json"].example)
      .toEqual(response.body);
  } finally {
    await db.$disconnect();
  }
});
