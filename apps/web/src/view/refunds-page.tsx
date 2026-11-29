import { useState, type FormEvent } from "react";
import { Link, Navigate } from "react-router-dom";
import {
  PAID_OUTSIDE_LABEL,
  REFUND_LABEL,
  hasPermission,
  type RefundApplication
} from "@orderflow/shared";
import {
  moneyProblem,
  referenceProblem,
  usePaidOutside,
  useRefunds,
  useReviewRefund
} from "../controller/refunds.js";
import { usePageTitle } from "../controller/page.js";
import type { CurrentUser } from "../model/api-client.js";
import { formatPkr, parseMoney } from "../model/money.js";
import type { RefundView } from "../model/refunds-api.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";
import { PageFrame } from "./page-frame.js";
import { refundPillClass, refundStatusText } from "./refund-labels.js";

const VIEWS: ReadonlyArray<{ view: RefundView; label: string }> = [
  { view: "open", label: "Open" },
  { view: "decided", label: "Declined and closed" },
  { view: "all", label: "All" }
];

const ERROR_TEXT: Record<string, string> = {
  REFUND_INVALID_TRANSITION:
    "This application was already moved on. It has been reloaded; check it and try again.",
  REFUND_NOT_APPROVED:
    "Only an application that is approved manually can be marked as paid outside OrderFlow.",
  REFUND_PAID_OUTSIDE_EXISTS:
    "A paid-outside record already exists for this application.",
  REFUND_AMOUNT_INVALID:
    "That amount is not allowed. It must be above zero and at most the order total."
};

function problemText(error: unknown): string {
  const problem = error as Error & { code?: string };
  return (problem.code && ERROR_TEXT[problem.code]) || problem.message;
}

function pkr(text: string): string {
  return formatPkr(parseMoney(text));
}

/**
 * Refund Applications (FR-11). Every staff profile can read the list; Owner
 * and Admin review. Nothing here issues a payment.
 */
export function RefundsPage({ user }: { user: CurrentUser }) {
  usePageTitle("Refund Applications · OrderFlow Operations");
  if (
    user.roles.includes("customer") ||
    !hasPermission(user.permissions, "refund.read")
  ) {
    return <Navigate to="/no-access" replace />;
  }
  return (
    <PageFrame variant="operations" user={user}>
      <main className="content refunds-layout">
        <h1>Refund Applications</h1>
        <p className="refund-label" data-testid="refund-label">
          {REFUND_LABEL}
        </p>
        <RefundList
          canReview={hasPermission(user.permissions, "refund.review")}
        />
      </main>
    </PageFrame>
  );
}

function RefundList({ canReview }: { canReview: boolean }) {
  const [view, setView] = useState<RefundView>("open");
  const [page, setPage] = useState(1);
  const list = useRefunds(view, page);
  const data = list.data;
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / data.page_size))
    : 1;
  return (
    <section className="card" aria-labelledby="refund-list-heading">
      <h2 id="refund-list-heading">Applications</h2>
      <p className="hint">
        To record an application, open the order under Orders and use Refund
        applications there. An application can be recorded for a paid order that
        was dispatched, delivered or cancelled.
      </p>
      <div className="queue-filters" role="group" aria-label="Show">
        {VIEWS.map((entry) => (
          <button
            key={entry.view}
            type="button"
            className={entry.view === view ? "chip chip-active" : "chip"}
            aria-pressed={entry.view === view}
            onClick={() => {
              setView(entry.view);
              setPage(1);
            }}
          >
            {entry.label}
          </button>
        ))}
      </div>
      {list.isPending && (
        <p className="status-message" role="status">
          Loading refund applications…
        </p>
      )}
      {list.isError && !data && (
        <p className="form-error" role="alert">
          The list could not be loaded. Refresh the page to try again.
        </p>
      )}
      {data && data.items.length === 0 && (
        <p className="status-message" role="status" data-testid="refund-empty">
          {view === "open"
            ? "No refund applications are waiting."
            : "No refund applications here yet."}
        </p>
      )}
      {data && data.items.length > 0 && (
        <ul className="outbox-list">
          {data.items.map((item) => (
            <ApplicationCard key={item.id} item={item} canReview={canReview} />
          ))}
        </ul>
      )}
      {data && data.total > data.page_size && (
        <div className="pager">
          <button
            className="button button-outline"
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1}
          >
            Previous
          </button>
          <span role="status">
            Page {data.page} of {lastPage}
          </span>
          <button
            className="button button-outline"
            type="button"
            onClick={() => setPage((current) => current + 1)}
            disabled={page >= lastPage}
          >
            Next
          </button>
        </div>
      )}
    </section>
  );
}

