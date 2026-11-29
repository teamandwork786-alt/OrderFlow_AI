import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { REFUND_LABEL, type StaffOrder } from "@orderflow/shared";
import { useOrderRefunds, useSubmitRefund } from "../controller/refunds.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";
import { refundStatusText } from "./refund-labels.js";

const ERROR_TEXT: Record<string, string> = {
  REFUND_APPLICATION_EXISTS:
    "This order already has an open refund application. It is shown above.",
  REFUND_NOT_ALLOWED:
    "A refund application needs a paid order that was dispatched, delivered or cancelled.",
  REFUND_LINE_INVALID:
    "A line asks for more than was ordered. Check the quantities."
};

function problemText(error: unknown): string {
  const problem = error as Error & { code?: string };
  return (problem.code && ERROR_TEXT[problem.code]) || problem.message;
}

const ELIGIBLE = new Set(["DISPATCHED", "DELIVERED", "CANCELLED"]);

/**
 * Refund applications for one order (FR-11): the applications already recorded
 * and, when the order qualifies, a form to record another. Recording changes
 * nothing about the order and no money moves.
 */
export function RefundSection({ order }: { order: StaffOrder }) {
  const eligible =
    ELIGIBLE.has(order.lifecycle_status) && order.payment_method !== null;
  const existing = useOrderRefunds(order.id, eligible);
  const submit = useSubmitRefund(order.id);
  const online = useIsOnline();
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [recorded, setRecorded] = useState<string | null>(null);

  if (!eligible) return null;
  const items = existing.data?.items ?? [];
  const open = items.find(
    (item) => item.status === "SUBMITTED" || item.status === "UNDER_REVIEW"
  );

  const lines = order.items
    .map((item) => ({
      order_item_id: item.id,
      quantity: Number.parseInt(quantities[item.id] ?? "0", 10) || 0
    }))
    .filter((line) => line.quantity > 0);
  const overAsked = order.items.some((item) => {
    const asked = Number.parseInt(quantities[item.id] ?? "0", 10) || 0;
    return asked > item.quantity || asked < 0;
  });
  const ready = lines.length > 0 && reason.trim().length > 0 && !overAsked;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!ready) return;
    submit.mutate(
      { reason: reason.trim(), note: note.trim(), lines },
      {
        onSuccess: (created) => {
          setRecorded(created.application_number);
          setQuantities({});
          setReason("");
          setNote("");
        }
      }
    );
  };

  return (
    <section className="refund-section" aria-labelledby="refund-heading">
      <h3 id="refund-heading">Refund applications</h3>
      <p className="hint refund-label" data-testid="refund-label">
        {REFUND_LABEL}
      </p>
      {items.length > 0 && (
        <ul className="refund-mini-list">
          {items.map((item) => (
            <li key={item.id} data-testid="order-refund">
              <strong>{item.application_number}</strong>{" "}
              <span className="pill pill-quiet">
                {refundStatusText(item.status)}
              </span>
              {item.paid_outside && (
                <span className="pill pill-ok">
                  Recorded as paid outside OrderFlow
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      {items.length > 0 && (
        <p>
          <Link to="/refunds">Open Refund Applications</Link>
        </p>
      )}
      {recorded && (
        <p
          className="status-message"
          role="status"
          data-testid="refund-recorded"
        >
          Application {recorded} was recorded. An Owner or Admin will review it.
        </p>
      )}
      {open ? (
        <p className="hint">
          Application {open.application_number} is still open, so another one
          cannot be added until it is decided.
        </p>
      ) : (
        <form
          className="refund-form"
          aria-label={`Refund application for ${order.order_number}`}
          onSubmit={onSubmit}
        >
          <fieldset>
            <legend>
              Items to include (quantity, up to the amount ordered)
            </legend>
            {order.items.map((item) => (
              <label key={item.id} className="refund-line">
                <span>
                  {item.product_title}
                  <span className="hint-inline">
                    {" "}
                    {item.product_sku}, ordered {item.quantity}
                  </span>
                </span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={item.quantity}
                  step={1}
                  value={quantities[item.id] ?? ""}
                  placeholder="0"
                  aria-label={`Quantity of ${item.product_title}`}
                  onChange={(event) =>
                    setQuantities((current) => ({
                      ...current,
                      [item.id]: event.target.value
                    }))
                  }
                />
              </label>
            ))}
          </fieldset>
          <label htmlFor="refund-reason">
            Reason (required)
            <input
              id="refund-reason"
              type="text"
              value={reason}
              maxLength={200}
              required
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <label htmlFor="refund-note">
            Note (optional)
            <textarea
              id="refund-note"
              rows={2}
              value={note}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {overAsked && (
            <p className="form-error" role="alert">
              A quantity is above what was ordered.
            </p>
          )}
          {submit.error && (
            <p className="form-error" role="alert">
              {problemText(submit.error)}
            </p>
          )}
          <button
            type="submit"
            className="button"
            disabled={!online || submit.isPending || !ready}
          >
            {submit.isPending ? "Recording…" : "Record refund application"}
          </button>
          <OfflineNote what="Recording a refund application" />
        </form>
      )}
    </section>
  );
}
