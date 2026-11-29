import { Prisma } from "@prisma/client";
import type { CustomerAddressRequest, CustomerOrder } from "@orderflow/shared";
import { paymentCheckoutUrl } from "../../integrations/payment/index.js";
import { getAddressChangeWindowHours } from "../settings/index.js";

export interface CustomerRequestRow {
  status: CustomerAddressRequest["status"];
  proposed_address: string;
  decision_reason: string | null;
  created_at: Date;
  decided_at: Date | null;
}

export function toCustomerAddressRequest(
  row: CustomerRequestRow
): CustomerAddressRequest {
  return {
    status: row.status,
    proposed_address: row.proposed_address,
    decision_reason: row.decision_reason,
    created_at: row.created_at.toISOString(),
    decided_at: row.decided_at?.toISOString() ?? null
  };
}

type AddressState = Map<
  string,
  { request: CustomerAddressRequest | null; allowed: boolean }
>;

/**
 * The latest address change request per order and whether a new one may be
 * filed now (before dispatch, inside the window, none open). The caller has
 * already limited the order numbers to the customer's own orders.
 */
async function addressStateForOrders(
  transaction: Prisma.TransactionClient,
  orderNumbers: readonly string[]
): Promise<AddressState> {
  const result: AddressState = new Map();
  if (orderNumbers.length === 0) return result;
  const hours = await getAddressChangeWindowHours(transaction);
  const rows = await transaction.$queryRaw<
    Array<
      CustomerRequestRow & {
        order_number: string;
        has_request: boolean;
        allowed: boolean;
      }
    >
  >(Prisma.sql`
    SELECT o.order_number,
           (o.lifecycle_status IN ('PENDING_PAYMENT', 'PAID', 'PREPARING')
             AND NOT o.has_pending_address_request
             AND now() < o.created_at + make_interval(hours => ${hours}::int)) AS allowed,
           (r.id IS NOT NULL) AS has_request,
           r.status, r.proposed_address, r.decision_reason, r.created_at, r.decided_at
      FROM orders o
      LEFT JOIN LATERAL (
        SELECT * FROM address_change_requests x
         WHERE x.order_id = o.id ORDER BY x.created_at DESC, x.id DESC LIMIT 1
      ) r ON TRUE
     WHERE o.order_number IN (${Prisma.join(orderNumbers)})`);
  for (const row of rows) {
    result.set(row.order_number, {
      allowed: row.allowed,
      request: row.has_request ? toCustomerAddressRequest(row) : null
    });
  }
  return result;
}

/**
 * Customer reads (AGENTS 5.9): every query filters customer_user_id = actor
 * in SQL and returns the customer DTO only. Never reuse for staff routes.
 */
const orderSelect = {
  id: true,
  orderNumber: true,
  lifecycleStatus: true,
  trackingNumber: true,
  createdAt: true,
  subtotalPkr: true,
  deliveryChargePkr: true,
  totalPkr: true,
  recipientName: true,
  recipientPhone: true,
  deliveryAddress: true,
  orderNote: true,
  items: {
    orderBy: { productTitle: "asc" },
    select: {
      productTitle: true,
      productSku: true,
      quantity: true,
      unitPricePkr: true,
      lineTotalPkr: true
    }
  }
} satisfies Prisma.OrderSelect;

type OrderRow = Prisma.OrderGetPayload<{ select: typeof orderSelect }>;

function toDto(row: OrderRow, addresses: AddressState): CustomerOrder {
  const address = addresses.get(row.orderNumber);
  return {
    order_number: row.orderNumber,
    lifecycle_status: row.lifecycleStatus as CustomerOrder["lifecycle_status"],
    created_at: row.createdAt.toISOString(),
    subtotal_pkr: row.subtotalPkr.toFixed(2),
    delivery_charge_pkr: row.deliveryChargePkr.toFixed(2),
    total_pkr: row.totalPkr.toFixed(2),
    recipient_name: row.recipientName,
    recipient_phone: row.recipientPhone,
    delivery_address: row.deliveryAddress,
    note: row.orderNote,
    tracking_number: row.trackingNumber,
    address_request: address?.request ?? null,
    address_change_allowed: address?.allowed ?? false,
    checkout_url:
      row.lifecycleStatus === "PENDING_PAYMENT"
        ? paymentCheckoutUrl(row.orderNumber)
        : null,
    items: row.items.map((item) => ({
      product_title: item.productTitle,
      product_sku: item.productSku,
      quantity: item.quantity,
      unit_price: item.unitPricePkr.toFixed(2),
      line_total: item.lineTotalPkr.toFixed(2)
    }))
  };
}

export async function getOwnOrderById(
  transaction: Prisma.TransactionClient,
  customerId: string,
  orderId: string
): Promise<CustomerOrder | null> {
  const row = await transaction.order.findFirst({
    where: { id: orderId, customerUserId: customerId },
    select: orderSelect
  });
  return row
    ? toDto(row, await addressStateForOrders(transaction, [row.orderNumber]))
    : null;
}

export async function getOwnOrderByNumber(
  transaction: Prisma.TransactionClient,
  customerId: string,
  orderNumber: string
): Promise<CustomerOrder | null> {
  const row = await transaction.order.findFirst({
    where: { orderNumber, customerUserId: customerId },
    select: orderSelect
  });
  return row
    ? toDto(row, await addressStateForOrders(transaction, [row.orderNumber]))
    : null;
}

export async function listOwnOrders(
  transaction: Prisma.TransactionClient,
  customerId: string,
  page: number,
  pageSize: number
): Promise<{ items: CustomerOrder[]; total: number }> {
  const where = { customerUserId: customerId };
  const [rows, total] = await Promise.all([
    transaction.order.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { orderNumber: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: orderSelect
    }),
    transaction.order.count({ where })
  ]);
  const addresses = await addressStateForOrders(
    transaction,
    rows.map((row) => row.orderNumber)
  );
  return { items: rows.map((row) => toDto(row, addresses)), total };
}
