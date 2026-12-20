import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { PrismaClient } from "@prisma/client";
import { seedDemo } from "../prisma/seed-demo.js";

const describeWithDatabase = process.env.TEST_DATABASE_URL ? describe : describe.skip;
const db = process.env.TEST_DATABASE_URL ? new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL }) : undefined;
const imageDirectory = process.env.DEMO_SEED_TEST_IMAGE_DIR || join(tmpdir(), `nh-demo-seed-${randomUUID()}`);

describeWithDatabase("seed demo", () => {
  beforeAll(async () => {
    await mkdir(imageDirectory, { recursive: true });
    await db!.orderStatusHistory.deleteMany({ where: { order: { idempotencyKey: { startsWith: "nh-demo-" } } } });
    await db!.order.deleteMany({ where: { idempotencyKey: { startsWith: "nh-demo-" } } });
    await db!.product.deleteMany({ where: { name: { startsWith: "NH Demo · " } } });
    await db!.category.deleteMany({ where: { name: { startsWith: "NH Demo · " } } });
    await db!.user.deleteMany({ where: { email: { endsWith: "@demo.nh.test" } } });
  });

  afterAll(async () => {
    await db!.orderStatusHistory.deleteMany({ where: { order: { idempotencyKey: { startsWith: "nh-demo-" } } } });
    await db!.order.deleteMany({ where: { idempotencyKey: { startsWith: "nh-demo-" } } });
    await db!.product.deleteMany({ where: { name: { startsWith: "NH Demo · " } } });
    await db!.category.deleteMany({ where: { name: { startsWith: "NH Demo · " } } });
    await db!.user.deleteMany({ where: { email: { endsWith: "@demo.nh.test" } } });
    await db!.$disconnect();
    await rm(imageDirectory, { recursive: true, force: true });
  });

  test("creates the documented sample and leaves orders, stock and histories unchanged on a second run", async () => {
    await seedDemo(db!, imageDirectory);
    const first = await db!.product.findMany({ where: { name: { startsWith: "NH Demo · " } }, orderBy: { name: "asc" } });
    const firstOrders = await db!.order.findMany({ where: { idempotencyKey: { startsWith: "nh-demo-" } }, include: { items: true, history: true }, orderBy: { idempotencyKey: "asc" } });
    const firstStock = first.map(({ id, stock }) => [id, stock]);

    await seedDemo(db!, imageDirectory);
    const [adminCount, customerCount, categoryCount, productCount, orderCount, zoneCount, secondStock, secondOrders] = await Promise.all([
      db!.user.count({ where: { role: "ADMIN" } }),
      db!.user.count({ where: { email: { endsWith: "@demo.nh.test" }, role: "CUSTOMER" } }),
      db!.category.count({ where: { name: { startsWith: "NH Demo · " } } }),
      db!.product.count({ where: { name: { startsWith: "NH Demo · " } } }),
      db!.order.count({ where: { idempotencyKey: { startsWith: "nh-demo-" } } }),
      db!.shippingZone.count(),
      db!.product.findMany({ where: { name: { startsWith: "NH Demo · " } }, orderBy: { name: "asc" } }).then((rows) => rows.map(({ id, stock }) => [id, stock])),
      db!.order.findMany({ where: { idempotencyKey: { startsWith: "nh-demo-" } }, include: { items: true, history: true }, orderBy: { idempotencyKey: "asc" } }),
    ]);

    expect([adminCount, customerCount, categoryCount, productCount, orderCount, zoneCount]).toEqual([1, 5, 5, 20, 10, 3]);
    expect(first.some((product) => product.stock === 0)).toBe(true);
    expect(first.some((product) => !product.isVisible)).toBe(true);
    expect(first.every((product) => /^[0-9a-f-]{36}\.webp$/.test(product.imageKey))).toBe(true);
    expect(firstStock).toEqual(secondStock);
    expect(secondOrders.map((order) => [order.id, order.status, order.items.length, order.history.length])).toEqual(firstOrders.map((order) => [order.id, order.status, order.items.length, order.history.length]));
    expect(secondOrders.every((order) => order.history.at(-1)?.toStatus === order.status)).toBe(true);
    expect(secondOrders.every((order) => order.history.every((event, index, history) => event.fromStatus === (index === 0 ? null : history[index - 1]!.toStatus)))).toBe(true);
  });
});
