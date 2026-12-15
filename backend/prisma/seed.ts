import { PrismaClient } from "@prisma/client";
import { seedShippingZones } from "../src/shipping.js";

const db = new PrismaClient();
try {
  await seedShippingZones(db);
} finally {
  await db.$disconnect();
}
