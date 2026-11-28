import { Link, useSearchParams } from "react-router-dom";
import { hasPermission } from "@orderflow/shared";
import { useCurrentUser } from "../controller/auth.js";
import { useStaffOrder } from "../controller/orders.js";
import { formatPkr, parseMoney } from "../model/money.js";
import {
  CHECKLIST_STEPS,
  LIFECYCLE_LABEL,
  PAYMENT_LABEL,
  lifecyclePillClass,
  paymentPillClass
} from "./order-labels.js";
import { PaymentSection } from "./payment-section.js";

/**
 * The right pane of Orders. Slice 1F adds the payment section; Slice 2A adds
 * the checklist actions, notes and timeline.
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
      {order.isError && (
        <p className="form-error" role="alert">
          This order could not be opened. It may not exist or you may not have
          access to it.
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

          <h3>Items</h3>
          <div className="table-scroll">
            <table className="detail-table">
              <thead>
                <tr>
                  <th scope="col">Product</th>
                  <th scope="col">Qty</th>
                  <th scope="col">Price</th>
                  <th scope="col">Line total</th>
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

          <h3>Checklist</h3>
          <p className="hint">
            {data.completed_steps} of 5 steps done.
            {data.payment_status === "AWAITING_PAYMENT" &&
              " Steps start once payment is verified."}
          </p>
          <ol className="detail-steps">
            {CHECKLIST_STEPS.map((label, index) => {
              const step = data.checklist.find(
                (entry) => entry.step_number === index + 1
              );
              return (
                <li key={label}>
                  <span>{label}</span>{" "}
                  <span
                    className={
                      step?.is_completed ? "pill pill-ok" : "pill pill-quiet"
                    }
                  >
                    {step?.is_completed ? "Done" : "Not done"}
                  </span>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
