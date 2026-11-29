import { Link, useSearchParams } from "react-router-dom";
import { hasPermission, orderStage, type StaffOrder } from "@orderflow/shared";
import { useCurrentUser } from "../controller/auth.js";
import { useStaffOrder } from "../controller/orders.js";
import { formatPkr, parseMoney } from "../model/money.js";
import {
  LIFECYCLE_LABEL,
  PAYMENT_LABEL,
  lifecyclePillClass,
  paymentPillClass
} from "./order-labels.js";
import { StageTracker } from "./stage-pipeline.js";
import { AddressRequestSection } from "./address-request-section.js";
import { CancelSection } from "./cancel-section.js";
import { ChecklistSection } from "./checklist-section.js";
import { DispatchSection } from "./dispatch-section.js";
import { NotesSection } from "./notes-section.js";
import { PaymentSection } from "./payment-section.js";
import { RefundSection } from "./refund-section.js";
import { StockReport } from "./stock-report.js";
import { TimelineSection } from "./timeline-section.js";

/**
 * The right pane of Orders: facts, items, payment (1F), the checklist, notes
 * and timeline (2A).
 */
export function OrderDetailPanel({ orderId }: { orderId: string }) {
  const order = useStaffOrder(orderId);
  const [params] = useSearchParams();
  const permissions = useCurrentUser().data?.permissions ?? [];
  const data = order.data;
  return (
    <section className="detail-pane" aria-labelledby="detail-heading">
      <Link
        className="detail-back"
        to={{ pathname: "/orders", search: params.toString() }}
      >
        Back to the queue
      </Link>
      {order.isPending && (
        <p className="status-message" role="status">
          Loading order…
        </p>
      )}
      {order.isError && !data && (
        <p className="form-error" role="alert">
          This order could not be opened. It may not exist or you may not have
          access to it.
        </p>
      )}
      {order.isError && data && (
        <p className="form-error" role="alert" data-testid="order-on-hold">
          On hold: this order is no longer available to you. If the customer
          asked to change the address, an Owner or Admin must decide it first;
          the order returns to the queue afterwards.
        </p>
      )}
      {data && (
        <>
          <header className="detail-head">
            <h2 id="detail-heading">{data.order_number}</h2>
            <div className="queue-row-status">
              <span className={paymentPillClass(data.payment_status)}>
                {PAYMENT_LABEL[data.payment_status]}
              </span>
              <span className={lifecyclePillClass(data.lifecycle_status)}>
                {LIFECYCLE_LABEL[data.lifecycle_status]}
              </span>
              {data.source === "MANUAL" && (
                <span className="pill pill-quiet">Manual order</span>
              )}
            </div>
          </header>
          <StageTracker
            stage={orderStage(data.lifecycle_status, data.completed_steps)}
          />
          <dl className="detail-facts">
            <div>
              <dt>Customer</dt>
              <dd>{data.customer_name}</dd>
            </div>
            {data.recipient_phone !== null && (
              <div>
                <dt>Phone</dt>
                <dd>{data.recipient_phone}</dd>
              </div>
            )}
            {data.delivery_address !== null && (
              <div>
                <dt>Delivery address</dt>
                <dd>{data.delivery_address}</dd>
              </div>
            )}
            {data.external_reference && (
              <div>
                <dt>Reference</dt>
                <dd>{data.external_reference}</dd>
              </div>
            )}
            {data.note && (
              <div>
                <dt>Order note</dt>
                <dd>{data.note}</dd>
              </div>
            )}
            <div>
              <dt>Placed</dt>
              <dd>{new Date(data.created_at).toLocaleString()}</dd>
            </div>
          </dl>

          {data.lifecycle_status === "CANCELLED" &&
            !hasPermission(permissions, "order.cancel") && (
              <p
                className="status-message"
                role="status"
                data-testid="cancelled-note"
              >
                <strong>This order was cancelled.</strong>
                {data.cancellation_reason
                  ? ` Reason: ${data.cancellation_reason}`
                  : ""}
              </p>
            )}

          {hasPermission(permissions, "order.address.update") && (
            <AddressRequestSection order={data} />
          )}

          <h3>Items</h3>
          <div className="table-scroll">
            <table className="detail-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Qty</th>
                  <th scope="col">Price</th>
                  <th scope="col">Line total</th>
                  <th scope="col">Stock</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr key={item.product_sku}>
                    <td>
                      {item.product_title}
                      <span className="hint-inline"> {item.product_sku}</span>
                    </td>
                    <td>{item.quantity}</td>
                    <td>{formatPkr(parseMoney(item.unit_price))}</td>
                    <td>{formatPkr(parseMoney(item.line_total))}</td>
                    <td>
                      <StockCell
                        item={item}
                        orderId={data.id}
                        canReport={
                          hasPermission(permissions, "product.stock.report") &&
                          (data.lifecycle_status === "PAID" ||
                            data.lifecycle_status === "PREPARING")
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="detail-totals">
            Subtotal {formatPkr(parseMoney(data.subtotal_pkr))}. Delivery{" "}
            {formatPkr(parseMoney(data.delivery_charge_pkr))}.{" "}
            <strong>Total {formatPkr(parseMoney(data.total_pkr))}</strong>
          </p>

          <PaymentSection
            order={data}
            canConfirm={hasPermission(permissions, "payment.confirm")}
            canReview={hasPermission(permissions, "system.manage")}
          />

          <ChecklistSection order={data} />
          <DispatchSection
            order={data}
            canDispatch={hasPermission(permissions, "dispatch.create")}
            canDeliver={hasPermission(permissions, "delivery.confirm")}
          />
          {hasPermission(permissions, "order.cancel") && (
            <CancelSection order={data} />
          )}
          {hasPermission(permissions, "refund.read") && (
            <RefundSection order={data} />
          )}
          <NotesSection
            order={data}
            canRecord={hasPermission(permissions, "order.exception.record")}
          />
          <TimelineSection orderId={data.id} />
        </>
      )}
    </section>
  );
}

function StockCell({
  item,
  orderId,
  canReport
}: {
  item: StaffOrder["items"][number];
  orderId: string;
  canReport: boolean;
}) {
  if (item.stock_state === "OUT_OF_STOCK") {
    return <span className="pill pill-bad">Out of stock</span>;
  }
  if (item.stock_state === "HELD") {
    return (
      <span className="pill pill-bad">Held: report waiting for review</span>
    );
  }
  if (!canReport) return <span className="hint-inline">In stock</span>;
  return (
    <StockReport
      productId={item.product_id}
      title={item.product_title}
      orderId={orderId}
    />
  );
}
