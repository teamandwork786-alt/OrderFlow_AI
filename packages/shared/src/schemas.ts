import { z } from "zod";
import { ROLE_KEYS, type RoleKey } from "./permissions.js";

export const OidcClaimsSchema = z.object({
  subject: z.string().min(1).max(255),
  name: z.string().min(1).max(200),
  email: z.email().max(320)
});

export const PermissionKeySchema = z.string().min(1).max(100);

export const SignInQuerySchema = z.object({
  return_to: z.string().max(200).optional()
});

export const OidcCallbackQuerySchema = z.object({
  code: z.string().min(1).max(4096),
  state: z.string().min(1).max(512)
});

export const CurrentUserSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  roles: z.array(z.string()),
  permissions: z.array(PermissionKeySchema),
  allowed_checklist_steps: z.array(z.int().min(1).max(5)),
  flags: z.object({
    admin_can_perform_staff_tasks: z.boolean(),
    /** True only for Owner and Admin; a stale true grants nothing by itself. */
    allow_offline_dispatch_override: z.boolean()
  }),
  landing_path: z.enum(["/shop", "/orders"])
});

export const CsrfTokenSchema = z.object({ csrf_token: z.string().min(1) });

export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    correlation_id: z.uuid(),
    current_total: z.string().optional(),
    product_ids: z.array(z.uuid()).optional()
  })
});

/** Decimal string in PKR with two places, as returned by the API. */
export const MoneySchema = z.string().regex(/^[0-9]{1,10}\.[0-9]{2}$/);

/** Total shown to the customer; a consent check only, never a price. */
export const ExpectedTotalSchema = z
  .string()
  .regex(/^[0-9]{1,10}(\.[0-9]{1,2})?$/);

export const PhoneSchema = z
  .string()
  .trim()
  .regex(/^\+?[0-9]{10,15}$/);

export const OrderStatusSchema = z.enum([
  "PENDING_PAYMENT",
  "PAID",
  "PREPARING",
  "DISPATCHED",
  "DELIVERED",
  "CANCELLED"
]);

export const MAX_ORDER_LINES = 30;
export const MAX_LINE_QUANTITY = 20;

/**
 * Unknown keys (for example a client-supplied price or total) are stripped,
 * so they can never reach pricing code.
 */
export const CreateOrderBodySchema = z.object({
  request_id: z.uuid(),
  expected_total: ExpectedTotalSchema,
  recipient_name: z.string().trim().min(1).max(200),
  phone: PhoneSchema,
  email: z.string().trim().max(320).pipe(z.email()),
  delivery_address: z.string().trim().min(8).max(500),
  note: z
    .string()
    .trim()
    .max(500)
    .optional()
    .transform((value) => (value ? value : undefined)),
  items: z
    .array(
      z.object({
        product_id: z.uuid(),
        quantity: z.int().min(1).max(MAX_LINE_QUANTITY)
      })
    )
    .min(1)
    .max(MAX_ORDER_LINES)
    .refine(
      (items) =>
        new Set(items.map((item) => item.product_id)).size === items.length,
      "Each product may appear on one line only."
    )
});

export const StorefrontProductSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  finish: z.string(),
  dimensions_cm: z.string(),
  dimensions_in: z.string(),
  badge: z.string().nullable(),
  price: MoneySchema,
  availability: z.enum(["AVAILABLE", "OUT_OF_STOCK"]),
  is_held: z.boolean(),
  images: z.array(z.object({ id: z.uuid(), path: z.string() }))
});

export const StorefrontProductListSchema = z.object({
  items: z.array(StorefrontProductSchema),
  delivery_charge_pkr: MoneySchema
});

export const CustomerOrderItemSchema = z.object({
  product_title: z.string(),
  product_sku: z.string(),
  quantity: z.int(),
  unit_price: MoneySchema,
  line_total: MoneySchema
});

/** Customer-safe order view. Keep in step with the CustomerOrder DTO. */
export const CustomerOrderSchema = z.object({
  order_number: z.string().regex(/^OF-[0-9]{6,}$/),
  lifecycle_status: OrderStatusSchema,
  created_at: z.string(),
  subtotal_pkr: MoneySchema,
  delivery_charge_pkr: MoneySchema,
  total_pkr: MoneySchema,
  recipient_name: z.string(),
  recipient_phone: z.string(),
  delivery_address: z.string(),
  note: z.string().nullable(),
  /** Where to pay while the order awaits payment; null otherwise or with no gateway. */
  checkout_url: z.string().nullable(),
  /** The courier tracking number, set when the order is dispatched (Slice 2B). */
  tracking_number: z.string().nullable(),
  /** The latest address change request on this order, if any (Slice 4A). */
  address_request: z.lazy(() => CustomerAddressRequestSchema).nullable(),
  /** True while the customer may file a request (before dispatch, in the window, none open). */
  address_change_allowed: z.boolean(),
  items: z.array(CustomerOrderItemSchema)
});

export const CustomerOrderListSchema = z.object({
  items: z.array(CustomerOrderSchema),
  page: z.int(),
  page_size: z.int(),
  total: z.int()
});

/** Status-only view behind the emailed tracking link (Slice 1C). */
export const TrackingStatusSchema = z.object({
  order_number: z.string().regex(/^OF-[0-9]{6,}$/),
  lifecycle_status: OrderStatusSchema,
  created_at: z.string(),
  payment_verified_at: z.string().nullable(),
  dispatched_at: z.string().nullable(),
  delivered_at: z.string().nullable(),
  tracking_number: z.string().nullable()
});

