import { Prisma } from "@prisma/client";
import type { OperationsSettings } from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";

/**
 * System settings (PRD section 7). Each slice seeds its own keys in its own
 * migration and adds them to the schemas here when it needs them.
 */
const DELIVERY_CHARGE_KEY = "delivery_charge_pkr";
const SLA_KEY = "sla_unstarted_hours";
const ADMIN_STAFF_MODE_KEY = "admin_can_perform_staff_tasks";
const OFFLINE_OVERRIDE_KEY = "allow_offline_dispatch_override";
const STOCK_HOLD_KEY = "stock_hold_hours";
const ADDRESS_WINDOW_KEY = "address_change_window_hours";

interface Actor {
  id: string;
}

export interface OperationsChange {
  delivery_charge_pkr?: string | undefined;
  sla_unstarted_hours?: number | undefined;
  stock_hold_hours?: number | undefined;
  address_change_window_hours?: number | undefined;
  reason: string;
}

async function readValue(
  transaction: Prisma.TransactionClient,
  key: string
): Promise<Prisma.JsonValue> {
  const row = await transaction.systemSetting.findUnique({
    where: { key },
    select: { value: true }
  });
  if (!row) {
    throw new DomainError(
      "SETTING_MISSING",
      "A required setting is missing. Run the database migrations.",
      500
    );
  }
  return row.value;
}

/** The flat delivery charge added to every order total. */
export async function getDeliveryCharge(
  transaction: Prisma.TransactionClient
): Promise<Prisma.Decimal> {
  const value = await readValue(transaction, DELIVERY_CHARGE_KEY);
  if (typeof value !== "string") {
    throw new DomainError(
      "SETTING_INVALID",
      "The delivery charge is invalid.",
      500
    );
  }
  return new Prisma.Decimal(value);
}

export async function getOperationsSettings(
  transaction: Prisma.TransactionClient = prisma
): Promise<OperationsSettings> {
  const charge = await getDeliveryCharge(transaction);
  const sla = await readValue(transaction, SLA_KEY);
  if (typeof sla !== "number") {
    throw new DomainError(
      "SETTING_INVALID",
      "The SLA setting is invalid.",
      500
    );
  }
  return {
    delivery_charge_pkr: charge.toFixed(2),
    sla_unstarted_hours: sla,
    admin_can_perform_staff_tasks: await getAdminStaffMode(transaction),
    allow_offline_dispatch_override:
      await getOfflineDispatchOverride(transaction),
    stock_hold_hours: await getStockHoldHours(transaction),
    address_change_window_hours: await getAddressChangeWindowHours(transaction)
  };
}

/** How long a staff out-of-stock report holds a product (PRD FR-15). */
export async function getStockHoldHours(
  transaction: Prisma.TransactionClient = prisma
): Promise<number> {
  const value = await readValue(transaction, STOCK_HOLD_KEY);
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new DomainError(
      "SETTING_INVALID",
      "The stock hold setting is invalid.",
      500
    );
  }
  return value;
}

/** How long after an order is placed a customer may still file an address request (PRD FR-04). */
export async function getAddressChangeWindowHours(
  transaction: Prisma.TransactionClient = prisma
): Promise<number> {
  const value = await readValue(transaction, ADDRESS_WINDOW_KEY);
  if (typeof value !== "number" || !Number.isInteger(value) || value < 1) {
    throw new DomainError(
      "SETTING_INVALID",
      "The address change window setting is invalid.",
      500
    );
  }
  return value;
}

/** Whether Admin may complete checklist steps (PRD FR-05). The Owner never needs it. */
export async function getAdminStaffMode(
  transaction: Prisma.TransactionClient = prisma
): Promise<boolean> {
  const value = await readValue(transaction, ADMIN_STAFF_MODE_KEY);
  return value === true;
}

/** Only the Owner calls this (`settings.owner`), online, with a reason. */
export async function setAdminStaffMode(
  actor: Actor,
  input: { enabled: boolean; reason: string },
  correlationId: string
): Promise<OperationsSettings> {
  return prisma.$transaction(async (transaction) => {
    const before = await getAdminStaffMode(transaction);
    if (before !== input.enabled) {
      await change(
        transaction,
        actor,
        ADMIN_STAFF_MODE_KEY,
        before,
        input.enabled,
        input.reason,
        correlationId
      );
    }
    return getOperationsSettings(transaction);
  });
}

