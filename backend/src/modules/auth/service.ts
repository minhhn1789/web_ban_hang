import { Prisma, type PrismaClient } from "@prisma/client";
import argon2 from "argon2";

export class EmailAlreadyExists extends Error {}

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
