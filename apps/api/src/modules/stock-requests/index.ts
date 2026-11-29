import { Prisma } from "@prisma/client";
import type {
  DeclineStockRequestBody,
  ReportOutOfStockBody,
  StockRequest
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";
import { staffOrderScope, type StaffActor } from "../orders/index.js";
import {
  lockProductForUpdate,
  markProductOutOfStock
} from "../products/index.js";
import { getStockHoldHours } from "../settings/index.js";

/**
 * The report and review workflow for staff out-of-stock requests (PRD FR-15).
 * Whether a product is held is decided by the `stock` module.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface RequestRow {
  id: string;
  product_id: string;
  sku: string;
  title: string;
  order_number: string | null;
  reason: string | null;
  status: StockRequest["status"];
  hold_active: boolean;
  lapsed: boolean;
  expires_at: Date;
  created_at: Date;
  requested_by_name: string;
  reviewed_by_name: string | null;
  reviewed_at: Date | null;
  decision_note: string | null;
}

const SELECT_REQUESTS = Prisma.sql`
  SELECT r.id, r.product_id, p.sku, p.title, o.order_number, r.reason, r.status,
         (r.status = 'PENDING' AND r.expires_at > now()) AS hold_active,
         (r.status = 'PENDING' AND r.expires_at <= now()) AS lapsed,
         r.expires_at, r.created_at, ru.name AS requested_by_name,
         vu.name AS reviewed_by_name, r.reviewed_at, r.decision_note
    FROM product_stock_requests r
    JOIN products p ON p.id = r.product_id
    JOIN users ru ON ru.id = r.requested_by
    LEFT JOIN users vu ON vu.id = r.reviewed_by
    LEFT JOIN orders o ON o.id = r.order_id`;

function toView(row: RequestRow): StockRequest {
  return {
    id: row.id,
    product: { id: row.product_id, sku: row.sku, title: row.title },
    order_number: row.order_number,
    reason: row.reason,
    status: row.status,
    hold_active: row.hold_active,
    lapsed: row.lapsed,
    expires_at: row.expires_at.toISOString(),
    requested_by_name: row.requested_by_name,
    created_at: row.created_at.toISOString(),
    reviewed_by_name: row.reviewed_by_name,
    reviewed_at: row.reviewed_at?.toISOString() ?? null,
    decision_note: row.decision_note
  };
}

async function readView(
  transaction: Prisma.TransactionClient,
  id: string
): Promise<StockRequest> {
  const rows = await transaction.$queryRaw<RequestRow[]>(
    Prisma.sql`${SELECT_REQUESTS} WHERE r.id = ${id}::uuid`
  );
  const row = rows[0];
  if (!row) throw new DomainError("NOT_FOUND", "Request was not found.", 404);
  return toView(row);
}

/**
 * Report a product as out of stock. Locks the product row `FOR UPDATE`, which
 * serializes this with order creation (`FOR SHARE`): an order that commits
 * first is kept, and once this commits no new order can include the product.
 */
export async function reportOutOfStock(
  actor: StaffActor,
  productId: string,
  body: ReportOutOfStockBody,
  correlationId: string
): Promise<StockRequest> {
  if (!UUID_PATTERN.test(productId)) {
    throw new DomainError("NOT_FOUND", "Product was not found.", 404);
  }
  const payloadHash = hashPayload({
    product_id: productId,
    order_id: body.order_id ?? null,
    reason: body.reason ?? null
  });
  return prisma.$transaction(async (transaction) => {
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
      return stored.responseBody as unknown as StockRequest;
    }
    const product = await lockProductForUpdate(transaction, productId);
    if (!product) {
      throw new DomainError("NOT_FOUND", "Product was not found.", 404);
    }
    if (product.availability === "OUT_OF_STOCK") {
      throw new DomainError(
        "ALREADY_OUT_OF_STOCK",
        "This product is already marked out of stock.",
        409
      );
    }
    if (body.order_id) {
      const visible = await transaction.$queryRaw<
        Array<{ id: string }>
      >(Prisma.sql`
        SELECT o.id FROM orders o
         WHERE o.id = ${body.order_id}::uuid AND ${staffOrderScope(actor)}`);
      if (!visible[0]) {
        throw new DomainError("NOT_FOUND", "Order was not found.", 404);
      }
      const line = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM order_items
         WHERE order_id = ${body.order_id}::uuid AND product_id = ${productId}::uuid`;
      if (!line[0]) {
        throw new DomainError(
          "ORDER_PRODUCT_MISMATCH",
          "That order does not contain this product.",
          422
        );
      }
    }
    const open = await transaction.$queryRaw<
      Array<{ id: string; active: boolean }>
    >`SELECT id, expires_at > now() AS active FROM product_stock_requests
       WHERE product_id = ${productId}::uuid AND status = 'PENDING'
         FOR UPDATE`;
    const current = open[0];
    if (current?.active) {
      throw new DomainError(
        "STOCK_REQUEST_EXISTS",
        "A report for this product is already waiting for review.",
        409
      );
    }
    if (current) {
      await transaction.$executeRaw`
        UPDATE product_stock_requests SET status = 'EXPIRED'
         WHERE id = ${current.id}::uuid`;
      await createAuditEvent(transaction, {
        eventType: "STOCK_REQUEST_EXPIRED",
        actorType: "USER",
        actorId: actor.id,
        details: { product_id: productId, request_id: current.id },
        correlationId
      });
    }
    const hours = await getStockHoldHours(transaction);
    const created = await transaction.$queryRaw<Array<{ id: string }>>`
      INSERT INTO product_stock_requests
        (product_id, order_id, requested_by, reason, expires_at)
      VALUES (${productId}::uuid, ${body.order_id ?? null}::uuid, ${actor.id}::uuid,
              ${body.reason ?? null}, now() + make_interval(hours => ${hours}::int))
      RETURNING id`;
    const id = created[0]?.id;
    if (!id) throw new Error("Stock request was not created.");
    await createAuditEvent(transaction, {
      eventType: "STOCK_REPORTED",
      actorType: "USER",
      actorId: actor.id,
      details: {
        product_id: productId,
        request_id: id,
        ...(body.order_id ? { order_id: body.order_id } : {})
      },
      correlationId
    });
    const view = await readView(transaction, id);
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 201,
      responseBody: view as unknown as Prisma.InputJsonValue
    });
    return view;
  });
}

/** Pending requests (lapsed ones included) oldest first, or the reviewed rest, newest first. */
export async function listStockRequests(
  view: "pending" | "reviewed",
  page: number,
  pageSize: number
): Promise<{ items: StockRequest[]; total: number }> {
  const where =
    view === "pending"
      ? Prisma.sql`r.status = 'PENDING'`
      : Prisma.sql`r.status <> 'PENDING'`;
  const order =
    view === "pending"
      ? Prisma.sql`r.created_at ASC, r.id ASC`
      : Prisma.sql`COALESCE(r.reviewed_at, r.created_at) DESC, r.id DESC`;
  const [rows, counted] = await Promise.all([
    prisma.$queryRaw<RequestRow[]>(Prisma.sql`
      ${SELECT_REQUESTS} WHERE ${where} ORDER BY ${order}
       LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`),
    prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      SELECT count(*)::int AS total FROM product_stock_requests r WHERE ${where}`)
  ]);
  return { items: rows.map(toView), total: counted[0]?.total ?? 0 };
}

