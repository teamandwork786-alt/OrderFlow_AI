import { OfflineNote, useIsOnline } from "./offline-note.js";
import { useState, type FormEvent } from "react";
import type { PaymentMethod, StaffOrder } from "@orderflow/shared";
import {
  useConfirmPayment,
  useReviewPaymentEvent
} from "../controller/payments.js";
import { formatPkr, parseMoney } from "../model/money.js";
import { PAYMENT_REASON_LABEL, paymentMethodLabel } from "./order-labels.js";

const METHODS: PaymentMethod[] = [
  "BANK_TRANSFER",
  "RAAST",
  "MOBILE_WALLET",
  "CASH"
];

/**
 * Payment facts on the staff detail. Owner and Admin (payment.confirm) can
 * confirm a payment received outside the gateway and see the payment events;
 * staff profiles only see the method.
 */
export function PaymentSection({
  order,
  canConfirm,
  canReview
}: {
  order: StaffOrder;
  canConfirm: boolean;
  canReview: boolean;
}) {
  return (
    <section aria-labelledby="payment-heading" className="payment-section">
      <h3 id="payment-heading">Payment</h3>
      <dl className="detail-facts">
        <div>
          <dt>Method</dt>
          <dd>
            {order.payment_method
              ? paymentMethodLabel(order.payment_method)
              : "Not paid yet"}
          </dd>
        </div>
        {order.payment_reference && (
          <div>
            <dt>Reference</dt>
            <dd>{order.payment_reference}</dd>
          </div>
        )}
        {order.payment_verified_at && (
          <div>
            <dt>Verified</dt>
            <dd>{new Date(order.payment_verified_at).toLocaleString()}</dd>
          </div>
        )}
      </dl>
      {canConfirm && order.lifecycle_status === "PENDING_PAYMENT" && (
        <ConfirmPaymentForm order={order} />
      )}
      {order.payment_events.length > 0 && (
        <PaymentEvents order={order} canReview={canReview} />
      )}
    </section>
  );
}

function ConfirmPaymentForm({ order }: { order: StaffOrder }) {
  const online = useIsOnline();
  const confirm = useConfirmPayment(order.id);
  const [method, setMethod] = useState<PaymentMethod>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const problem = confirm.error as (Error & { code?: string }) | null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (confirm.isPending) return;
    confirm.mutate({
      expectedVersion: order.order_version,
      method,
      reference: reference.trim()
    });
  };

  return (
    <form className="admin-form" onSubmit={submit} aria-label="Confirm payment">
      <p className="hint">
        Use this when the customer paid outside the gateway. Enter the transfer
        or receipt reference. Never type a card number.
      </p>
      <div className="admin-fields">
        <label htmlFor="cp-method">
          Payment method
          <select
            id="cp-method"
            value={method}
            onChange={(e) => setMethod(e.target.value as PaymentMethod)}
          >
            {METHODS.map((value) => (
              <option key={value} value={value}>
                {paymentMethodLabel(value)}
              </option>
            ))}
          </select>
        </label>
        <label htmlFor="cp-reference">
          Reference
          <input
            id="cp-reference"
            value={reference}
            maxLength={100}
            required
            autoComplete="off"
            onChange={(e) => setReference(e.target.value)}
          />
        </label>
      </div>
      {problem && (
        <p className="form-error" role="alert">
          {problem.code === "VALIDATION_FAILED"
            ? "Enter a transfer or receipt reference (not a card number), up to 100 characters."
            : problem.message}
        </p>
      )}
      <button
        className="button button-primary"
        type="submit"
        disabled={!online || confirm.isPending || reference.trim() === ""}
      >
        {confirm.isPending ? "Confirming…" : "Confirm payment"}
      </button>
      <OfflineNote what="Confirming a payment" />
    </form>
  );
}

function PaymentEvents({
  order,
  canReview
}: {
  order: StaffOrder;
  canReview: boolean;
}) {
  const review = useReviewPaymentEvent(order.id);
  return (
    <>
      <h4>Payment events</h4>
      <div className="table-scroll">
        <table className="detail-table">
          <thead>
            <tr>
              <th scope="col">Received</th>
              <th scope="col">Amount</th>
              <th scope="col">Result</th>
              <th scope="col">Review</th>
            </tr>
          </thead>
          <tbody>
            {order.payment_events.map((event) => (
              <tr key={event.id}>
                <td>{new Date(event.received_at).toLocaleString()}</td>
                <td>
                  {event.amount_pkr
                    ? formatPkr(parseMoney(event.amount_pkr))
                    : "-"}{" "}
                  <span className="hint-inline">{event.currency}</span>
                </td>
                <td>
                  <span
                    className={
                      event.status === "APPLIED"
                        ? "pill pill-ok"
                        : "pill pill-bad"
                    }
                  >
                    {event.status === "APPLIED" ? "Applied" : "Rejected"}
                  </span>
                  {event.reason && (
                    <span className="hint-inline">
                      {" "}
                      {PAYMENT_REASON_LABEL[event.reason] ?? event.reason}
                    </span>
                  )}
                </td>
                <td>
                  {event.status !== "REJECTED" ? (
                    "-"
                  ) : event.reviewed_at ? (
                    `Reviewed ${new Date(event.reviewed_at).toLocaleString()}`
                  ) : canReview ? (
                    <button
                      type="button"
                      className="button button-outline"
                      disabled={review.isPending}
                      onClick={() => review.mutate(event.id)}
                    >
                      Mark as reviewed
                    </button>
                  ) : (
                    "Not reviewed"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {review.isError && (
        <p className="form-error" role="alert">
          The review could not be saved. Refresh and try again.
        </p>
      )}
    </>
  );
}
