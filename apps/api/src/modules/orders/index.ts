import { randomBytes } from "node:crypto";
import { Prisma } from "@prisma/client";
import type {
  CreateOrderBody,
  CustomerOrder,
  ManualOrderBody,
  ManualOrderCreated
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { getOwnOrderById } from "../customers/index.js";
import {
  deliverConfirmationEmail,
  storeConfirmationEmail,
  type StoredConfirmation
} from "../email/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { lockProductsForShare } from "../products/index.js";
import { getDeliveryCharge } from "../settings/index.js";
import { heldProductIds } from "../stock/index.js";

interface Actor {
  id: string;
}

const ORDER_CHECKLIST_STEPS = [1, 2, 3, 4, 5] as const;

type OrderSource = "STOREFRONT" | "MANUAL";

interface PlaceOrderInput<TResult> {
  actor: Actor;
  source: OrderSource;
  body: CreateOrderBody | ManualOrderBody;
  /** Required for storefront orders; optional for manual ones. */
  email: string | undefined;
  externalReference: string | undefined;
  correlationId: string;
  replay: (
    transaction: Prisma.TransactionClient,
    orderId: string
  ) => Promise<TResult | null>;
}

/**
 * The one order-creation path for both sources. The server prices everything;
 * the client's expected_total is only a consent check (AGENTS section 6).
 */
async function placeOrder<TResult>(
  input: PlaceOrderInput<TResult>
): Promise<TResult> {
  const { actor, source, body, correlationId } = input;
  const payloadHash = hashPayload(body);
  const pending: { confirmation: StoredConfirmation | null } = {
    confirmation: null
  };
  const order = await prisma.$transaction(async (transaction) => {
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
      const replay = await replayStored(
        transaction,
        stored.responseBody,
        input.replay
      );
      if (!replay) {
        // The key exists but its order cannot be read back for this user.
        throw new DomainError(
          "IDEMPOTENCY_CONFLICT",
          "This request id was already used and its result is unavailable.",
          409
        );
      }
      return replay;
    }

    const requestedIds = [
      ...new Set(body.items.map((item) => item.product_id))
    ].sort();
    const products = await lockProductsForShare(transaction, requestedIds);
    const held = await heldProductIds(transaction, requestedIds);
    const byId = new Map(products.map((product) => [product.id, product]));
    const unavailable = requestedIds.filter((id) => {
      const product = byId.get(id);
      return !product || product.availability !== "AVAILABLE" || held.has(id);
    });
    if (unavailable.length > 0) {
      throw new DomainError(
        "PRODUCT_UNAVAILABLE",
        "One or more products are no longer available.",
        422,
        { product_ids: unavailable }
      );
    }

    const lines = body.items.map((item) => {
      const product = byId.get(item.product_id);
      if (!product) throw new Error("Locked product disappeared.");
      return {
        product,
        quantity: item.quantity,
        lineTotal: product.pricePkr.mul(item.quantity)
      };
    });
    const subtotal = lines.reduce(
      (sum, line) => sum.add(line.lineTotal),
      new Prisma.Decimal(0)
    );
    const delivery = await getDeliveryCharge(transaction);
    const total = subtotal.add(delivery);
    if (!new Prisma.Decimal(body.expected_total).equals(total)) {
      throw new DomainError(
        "PRICE_CHANGED",
        "Prices have changed since you added these items.",
        409,
        { current_total: total.toFixed(2) }
      );
    }

    const created = await transaction.order.create({
      data: {
        publicToken: randomBytes(16).toString("hex"),
        source,
        // A manual order has no customer account (PRD FR-01).
        customerUserId: source === "STOREFRONT" ? actor.id : null,
        recipientName: body.recipient_name,
        recipientPhone: body.phone,
        recipientEmail: input.email ?? null,
        externalReference: input.externalReference ?? null,
        deliveryAddress: body.delivery_address,
        orderNote: body.note ?? null,
        subtotalPkr: subtotal,
        deliveryChargePkr: delivery,
        totalPkr: total,
        items: {
          create: lines.map((line) => ({
            productId: line.product.id,
            productTitle: line.product.title,
            productSku: line.product.sku,
            quantity: line.quantity,
            unitPricePkr: line.product.pricePkr,
            lineTotalPkr: line.lineTotal
          }))
        },
        checklistSteps: {
          create: ORDER_CHECKLIST_STEPS.map((stepNumber) => ({ stepNumber }))
        }
      },
      select: { id: true, orderNumber: true, publicToken: true }
    });
    // The one email_outbox insert, in the same transaction as the order. A
    // manual order only gets one when staff typed an email address.
    if (input.email) {
      pending.confirmation = await storeConfirmationEmail(transaction, {
        orderId: created.id,
        orderNumber: created.orderNumber,
        publicToken: created.publicToken,
        recipientName: body.recipient_name,
        recipientEmail: input.email
      });
    }
    await createAuditEvent(transaction, {
      eventType: "ORDER_CREATED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        order_id: created.id,
        order_number: created.orderNumber,
        source,
        line_count: lines.length
      },
      correlationId
    });
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 201,
      responseBody: { order_id: created.id, order_number: created.orderNumber }
    });
    const dto = await input.replay(transaction, created.id);
    if (!dto) throw new Error("Created order could not be read back.");
    return dto;
  });
  // After commit: best-effort delivery. It never fails or delays the order.
  if (pending.confirmation) {
    await deliverConfirmationEmail(pending.confirmation, correlationId);
  }
  return order;
}

