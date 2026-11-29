import { Prisma } from "@prisma/client";
import {
  canViewAllOrders,
  hasPermission,
  type AttentionGroup,
  type AttentionReason,
  type QueueView,
  type StaffOrder,
  type StaffOrderQuery,
  type StaffOrderRow
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { DomainError } from "../errors/domain-error.js";
import { getOperationsSettings } from "../settings/index.js";
import { STOCK_ISSUE_SQL, stockStates } from "../stock/index.js";
import { staffOrderScope, type StaffActor } from "./scope.js";
import { STAGE_WHERE } from "./stages.js";

interface Row {
  id: string;
  order_number: string;
  source: "STOREFRONT" | "MANUAL";
  recipient_name: string;
  lifecycle_status: StaffOrderRow["lifecycle_status"];
  total_pkr: Prisma.Decimal;
  created_at: Date;
  payment_verified_at: Date | null;
  completed_steps: number;
  external_reference: string | null;
  order_version: number;
  recipient_phone: string;
  delivery_address: string;
  order_note: string | null;
  subtotal_pkr: Prisma.Decimal;
  delivery_charge_pkr: Prisma.Decimal;
  dispatched_at: Date | null;
  delivered_at: Date | null;
  cancelled_at: Date | null;
  cancellation_reason: string | null;
  payment_method: string | null;
  payment_reference: string | null;
  tracking_number: string | null;
  payment_issue: boolean;
  sla_overdue: boolean;
  offline_conflict: boolean;
  stock_issue: boolean;
  address_request_open: boolean;
  checklist_epoch: number;
}

/**
 * PAYMENT_ISSUE (PRD FR-02, scenario 54), computed for Owner and Admin only:
 * (a) an unpaid order whose latest payment event was rejected and not yet
 * reviewed, or (b) an unreviewed event that arrived for an order that could
 * not take a payment (cancelled or already paid).
 */
const PAYMENT_ISSUE_SQL = Prisma.sql`(
  COALESCE((
    SELECT e.status = 'REJECTED' AND e.reviewed_at IS NULL
      FROM payment_events e
     WHERE e.order_id = o.id AND o.lifecycle_status = 'PENDING_PAYMENT'
     ORDER BY e.received_at DESC, e.id DESC LIMIT 1
  ), FALSE)
  OR EXISTS (
    SELECT 1 FROM payment_events e
     WHERE e.order_id = o.id AND e.reason = 'ORDER_NOT_PAYABLE'
       AND e.reviewed_at IS NULL)
)`;

/**
 * SLA_OVERDUE (FR-03): paid, no checklist step completed, and waiting longer
 * than `sla_unstarted_hours`. Visible to everyone who can see the order.
 */
function slaOverdueSql(slaHours: number): Prisma.Sql {
  return Prisma.sql`(
    o.lifecycle_status = 'PAID'
    AND o.payment_verified_at < now() - make_interval(hours => ${slaHours}::int)
    AND NOT EXISTS (
      SELECT 1 FROM checklist_steps c
       WHERE c.order_id = o.id AND c.is_completed)
  )`;
}

/**
 * OFFLINE_CONFLICT (FR-07, scenario 24), Owner and Admin only: the order has a
 * rejected offline item that nobody has reviewed yet.
 */
const OFFLINE_CONFLICT_SQL = Prisma.sql`EXISTS (
  SELECT 1 FROM audit_events a
   WHERE a.event_type = 'OFFLINE_ACTION_REJECTED'
     AND a.details ->> 'order_id' = o.id::text
     AND NOT EXISTS (
       SELECT 1 FROM offline_conflict_reviews r WHERE r.audit_event_id = a.id))`;

function offlineConflictSql(actor: StaffActor): Prisma.Sql {
  return canViewAllOrders(actor.permissions)
    ? OFFLINE_CONFLICT_SQL
    : Prisma.sql`FALSE`;
}

function stockIssueSql(actor: StaffActor): Prisma.Sql {
  return canViewAllOrders(actor.permissions)
    ? STOCK_ISSUE_SQL
    : Prisma.sql`FALSE`;
}

function addressRequestSql(actor: StaffActor): Prisma.Sql {
  return canViewAllOrders(actor.permissions)
    ? Prisma.sql`o.has_pending_address_request`
    : Prisma.sql`FALSE`;
}

function paymentIssueSql(actor: StaffActor): Prisma.Sql {
  return canViewAllOrders(actor.permissions)
    ? PAYMENT_ISSUE_SQL
    : Prisma.sql`FALSE`;
}

/**
 * The Needs attention groups as data (PRD FR-03), in the PRD's order. A group
 * is listed when the actor may see it. Cancellation (4B) adds no group.
 */
interface AttentionDefinition {
  reason: AttentionReason;
  ownerAdminOnly: boolean;
  condition: (actor: StaffActor, slaHours: number) => Prisma.Sql;
}

const ATTENTION_GROUPS: readonly AttentionDefinition[] = [
  {
    reason: "PAYMENT_ISSUE",
    ownerAdminOnly: true,
    condition: (actor) => paymentIssueSql(actor)
  },
  {
    reason: "OFFLINE_CONFLICT",
    ownerAdminOnly: true,
    condition: () => OFFLINE_CONFLICT_SQL
  },
  {
    reason: "SLA_OVERDUE",
    ownerAdminOnly: false,
    condition: (_actor, slaHours) => slaOverdueSql(slaHours)
  },
  {
    reason: "ADDRESS_CHANGE_REQUEST",
    ownerAdminOnly: true,
    condition: () => Prisma.sql`o.has_pending_address_request`
  },
  {
    reason: "STOCK_ISSUE",
    ownerAdminOnly: true,
    condition: () => STOCK_ISSUE_SQL
  }
];

function visibleGroups(actor: StaffActor): AttentionDefinition[] {
  const all = canViewAllOrders(actor.permissions);
  return ATTENTION_GROUPS.filter((group) => all || !group.ownerAdminOnly);
}

function columns(actor: StaffActor, slaHours: number): Prisma.Sql {
  return Prisma.sql`
  o.id, o.order_number, o.source, o.recipient_name, o.lifecycle_status,
  o.total_pkr, o.created_at, o.payment_verified_at, o.external_reference,
  o.order_version, o.recipient_phone, o.delivery_address, o.order_note,
  o.subtotal_pkr, o.delivery_charge_pkr, o.dispatched_at, o.delivered_at,
  o.cancelled_at, o.cancellation_reason,
  o.payment_method, o.payment_reference, o.checklist_epoch, o.tracking_number,
  ${paymentIssueSql(actor)} AS payment_issue,
  ${offlineConflictSql(actor)} AS offline_conflict,
  ${stockIssueSql(actor)} AS stock_issue,
  ${addressRequestSql(actor)} AS address_request_open,
  ${slaOverdueSql(slaHours)} AS sla_overdue,
  (SELECT count(*)::int FROM checklist_steps c
    WHERE c.order_id = o.id AND c.is_completed) AS completed_steps`;
}

const VIEWS: Record<
  QueueView,
  { where: Prisma.Sql; order: Prisma.Sql; fullAccessOnly: boolean }
> = {
  pending: {
    where: Prisma.sql`o.lifecycle_status IN ('PAID', 'PREPARING')`,
    order: Prisma.sql`o.payment_verified_at ASC, o.order_number ASC`,
    fullAccessOnly: false
  },
  to_pick: {
    where: STAGE_WHERE.to_pick,
    order: Prisma.sql`o.payment_verified_at ASC, o.order_number ASC`,
    fullAccessOnly: false
  },
  picked: {
    where: STAGE_WHERE.picked,
    order: Prisma.sql`o.payment_verified_at ASC, o.order_number ASC`,
    fullAccessOnly: false
  },
  inspected: {
    where: STAGE_WHERE.inspected,
    order: Prisma.sql`o.payment_verified_at ASC, o.order_number ASC`,
    fullAccessOnly: false
  },
  dispatched: {
    where: Prisma.sql`o.lifecycle_status = 'DISPATCHED'`,
    order: Prisma.sql`o.dispatched_at DESC, o.order_number DESC`,
    fullAccessOnly: false
  },
  completed: {
    where: Prisma.sql`o.lifecycle_status = 'DELIVERED'`,
    order: Prisma.sql`o.delivered_at DESC, o.order_number DESC`,
    fullAccessOnly: false
  },
  awaiting_payment: {
    where: Prisma.sql`o.lifecycle_status = 'PENDING_PAYMENT'`,
    order: Prisma.sql`o.created_at ASC, o.order_number ASC`,
    fullAccessOnly: true
  },
  cancelled: {
    where: Prisma.sql`o.lifecycle_status = 'CANCELLED'`,
    order: Prisma.sql`o.cancelled_at DESC, o.order_number DESC`,
    fullAccessOnly: true
  }
};

/** LIKE wildcards in typed text are literal characters. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/** Digits only, the same rule as the generated `phone_normalized` column. */
export function normalizePhone(value: string): string {
  return value.replace(/[^0-9]/g, "");
}

function toRow(row: Row): StaffOrderRow {
  return {
    id: row.id,
    order_number: row.order_number,
    source: row.source,
    customer_name: row.recipient_name,
    payment_status: row.payment_issue
      ? "PAYMENT_ISSUE"
      : row.payment_verified_at
        ? "VERIFIED"
        : "AWAITING_PAYMENT",
    // A verified payment with no stored method came through the gateway.
    payment_method: row.payment_verified_at
      ? (row.payment_method ?? "GATEWAY")
      : null,
    lifecycle_status: row.lifecycle_status,
    completed_steps: row.completed_steps,
    tracking_number: row.tracking_number,
    attention_reasons: [
      ...(row.payment_issue ? (["PAYMENT_ISSUE"] as const) : []),
      ...(row.offline_conflict ? (["OFFLINE_CONFLICT"] as const) : []),
      ...(row.sla_overdue ? (["SLA_OVERDUE"] as const) : []),
      ...(row.address_request_open
        ? (["ADDRESS_CHANGE_REQUEST"] as const)
        : []),
      ...(row.stock_issue ? (["STOCK_ISSUE"] as const) : [])
    ],
    total_pkr: row.total_pkr.toFixed(2),
    created_at: row.created_at.toISOString(),
    payment_verified_at: row.payment_verified_at?.toISOString() ?? null
  };
}

export async function listStaffOrders(
  actor: StaffActor,
  query: StaffOrderQuery
): Promise<{
  items: StaffOrderRow[];
  page: number;
  page_size: number;
  total: number;
}> {
  const sla = (await getOperationsSettings()).sla_unstarted_hours;
  const group = query.reason
    ? ATTENTION_GROUPS.find((entry) => entry.reason === query.reason)
    : undefined;
  const view = group
    ? {
        // A group filter spans every view the actor may see.
        where: visibleGroups(actor).includes(group)
          ? group.condition(actor, sla)
          : Prisma.sql`FALSE`,
        order: Prisma.sql`o.payment_verified_at ASC NULLS LAST, o.order_number ASC`,
        fullAccessOnly: false
      }
    : query.reason
      ? {
          // A group whose slice has not shipped yet is empty.
          where: Prisma.sql`FALSE`,
          order: Prisma.sql`o.order_number ASC`,
          fullAccessOnly: false
        }
      : VIEWS[query.view];
  if (view.fullAccessOnly && !canViewAllOrders(actor.permissions)) {
    throw new DomainError(
      "FORBIDDEN",
      "You do not have permission to perform this action.",
      403
    );
  }
  const conditions: Prisma.Sql[] = [staffOrderScope(actor), view.where];
  if (query.q) {
    const text = escapeLike(query.q);
    conditions.push(
      Prisma.sql`(o.order_number ILIKE ${text + "%"} OR o.recipient_name ILIKE ${"%" + text + "%"} OR o.tracking_number = ${query.q})`
    );
  }
  if (query.phone !== undefined) {
    // The route has already checked order.address.read and the rate limit.
    conditions.push(
      Prisma.sql`o.phone_normalized = ${normalizePhone(query.phone)}`
    );
  }
  const where = Prisma.join(conditions, " AND ");
  const offset = (query.page - 1) * query.page_size;
  const [rows, counted] = await Promise.all([
    prisma.$queryRaw<Row[]>(Prisma.sql`
      SELECT ${columns(actor, sla)} FROM orders o
       WHERE ${where}
       ORDER BY ${view.order}
       LIMIT ${query.page_size} OFFSET ${offset}`),
    prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
      SELECT count(*)::int AS total FROM orders o WHERE ${where}`)
  ]);
  return {
    items: rows.map(toRow),
    page: query.page,
    page_size: query.page_size,
    total: counted[0]?.total ?? 0
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The open address change request on an order, for the Owner and Admin detail
 * (`order.address.update`). The side-by-side review reads it from here.
 */
async function openAddressRequest(
  orderId: string
): Promise<StaffOrder["address_request"]> {
  const rows = await prisma.$queryRaw<
    Array<{
      id: string;
      order_number: string;
      customer_name: string;
      lifecycle_status: StaffOrderRow["lifecycle_status"];
      order_version: number;
      current_address: string;
      proposed_address: string;
      steps_done: number;
      requested_by_name: string;
      created_at: Date;
    }>
  >`SELECT r.id, o.order_number, o.recipient_name AS customer_name,
           o.lifecycle_status, o.order_version, o.delivery_address AS current_address,
           r.proposed_address,
           (SELECT count(*)::int FROM checklist_steps c
             WHERE c.order_id = o.id AND c.is_completed) AS steps_done,
           u.name AS requested_by_name, r.created_at
      FROM address_change_requests r
      JOIN orders o ON o.id = r.order_id
      JOIN users u ON u.id = r.requested_by
     WHERE r.order_id = ${orderId}::uuid AND r.status = 'OPEN'`;
  const row = rows[0];
  if (!row) return null;
  return {
    id: row.id,
    order_id: orderId,
    order_number: row.order_number,
    customer_name: row.customer_name,
    lifecycle_status: row.lifecycle_status,
    order_version: row.order_version,
    status: "OPEN",
    current_address: row.current_address,
    proposed_address: row.proposed_address,
    previous_address: null,
    steps_done: row.steps_done,
    requested_by_name: row.requested_by_name,
    decision_reason: null,
    decided_by_name: null,
    created_at: row.created_at.toISOString(),
    decided_at: null
  };
}

/**
 * Null when the order does not exist or is outside the actor's scope.
 * `includeHeld` is for the response to a checklist or dispatch action that
 * committed just before a customer's address request put the order on hold.
 */
export async function getStaffOrder(
  actor: StaffActor,
  id: string,
  options: { includeHeld?: boolean } = {}
): Promise<StaffOrder | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const sla = (await getOperationsSettings()).sla_unstarted_hours;
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT ${columns(actor, sla)} FROM orders o
     WHERE o.id = ${id}::uuid AND ${staffOrderScope(actor, options)}`);
  const row = rows[0];
  if (!row) return null;
  const canViewAll = canViewAllOrders(actor.permissions);
  const [items, steps, events, notes] = await Promise.all([
    prisma.orderItem.findMany({
      where: { orderId: row.id },
      orderBy: { productTitle: "asc" },
      select: {
        id: true,
        productId: true,
        productTitle: true,
        productSku: true,
        quantity: true,
        unitPricePkr: true,
        lineTotalPkr: true
      }
    }),
    prisma.$queryRaw<
      Array<{
        step_number: number;
        is_completed: boolean;
        completed_at: Date | null;
        completed_by_name: string | null;
      }>
    >`SELECT c.step_number, c.is_completed, c.completed_at, u.name AS completed_by_name
        FROM checklist_steps c LEFT JOIN users u ON u.id = c.completed_by
       WHERE c.order_id = ${row.id}::uuid ORDER BY c.step_number`,
    // Payment events are for Owner and Admin only.
    canViewAll
      ? prisma.paymentEvent.findMany({
          where: { orderId: row.id },
          orderBy: [{ receivedAt: "desc" }, { id: "desc" }],
          take: 50
        })
      : Promise.resolve([]),
    prisma.$queryRaw<
      Array<{ id: string; author_name: string; body: string; created_at: Date }>
    >`SELECT n.id, u.name AS author_name, n.body, n.created_at
        FROM order_notes n JOIN users u ON u.id = n.author_id
       WHERE n.order_id = ${row.id}::uuid ORDER BY n.created_at, n.id`
  ]);
  const canReadAddress = hasPermission(actor.permissions, "order.address.read");
  const addressRequest = hasPermission(
    actor.permissions,
    "order.address.update"
  )
    ? await openAddressRequest(row.id)
    : null;
  const states = await stockStates(
    prisma,
    items.map((item) => item.productId)
  );
  return {
    ...toRow(row),
    checklist_epoch: row.checklist_epoch,
    address_request: addressRequest,
    exception_notes: notes.map((note) => ({
      id: note.id,
      author_name: note.author_name,
      body: note.body,
      created_at: note.created_at.toISOString()
    })),
    payment_reference: canViewAll ? row.payment_reference : null,
    payment_events: events.map((event) => ({
      id: event.id,
      provider: event.provider,
      provider_event_id: event.providerEventId,
      amount_pkr: event.amount?.toFixed(2) ?? null,
      currency: event.currency,
      status: event.status as "APPLIED" | "REJECTED",
      reason: event.reason as StaffOrder["payment_events"][number]["reason"],
      received_at: event.receivedAt.toISOString(),
      reviewed_at: event.reviewedAt?.toISOString() ?? null
    })),
    external_reference: row.external_reference,
    order_version: row.order_version,
    recipient_phone: canReadAddress ? row.recipient_phone : null,
    delivery_address: canReadAddress ? row.delivery_address : null,
    note: row.order_note,
    subtotal_pkr: row.subtotal_pkr.toFixed(2),
    delivery_charge_pkr: row.delivery_charge_pkr.toFixed(2),
    dispatched_at: row.dispatched_at?.toISOString() ?? null,
    delivered_at: row.delivered_at?.toISOString() ?? null,
    cancelled_at: row.cancelled_at?.toISOString() ?? null,
    cancellation_reason: row.cancellation_reason,
    items: items.map((item) => ({
      id: item.id,
      product_id: item.productId,
      stock_state: states.get(item.productId) ?? "OK",
      product_title: item.productTitle,
      product_sku: item.productSku,
      quantity: item.quantity,
      unit_price: item.unitPricePkr.toFixed(2),
      line_total: item.lineTotalPkr.toFixed(2)
    })),
    checklist: steps.map((step) => ({
      step_number: step.step_number,
      is_completed: step.is_completed,
      completed_at: step.completed_at?.toISOString() ?? null,
      completed_by_name: step.completed_by_name
    }))
  };
}

/** Counts for the Needs attention groups the actor may see, in group order. */
export async function getAttentionSummary(
  actor: StaffActor
): Promise<{ groups: AttentionGroup[] }> {
  const sla = (await getOperationsSettings()).sla_unstarted_hours;
  const groups = await Promise.all(
    visibleGroups(actor).map(async (group) => {
      const counted = await prisma.$queryRaw<
        Array<{ total: number }>
      >(Prisma.sql`
        SELECT count(*)::int AS total FROM orders o
         WHERE ${staffOrderScope(actor)} AND ${group.condition(actor, sla)}`);
      return { reason: group.reason, count: counted[0]?.total ?? 0 };
    })
  );
  return { groups };
}

const TIMELINE_LABELS: Record<string, string> = {
  ORDER_CREATED: "Order placed",
  PAYMENT_VERIFIED: "Payment verified (gateway)",
  PAYMENT_VERIFIED_MANUAL: "Payment confirmed manually",
  PAYMENT_REJECTED: "Payment event rejected",
  PAYMENT_EVENT_REVIEWED: "Payment event reviewed",
  CHECKLIST_STEP_COMPLETED: "Checklist step completed",
  CHECKLIST_STEP_UNDONE: "Checklist step undone",
  ORDER_NOTE_ADDED: "Note added",
  ORDER_DISPATCHED: "Dispatched",
  ORDER_DELIVERED: "Delivered",
  ORDER_CANCELLED: "Cancelled",
  ADDRESS_CHANGE_VOIDED: "Address change closed by the cancellation",
  OFFLINE_ACTION_REJECTED: "Offline action rejected",
  ADDRESS_CHANGE_REQUESTED: "Customer asked to change the address",
  ADDRESS_CHANGE_APPLIED: "Address change applied",
  ADDRESS_CHANGE_DECLINED: "Address change declined",
  CHECKLIST_RESET: "Checklist reset by the address change",
  REFUND_SUBMITTED: "Refund application submitted",
  REFUND_REVIEWED: "Refund application reviewed",
  REFUND_PAID_OUTSIDE_RECORDED: "Recorded as paid outside OrderFlow"
};
const REFUND_REVIEW_LABELS: Record<string, string> = {
  UNDER_REVIEW: "Refund application under review",
  APPROVED_MANUALLY: "Refund application approved manually",
  DECLINED: "Refund application declined",
  CLOSED: "Refund application closed"
};
const OWNER_ADMIN_EVENTS = new Set([
  "PAYMENT_REJECTED",
  "PAYMENT_EVENT_REVIEWED",
  "OFFLINE_ACTION_REJECTED",
  "ADDRESS_CHANGE_REQUESTED",
  "ADDRESS_CHANGE_DECLINED",
  "ADDRESS_CHANGE_VOIDED"
]);

/** What happened to an order, oldest first. Null when it is outside the scope. */
export async function getOrderTimeline(
  actor: StaffActor,
  id: string
): Promise<{
  items: Array<{
    at: string;
    kind: string;
    label: string;
    actor_name: string | null;
  }>;
} | null> {
  if (!UUID_PATTERN.test(id)) return null;
  const visible = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT o.id FROM orders o WHERE o.id = ${id}::uuid AND ${staffOrderScope(actor)}`);
  if (!visible[0]) return null;
  const types = Object.keys(TIMELINE_LABELS).filter(
    (type) =>
      canViewAllOrders(actor.permissions) || !OWNER_ADMIN_EVENTS.has(type)
  );
  const rows = await prisma.$queryRaw<
    Array<{
      created_at: Date;
      event_type: string;
      details: {
        step_number?: number;
        tracking_number?: string;
        to_status?: string;
      } | null;
      actor_name: string | null;
      note_body: string | null;
    }>
  >(Prisma.sql`
    SELECT a.created_at, a.event_type, a.details, u.name AS actor_name, n.body AS note_body
      FROM audit_events a
      LEFT JOIN users u ON u.id = a.actor_id
      LEFT JOIN order_notes n
             ON a.event_type = 'ORDER_NOTE_ADDED' AND n.id::text = a.details ->> 'note_id'
     WHERE a.details ->> 'order_id' = ${id}
       AND a.event_type IN (${Prisma.join(types)})
     ORDER BY a.created_at, a.id`);
  return {
    items: rows.map((row) => {
      const base =
        row.event_type === "REFUND_REVIEWED" && row.details?.to_status
          ? (REFUND_REVIEW_LABELS[row.details.to_status] ??
            "Refund application reviewed")
          : (TIMELINE_LABELS[row.event_type] ?? row.event_type);
      const step = row.details?.step_number;
      const tracking = row.details?.tracking_number;
      const label =
        row.event_type === "ORDER_NOTE_ADDED" && row.note_body
          ? `${base}: ${row.note_body}`
          : tracking
            ? `${base}, tracking ${tracking}`
            : step
              ? `${base}: step ${step}`
              : base;
      return {
        at: row.created_at.toISOString(),
        kind: row.event_type,
        label,
        actor_name: row.actor_name
      };
    })
  };
}