export const EmailOutboxItemSchema = z.object({
  id: z.uuid(),
  order_number: z.string(),
  to_address: z.string(),
  subject: z.string(),
  body_text: z.string(),
  status: z.enum(["STORED", "FAILED"]),
  error_code: z.string().nullable(),
  created_at: z.string()
});

export const EmailOutboxListSchema = z.object({
  items: z.array(EmailOutboxItemSchema),
  page: z.int(),
  page_size: z.int(),
  total: z.int()
});

export const ProductAvailabilitySchema = z.enum([
  "AVAILABLE",
  "HIDDEN",
  "OUT_OF_STOCK"
]);

export const ProductImageSchema = z.object({
  id: z.uuid(),
  path: z.string(),
  content_type: z.enum(["image/jpeg", "image/png", "image/webp"]),
  byte_size: z.int(),
  sort_order: z.int(),
  is_active: z.boolean()
});

export const ProductImageListSchema = z.object({
  items: z.array(ProductImageSchema)
});

export const AdminProductSchema = z.object({
  id: z.uuid(),
  sku: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  finish: z.string(),
  dimensions_cm: z.string(),
  dimensions_in: z.string(),
  badge: z.string().nullable(),
  price_pkr: MoneySchema,
  availability: ProductAvailabilitySchema,
  images: z.array(ProductImageSchema),
  created_at: z.string(),
  updated_at: z.string()
});

export const AdminProductListSchema = z.object({
  items: z.array(AdminProductSchema),
  page: z.int(),
  page_size: z.int(),
  total: z.int()
});

/** Non-negative decimal string with at most two places, as money is sent. */
export const NewPriceSchema = z
  .string()
  .regex(/^[0-9]{1,10}(\.[0-9]{1,2})?$/, "Enter an amount such as 1500.00");

const ProductFields = {
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(2000),
  price_pkr: NewPriceSchema,
  availability: ProductAvailabilitySchema,
  category: z.string().trim().min(1).max(60),
  finish: z.string().trim().min(1).max(60),
  dimensions_cm: z.string().trim().max(50),
  dimensions_in: z.string().trim().max(50),
  badge: z.string().trim().min(1).max(40).nullable()
};

/** Unknown keys (sku, id, ...) are stripped; the server owns identity. */
export const CreateProductBodySchema = z.object({
  title: ProductFields.title,
  description: ProductFields.description,
  price_pkr: ProductFields.price_pkr,
  availability: ProductFields.availability.default("AVAILABLE"),
  category: ProductFields.category.default("General"),
  finish: ProductFields.finish.default("Standard"),
  dimensions_cm: ProductFields.dimensions_cm.default(""),
  dimensions_in: ProductFields.dimensions_in.default(""),
  badge: ProductFields.badge.default(null)
});

export const UpdateProductBodySchema = z
  .object(ProductFields)
  .partial()
  .refine(
    (value) => Object.values(value).some((entry) => entry !== undefined),
    {
      message: "Provide at least one field to change."
    }
  );

export const UpdateProductImageBodySchema = z
  .object({
    is_active: z.boolean().optional(),
    sort_order: z.int().min(0).max(1000).optional()
  })
  .refine(
    (value) => value.is_active !== undefined || value.sort_order !== undefined,
    { message: "Provide is_active or sort_order." }
  );

export const OperationsSettingsSchema = z.object({
  delivery_charge_pkr: MoneySchema,
  sla_unstarted_hours: z.int(),
  admin_can_perform_staff_tasks: z.boolean(),
  allow_offline_dispatch_override: z.boolean(),
  stock_hold_hours: z.int(),
  address_change_window_hours: z.int()
});

/** Owner only (`settings.owner`). A reason is required and audited. */
export const AdminStaffModeBodySchema = z
  .object({
    enabled: z.boolean(),
    reason: z.string().trim().min(1).max(200)
  })
  .strict();

/** Owner only (`settings.owner`), online. A reason is required and audited. */
export const OfflineDispatchOverrideBodySchema = z
  .object({
    request_id: z.uuid(),
    enabled: z.boolean(),
    reason: z.string().trim().min(1).max(200)
  })
  .strict();

export const UpdateOperationsSettingsBodySchema = z
  .object({
    delivery_charge_pkr: NewPriceSchema.optional(),
    sla_unstarted_hours: z.int().min(1).max(720).optional(),
    stock_hold_hours: z.int().min(1).max(72).optional(),
    address_change_window_hours: z.int().min(1).max(72).optional(),
    reason: z.string().trim().min(1).max(200)
  })
  .strict()
  .refine(
    (value) =>
      value.delivery_charge_pkr !== undefined ||
      value.sla_unstarted_hours !== undefined ||
      value.stock_hold_hours !== undefined ||
      value.address_change_window_hours !== undefined,
    { message: "Provide a setting to change." }
  );

export type AdminProduct = z.infer<typeof AdminProductSchema>;
export type ProductImage = z.infer<typeof ProductImageSchema>;
export type OperationsSettings = z.infer<typeof OperationsSettingsSchema>;
/** Staff order queue (Slice 1E, FR-03). */
export const QueueViewSchema = z.enum([
  "pending",
  "to_pick",
  "picked",
  "inspected",
  "dispatched",
  "completed",
  "awaiting_payment",
  "cancelled"
]);