type Panel = null | "approve" | "decline" | "paid-outside";

function ApplicationCard({
  item,
  canReview
}: {
  item: RefundApplication;
  canReview: boolean;
}) {
  const [panel, setPanel] = useState<Panel>(null);
  const review = useReviewRefund(item);
  const online = useIsOnline();
  const busy = review.isPending;
  const done = () => setPanel(null);
  const quick = (decision: "UNDER_REVIEW" | "CLOSED") =>
    review.mutate({ decision }, { onSuccess: done });

  return (
    <li
      className="outbox-item"
      data-testid="refund-application"
      data-number={item.application_number}
    >
      <header className="outbox-head">
        <strong>{item.application_number}</strong>
        <span className={refundPillClass(item.status)}>
          {refundStatusText(item.status)}
        </span>
        {item.paid_outside && (
          <span className="pill pill-ok">{PAID_OUTSIDE_LABEL}</span>
        )}
      </header>
      <dl className="outbox-meta">
        <div>
          <dt>Order</dt>
          <dd>
            {item.order.order_number}{" "}
            <Link
              to={`/orders/${encodeURIComponent(item.order.id)}`}
              aria-label={`Open order ${item.order.order_number}`}
            >
              Open
            </Link>
          </dd>
        </div>
        <div>
          <dt>Customer</dt>
          <dd>{item.order.customer_name}</dd>
        </div>
        <div>
          <dt>Order total</dt>
          <dd>
            {pkr(item.order.total_pkr)} (delivery{" "}
            {pkr(item.order.delivery_charge_pkr)})
          </dd>
        </div>
        <div>
          <dt>Reason</dt>
          <dd>{item.reason}</dd>
        </div>
        {item.note && (
          <div>
            <dt>Note</dt>
            <dd>{item.note}</dd>
          </div>
        )}
        <div>
          <dt>Items</dt>
          <dd>
            <ul className="refund-lines">
              {item.lines.map((line) => (
                <li key={line.order_item_id}>
                  {line.quantity} x {line.product_title}{" "}
                  <span className="hint-inline">{line.product_sku}</span>
                </li>
              ))}
            </ul>
          </dd>
        </div>
        <div>
          <dt>Submitted by</dt>
          <dd>
            {item.submitted_by_name},{" "}
            <time dateTime={item.created_at}>
              {new Date(item.created_at).toLocaleString()}
            </time>
          </dd>
        </div>
        {item.reviewed_by_name && item.reviewed_at && (
          <div>
            <dt>Last reviewed by</dt>
            <dd>
              {item.reviewed_by_name},{" "}
              <time dateTime={item.reviewed_at}>
                {new Date(item.reviewed_at).toLocaleString()}
              </time>
            </dd>
          </div>
        )}
        {item.review_note && (
          <div>
            <dt>Review note</dt>
            <dd>{item.review_note}</dd>
          </div>
        )}
        {item.approved_amount_pkr && (
          <div>
            <dt>Approved amount (typed by the reviewer)</dt>
            <dd>{pkr(item.approved_amount_pkr)}</dd>
          </div>
        )}
        {item.delivery_charge_pkr && (
          <div>
            <dt>Delivery charge amount (typed by the reviewer)</dt>
            <dd>{pkr(item.delivery_charge_pkr)}</dd>
          </div>
        )}
        {item.paid_outside && (
          <div data-testid="paid-outside-record">
            <dt>{PAID_OUTSIDE_LABEL}</dt>
            <dd>
              {pkr(item.paid_outside.amount_pkr)}, reference{" "}
              {item.paid_outside.reference}. Recorded by{" "}
              {item.paid_outside.recorded_by_name} on{" "}
              {new Date(item.paid_outside.recorded_at).toLocaleString()}.
            </dd>
          </div>
        )}
      </dl>

      {review.error && panel === null && (
        <p className="form-error" role="alert">
          {problemText(review.error)}
        </p>
      )}

      {canReview && item.status !== "CLOSED" && (
        <div
          className="admin-actions"
          role="group"
          aria-label={`Review ${item.application_number}`}
        >
          {item.status === "SUBMITTED" && (
            <button
              type="button"
              className="button button-outline"
              disabled={!online || busy}
              onClick={() => quick("UNDER_REVIEW")}
            >
              Start review
            </button>
          )}
          {(item.status === "SUBMITTED" || item.status === "UNDER_REVIEW") && (
            <>
              <button
                type="button"
                className="button"
                disabled={!online || busy}
                aria-expanded={panel === "approve"}
                onClick={() => setPanel(panel === "approve" ? null : "approve")}
              >
                Approve manually
              </button>
              <button
                type="button"
                className="button button-outline"
                disabled={!online || busy}
                aria-expanded={panel === "decline"}
                onClick={() => setPanel(panel === "decline" ? null : "decline")}
              >
                Decline
              </button>
            </>
          )}
          {item.status === "APPROVED_MANUALLY" && !item.paid_outside && (
            <button
              type="button"
              className="button"
              disabled={!online || busy}
              aria-expanded={panel === "paid-outside"}
              onClick={() =>
                setPanel(panel === "paid-outside" ? null : "paid-outside")
              }
            >
              Record as paid outside OrderFlow
            </button>
          )}
          {(item.status === "APPROVED_MANUALLY" ||
            item.status === "DECLINED") && (
            <button
              type="button"
              className="button button-outline"
              disabled={!online || busy}
              onClick={() => quick("CLOSED")}
            >
              Close application
            </button>
          )}
        </div>
      )}
      {canReview && <OfflineNote what="Reviewing a refund application" />}

      {panel === "approve" && (
        <ApproveForm item={item} onDone={done} onCancel={done} />
      )}
      {panel === "decline" && (
        <DeclineForm item={item} onDone={done} onCancel={done} />
      )}
      {panel === "paid-outside" && (
        <PaidOutsideForm item={item} onDone={done} onCancel={done} />
      )}
    </li>
  );
}

