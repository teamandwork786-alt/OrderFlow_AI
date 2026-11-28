import { useEffect, useRef, useState, type FormEvent } from "react";
import type { StaffOrder } from "@orderflow/shared";
import { useDeliver, useDispatch } from "../controller/dispatch.js";

const TRACKING_PATTERN = /^[A-Za-z0-9-]{6,30}$/;

const ERROR_TEXT: Record<string, string> = {
  ORDER_VERSION_CONFLICT:
    "The order changed while you were working. It has been reloaded; check it and try again.",
  ALREADY_DISPATCHED:
    "This order was already dispatched. It has been reloaded.",
  INVALID_LIFECYCLE: "This order can no longer be changed here.",
  CHECKLIST_INCOMPLETE: "All five checklist steps must be done first.",
  INVALID_TRACKING:
    "Enter a tracking number of 6 to 30 letters, digits or hyphens."
};

function problemText(error: unknown): string {
  const problem = error as Error & { code?: string };
  return (problem.code && ERROR_TEXT[problem.code]) || problem.message;
}

/**
 * Dispatch and delivery (FR-06, FR-08). Dispatch needs all five steps done
 * and a tracking number, and is confirmed in a fixed dialog because it cannot
 * be undone. Delivery is permanent. The server decides every action.
 */
export function DispatchSection({
  order,
  canDispatch,
  canDeliver
}: {
  order: StaffOrder;
  canDispatch: boolean;
  canDeliver: boolean;
}) {
  const status = order.lifecycle_status;
  if (status === "PREPARING") {
    return (
      <section aria-labelledby="dispatch-heading" className="dispatch">
        <h3 id="dispatch-heading">Dispatch</h3>
        {order.completed_steps < 5 ? (
          <p className="hint">
            Dispatch is available when all five checklist steps are done (
            {order.completed_steps} of 5).
          </p>
        ) : canDispatch ? (
          <DispatchForm order={order} />
        ) : (
          <p className="hint">
            Ready for dispatch. Owner, Admin or a dispatch profile sends it.
          </p>
        )}
      </section>
    );
  }
  if (status === "DISPATCHED" || status === "DELIVERED") {
    return (
      <section aria-labelledby="dispatch-heading" className="dispatch">
        <h3 id="dispatch-heading">Dispatch and delivery</h3>
        <dl className="detail-facts">
          <div>
            <dt>Tracking number</dt>
            <dd>{order.tracking_number}</dd>
          </div>
          {order.dispatched_at && (
            <div>
              <dt>Dispatched</dt>
              <dd>{new Date(order.dispatched_at).toLocaleString()}</dd>
            </div>
          )}
          {order.delivered_at && (
            <div>
              <dt>Delivered</dt>
              <dd>{new Date(order.delivered_at).toLocaleString()}</dd>
            </div>
          )}
        </dl>
        {status === "DISPATCHED" && canDeliver && (
          <DeliveryForm order={order} />
        )}
        {status === "DELIVERED" && (
          <p className="hint">
            Delivery is permanent. Add an exception note to record a correction.
          </p>
        )}
      </section>
    );
  }
  return null;
}

function DispatchForm({ order }: { order: StaffOrder }) {
  const dispatch = useDispatch(order);
  const [tracking, setTracking] = useState("");
  const [courier, setCourier] = useState("");
  const [confirming, setConfirming] = useState(false);
  const valid = TRACKING_PATTERN.test(tracking.trim());

  const ask = (event: FormEvent) => {
    event.preventDefault();
    if (valid && !dispatch.isPending) setConfirming(true);
  };

  return (
    <>
      <form className="admin-form" onSubmit={ask} aria-label="Dispatch order">
        <div className="admin-fields">
          <label htmlFor="dispatch-tracking">
            Tracking number
            <input
              id="dispatch-tracking"
              value={tracking}
              maxLength={100}
              autoComplete="off"
              aria-describedby="dispatch-tracking-hint"
              onChange={(event) => setTracking(event.target.value)}
            />
          </label>
          <label htmlFor="dispatch-courier">
            Courier (optional)
            <input
              id="dispatch-courier"
              value={courier}
              maxLength={50}
              autoComplete="off"
              onChange={(event) => setCourier(event.target.value)}
            />
          </label>
        </div>
        <p className="hint" id="dispatch-tracking-hint">
          6 to 30 letters, digits or hyphens.
        </p>
        {dispatch.isError && (
          <p className="form-error" role="alert">
            {problemText(dispatch.error)}
          </p>
        )}
        <button
          className="button button-primary"
          type="submit"
          disabled={!valid || dispatch.isPending}
        >
          Dispatch order
        </button>
      </form>
      {confirming && (
        <ConfirmDispatchDialog
          orderNumber={order.order_number}
          pending={dispatch.isPending}
          onCancel={() => setConfirming(false)}
          onConfirm={() =>
            dispatch.mutate(
              { tracking: tracking.trim(), courier: courier.trim() },
              { onSettled: () => setConfirming(false) }
            )
          }
        />
      )}
    </>
  );
}

/**
 * A modal dialog with the fixed wording from the PRD. The browser keeps focus
 * inside and Escape closes it; focus starts on "Go back" so a stray Enter
 * cannot dispatch.
 */
function ConfirmDispatchDialog({
  orderNumber,
  pending,
  onCancel,
  onConfirm
}: {
  orderNumber: string;
  pending: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const goBack = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
    goBack.current?.focus();
    return () => element?.close();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby="dispatch-confirm-title"
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
    >
      <h4 id="dispatch-confirm-title">Dispatch order #{orderNumber}?</h4>
      <p>
        This records the parcel as handed to the courier and cannot be undone in
        OrderFlow. Verify the parcel and tracking number before continuing.
      </p>
      <div className="admin-actions">
        <button
          ref={goBack}
          type="button"
          className="button button-outline"
          onClick={onCancel}
        >
          Go back
        </button>
        <button
          type="button"
          className="button button-primary"
          disabled={pending}
          onClick={onConfirm}
        >
          {pending ? "Dispatching…" : "Confirm dispatch"}
        </button>
      </div>
    </dialog>
  );
}

function DeliveryForm({ order }: { order: StaffOrder }) {
  const deliver = useDeliver(order);
  const [note, setNote] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!deliver.isPending) deliver.mutate(note.trim());
  };
  return (
    <form
      className="admin-form"
      onSubmit={submit}
      aria-label="Confirm delivery"
    >
      <label htmlFor="delivery-note">
        Delivery note (optional, kept as an exception note)
        <textarea
          id="delivery-note"
          rows={2}
          maxLength={200}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      {deliver.isError && (
        <p className="form-error" role="alert">
          {problemText(deliver.error)}
        </p>
      )}
      <button
        className="button button-primary"
        type="submit"
        disabled={deliver.isPending}
      >
        {deliver.isPending ? "Saving…" : "Mark as delivered"}
      </button>
      <p className="hint">Delivery is permanent and cannot be undone.</p>
    </form>
  );
}
