import { Prisma } from "@prisma/client";
import { getStaffOrder, type StaffActor } from "../orders/index.js";
import type { ConfirmPaymentBody } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import type { PaymentEvent } from "../../integrations/payment/index.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { markPaid } from "../lifecycle/index.js";

type Reason =
  | "AMOUNT_MISMATCH"
  | "CURRENCY_MISMATCH"
  | "ORDER_NOT_PAYABLE"
  | "UNKNOWN_ORDER";

export interface PaymentOutcome {
  status: "APPLIED" | "REJECTED";
  reason: Reason | null;
}

interface OrderLock {
  id: string;
  order_number: string;
  lifecycle_status: string;
  order_version: number;
  total_pkr: Prisma.Decimal;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Applies one verified provider event (FR-02). The caller has already checked
 * the signature. Idempotent per (provider, event id): a repeat returns the
 * stored result and changes nothing. Every outcome except a bad signature or
 * a malformed body is stored, so a mismatch is visible to the Owner.
 */
export async function handlePaymentWebhook(
  provider: string,
  event: PaymentEvent,
  correlationId: string
): Promise<PaymentOutcome> {
  return prisma.$transaction(async (transaction) => {
    // Serialise deliveries of the same event, then lock the order row.
    await transaction.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`payment:${provider}:${event.providerEventId}`}, 0))`;
    const existing = await transaction.paymentEvent.findUnique({
      where: {
        provider_providerEventId: {
          provider,
          providerEventId: event.providerEventId
        }
      },
      select: { status: true, reason: true }
    });
    if (existing) {
      return {
        status: existing.status as PaymentOutcome["status"],
        reason: existing.reason as Reason | null
      };
    }

    const locked = await transaction.$queryRaw<OrderLock[]>`
      SELECT id, order_number, lifecycle_status, order_version, total_pkr
        FROM orders WHERE order_number = ${event.orderNumber} FOR UPDATE`;
    const order = locked[0];

    let reason: Reason | null = null;
    if (!order) reason = "UNKNOWN_ORDER";
    else if (order.lifecycle_status !== "PENDING_PAYMENT")
      reason = "ORDER_NOT_PAYABLE";
    else if (event.currency !== "PKR") reason = "CURRENCY_MISMATCH";
    else if (!new Prisma.Decimal(event.amount).equals(order.total_pkr))
      reason = "AMOUNT_MISMATCH";

    const stored = await transaction.paymentEvent.create({
      data: {
        provider,
        providerEventId: event.providerEventId,
        orderId: order?.id ?? null,
        amount: new Prisma.Decimal(event.amount),
        currency: event.currency,
        status: reason ? "REJECTED" : "APPLIED",
        reason
      },
      select: { id: true }
    });

    if (reason || !order) {
      await createAuditEvent(transaction, {
        eventType: "PAYMENT_REJECTED",
        actorType: "SYSTEM",
        details: {
          payment_event_id: stored.id,
          ...(order ? { order_id: order.id } : {}),
          reason: reason ?? "UNKNOWN_ORDER"
        },
        correlationId
      });
      return { status: "REJECTED", reason };
    }

    await markPaid(transaction, order.id);
    await createAuditEvent(transaction, {
      eventType: "PAYMENT_VERIFIED",
      actorType: "SYSTEM",
      details: {
        order_id: order.id,
        order_number: order.order_number,
        payment_event_id: stored.id
      },
      correlationId
    });
    return { status: "APPLIED", reason: null };
  });
}

/**
 * Owner or Admin confirms a payment received outside the gateway (bank
 * transfer, Raast, wallet, cash). The caller holds `payment.confirm`.
 */
export async function confirmPaymentManually(
  actor: StaffActor,
  orderId: string,
  body: ConfirmPaymentBody,
  correlationId: string
) {
  if (!UUID_PATTERN.test(orderId)) {
    throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  }
  const payloadHash = hashPayload({
    order_id: orderId,
    expected_version: body.expected_version,
    payment_method: body.payment_method,
    payment_reference: body.payment_reference
  });
  await prisma.$transaction(async (transaction) => {
    await lockKey(transaction, actor.id, body.request_id);
    const stored = await findStoredResult(
      transaction,
      actor.id,
      body.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) {
        throw new DomainError(
          "IDEMPOTENCY_CONFLICT",
          "This request id was already used with different details.",
          409
        );
      }
      return;
    }
    // A write guard, not a staff read: payment.confirm holders see every order.
    const locked = await transaction.$queryRaw<OrderLock[]>`
      SELECT id, order_number, lifecycle_status, order_version, total_pkr
        FROM orders WHERE id = ${orderId}::uuid FOR UPDATE`;
    const order = locked[0];
    if (!order) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
    if (order.lifecycle_status !== "PENDING_PAYMENT") {
      throw new DomainError(
        "ORDER_NOT_PAYABLE",
        "This order is not awaiting payment.",
        409
      );
    }
    if (order.order_version !== body.expected_version) {
      throw new DomainError(
        "ORDER_VERSION_CONFLICT",
        "The order changed. Reload it and try again.",
        409,
        { current_version: order.order_version }
      );
    }
    await markPaid(transaction, order.id, {
      method: body.payment_method,
      reference: body.payment_reference,
      confirmedBy: actor.id
    });
    await createAuditEvent(transaction, {
      eventType: "PAYMENT_VERIFIED_MANUAL",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: order.id,
        order_number: order.order_number,
        payment_method: body.payment_method
      },
      correlationId
    });
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 200,
      responseBody: { order_id: order.id }
    });
  });
  const detail = await getStaffOrder(actor, orderId);
  if (!detail) throw new DomainError("NOT_FOUND", "Order was not found.", 404);
  return detail;
}

/** Marks a rejected payment event as reviewed, once. Caller holds `system.manage`. */
export async function reviewPaymentEvent(
  actor: StaffActor,
  eventId: string,
  correlationId: string
): Promise<{ id: string; reviewed_at: string }> {
  if (!UUID_PATTERN.test(eventId)) {
    throw new DomainError("NOT_FOUND", "Payment event was not found.", 404);
  }
  return prisma.$transaction(async (transaction) => {
    const rows = await transaction.$queryRaw<
      Array<{
        id: string;
        order_id: string | null;
        status: string;
        reviewed_at: Date | null;
      }>
    >`SELECT id, order_id, status, reviewed_at FROM payment_events
       WHERE id = ${eventId}::uuid FOR UPDATE`;
    const row = rows[0];
    if (!row) {
      throw new DomainError("NOT_FOUND", "Payment event was not found.", 404);
    }
    if (row.status !== "REJECTED") {
      throw new DomainError(
        "EVENT_NOT_REVIEWABLE",
        "Only a rejected payment event can be reviewed.",
        409
      );
    }
    if (row.reviewed_at) {
      throw new DomainError(
        "EVENT_ALREADY_REVIEWED",
        "This payment event was already reviewed.",
        409
      );
    }
    const updated = await transaction.$queryRaw<Array<{ reviewed_at: Date }>>`
      UPDATE payment_events SET reviewed_by = ${actor.id}::uuid, reviewed_at = now()
       WHERE id = ${eventId}::uuid RETURNING reviewed_at`;
    await createAuditEvent(transaction, {
      eventType: "PAYMENT_EVENT_REVIEWED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        payment_event_id: row.id,
        ...(row.order_id ? { order_id: row.order_id } : {})
      },
      correlationId
    });
    const reviewedAt = updated[0]?.reviewed_at ?? new Date();
    return { id: row.id, reviewed_at: reviewedAt.toISOString() };
  });
}

/** Health counters (FR-14): the newest payment event and rejections in 24 hours. */
export async function paymentActivity(): Promise<{
  last_event_at: Date | null;
  rejected_24h: number;
}> {
  const rows = await prisma.$queryRaw<
    Array<{ last_event_at: Date | null; rejected_24h: number }>
  >`
    SELECT max(received_at) AS last_event_at,
           count(*) FILTER (
             WHERE status = 'REJECTED' AND received_at >= now() - interval '24 hours'
           )::int AS rejected_24h
      FROM payment_events`;
  return {
    last_event_at: rows[0]?.last_event_at ?? null,
    rejected_24h: rows[0]?.rejected_24h ?? 0
  };
}
