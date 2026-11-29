import type { Prisma } from "@prisma/client";
import { DomainError } from "../errors/domain-error.js";

/**
 * The only module that writes lifecycle columns on orders (AGENTS rule 4).
 * Each function runs inside the caller's transaction and expects the order
 * row to be locked (SELECT ... FOR UPDATE) so concurrent writers serialise.
 * The database trigger independently refuses any transition not in the
 * allowed table and any change to a set-once timestamp.
 */

export interface ManualPaymentConfirmation {
  method: "BANK_TRANSFER" | "RAAST" | "MOBILE_WALLET" | "CASH";
  reference: string;
  confirmedBy: string;
}

/**
 * PENDING_PAYMENT to PAID. Sets payment_verified_at from the database clock
 * and bumps order_version. A gateway payment passes no confirmation; a manual
 * one records method, reference and the confirming user together.
 */
export async function markPaid(
  transaction: Prisma.TransactionClient,
  orderId: string,
  confirmation?: ManualPaymentConfirmation
): Promise<void> {
  const changed = confirmation
    ? await transaction.$executeRaw`
        UPDATE orders
           SET lifecycle_status = 'PAID',
               order_version = order_version + 1,
               payment_verified_at = now(),
               payment_method = ${confirmation.method},
               payment_reference = ${confirmation.reference},
               payment_confirmed_by = ${confirmation.confirmedBy}::uuid
         WHERE id = ${orderId}::uuid AND lifecycle_status = 'PENDING_PAYMENT'`
    : await transaction.$executeRaw`
        UPDATE orders
           SET lifecycle_status = 'PAID',
               order_version = order_version + 1,
               payment_verified_at = now()
         WHERE id = ${orderId}::uuid AND lifecycle_status = 'PENDING_PAYMENT'`;
  if (changed !== 1) {
    throw new DomainError(
      "ORDER_NOT_PAYABLE",
      "This order is not awaiting payment.",
      409
    );
  }
}

async function transition(
  transaction: Prisma.TransactionClient,
  orderId: string,
  from: "PAID" | "PREPARING",
  to: "PAID" | "PREPARING"
): Promise<void> {
  const changed = await transaction.$executeRaw`
    UPDATE orders
       SET lifecycle_status = ${to}, order_version = order_version + 1
     WHERE id = ${orderId}::uuid AND lifecycle_status = ${from}`;
  if (changed !== 1) {
    throw new DomainError(
      "INVALID_LIFECYCLE",
      "The order is not in a state that allows this.",
      409
    );
  }
}

/** Completing checklist step 1: PAID to PREPARING. */
export function startPreparing(
  transaction: Prisma.TransactionClient,
  orderId: string
): Promise<void> {
  return transition(transaction, orderId, "PAID", "PREPARING");
}

/** Undoing checklist step 1: PREPARING back to PAID. */
export function revertToPaid(
  transaction: Prisma.TransactionClient,
  orderId: string
): Promise<void> {
  return transition(transaction, orderId, "PREPARING", "PAID");
}

/**
 * Applying an address change request bumps the version even when the status
 * stays put (PRD section 8.4). A PREPARING order goes back to PAID through
 * `revertToPaid`, which bumps the version itself.
 */
export async function bumpOrderVersion(
  transaction: Prisma.TransactionClient,
  orderId: string
): Promise<void> {
  const changed = await transaction.$executeRaw`
    UPDATE orders SET order_version = order_version + 1
     WHERE id = ${orderId}::uuid
       AND lifecycle_status IN ('PENDING_PAYMENT', 'PAID')`;
  if (changed !== 1) {
    throw new DomainError(
      "INVALID_LIFECYCLE",
      "The order is not in a state that allows this.",
      409
    );
  }
}

/** Dispatch: PREPARING to DISPATCHED. The server clock sets `dispatched_at`, once. */
export async function markDispatched(
  transaction: Prisma.TransactionClient,
  orderId: string,
  trackingNumber: string
): Promise<void> {
  const changed = await transaction.$executeRaw`
    UPDATE orders
       SET lifecycle_status = 'DISPATCHED',
           order_version = order_version + 1,
           dispatched_at = now(),
           tracking_number = ${trackingNumber}
     WHERE id = ${orderId}::uuid AND lifecycle_status = 'PREPARING'`;
  if (changed !== 1) {
    throw new DomainError(
      "INVALID_LIFECYCLE",
      "The order is not in a state that allows this.",
      409
    );
  }
}

/** Delivery: DISPATCHED to DELIVERED. Permanent; `delivered_at` and `delivered_by` are set once. */
export async function markDelivered(
  transaction: Prisma.TransactionClient,
  orderId: string,
  deliveredBy: string
): Promise<void> {
  const changed = await transaction.$executeRaw`
    UPDATE orders
       SET lifecycle_status = 'DELIVERED',
           order_version = order_version + 1,
           delivered_at = now(),
           delivered_by = ${deliveredBy}::uuid
     WHERE id = ${orderId}::uuid AND lifecycle_status = 'DISPATCHED'`;
  if (changed !== 1) {
    throw new DomainError(
      "INVALID_LIFECYCLE",
      "The order is not in a state that allows this.",
      409
    );
  }
}

/**
 * Cancellation (PRD FR-09): PENDING_PAYMENT, PAID or PREPARING to CANCELLED.
 * The reason and the server clock time are written together with the status;
 * the database CHECK ties the three, and the guard keeps the two new columns
 * set-once. CANCELLED is terminal.
 */
export async function markCancelled(
  transaction: Prisma.TransactionClient,
  orderId: string,
  reason: string
): Promise<void> {
  const changed = await transaction.$executeRaw`
    UPDATE orders
       SET lifecycle_status = 'CANCELLED',
           order_version = order_version + 1,
           cancelled_at = now(),
           cancellation_reason = ${reason}
     WHERE id = ${orderId}::uuid
       AND lifecycle_status IN ('PENDING_PAYMENT', 'PAID', 'PREPARING')`;
  if (changed !== 1) {
    throw new DomainError(
      "INVALID_LIFECYCLE",
      "The order is not in a state that allows this.",
      409
    );
  }
}