export const PaymentStatusSchema = z.enum([
  "AWAITING_PAYMENT",
  "VERIFIED",
  "PAYMENT_ISSUE"
]);

/** The five Needs attention groups (PRD FR-03). */
export const AttentionReasonSchema = z.enum([
  "PAYMENT_ISSUE",
  "OFFLINE_CONFLICT",
  "SLA_OVERDUE",
  "ADDRESS_CHANGE_REQUEST",
  "STOCK_ISSUE"
]);

export const AttentionGroupSchema = z.object({
  reason: AttentionReasonSchema,
  count: z.int().min(0)
});

/** Orders in each work stage, inside the caller's scope. */
export const StageCountsSchema = z.object({
  to_pick: z.int().min(0),
  picked: z.int().min(0),
  inspected: z.int().min(0),
  dispatched: z.int().min(0),
  delivered: z.int().min(0)
});

export const AttentionSummarySchema = z.object({
  groups: z.array(AttentionGroupSchema)
});

export const StaffOrderQuerySchema = z.object({
  view: QueueViewSchema.default("pending"),
  /** When set, the list is every order in scope in that group and `view` is ignored. */
  reason: AttentionReasonSchema.optional(),
  q: z.string().trim().min(1).max(100).optional(),
  phone: z.string().trim().min(1).max(30).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25)
});

export const StaffOrderRowSchema = z.object({
  id: z.uuid(),
  order_number: z.string(),
  source: z.enum(["STOREFRONT", "MANUAL"]),
  customer_name: z.string(),
  payment_status: PaymentStatusSchema,
  payment_method: z.string().nullable(),
  lifecycle_status: OrderStatusSchema,
  completed_steps: z.int().min(0).max(5),
  tracking_number: z.string().nullable(),
  attention_reasons: z.array(AttentionReasonSchema),
  total_pkr: MoneySchema,
  created_at: z.iso.datetime(),
  payment_verified_at: z.iso.datetime().nullable()
});

export const StaffOrderListSchema = z.object({
  items: z.array(StaffOrderRowSchema),
  page: z.int(),
  page_size: z.int(),
  total: z.int()
});

export const PaymentMethodSchema = z.enum([
  "BANK_TRANSFER",
  "RAAST",
  "MOBILE_WALLET",
  "CASH"
]);

export const PaymentEventReasonSchema = z.enum([
  "AMOUNT_MISMATCH",
  "CURRENCY_MISMATCH",
  "ORDER_NOT_PAYABLE",
  "UNKNOWN_ORDER"
]);

/** Owner and Admin only (the staff detail leaves the list empty otherwise). */
export const PaymentEventSchema = z.object({
  id: z.uuid(),
  provider: z.string(),
  provider_event_id: z.string(),
  amount_pkr: MoneySchema.nullable(),
  currency: z.string(),
  status: z.enum(["APPLIED", "REJECTED"]),
  reason: PaymentEventReasonSchema.nullable(),
  received_at: z.iso.datetime(),
  reviewed_at: z.iso.datetime().nullable()
});

