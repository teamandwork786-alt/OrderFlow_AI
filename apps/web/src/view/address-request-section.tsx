import { useState, type FormEvent } from "react";
import type { StaffOrder } from "@orderflow/shared";
import {
  useAddressHistory,
  useApplyAddress,
  useDeclineAddress
} from "../controller/address.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";

const ERROR_TEXT: Record<string, string> = {
  ORDER_VERSION_CONFLICT:
    "The order changed while you were looking at it. It has been reloaded; check it and try again.",
  NO_OPEN_ADDRESS_REQUEST:
    "This request was already decided. The order has been reloaded.",
  INVALID_LIFECYCLE:
    "The order has already been sent, so its address can no longer change."
};

function problemText(error: unknown): string {
  const problem = error as Error & { code?: string };
  return (problem.code && ERROR_TEXT[problem.code]) || problem.message;
}

/**
 * Address change request (FR-04), for Owner and Admin. Shows the current and
 * the requested address side by side and says plainly what Apply will do to
 * the checklist before anyone presses it.
 */
export function AddressRequestSection({ order }: { order: StaffOrder }) {
  const request = order.address_request;
  const online = useIsOnline();
  const apply = useApplyAddress(order);
  const decline = useDeclineAddress(order);
  const history = useAddressHistory(order.id, true);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const busy = apply.isPending || decline.isPending;
  const decided = (history.data ?? []).filter((item) => item.status !== "OPEN");
  const error = apply.error ?? decline.error;

  const submitDecline = (event: FormEvent) => {
    event.preventDefault();
    if (!request || !reason.trim()) return;
    decline.mutate(
      { addressRequestId: request.id, reason: reason.trim() },
      {
        onSuccess: () => {
          setDeclining(false);
          setReason("");
        }
      }
    );
  };

  if (!request && decided.length === 0) return null;
  return (
    <section
      className="address-request"
      aria-labelledby="address-request-heading"
      data-testid="address-request"
    >
      <h3 id="address-request-heading">Address change</h3>
      {request && (
        <>
          <p className="status-message" role="status">
            <strong>The customer asked to change the delivery address.</strong>{" "}
            The order is on hold: staff cannot see it or work on it until you
            decide.
          </p>
          <dl className="address-compare">
            <div>
              <dt>Current address</dt>
              <dd data-testid="address-current">{request.current_address}</dd>
            </div>
            <div>
              <dt>Requested address</dt>
              <dd data-testid="address-proposed">{request.proposed_address}</dd>
            </div>
            <div>
              <dt>Asked by</dt>
              <dd>
                {request.requested_by_name},{" "}
                {new Date(request.created_at).toLocaleString()}
              </dd>
            </div>
          </dl>
          {request.steps_done > 0 ? (
            <p className="form-warning" role="note">
              Applying this resets the {request.steps_done} checklist{" "}
              {request.steps_done === 1 ? "step" : "steps"} already done and
              returns the order to Paid, so it is packed again for the new
              address.
            </p>
          ) : (
            <p className="hint" role="note">
              No checklist step is done yet, so nothing needs to be redone.
            </p>
          )}
          {error && (
            <p className="form-error" role="alert">
              {problemText(error)}
            </p>
          )}
          {declining ? (
            <form
              className="admin-form"
              onSubmit={submitDecline}
              aria-label="Decline the address change"
            >
              <label htmlFor="address-decline-reason">
                Reason (required, the customer will see it)
                <input
                  id="address-decline-reason"
                  value={reason}
                  maxLength={200}
                  required
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>
              <div className="admin-actions">
                <button
                  type="submit"
                  className="button button-primary"
                  disabled={!online || busy || !reason.trim()}
                >
                  Decline address change
                </button>
                <button
                  type="button"
                  className="button button-outline"
                  onClick={() => setDeclining(false)}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <div className="admin-actions">
              <button
                type="button"
                className="button button-primary"
                disabled={!online || busy}
                onClick={() => apply.mutate(request.id)}
              >
                {apply.isPending ? "Applying…" : "Apply new address"}
              </button>
              <button
                type="button"
                className="button button-outline"
                disabled={!online || busy}
                onClick={() => setDeclining(true)}
              >
                Decline
              </button>
            </div>
          )}
          <OfflineNote what="Deciding an address change" />
        </>
      )}
      {decided.length > 0 && (
        <details className="address-history">
          <summary>Earlier address requests ({decided.length})</summary>
          <ul className="outbox-list">
            {decided.map((item) => (
              <li key={item.id} className="outbox-item">
                <p>
                  <strong>
                    {item.status === "APPLIED"
                      ? "Applied"
                      : item.status === "DECLINED"
                        ? "Declined"
                        : "Closed"}
                  </strong>{" "}
                  {item.decided_at && (
                    <span className="hint-inline">
                      {new Date(item.decided_at).toLocaleString()}
                      {item.decided_by_name
                        ? `, by ${item.decided_by_name}`
                        : ""}
                    </span>
                  )}
                </p>
                {item.status === "APPLIED" && item.previous_address && (
                  <p className="hint">Was: {item.previous_address}</p>
                )}
                <p className="hint">Asked for: {item.proposed_address}</p>
                {item.decision_reason && (
                  <p className="hint">Reason: {item.decision_reason}</p>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
