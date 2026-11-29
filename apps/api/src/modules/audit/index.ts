import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { DomainError } from "../errors/domain-error.js";

const eventDetails = {
  CUSTOMER_PROVISIONED: z.object({ user_id: z.string().uuid() }).strict(),
  SIGN_IN_SUCCEEDED: z.object({ user_id: z.string().uuid() }).strict(),
  SIGN_IN_FAILED: z
    .object({
      reason: z.enum(["INVALID_STATE", "INVALID_ID_TOKEN", "ISSUER_ERROR"])
    })
    .strict(),
  SIGN_OUT: z.object({ user_id: z.string().uuid() }).strict(),
  ROLE_ASSIGNED: z
    .object({ user_id: z.string().uuid(), role: z.string().min(1).max(50) })
    .strict(),
  ROLE_REVOKED: z
    .object({ user_id: z.string().uuid(), role: z.string().min(1).max(50) })
    .strict(),
  ORDER_CREATED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      source: z.enum(["STOREFRONT", "MANUAL"]),
      line_count: z.number().int().min(1)
    })
    .strict(),
  ORDER_CONFIRMATION_EMAIL_FAILED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      error_code: z.enum(["DELIVERY_FAILED"])
    })
    .strict(),
  PRODUCT_CREATED: z
    .object({ product_id: z.string().uuid(), sku: z.string().min(1).max(50) })
    .strict(),
  PRODUCT_UPDATED: z
    .object({
      product_id: z.string().uuid(),
      fields: z.array(z.string().min(1).max(40)).min(1).max(20)
    })
    .strict(),
  PRODUCT_IMAGE_ADDED: z
    .object({
      product_id: z.string().uuid(),
      image_id: z.string().uuid(),
      byte_size: z.number().int().min(1).max(5242880)
    })
    .strict(),
  PRODUCT_IMAGE_UPDATED: z
    .object({
      product_id: z.string().uuid(),
      image_id: z.string().uuid(),
      is_active: z.boolean(),
      sort_order: z.number().int()
    })
    .strict(),
  SETTING_CHANGED: z
    .object({
      key: z.string().min(1).max(60),
      old_value: z.union([z.string().max(100), z.number(), z.boolean()]),
      new_value: z.union([z.string().max(100), z.number(), z.boolean()]),
      reason: z.string().min(1).max(200)
    })
    .strict(),
  PAYMENT_VERIFIED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      payment_event_id: z.string().uuid()
    })
    .strict(),
  PAYMENT_REJECTED: z
    .object({
      payment_event_id: z.string().uuid(),
      order_id: z.string().uuid().optional(),
      reason: z.enum([
        "AMOUNT_MISMATCH",
        "CURRENCY_MISMATCH",
        "ORDER_NOT_PAYABLE",
        "UNKNOWN_ORDER"
      ])
    })
    .strict(),
  // The reference is never logged; only the method and who confirmed it.
  PAYMENT_VERIFIED_MANUAL: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      payment_method: z.enum([
        "BANK_TRANSFER",
        "RAAST",
        "MOBILE_WALLET",
        "CASH"
      ])
    })
    .strict(),
  PAYMENT_EVENT_REVIEWED: z
    .object({
      payment_event_id: z.string().uuid(),
      order_id: z.string().uuid().optional()
    })
    .strict(),
  CHECKLIST_STEP_COMPLETED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      step_number: z.number().int().min(1).max(5)
    })
    .strict(),
  CHECKLIST_STEP_UNDONE: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      step_number: z.number().int().min(1).max(5)
    })
    .strict(),
  // The note text is never copied into the audit trail.
  ORDER_NOTE_ADDED: z
    .object({ order_id: z.string().uuid(), note_id: z.string().uuid() })
    .strict(),
  // The tracking number is a courier reference, not personal data.
  ORDER_DISPATCHED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      tracking_number: z.string().regex(/^[A-Za-z0-9-]{6,30}$/)
    })
    .strict(),
  ORDER_DELIVERED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/)
    })
    .strict(),
  // Item type, order and code only. No tracking number, address or phone.
  OFFLINE_ACTION_REJECTED: z
    .object({
      item_type: z.enum(["CHECKLIST_COMPLETE", "CHECKLIST_UNDO", "DISPATCH"]),
      order_id: z.string().uuid(),
      code: z.string().regex(/^[A-Z_]{3,60}$/)
    })
    .strict(),
  OFFLINE_CONFLICT_REVIEWED: z
    .object({
      rejected_event_id: z.string().uuid(),
      order_id: z.string().uuid()
    })
    .strict(),
  // Ids only. The reporter's reason and the reviewer's note stay in the table.
  STOCK_REPORTED: z
    .object({
      product_id: z.string().uuid(),
      request_id: z.string().uuid(),
      order_id: z.string().uuid().optional()
    })
    .strict(),
  STOCK_REQUEST_EXPIRED: z
    .object({ product_id: z.string().uuid(), request_id: z.string().uuid() })
    .strict(),
  STOCK_REQUEST_APPROVED: z
    .object({ product_id: z.string().uuid(), request_id: z.string().uuid() })
    .strict(),
  STOCK_REQUEST_DECLINED: z
    .object({ product_id: z.string().uuid(), request_id: z.string().uuid() })
    .strict(),
  // Facts only. The old and new addresses never reach the audit trail.
  ADDRESS_CHANGE_REQUESTED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      request_id: z.string().uuid()
    })
    .strict(),
  ADDRESS_CHANGE_APPLIED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      request_id: z.string().uuid()
    })
    .strict(),
  ADDRESS_CHANGE_DECLINED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      request_id: z.string().uuid()
    })
    .strict(),
  // The cancellation reason is free text and stays on the order, not here.
  ORDER_CANCELLED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      from_status: z.enum(["PENDING_PAYMENT", "PAID", "PREPARING"])
    })
    .strict(),
  // Refund applications (Slice 5A). Reasons, notes and references are free text
  // and stay on the application; the paid-outside amount is a number, not PII.
  REFUND_SUBMITTED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      application_id: z.string().uuid(),
      application_number: z.string().regex(/^RF-[0-9]{6,}$/)
    })
    .strict(),
  REFUND_REVIEWED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      application_id: z.string().uuid(),
      application_number: z.string().regex(/^RF-[0-9]{6,}$/),
      from_status: z.enum([
        "SUBMITTED",
        "UNDER_REVIEW",
        "APPROVED_MANUALLY",
        "DECLINED"
      ]),
      to_status: z.enum([
        "UNDER_REVIEW",
        "APPROVED_MANUALLY",
        "DECLINED",
        "CLOSED"
      ])
    })
    .strict(),
  REFUND_PAID_OUTSIDE_RECORDED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      application_id: z.string().uuid(),
      application_number: z.string().regex(/^RF-[0-9]{6,}$/),
      amount_pkr: z.string().regex(/^[0-9]{1,10}\.[0-9]{2}$/)
    })
    .strict(),
  ADDRESS_CHANGE_VOIDED: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      request_id: z.string().uuid()
    })
    .strict(),
  // Which steps were done when Apply reset the checklist, and the new epoch.
  CHECKLIST_RESET: z
    .object({
      order_id: z.string().uuid(),
      order_number: z.string().regex(/^OF-[0-9]{6,}$/),
      steps_done: z.array(z.number().int().min(1).max(5)).min(1).max(5),
      checklist_epoch: z.number().int().min(1)
    })
    .strict(),
  PERMISSION_DENIED: z
    .object({
      permission: z.string().min(1).max(100),
      route: z.string().min(1).max(200)
    })
    .strict()
} satisfies Record<string, z.ZodType>;

export type AuditEventType = keyof typeof eventDetails;

export interface AuditEventInput {
  eventType: string;
  actorType: "USER" | "SYSTEM";
  actorId?: string;
  details: Record<string, unknown>;
  correlationId: string;
}

export async function createAuditEvent(
  transaction: Prisma.TransactionClient,
  input: AuditEventInput
): Promise<void> {
  if (!Object.hasOwn(eventDetails, input.eventType)) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "Audit details are invalid.",
      400
    );
  }

  const schema = eventDetails[input.eventType as AuditEventType];
  const parsed = schema.safeParse(input.details);
  if (!parsed.success) {
    throw new DomainError(
      "VALIDATION_FAILED",
      "Audit details are invalid.",
      400
    );
  }

  await transaction.auditEvent.create({
    data: {
      eventType: input.eventType,
      actorType: input.actorType,
      ...(input.actorId ? { actorId: input.actorId } : {}),
      details: parsed.data as Prisma.InputJsonValue,
      correlationId: input.correlationId
    }
  });
}