/** True for a 13 to 19 digit number that passes the Luhn check (a card). */
export function looksLikeCardNumber(value: string): boolean {
  const digits = value.replace(/[\s-]/g, "");
  if (!/^[0-9]{13,19}$/.test(digits)) return false;
  let sum = 0;
  let double = false;
  for (let index = digits.length - 1; index >= 0; index -= 1) {
    let digit = Number(digits[index]);
    if (double) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

/**
 * Dispatch (FR-06). The tracking number is trimmed and checked by the service
 * against `^[A-Za-z0-9-]{6,30}$` so a bad value answers `INVALID_TRACKING`.
 */
export const DispatchBodySchema = z
  .object({
    request_id: z.uuid(),
    expected_version: z.int().min(1),
    tracking_number: z.string().max(100),
    courier_name: z.string().trim().min(1).max(50).optional()
  })
  .strict();

/** Delivery (FR-08). The optional note is kept as an exception note. */
export const DeliverBodySchema = z
  .object({
    request_id: z.uuid(),
    expected_version: z.int().min(1),
    note: z.string().trim().min(1).max(200).optional()
  })
  .strict();

/** Cancellation before dispatch (FR-09). The reason is required. */
export const CancelOrderBodySchema = z
  .object({
    request_id: z.uuid(),
    expected_version: z.int().min(1),
    reason: z.string().trim().min(1).max(200)
  })
  .strict();

export const TRACKING_NUMBER_PATTERN = /^[A-Za-z0-9-]{6,30}$/;

export const ConfirmPaymentBodySchema = z.object({
  request_id: z.uuid(),
  expected_version: z.int().min(1),
  payment_method: PaymentMethodSchema,
  payment_reference: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .refine((value) => !looksLikeCardNumber(value), {
      message: "Enter a transfer or receipt reference, not a card number."
    })
});

export const ExceptionNoteSchema = z.object({
  id: z.uuid(),
  author_name: z.string(),
  body: z.string(),
  created_at: z.iso.datetime()
});

export const ChecklistActionBodySchema = z
  .object({
    request_id: z.uuid(),
    checklist_epoch: z.int().min(0)
  })
  .strict();

export const AddNoteBodySchema = z
  .object({
    request_id: z.uuid(),
    body: z.string().trim().min(1).max(500)
  })
  .strict();

export const TimelineEntrySchema = z.object({
  at: z.iso.datetime(),
  kind: z.string(),
  label: z.string(),
  actor_name: z.string().nullable()
});

export const TimelineSchema = z.object({
  items: z.array(TimelineEntrySchema)
});

export const StaffOrderSchema = StaffOrderRowSchema.extend({
  checklist_epoch: z.int().min(0),
  /** The open address request, for Owner and Admin only (null for everyone else). */
  address_request: z.lazy(() => AddressChangeRequestSchema).nullable(),
  exception_notes: z.array(ExceptionNoteSchema),
  payment_reference: z.string().nullable(),
  payment_events: z.array(PaymentEventSchema),
  external_reference: z.string().nullable(),
  order_version: z.int(),
  recipient_phone: z.string().nullable(),
  delivery_address: z.string().nullable(),
  note: z.string().nullable(),
  subtotal_pkr: MoneySchema,
  delivery_charge_pkr: MoneySchema,
  dispatched_at: z.iso.datetime().nullable(),
  delivered_at: z.iso.datetime().nullable(),
  /** Set once an order is cancelled (Slice 4B); never shown to customers. */
  cancelled_at: z.iso.datetime().nullable(),
  cancellation_reason: z.string().nullable(),
  items: z.array(
    z.object({
      /** The order line id; a refund application refers to lines by it. */
      id: z.uuid(),
      product_id: z.uuid(),
      product_title: z.string(),
      product_sku: z.string(),
      quantity: z.int(),
      unit_price: MoneySchema,
      line_total: MoneySchema,
      // OK, HELD (a report awaits review) or OUT_OF_STOCK (FR-15).
      stock_state: z.enum(["OK", "HELD", "OUT_OF_STOCK"])
    })
  ),
  checklist: z.array(
    z.object({
      step_number: z.int().min(1).max(5),
      is_completed: z.boolean(),
      completed_at: z.iso.datetime().nullable(),
      completed_by_name: z.string().nullable()
    })
  )
});

/** Manual phone or WhatsApp order entered by staff with `orders.create`. */
export const ManualOrderBodySchema = CreateOrderBodySchema.extend({
  email: z
    .string()
    .trim()
    .max(320)
    .optional()
    .transform((value) => (value ? value : undefined))
    .pipe(z.email().optional()),
  external_reference: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => (value ? value : undefined))
});

export const ManualOrderCreatedSchema = z.object({
  id: z.uuid(),
  order_number: z.string(),
  lifecycle_status: OrderStatusSchema,
  total_pkr: MoneySchema
});

export type QueueView = z.infer<typeof QueueViewSchema>;
export type StageCounts = z.infer<typeof StageCountsSchema>;
export type StaffOrderQuery = z.infer<typeof StaffOrderQuerySchema>;
export type StaffOrderRow = z.infer<typeof StaffOrderRowSchema>;
export type StaffOrder = z.infer<typeof StaffOrderSchema>;
export type AttentionReason = z.infer<typeof AttentionReasonSchema>;
export type AttentionGroup = z.infer<typeof AttentionGroupSchema>;
export type ExceptionNote = z.infer<typeof ExceptionNoteSchema>;
export type ChecklistActionBody = z.infer<typeof ChecklistActionBodySchema>;
export type AddNoteBody = z.infer<typeof AddNoteBodySchema>;
export type TimelineEntry = z.infer<typeof TimelineEntrySchema>;
export type PaymentMethod = z.infer<typeof PaymentMethodSchema>;
export type PaymentEventView = z.infer<typeof PaymentEventSchema>;
export type ConfirmPaymentBody = z.infer<typeof ConfirmPaymentBodySchema>;
export type DispatchBody = z.infer<typeof DispatchBodySchema>;
export type DeliverBody = z.infer<typeof DeliverBodySchema>;
export type CancelOrderBody = z.infer<typeof CancelOrderBodySchema>;
export type ManualOrderBody = z.infer<typeof ManualOrderBodySchema>;
export type ManualOrderCreated = z.infer<typeof ManualOrderCreatedSchema>;

export type TrackingStatus = z.infer<typeof TrackingStatusSchema>;
export type EmailOutboxItem = z.infer<typeof EmailOutboxItemSchema>;
export type CreateOrderBody = z.infer<typeof CreateOrderBodySchema>;
export type CustomerOrder = z.infer<typeof CustomerOrderSchema>;
export type StorefrontProduct = z.infer<typeof StorefrontProductSchema>;

/**
 * Offline sync (Slice 2C, FR-07). The queue holds checklist actions and, only
 * under the Owner override, a dispatch. Every item names the order, the
 * checklist epoch the device saw, and the device time it happened.
 */
const OfflineItemBase = {
  request_id: z.uuid(),
  order_id: z.uuid(),
  checklist_epoch: z.int().min(0),
  client_occurred_at: z.iso.datetime({ offset: true })
};

export const OfflineQueueItemSchema = z.discriminatedUnion("type", [
  z
    .object({
      ...OfflineItemBase,
      type: z.literal("CHECKLIST_COMPLETE"),
      payload: z.object({ step: z.int().min(1).max(5) }).strict()
    })
    .strict(),
  z
    .object({
      ...OfflineItemBase,
      type: z.literal("CHECKLIST_UNDO"),
      payload: z.object({ step: z.int().min(1).max(5) }).strict()
    })
    .strict(),
  z
    .object({
      ...OfflineItemBase,
      type: z.literal("DISPATCH"),
      payload: z
        .object({
          tracking_number: z.string().max(100),
          courier_name: z.string().trim().min(1).max(50).optional()
        })
        .strict()
    })
    .strict()
]);

export const OfflineSyncBodySchema = z
  .object({ items: z.array(OfflineQueueItemSchema).min(1).max(100) })
  .strict();

export const OfflineItemTypeSchema = z.enum([
  "CHECKLIST_COMPLETE",
  "CHECKLIST_UNDO",
  "DISPATCH"
]);

export const OfflineSyncResultSchema = z.object({
  request_id: z.uuid(),
  order_id: z.uuid(),
  type: OfflineItemTypeSchema,
  status: z.enum(["APPLIED", "ALREADY_APPLIED", "REJECTED"]),
  code: z.string().nullable(),
  message: z.string().nullable()
});

export const OfflineSyncResponseSchema = z.object({
  results: z.array(OfflineSyncResultSchema)
});

export const OfflineConflictSchema = z.object({
  id: z.uuid(),
  created_at: z.iso.datetime(),
  item_type: OfflineItemTypeSchema,
  code: z.string(),
  order_id: z.uuid(),
  order_number: z.string().nullable(),
  actor_name: z.string().nullable(),
  reviewed_at: z.iso.datetime().nullable(),
  reviewed_by_name: z.string().nullable()
});

export const OfflineConflictListSchema = z.object({
  items: z.array(OfflineConflictSchema),
  page: z.int(),
  page_size: z.int(),
  total: z.int()
});

export const OfflineConflictQuerySchema = z.object({
  status: z.enum(["open", "reviewed", "all"]).default("open"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25)
});

export type OfflineQueueItem = z.infer<typeof OfflineQueueItemSchema>;
export type OfflineSyncBody = z.infer<typeof OfflineSyncBodySchema>;
export type OfflineSyncResult = z.infer<typeof OfflineSyncResultSchema>;
export type OfflineConflict = z.infer<typeof OfflineConflictSchema>;
export type OfflineConflictList = z.infer<typeof OfflineConflictListSchema>;
export type OfflineDispatchOverrideBody = z.infer<
  typeof OfflineDispatchOverrideBodySchema
>;

/** Stock availability requests (Slice 3, FR-15). */
export const ReportOutOfStockBodySchema = z
  .object({
    request_id: z.uuid(),
    order_id: z.uuid().optional(),
    reason: z
      .string()
      .trim()
      .max(200)
      .optional()
      .transform((value) => (value ? value : undefined))
  })
  .strict();

export const DeclineStockRequestBodySchema = z
  .object({ note: z.string().trim().min(1).max(200) })
  .strict();

export const StockRequestStatusSchema = z.enum([
  "PENDING",
  "APPROVED",
  "DECLINED",
  "EXPIRED"
]);

export const StockRequestSchema = z.object({
  id: z.uuid(),
  product: z.object({
    id: z.uuid(),
    sku: z.string(),
    title: z.string()
  }),
  order_number: z.string().nullable(),
  reason: z.string().nullable(),
  status: StockRequestStatusSchema,
  // PENDING and not yet past expires_at: the product is held.
  hold_active: z.boolean(),
  // PENDING but past expires_at: ordering has resumed, a review is still allowed.
  lapsed: z.boolean(),
  expires_at: z.iso.datetime(),
  requested_by_name: z.string(),
  created_at: z.iso.datetime(),
  reviewed_by_name: z.string().nullable(),
  reviewed_at: z.iso.datetime().nullable(),
  decision_note: z.string().nullable()
});

export const StockRequestListSchema = z.object({
  items: z.array(StockRequestSchema),
  page: z.int(),
  page_size: z.int(),
  total: z.int()
});

export const StockRequestQuerySchema = z.object({
  view: z.enum(["pending", "reviewed"]).default("pending"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25)
});

export type ReportOutOfStockBody = z.infer<typeof ReportOutOfStockBodySchema>;
export type DeclineStockRequestBody = z.infer<
  typeof DeclineStockRequestBodySchema
>;
export type StockRequest = z.infer<typeof StockRequestSchema>;
export type StockRequestList = z.infer<typeof StockRequestListSchema>;

/**
 * Address change requests (Slice 4A, FR-04). A customer proposes a corrected
 * address for one of their own pre-dispatch orders; an Owner or Admin applies
 * or declines it.
 */
export const CreateAddressChangeRequestBodySchema = z
  .object({
    request_id: z.uuid(),
    order_number: z.string().regex(/^OF-[0-9]{6,}$/),
    proposed_address: z.string().trim().min(8).max(500)
  })
  .strict();

export const ApplyAddressChangeBodySchema = z
  .object({
    request_id: z.uuid(),
    expected_version: z.int().min(1)
  })
  .strict();

export const DeclineAddressChangeBodySchema = z
  .object({
    request_id: z.uuid(),
    reason: z.string().trim().min(1).max(200)
  })
  .strict();

export const AddressChangeStatusSchema = z.enum([
  "OPEN",
  "APPLIED",
  "DECLINED",
  "VOID"
]);

/** What the customer sees on their own order (the proposed address is theirs). */
export const CustomerAddressRequestSchema = z.object({
  status: AddressChangeStatusSchema,
  proposed_address: z.string(),
  decision_reason: z.string().nullable(),
  created_at: z.iso.datetime(),
  decided_at: z.iso.datetime().nullable()
});

/** Owner and Admin (`order.address.update`): the side-by-side review. */
export const AddressChangeRequestSchema = z.object({
  id: z.uuid(),
  order_id: z.uuid(),
  order_number: z.string(),
  customer_name: z.string(),
  lifecycle_status: OrderStatusSchema,
  order_version: z.int(),
  status: AddressChangeStatusSchema,
  // The address on the order now; for an applied request, the new one.
  current_address: z.string(),
  proposed_address: z.string(),
  // Set only for an applied request: the address the order had before.
  previous_address: z.string().nullable(),
  // Checklist steps done now, so the warning can say what Apply resets.
  steps_done: z.int().min(0).max(5),
  requested_by_name: z.string(),
  decision_reason: z.string().nullable(),
  decided_by_name: z.string().nullable(),
  created_at: z.iso.datetime(),
  decided_at: z.iso.datetime().nullable()
});

export const AddressChangeRequestListSchema = z.object({
  items: z.array(AddressChangeRequestSchema),
  page: z.int(),
  page_size: z.int(),
  total: z.int()
});

export const OrderAddressChangeRequestsSchema = z.object({
  items: z.array(AddressChangeRequestSchema)
});

export const AddressChangeQuerySchema = z.object({
  status: z.enum(["OPEN", "ALL"]).default("OPEN"),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25)
});