interface FormProps {
  item: RefundApplication;
  onDone: () => void;
  onCancel: () => void;
}

function ApproveForm({ item, onDone, onCancel }: FormProps) {
  const review = useReviewRefund(item);
  const online = useIsOnline();
  const [amount, setAmount] = useState("");
  const [delivery, setDelivery] = useState("");
  const [note, setNote] = useState("");
  const amountProblem = moneyProblem(amount, true);
  const deliveryProblem = moneyProblem(delivery, true);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (amountProblem || deliveryProblem) return;
    review.mutate(
      {
        decision: "APPROVED_MANUALLY",
        note,
        approvedAmount: amount,
        deliveryCharge: delivery
      },
      { onSuccess: onDone }
    );
  };
  return (
    <form
      className="refund-form"
      aria-label={`Approve ${item.application_number}`}
      onSubmit={submit}
    >
      <p className="hint">
        Approving records your decision only. OrderFlow issues no payment, and
        the amounts below are typed by you; nothing is calculated.
      </p>
      <label>
        Approved amount in PKR (optional, at most {pkr(item.order.total_pkr)})
        <input
          type="text"
          inputMode="decimal"
          value={amount}
          aria-invalid={amountProblem ? true : undefined}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      {amountProblem && <p className="form-error">{amountProblem}</p>}
      <label>
        Delivery charge amount in PKR (optional, at most{" "}
        {pkr(item.order.delivery_charge_pkr)})
        <input
          type="text"
          inputMode="decimal"
          value={delivery}
          aria-invalid={deliveryProblem ? true : undefined}
          onChange={(event) => setDelivery(event.target.value)}
        />
      </label>
      {deliveryProblem && <p className="form-error">{deliveryProblem}</p>}
      <label>
        Note (optional)
        <input
          type="text"
          value={note}
          maxLength={200}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      {review.error && (
        <p className="form-error" role="alert">
          {problemText(review.error)}
        </p>
      )}
      <div className="admin-actions">
        <button
          type="submit"
          className="button"
          disabled={
            !online || review.isPending || !!amountProblem || !!deliveryProblem
          }
        >
          {review.isPending ? "Saving…" : "Approve manually"}
        </button>
        <button
          type="button"
          className="button button-outline"
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function DeclineForm({ item, onDone, onCancel }: FormProps) {
  const review = useReviewRefund(item);
  const online = useIsOnline();
  const [note, setNote] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!note.trim()) return;
    review.mutate({ decision: "DECLINED", note }, { onSuccess: onDone });
  };
  return (
    <form
      className="refund-form"
      aria-label={`Decline ${item.application_number}`}
      onSubmit={submit}
    >
      <label>
        Note (required)
        <input
          type="text"
          value={note}
          maxLength={200}
          required
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      {review.error && (
        <p className="form-error" role="alert">
          {problemText(review.error)}
        </p>
      )}
      <div className="admin-actions">
        <button
          type="submit"
          className="button"
          disabled={!online || review.isPending || !note.trim()}
        >
          {review.isPending ? "Saving…" : "Decline application"}
        </button>
        <button
          type="button"
          className="button button-outline"
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function PaidOutsideForm({ item, onDone, onCancel }: FormProps) {
  const paid = usePaidOutside(item);
  const online = useIsOnline();
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const amountProblem = moneyProblem(amount, false);
  const referenceIssue = referenceProblem(reference);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (amountProblem || referenceIssue) return;
    paid.mutate({ amount, reference }, { onSuccess: onDone });
  };
  return (
    <form
      className="refund-form"
      aria-label={`Record ${item.application_number} as paid outside OrderFlow`}
      onSubmit={submit}
    >
      <p className="hint">
        Use this only if the business already repaid the customer outside
        OrderFlow. It is recorded once and cannot be changed. OrderFlow moves no
        money.
      </p>
      <label>
        Amount paid in PKR (at most {pkr(item.order.total_pkr)})
        <input
          type="text"
          inputMode="decimal"
          value={amount}
          aria-invalid={amount && amountProblem ? true : undefined}
          onChange={(event) => setAmount(event.target.value)}
        />
      </label>
      {amount && amountProblem && <p className="form-error">{amountProblem}</p>}
      <label>
        Reference (no card or account numbers)
        <input
          type="text"
          value={reference}
          maxLength={100}
          aria-invalid={reference && referenceIssue ? true : undefined}
          onChange={(event) => setReference(event.target.value)}
        />
      </label>
      {reference && referenceIssue && (
        <p className="form-error">{referenceIssue}</p>
      )}
      {paid.error && (
        <p className="form-error" role="alert">
          {problemText(paid.error)}
        </p>
      )}
      <div className="admin-actions">
        <button
          type="submit"
          className="button"
          disabled={
            !online || paid.isPending || !!amountProblem || !!referenceIssue
          }
        >
          {paid.isPending ? "Saving…" : "Record as paid outside OrderFlow"}
        </button>
        <button
          type="button"
          className="button button-outline"
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
