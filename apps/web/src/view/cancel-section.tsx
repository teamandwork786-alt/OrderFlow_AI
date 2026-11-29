import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StaffOrder } from "@orderflow/shared";
import { useCancelOrder } from "../controller/cancel.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";

const ERROR_TEXT: Record<string, string> = {
  ORDER_VERSION_CONFLICT:
    "The order changed while you were looking at it. It has been reloaded; check it and try again.",
  INVALID_LIFECYCLE:
    "This order has already been sent or cancelled, so it cannot be cancelled now."
};

function problemText(error: unknown): string {
  const problem = error as Error & { code?: string };
  return (problem.code && ERROR_TEXT[problem.code]) || problem.message;
}

/**
 * Cancel before dispatch (FR-09), for Owner and Admin. A confirmation dialog
 * asks for the reason and says what cancelling does and does not do. A
 * cancelled order shows its reason and time instead.
 */
export function CancelSection({ order }: { order: StaffOrder }) {
  const cancelled = order.lifecycle_status === "CANCELLED";
  const cancellable =
    order.lifecycle_status === "PENDING_PAYMENT" ||
    order.lifecycle_status === "PAID" ||
    order.lifecycle_status === "PREPARING";
  const online = useIsOnline();
  const cancel = useCancelOrder(order);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  const close = () => {
    setOpen(false);
    setReason("");
    cancel.reset();
    opener.current?.focus();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!reason.trim()) return;
    cancel.mutate(reason.trim(), { onSuccess: () => setOpen(false) });
  };

  if (cancelled) {
    return (
      <section
        className="cancel-section"
        aria-labelledby="cancel-heading"
        data-testid="cancelled-note"
      >
        <h3 id="cancel-heading">Cancelled</h3>
        <p className="status-message" role="status">
          <strong>This order was cancelled</strong>
          {order.cancelled_at
            ? ` on ${new Date(order.cancelled_at).toLocaleString()}`
            : ""}
          . It is closed for good.
        </p>
        {order.cancellation_reason && (
          <p className="hint">Reason: {order.cancellation_reason}</p>
        )}
      </section>
    );
  }
  if (!cancellable) return null;

  const paid = order.lifecycle_status !== "PENDING_PAYMENT";
  return (
    <section className="cancel-section" aria-labelledby="cancel-heading">
      <h3 id="cancel-heading">Cancel order</h3>
      <p className="hint">
        Possible until the order is dispatched. Cancelling cannot be undone.
      </p>
      <button
        ref={opener}
        type="button"
        className="button button-danger"
        disabled={!online}
        onClick={() => setOpen(true)}
      >
        Cancel order
      </button>
      <OfflineNote what="Cancelling an order" />
      <dialog
        ref={dialog}
        className="cancel-dialog"
        aria-labelledby="cancel-dialog-heading"
        onClose={() => {
          if (open) close();
        }}
        onCancel={() => setOpen(false)}
      >
        <form onSubmit={submit} aria-label={`Cancel ${order.order_number}`}>
          <h3 id="cancel-dialog-heading">Cancel {order.order_number}?</h3>
          <ul className="cancel-effects">
            <li>The order is closed for good and staff cannot work on it.</li>
            {paid && (
              <li>
                OrderFlow does not return any money. Repay the customer outside
                OrderFlow if payment was already received.
              </li>
            )}
            {order.address_request && (
              <li>The customer&apos;s open address request is closed.</li>
            )}
          </ul>
          <label htmlFor="cancel-reason">
            Reason (required)
            <textarea
              id="cancel-reason"
              rows={3}
              value={reason}
              maxLength={200}
              required
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
          <p className="hint">{reason.length} of 200 characters</p>
          {cancel.error && (
            <p className="form-error" role="alert">
              {problemText(cancel.error)}
            </p>
          )}
          <div className="admin-actions">
            <button
              type="submit"
              className="button button-danger"
              disabled={!online || cancel.isPending || !reason.trim()}
            >
              {cancel.isPending ? "Cancelling…" : "Cancel this order"}
            </button>
            <button
              type="button"
              className="button button-outline"
              onClick={close}
            >
              Keep the order
            </button>
          </div>
        </form>
      </dialog>
    </section>
  );
}