export type CreateAddressChangeRequestBody = z.infer<
  typeof CreateAddressChangeRequestBodySchema
>;
export type ApplyAddressChangeBody = z.infer<
  typeof ApplyAddressChangeBodySchema
>;
export type DeclineAddressChangeBody = z.infer<
  typeof DeclineAddressChangeBodySchema
>;
export type CustomerAddressRequest = z.infer<
  typeof CustomerAddressRequestSchema
>;
export type AddressChangeRequest = z.infer<typeof AddressChangeRequestSchema>;
export type AddressChangeRequestList = z.infer<
  typeof AddressChangeRequestListSchema
>;

/**
 * Manual refund applications (Slice 5A, FR-11). Staff with `refund.apply`
 * record an application for a paid order that was dispatched, delivered or
 * cancelled; an Owner or Admin reviews it. OrderFlow never moves money and
 * never changes the order: every amount here is typed in by a person.
 */
export const REFUND_LABEL =
  "Manual refund application tracking. No payment is issued by OrderFlow.";
export const PAID_OUTSIDE_LABEL = "Recorded as paid outside OrderFlow";

export const RefundStatusSchema = z.enum([
  "SUBMITTED",
  "UNDER_REVIEW",
  "APPROVED_MANUALLY",
  "DECLINED",
  "CLOSED"
]);

const OptionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value ? value : undefined));

export const SubmitRefundBodySchema = z
  .object({
    request_id: z.uuid(),
    reason: z.string().trim().min(1).max(200),
    note: OptionalText(500),
    lines: z
      .array(
        z
          .object({
            order_item_id: z.uuid(),
            quantity: z.int().min(1).max(10_000)
          })
          .strict()
      )
      .min(1)
      .max(50)
  })
  .strict()
  .refine(
    (body) =>
      new Set(body.lines.map((line) => line.order_item_id)).size ===
      body.lines.length,
    { message: "Each order line can be listed once.", path: ["lines"] }
  );

/** Money typed by a person: one to ten digits and one or two decimals. */
const TypedMoneySchema = z.string().regex(/^[0-9]{1,10}(\.[0-9]{1,2})?$/);

export const ReviewRefundBodySchema = z
  .object({
    request_id: z.uuid(),
    decision: z.enum([
      "UNDER_REVIEW",
      "APPROVED_MANUALLY",
      "DECLINED",
      "CLOSED"
    ]),
    note: OptionalText(200),
    approved_amount_pkr: TypedMoneySchema.optional(),
    delivery_charge_pkr: TypedMoneySchema.optional()
  })
  .strict()
  .superRefine((body, context) => {
    if (body.decision === "DECLINED" && !body.note) {
      context.addIssue({
        code: "custom",
        path: ["note"],
        message: "A decline needs a note."
      });
    }
    if (
      body.decision !== "APPROVED_MANUALLY" &&
      (body.approved_amount_pkr !== undefined ||
        body.delivery_charge_pkr !== undefined)
    ) {
      context.addIssue({
        code: "custom",
        path: ["approved_amount_pkr"],
        message: "Amounts can only be entered when approving."
      });
    }
  });

/** Twelve or more digits (spaces and dashes allowed) look like a card or account number. */
export const ACCOUNT_NUMBER_PATTERN = /[0-9]([ -]?[0-9]){11,}/;

export const PaidOutsideBodySchema = z
  .object({
    request_id: z.uuid(),
    amount_pkr: TypedMoneySchema,
    reference: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .refine((value) => !ACCOUNT_NUMBER_PATTERN.test(value), {
        message: "Do not enter a card or account number."
      })
  })
  .strict();

export const RefundApplicationSchema = z.object({
  id: z.uuid(),
  application_number: z.string(),
  order: z.object({
    id: z.uuid(),
    order_number: z.string(),
    lifecycle_status: z.string(),
    total_pkr: MoneySchema,
    delivery_charge_pkr: MoneySchema,
    customer_name: z.string()
  }),
  status: RefundStatusSchema,
  reason: z.string(),
  note: z.string().nullable(),
  lines: z.array(
    z.object({
      order_item_id: z.uuid(),
      product_title: z.string(),
      product_sku: z.string(),
      quantity: z.int(),
      unit_price: MoneySchema
    })
  ),
  submitted_by_name: z.string(),
  created_at: z.iso.datetime(),
  reviewed_by_name: z.string().nullable(),
  reviewed_at: z.iso.datetime().nullable(),
  review_note: z.string().nullable(),
  delivery_charge_pkr: MoneySchema.nullable(),
  approved_amount_pkr: MoneySchema.nullable(),
  paid_outside: z
    .object({
      amount_pkr: MoneySchema,
      reference: z.string(),
      recorded_by_name: z.string(),
      recorded_at: z.iso.datetime()
    })
    .nullable()
});

