import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import argon2 from "argon2";
import sharp from "sharp";
import { PrismaClient, type OrderStatus, type Prisma } from "@prisma/client";
import { bootstrapAdminFromEnvironment } from "./bootstrap-admin.js";
import { seedShippingZones } from "../src/shipping.js";

const prefix = "NH Demo · ";
const customerPassword = process.env.DEMO_CUSTOMER_PASSWORD || "HoaDemo!2026";
const categories = ["Sinh nhật", "Kỷ niệm", "Chúc mừng", "Chia buồn", "Hoa theo mùa"];
const products = [
  ["Hồng Ban Mai", 490000, 0, true, true], ["Tulip Cam Nắng", 560000, 0, true, false],
  ["Cẩm Tú Cầu Xanh", 720000, 7, true, true], ["Mẫu Đơn Dịu Dàng", 890000, 6, true, true],
  ["Cúc Họa Mi", 390000, 8, true, false], ["Lan Hồ Điệp Trắng", 1250000, 5, true, true],
  ["Hướng Dương Rực Rỡ", 450000, 9, true, false], ["Baby Trắng", 350000, 7, true, false],
  ["Hồng Pastel", 590000, 8, true, true], ["Ly Kép Hồng", 680000, 6, true, false],
  ["Đồng Nội", 420000, 10, true, false], ["Tulip Tím", 760000, 7, true, true],
  ["Cát Tường", 480000, 8, true, false], ["Sen Đá Mini", 320000, 12, true, false],
  ["Hồng Ecuador", 1450000, 6, true, true], ["Cẩm Chướng", 410000, 9, true, false],
  ["Thanh Liễu", 530000, 5, true, false], ["Mix Nhiệt Đới", 820000, 6, true, true],
  ["Lily Trắng", 740000, 8, true, false], ["Bó Hoa Ẩn Mẫu", 610000, 5, false, false],
] as const;

const orderPlans: { status: OrderStatus; path: OrderStatus[]; customer: number; product: number; quantity: number }[] = [
  { status: "PENDING", path: ["PENDING"], customer: 0, product: 2, quantity: 1 },
  { status: "PROCESSING", path: ["PENDING", "PROCESSING"], customer: 1, product: 3, quantity: 1 },
  { status: "SHIPPING", path: ["PENDING", "PROCESSING", "SHIPPING"], customer: 2, product: 4, quantity: 1 },
  { status: "COMPLETED", path: ["PENDING", "PROCESSING", "SHIPPING", "COMPLETED"], customer: 3, product: 5, quantity: 2 },
  { status: "CANCELLED", path: ["PENDING", "CANCELLED"], customer: 4, product: 6, quantity: 1 },
  { status: "DELIVERY_FAILED", path: ["PENDING", "PROCESSING", "SHIPPING", "DELIVERY_FAILED"], customer: 0, product: 7, quantity: 1 },
  { status: "CLOSED_FAILED", path: ["PENDING", "PROCESSING", "SHIPPING", "DELIVERY_FAILED", "CLOSED_FAILED"], customer: 1, product: 8, quantity: 1 },
  { status: "PENDING", path: ["PENDING"], customer: 2, product: 9, quantity: 1 },
  { status: "PROCESSING", path: ["PENDING", "PROCESSING"], customer: 3, product: 10, quantity: 1 },
  { status: "SHIPPING", path: ["PENDING", "PROCESSING", "SHIPPING"], customer: 4, product: 11, quantity: 1 },
];

function imageKey(index: number) { return `00000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}.webp`; }
function demoEmail(index: number) { return `khach${String(index + 1).padStart(2, "0")}@demo.nh.test`; }

async function ensureDemoImages(imageDirectory: string) {
  await mkdir(imageDirectory, { recursive: true });
  const source = fileURLToPath(new URL("./assets/demo-flowers.png", import.meta.url));
  const metadata = await sharp(source).metadata();
  if (!metadata.width || !metadata.height) throw new Error("Không đọc được ảnh mẫu hoa trong bộ seed.");
  const width = Math.floor(metadata.width / 2);
  const height = Math.floor(metadata.height / 2);
  for (let index = 0; index < products.length; index += 1) {
    const left = index % 2 === 0 ? 0 : metadata.width - width;
    const top = index % 4 < 2 ? 0 : metadata.height - height;
    await sharp(source).extract({ left, top, width, height }).resize(900, 900, { fit: "cover" }).webp({ quality: 82 }).toFile(join(imageDirectory, imageKey(index)));
  }
}

async function findOrCreateCustomer(db: PrismaClient, index: number, passwordHash: string) {
  const email = demoEmail(index);
  return db.user.upsert({
    where: { email },
    create: { fullName: `Khách Demo ${index + 1}`, email, phone: `090000000${index + 1}`, passwordHash, role: "CUSTOMER" },
    update: {},
  });
}