type Decision = { kind: "APPROVED" } | { kind: "DECLINED"; note: string };

async function decide(
  actor: { id: string },
  requestId: string,
  decision: Decision,
  correlationId: string
): Promise<StockRequest> {
  if (!UUID_PATTERN.test(requestId)) {
    throw new DomainError("NOT_FOUND", "Request was not found.", 404);
  }
  return prisma.$transaction(async (transaction) => {
    const found = await transaction.$queryRaw<Array<{ product_id: string }>>`
      SELECT product_id FROM product_stock_requests WHERE id = ${requestId}::uuid`;
    const productId = found[0]?.product_id;
    if (!productId) {
      throw new DomainError("NOT_FOUND", "Request was not found.", 404);
    }
    // Product first, then the request, the same order the report takes.
    await lockProductForUpdate(transaction, productId);
    const rows = await transaction.$queryRaw<Array<{ status: string }>>`
      SELECT status FROM product_stock_requests
       WHERE id = ${requestId}::uuid FOR UPDATE`;
    if (rows[0]?.status !== "PENDING") {
      throw new DomainError(
        "REQUEST_NOT_PENDING",
        "This request has already been decided or has expired.",
        409
      );
    }
    await transaction.$executeRaw`
      UPDATE product_stock_requests
         SET status = ${decision.kind}, reviewed_by = ${actor.id}::uuid,
             reviewed_at = now(),
             decision_note = ${decision.kind === "DECLINED" ? decision.note : null}
       WHERE id = ${requestId}::uuid`;
    if (decision.kind === "APPROVED") {
      await markProductOutOfStock(transaction, productId);
    }
    await createAuditEvent(transaction, {
      eventType:
        decision.kind === "APPROVED"
          ? "STOCK_REQUEST_APPROVED"
          : "STOCK_REQUEST_DECLINED",
      actorType: "USER",
      actorId: actor.id,
      details: { product_id: productId, request_id: requestId },
      correlationId
    });
    return readView(transaction, requestId);
  });
}

export function approveStockRequest(
  actor: { id: string },
  requestId: string,
  correlationId: string
): Promise<StockRequest> {
  return decide(actor, requestId, { kind: "APPROVED" }, correlationId);
}

export function declineStockRequest(
  actor: { id: string },
  requestId: string,
  body: DeclineStockRequestBody,
  correlationId: string
): Promise<StockRequest> {
  return decide(
    actor,
    requestId,
    { kind: "DECLINED", note: body.note },
    correlationId
  );
}

/**
 * Health counters (FR-14). A hold is active while the request is pending and
 * has not lapsed; a pending request is any not yet decided, the same list the
 * Stock requests screen shows first.
 */
export async function stockRequestCounts(): Promise<{
  active_holds: number;
  pending_requests: number;
}> {
  const rows = await prisma.$queryRaw<
    Array<{ active_holds: number; pending_requests: number }>
  >`
    SELECT count(*) FILTER (WHERE status = 'PENDING' AND expires_at > now())::int AS active_holds,
           count(*) FILTER (WHERE status = 'PENDING')::int AS pending_requests
      FROM product_stock_requests`;
  return {
    active_holds: rows[0]?.active_holds ?? 0,
    pending_requests: rows[0]?.pending_requests ?? 0
  };
}