export const RefundListSchema = z.object({
  items: z.array(RefundApplicationSchema),
  page: z.int(),
  page_size: z.int(),
  total: z.int()
});

export const RefundQuerySchema = z.object({
  view: z.enum(["open", "decided", "all"]).default("open"),
  order_id: z.uuid().optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25)
});

export type SubmitRefundBody = z.infer<typeof SubmitRefundBodySchema>;
export type ReviewRefundBody = z.infer<typeof ReviewRefundBodySchema>;
export type PaidOutsideBody = z.infer<typeof PaidOutsideBodySchema>;
export type RefundApplication = z.infer<typeof RefundApplicationSchema>;
export type RefundList = z.infer<typeof RefundListSchema>;
export type RefundStatus = z.infer<typeof RefundStatusSchema>;

// ---------------------------------------------------------------------------
// Slice 5B: reports (PRD FR-12). The analytics service builds these answers
// and the API forwards them; the web app reads them.
// ---------------------------------------------------------------------------

export const REPORT_TIME_ZONE = "Asia/Karachi";
export const REPORT_MAX_RANGE_DAYS = 366;

const ReportDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const parsed = new Date(`${value}T00:00:00Z`);
    return (
      !Number.isNaN(parsed.getTime()) &&
      parsed.toISOString().slice(0, 10) === value
    );
  }, "Not a calendar date.");

export const ReportBucketSchema = z.enum(["none", "day", "week", "month"]);

export const DispatchPerformanceQuerySchema = z
  .object({
    preset: z.enum(["today", "custom"]).default("custom"),
    from: ReportDateSchema.optional(),
    to: ReportDateSchema.optional(),
    bucket: ReportBucketSchema.default("none")
  })
  .superRefine((query, context) => {
    if (query.preset === "today") return;
    if (!query.from || !query.to) {
      context.addIssue({
        code: "custom",
        path: ["from"],
        message: "A custom range needs both from and to."
      });
      return;
    }
    checkRange(query.from, query.to, context);
  });

export const RefundApplicantsQuerySchema = z
  .object({ from: ReportDateSchema, to: ReportDateSchema })
  .superRefine((query, context) => {
    checkRange(query.from, query.to, context);
  });

function checkRange(from: string, to: string, context: z.RefinementCtx): void {
  const days =
    (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) /
    86_400_000;
  if (days < 0) {
    context.addIssue({
      code: "custom",
      path: ["to"],
      message: "The end date is before the start date."
    });
  } else if (days + 1 > REPORT_MAX_RANGE_DAYS) {
    context.addIssue({
      code: "custom",
      path: ["to"],
      message: `A report covers at most ${REPORT_MAX_RANGE_DAYS} days.`
    });
  }
}

const SecondsSchema = z.number().int().nonnegative().nullable();

export const DispatchPerformanceRowSchema = z.object({
  order_number: z.string(),
  payment_verified_at: z.iso.datetime({ offset: true }).nullable(),
  dispatched_at: z.iso.datetime({ offset: true }).nullable(),
  delivered_at: z.iso.datetime({ offset: true }).nullable(),
  turnaround_seconds: SecondsSchema,
  excluded_reason: z
    .enum(["not_yet_dispatched", "negative_duration"])
    .nullable()
});

export const DispatchPerformanceBucketSchema = z.object({
  bucket_start: ReportDateSchema,
  dispatched_count: z.number().int().nonnegative(),
  delivered_count: z.number().int().nonnegative(),
  included_count: z.number().int().nonnegative(),
  average_turnaround_seconds: SecondsSchema,
  median_turnaround_seconds: SecondsSchema,
  verified_orders_count: z.number().int().nonnegative(),
  verified_sales_pkr: z.string().regex(/^\d+\.\d{2}$/),
  units_sold: z.number().int().nonnegative()
});

export const DispatchPerformanceReportSchema = z.object({
  range: z.object({
    preset: z.enum(["today", "custom"]),
    from: ReportDateSchema,
    to: ReportDateSchema,
    time_zone: z.literal(REPORT_TIME_ZONE)
  }),
  bucket: ReportBucketSchema,
  summary: z.object({
    orders_in_range: z.number().int().nonnegative(),
    dispatched_count: z.number().int().nonnegative(),
    delivered_count: z.number().int().nonnegative(),
    offline_dispatch_count: z.number().int().nonnegative(),
    included_count: z.number().int().nonnegative(),
    average_turnaround_seconds: SecondsSchema,
    median_turnaround_seconds: SecondsSchema,
    min_turnaround_seconds: SecondsSchema,
    max_turnaround_seconds: SecondsSchema,
    verified_orders_count: z.number().int().nonnegative(),
    verified_sales_pkr: z.string().regex(/^\d+\.\d{2}$/),
    units_sold: z.number().int().nonnegative()
  }),
  excluded: z.object({
    excluded_missing_timestamps_count: z.number().int().nonnegative(),
    not_yet_dispatched: z.number().int().nonnegative(),
    negative_duration: z.number().int().nonnegative()
  }),
  buckets: z.array(DispatchPerformanceBucketSchema),
  rows: z.array(DispatchPerformanceRowSchema),
  rows_truncated: z.boolean()
});