/** Seeds a fresh development database and safely repairs interrupted seed steps. */
export async function seedDemo(db: PrismaClient, imageDirectory = process.env.PRODUCT_IMAGE_DIR || "/app/images") {
  await ensureDemoImages(imageDirectory);
  await seedShippingZones(db);
  const admin = await bootstrapAdminFromEnvironment(db);
  const passwordHash = await argon2.hash(customerPassword, { type: argon2.argon2id });
  const customers = await Promise.all(Array.from({ length: 5 }, (_, index) => findOrCreateCustomer(db, index, passwordHash)));
  const zone = await db.shippingZone.findUniqueOrThrow({ where: { code: "LC" } });
  const savedCategories = [];
  for (const name of categories) {
    let category = await db.category.findFirst({ where: { name: `${prefix}${name}` } });
    if (!category) category = await db.category.create({ data: { name: `${prefix}${name}` } });
    savedCategories.push(category);
  }
  const savedProducts = [];
  for (let index = 0; index < products.length; index += 1) {
    const [name, price, stock, isVisible, isFeatured] = products[index];
    let product = await db.product.findFirst({ where: { name: `${prefix}${name}` } });
    if (!product) product = await db.product.create({ data: {
      categoryId: savedCategories[index % savedCategories.length]!.id,
      name: `${prefix}${name}`,
      description: `${name}, bó hoa được Nhà Hoa tuyển chọn và gói tỉ mỉ.`,
      imageKey: imageKey(index), price, stock, isVisible, isFeatured,
    } });
    savedProducts.push(product);
  }

  const baseDate = new Date();
  baseDate.setUTCHours(0, 0, 0, 0);
  for (let index = 0; index < orderPlans.length; index += 1) {
    const plan = orderPlans[index]!;
    const idempotencyKey = `nh-demo-${String(index + 1).padStart(2, "0")}`;
    const existing = await db.order.findUnique({ where: { userId_idempotencyKey: { userId: customers[plan.customer]!.id, idempotencyKey } } });
    if (existing) continue;
    const customer = customers[plan.customer]!;
    const product = savedProducts[plan.product]!;
    const restoresStock = plan.status === "CANCELLED" || plan.status === "CLOSED_FAILED";
    const subtotal = product.price * plan.quantity;
    const requestHash = createHash("sha256").update(`${idempotencyKey}:${product.id}:${plan.quantity}`).digest("hex");
    const deliveryDate = new Date(baseDate);
    deliveryDate.setUTCDate(deliveryDate.getUTCDate() + 2 + index);
    await db.$transaction(async (tx) => {
      const updated = await tx.product.updateMany({ where: { id: product.id, stock: { gte: plan.quantity } }, data: { stock: { decrement: plan.quantity }, version: { increment: 1 } } });
      if (updated.count !== 1) throw new Error(`Không đủ tồn kho cho mẫu demo ${product.name}.`);
      const historyStart = Date.now() - plan.path.length * 1000;
      const history: Prisma.OrderStatusHistoryCreateWithoutOrderInput[] = plan.path.map((status, historyIndex) => ({
        createdAt: new Date(historyStart + historyIndex * 1000),
        actor: { connect: { id: status === "PENDING" ? customer.id : admin.id } },
        fromStatus: historyIndex === 0 ? null : plan.path[historyIndex - 1]!,
        toStatus: status,
        ...(status === "CANCELLED" ? { reason: "Khách thay đổi kế hoạch.", restocked: true } : {}),
        ...(status === "DELIVERY_FAILED" ? { reason: "Chưa liên lạc được người nhận.", restocked: false } : {}),
        ...(status === "CLOSED_FAILED" ? { reason: "Khách chưa thể nhận hoa.", restocked: true } : {}),
      }));
      const orderData: Prisma.OrderCreateInput = {
        user: { connect: { id: customer.id } }, zone: { connect: { id: zone.id } }, zoneCode: zone.code,
        buyerName: customer.fullName, buyerPhone: customer.phone!, recipientName: `Người nhận ${index + 1}`,
        recipientPhone: `09100000${String(index + 1).padStart(2, "0")}`, address: `Số ${index + 1}, Đường Hoa, Quận Trung Tâm`,
        deliveryDate, cardMessage: "Chúc bạn một ngày thật đẹp!", paymentMethod: "COD",
        subtotal, shippingFee: zone.fee, total: subtotal + zone.fee, status: plan.status,
        paidAt: plan.status === "COMPLETED" ? new Date() : null,
        idempotencyKey, requestHash,
        items: { create: { productId: product.id, productCode: `SP${String(product.id).padStart(6, "0")}`, productName: product.name, unitPrice: product.price, quantity: plan.quantity, lineTotal: subtotal } },
        history: { create: history },
      };
      await tx.order.create({ data: orderData });
      if (restoresStock) await tx.product.update({ where: { id: product.id }, data: { stock: { increment: plan.quantity }, version: { increment: 1 } } });
    });
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const db = new PrismaClient();
  try {
    await seedDemo(db);
    console.log("Đã tạo bộ dữ liệu demo: 1 admin, 5 khách, 5 danh mục, 20 mẫu và 10 đơn.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Không thể tạo dữ liệu demo.");
    process.exitCode = 1;
  } finally {
    await db.$disconnect();
  }
}
