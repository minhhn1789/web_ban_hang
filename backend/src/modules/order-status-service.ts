import type { OrderStatus, PrismaClient } from "@prisma/client";

const allowedTransitions: Partial<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING: ["PROCESSING"],
  PROCESSING: ["SHIPPING"],
};

export type TransitionOrderStatusInput = {
  orderId: number;
  actorId: number;
  expectedStatus: OrderStatus;
  status: OrderStatus;
  internalNote?: string;
};

export type TransitionOrderStatusResult =
  | { ok: true }
  | { ok: false; kind: "NOT_FOUND" | "INVALID_TRANSITION" | "STALE_ORDER" };

export async function transitionOrderStatus(
  db: PrismaClient,
  input: TransitionOrderStatusInput,
): Promise<TransitionOrderStatusResult> {
  if (!allowedTransitions[input.expectedStatus]?.includes(input.status)) {
    return { ok: false, kind: "INVALID_TRANSITION" };
  }

  return db.$transaction(async (tx) => {
    const updated = await tx.order.updateMany({
      where: { id: input.orderId, status: input.expectedStatus },
      data: { status: input.status },
    });
    if (updated.count !== 1) {
      const order = await tx.order.findUnique({ where: { id: input.orderId }, select: { id: true } });
      return { ok: false, kind: order ? "STALE_ORDER" : "NOT_FOUND" };
    }

    await tx.orderStatusHistory.create({
      data: {
        orderId: input.orderId,
        actorId: input.actorId,
        fromStatus: input.expectedStatus,
        toStatus: input.status,
        internalNote: input.internalNote || null,
      },
    });
    return { ok: true };
  });
}