/** Customer places a storefront order. */
export async function createStorefrontOrder(
  actor: Actor,
  body: CreateOrderBody,
  correlationId: string
): Promise<CustomerOrder> {
  return placeOrder<CustomerOrder>({
    actor,
    source: "STOREFRONT",
    body,
    email: body.email,
    externalReference: undefined,
    correlationId,
    replay: (transaction, orderId) =>
      getOwnOrderById(transaction, actor.id, orderId)
  });
}

/** Staff with `orders.create` enter a phone or WhatsApp order. */
export async function createManualOrder(
  actor: Actor,
  body: ManualOrderBody,
  correlationId: string
): Promise<ManualOrderCreated> {
  return placeOrder<ManualOrderCreated>({
    actor,
    source: "MANUAL",
    body,
    email: body.email,
    externalReference: body.external_reference,
    correlationId,
    replay: async (transaction, orderId) => {
      // Not a staff queue read: the creator confirms their own write, and the
      // idempotency key is per actor, so only the creator can replay it.
      const row = await transaction.order.findUnique({
        where: { id: orderId },
        select: {
          id: true,
          orderNumber: true,
          lifecycleStatus: true,
          totalPkr: true
        }
      });
      if (!row) return null;
      return {
        id: row.id,
        order_number: row.orderNumber,
        lifecycle_status:
          row.lifecycleStatus as ManualOrderCreated["lifecycle_status"],
        total_pkr: row.totalPkr.toFixed(2)
      };
    }
  });
}

async function replayStored<TResult>(
  transaction: Prisma.TransactionClient,
  responseBody: Prisma.JsonValue,
  read: (
    transaction: Prisma.TransactionClient,
    orderId: string
  ) => Promise<TResult | null>
): Promise<TResult | null> {
  if (
    responseBody === null ||
    typeof responseBody !== "object" ||
    Array.isArray(responseBody) ||
    typeof responseBody.order_id !== "string"
  ) {
    return null;
  }
  return read(transaction, responseBody.order_id);
}

export { staffOrderScope, type StaffActor } from "./scope.js";
export { getStageCounts } from "./stages.js";
export {
  getAttentionSummary,
  getOrderTimeline,
  getStaffOrder,
  listStaffOrders
} from "./staff.js";
