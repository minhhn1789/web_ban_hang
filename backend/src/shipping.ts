import type { Prisma } from "@prisma/client";

const defaultZones = [
  { code: "FL" },
  { code: "LC" },
  { code: "TL" },
];

export async function seedShippingZones(db: Pick<Prisma.TransactionClient, "shippingZone">) {
  await db.shippingZone.createMany({
    data: defaultZones,
    skipDuplicates: true,
  });
}