export const RefundApplicantLineSchema = z.object({
  product_title: z.string(),
  product_sku: z.string(),
  quantity: z.number().int().positive()
});

export const RefundApplicantSchema = z.object({
  application_number: z.string(),
  applied_at: z.iso.datetime({ offset: true }),
  order_number: z.string(),
  customer_name: z.string().nullable(),
  reason: z.string(),
  status: RefundStatusSchema,
  reviewer_name: z.string().nullable(),
  reviewed_at: z.iso.datetime({ offset: true }).nullable(),
  delivery_charge_pkr: z
    .string()
    .regex(/^\d+\.\d{2}$/)
    .nullable(),
  approved_amount_pkr: z
    .string()
    .regex(/^\d+\.\d{2}$/)
    .nullable(),
  paid_outside: z
    .object({
      label: z.literal(PAID_OUTSIDE_LABEL),
      amount_pkr: z.string().regex(/^\d+\.\d{2}$/),
      reference: z.string(),
      recorded_at: z.iso.datetime({ offset: true })
    })
    .nullable(),
  lines: z.array(RefundApplicantLineSchema)
});

export const RefundApplicantsReportSchema = z.object({
  range: z.object({
    from: ReportDateSchema,
    to: ReportDateSchema,
    time_zone: z.literal(REPORT_TIME_ZONE)
  }),
  applicants: z.array(RefundApplicantSchema),
  truncated: z.boolean()
});

export type ReportBucket = z.infer<typeof ReportBucketSchema>;
export type DispatchPerformanceQuery = z.infer<
  typeof DispatchPerformanceQuerySchema
>;
export type RefundApplicantsQuery = z.infer<typeof RefundApplicantsQuerySchema>;
export type DispatchPerformanceReport = z.infer<
  typeof DispatchPerformanceReportSchema
>;
export type RefundApplicantsReport = z.infer<
  typeof RefundApplicantsReportSchema
>;

// ---------------------------------------------------------------------------
// Slice 5C: users, roles and Admin & Health (PRD FR-14, section 2.3).
// ---------------------------------------------------------------------------

/** Plain names for the ten roles, as the screens show them. */
export const ROLE_LABELS: Record<RoleKey, string> = {
  owner: "Owner",
  admin: "Admin",
  staff_picker_packer: "Picker and packer (steps 1 and 2)",
  staff_inspector: "Inspector (steps 3 to 5)",
  staff_full: "Full staff (steps 1 to 5)",
  cap_dispatch: "Dispatch capability",
  cap_delivery: "Delivery capability",
  cap_report: "Report capability",
  cap_order_intake: "Order intake capability",
  customer: "Customer"
};

export const RoleKeySchema = z.enum(ROLE_KEYS as [RoleKey, ...RoleKey[]]);

/** The Owner role: only an Owner may grant or revoke it. */
export const OWNER_ROLE: RoleKey = "owner";

/**
 * Customer accounts and staff accounts are separate (PRD 2.4). A role may be
 * added to an account only if it stays on one side of that line.
 */
export function roleCombinationProblem(
  held: readonly string[],
  adding: string
): string | null {
  if (held.includes(adding)) return null;
  if (adding === "customer" && held.length > 0) {
    return "The Customer role cannot be added to an account that has staff roles.";
  }
  if (adding !== "customer" && held.includes("customer")) {
    return "A staff role cannot be added to a customer account.";
  }
  return null;
}

export const AdminUserSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  email: z.string(),
  roles: z.array(RoleKeySchema),
  created_at: z.iso.datetime({ offset: true })
});

export const AdminUserListSchema = z.object({
  items: z.array(AdminUserSchema),
  page: z.number().int(),
  page_size: z.number().int(),
  total: z.number().int()
});

export const AdminUserQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  role: RoleKeySchema.optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  page_size: z.coerce.number().int().min(1).max(100).default(25)
});

export const RoleChangeBodySchema = z
  .object({ request_id: z.uuid(), role: RoleKeySchema })
  .strict();

export const AdminHealthSchema = z.object({
  checked_at: z.iso.datetime({ offset: true }),
  database_state: z.enum(["ok", "unavailable"]),
  last_payment_event_at: z.iso.datetime({ offset: true }).nullable(),
  rejected_payment_events_24h: z.number().int().nonnegative(),
  unreviewed_offline_issues: z.number().int().nonnegative(),
  open_address_requests: z.number().int().nonnegative(),
  active_stock_holds: z.number().int().nonnegative(),
  pending_stock_requests: z.number().int().nonnegative(),
  failed_emails_24h: z.number().int().nonnegative(),
  allow_offline_dispatch_override: z.boolean(),
  admin_can_perform_staff_tasks: z.boolean(),
  payment_adapter: z.enum(["mock", "none"]),
  email_adapter: z.enum(["mock"])
});

export type AdminUser = z.infer<typeof AdminUserSchema>;
export type AdminUserList = z.infer<typeof AdminUserListSchema>;
export type AdminUserQuery = z.infer<typeof AdminUserQuerySchema>;
export type RoleChangeBody = z.infer<typeof RoleChangeBodySchema>;
export type AdminHealth = z.infer<typeof AdminHealthSchema>;
