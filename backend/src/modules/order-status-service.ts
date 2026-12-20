import type { OrderStatus, PrismaClient } from "@prisma/client";

const allowedTransitions: Partial<Record<OrderStatus, readonly OrderStatus[]>> = {
  PENDING: ["PROCESSING", "CANCELLED"],
  PROCESSING: ["SHIPPING", "CANCELLED"],
  SHIPPING: ["COMPLETED", "DELIVERY_FAILED"],
  DELIVERY_FAILED: ["SHIPPING", "CLOSED_FAILED"],
};

export type TransitionOrderStatusInput = {
  orderId: number;
  actorId: number;
  expectedStatus: OrderStatus;
  status: OrderStatus;
  userId?: number;
  reason?: string;
  internalNote?: string;
  paidConfirmed?: boolean;
  restock?: boolean;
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
  if (input.status === "COMPLETED" && input.paidConfirmed !== true) {
    return { ok: false, kind: "INVALID_TRANSITION" };
  }
  if (input.status === "DELIVERY_FAILED" && !input.reason?.trim()) {
    return { ok: false, kind: "INVALID_TRANSITION" };
  }
  if (input.status === "CLOSED_FAILED" && (!input.reason?.trim() || input.restock === undefined)) {
    return { ok: false, kind: "INVALID_TRANSITION" };
  }

  return db.$transaction(async (tx) => {
    if (input.expectedStatus === "DELIVERY_FAILED" && input.status === "SHIPPING") {
      const retryCount = await tx.orderStatusHistory.count({
        where: { orderId: input.orderId, fromStatus: "DELIVERY_FAILED", toStatus: "SHIPPING" },
      });
      if (retryCount >= 2) {
        return { ok: false, kind: "INVALID_TRANSITION" };
      }
    }

    const updated = await tx.order.updateMany({
      where: { id: input.orderId, status: input.expectedStatus, ...(input.userId ? { userId: input.userId } : {}) },
      data: { status: input.status, ...(input.status === "COMPLETED" ? { paidAt: new Date() } : {}) },
    });
    if (updated.count !== 1) {
      const order = input.userId
        ? await tx.order.findFirst({ where: { id: input.orderId, userId: input.userId }, select: { id: true } })
        : await tx.order.findUnique({ where: { id: input.orderId }, select: { id: true } });
      return { ok: false, kind: order ? "STALE_ORDER" : "NOT_FOUND" };
    }

    if (input.status === "CANCELLED" || (input.status === "CLOSED_FAILED" && input.restock === true)) {
      const items = await tx.orderItem.findMany({ where: { orderId: input.orderId }, select: { productId: true, quantity: true } });
      for (const item of items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: item.quantity }, version: { increment: 1 } },
        });
      }
    }

    await tx.orderStatusHistory.create({
      data: {
        orderId: input.orderId,
        actorId: input.actorId,
        fromStatus: input.expectedStatus,
        toStatus: input.status,
        reason: input.reason || null,
        internalNote: input.internalNote || null,
        restocked: input.status === "CANCELLED" ? true : input.status === "CLOSED_FAILED" ? input.restock : null,
      },
    });
    return { ok: true };
  });
}