/**
 * The Owner's offline dispatch override (PRD FR-07). Read by the offline sync
 * under the same transaction that applies a queued dispatch, so a device that
 * cached `true` earlier grants nothing by itself.
 */
export async function getOfflineDispatchOverride(
  transaction: Prisma.TransactionClient = prisma
): Promise<boolean> {
  const value = await readValue(transaction, OFFLINE_OVERRIDE_KEY);
  return value === true;
}

/** Owner only (`settings.owner`), online, with a reason. Repeats are idempotent. */
export async function setOfflineDispatchOverride(
  actor: Actor,
  input: { request_id: string; enabled: boolean; reason: string },
  correlationId: string
): Promise<OperationsSettings> {
  const payloadHash = hashPayload({
    enabled: input.enabled,
    reason: input.reason
  });
  return prisma.$transaction(async (transaction) => {
    await lockKey(transaction, actor.id, input.request_id);
    const stored = await findStoredResult(
      transaction,
      actor.id,
      input.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) {
        throw new DomainError(
          "IDEMPOTENCY_CONFLICT",
          "This request id was already used with different details.",
          409
        );
      }
      return getOperationsSettings(transaction);
    }
    const before = await getOfflineDispatchOverride(transaction);
    if (before !== input.enabled) {
      await change(
        transaction,
        actor,
        OFFLINE_OVERRIDE_KEY,
        before,
        input.enabled,
        input.reason,
        correlationId
      );
    }
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: input.request_id,
      payloadHash,
      responseStatus: 200,
      responseBody: { enabled: input.enabled }
    });
    return getOperationsSettings(transaction);
  });
}

async function change(
  transaction: Prisma.TransactionClient,
  actor: Actor,
  key: string,
  oldValue: string | number | boolean,
  newValue: string | number | boolean,
  reason: string,
  correlationId: string
): Promise<void> {
  await transaction.systemSetting.update({
    where: { key },
    data: { value: newValue, updatedBy: actor.id, updatedAt: new Date() }
  });
  await createAuditEvent(transaction, {
    eventType: "SETTING_CHANGED",
    actorType: "USER",
    actorId: actor.id,
    details: { key, old_value: oldValue, new_value: newValue, reason },
    correlationId
  });
}

export async function updateOperationsSettings(
  actor: Actor,
  input: OperationsChange,
  correlationId: string
): Promise<OperationsSettings> {
  return prisma.$transaction(async (transaction) => {
    const before = await getOperationsSettings(transaction);
    if (
      input.delivery_charge_pkr !== undefined &&
      new Prisma.Decimal(input.delivery_charge_pkr).toFixed(2) !==
        before.delivery_charge_pkr
    ) {
      await change(
        transaction,
        actor,
        DELIVERY_CHARGE_KEY,
        before.delivery_charge_pkr,
        new Prisma.Decimal(input.delivery_charge_pkr).toFixed(2),
        input.reason,
        correlationId
      );
    }
    if (
      input.sla_unstarted_hours !== undefined &&
      input.sla_unstarted_hours !== before.sla_unstarted_hours
    ) {
      await change(
        transaction,
        actor,
        SLA_KEY,
        before.sla_unstarted_hours,
        input.sla_unstarted_hours,
        input.reason,
        correlationId
      );
    }
    if (
      input.stock_hold_hours !== undefined &&
      input.stock_hold_hours !== before.stock_hold_hours
    ) {
      await change(
        transaction,
        actor,
        STOCK_HOLD_KEY,
        before.stock_hold_hours,
        input.stock_hold_hours,
        input.reason,
        correlationId
      );
    }
    if (
      input.address_change_window_hours !== undefined &&
      input.address_change_window_hours !== before.address_change_window_hours
    ) {
      await change(
        transaction,
        actor,
        ADDRESS_WINDOW_KEY,
        before.address_change_window_hours,
        input.address_change_window_hours,
        input.reason,
        correlationId
      );
    }
    return getOperationsSettings(transaction);
  });
}
