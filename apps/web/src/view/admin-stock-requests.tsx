import { useState, type FormEvent } from "react";
import type { StockRequest } from "@orderflow/shared";
import {
  useApproveStockRequest,
  useDeclineStockRequest,
  useStockRequests
} from "../controller/stock.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";

type View = "pending" | "reviewed";

const STATUS_TEXT: Record<StockRequest["status"], string> = {
  PENDING: "Waiting for review",
  APPROVED: "Approved: out of stock",
  DECLINED: "Declined",
  EXPIRED: "Expired"
};

function holdText(item: StockRequest): string {
  if (item.hold_active) {
    return `On hold until ${new Date(item.expires_at).toLocaleString()}`;
  }
  if (item.lapsed) {
    return `Hold ended ${new Date(item.expires_at).toLocaleString()}; ordering has resumed`;
  }
  return "No hold";
}

/**
 * Stock requests (FR-15): reports from staff that a product is out of stock.
 * Owner and Admin approve (the product becomes "Out of stock") or decline with
 * a note (the hold is lifted). A request whose hold has ended can still be
 * decided.
 */
export function StockRequestsSection() {
  const [view, setView] = useState<View>("pending");
  const [page, setPage] = useState(1);
  const list = useStockRequests(view, page);
  const approve = useApproveStockRequest();
  const decline = useDeclineStockRequest();
  const online = useIsOnline();
  const data = list.data;
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / data.page_size))
    : 1;

  return (
    <section className="card" aria-labelledby="stock-heading">
      <h2 id="stock-heading">Stock requests</h2>
      <p className="hint">
        Staff report a product as out of stock. It stays listed but cannot be
        ordered while the report waits, for a limited time. Approve to mark it
        out of stock, or decline to lift the hold. To make an approved product
        available again, change its availability under Products.
      </p>
      <div className="queue-filters" role="group" aria-label="Show">
        {(["pending", "reviewed"] as const).map((entry) => (
          <button
            key={entry}
            type="button"
            className={entry === view ? "chip chip-active" : "chip"}
            aria-pressed={entry === view}
            onClick={() => {
              setView(entry);
              setPage(1);
            }}
          >
            {entry === "pending" ? "Needs review" : "Reviewed"}
          </button>
        ))}
      </div>
      {list.isPending && (
        <p className="status-message" role="status">
          Loading stock requests…
        </p>
      )}
      {list.isError && !data && (
        <p className="form-error" role="alert">
          The list could not be loaded. Refresh the page to try again.
        </p>
      )}
      {(approve.isError || decline.isError) && (
        <p className="form-error" role="alert">
          {approve.error?.message ?? decline.error?.message}
        </p>
      )}
      {data && data.items.length === 0 && (
        <p className="status-message" role="status" data-testid="stock-empty">
          {view === "pending"
            ? "No stock reports are waiting."
            : "No reviewed stock reports yet."}
        </p>
      )}
      {data && data.items.length > 0 && (
        <ul className="outbox-list">
          {data.items.map((item) => (
            <RequestItem
              key={item.id}
              item={item}
              online={online}
              busy={approve.isPending || decline.isPending}
              onApprove={() => approve.mutate(item.id)}
              onDecline={(note) => decline.mutate({ id: item.id, note })}
            />
          ))}
        </ul>
      )}
      <OfflineNote what="Reviewing a stock report" />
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

function RequestItem({
  item,
  online,
  busy,
  onApprove,
  onDecline
}: {
  item: StockRequest;
  online: boolean;
  busy: boolean;
  onApprove: () => void;
  onDecline: (note: string) => void;
}) {
  const [declining, setDeclining] = useState(false);
  const [note, setNote] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (note.trim()) onDecline(note.trim());
  };
  const status = item.lapsed
    ? "Hold ended, still to review"
    : STATUS_TEXT[item.status];
  return (
    <li className="outbox-item" data-testid="stock-request">
      <header className="outbox-head">
        <strong>{item.product.title}</strong>
        <span className={item.status === "PENDING" ? "pill pill-bad" : "pill"}>
          {status}
        </span>
      </header>
      <p className="hint">{item.product.sku}</p>
      <dl className="outbox-meta">
        <div>
          <dt>Reported by</dt>
          <dd>{item.requested_by_name}</dd>
        </div>
        <div>
          <dt>Reported</dt>
          <dd>
            <time dateTime={item.created_at}>
              {new Date(item.created_at).toLocaleString()}
            </time>
          </dd>
        </div>
        {item.order_number && (
          <div>
            <dt>From order</dt>
            <dd>{item.order_number}</dd>
          </div>
        )}
        {item.reason && (
          <div>
            <dt>Reason</dt>
            <dd>{item.reason}</dd>
          </div>
        )}
        {item.status === "PENDING" && (
          <div>
            <dt>Hold</dt>
            <dd>{holdText(item)}</dd>
          </div>
        )}
        {item.reviewed_at && (
          <div>
            <dt>Decided by</dt>
            <dd>
              {item.reviewed_by_name ?? "Unknown"},{" "}
              {new Date(item.reviewed_at).toLocaleString()}
            </dd>
          </div>
        )}
        {item.decision_note && (
          <div>
            <dt>Note</dt>
            <dd>{item.decision_note}</dd>
          </div>
        )}
      </dl>
      {item.status === "PENDING" &&
        (declining ? (
          <form
            className="admin-form"
            onSubmit={submit}
            aria-label={`Decline ${item.product.title}`}
          >
            <label htmlFor={`decline-${item.id}`}>
              Note (required)
              <input
                id={`decline-${item.id}`}
                value={note}
                maxLength={200}
                required
                onChange={(event) => setNote(event.target.value)}
              />
            </label>
            <div className="admin-actions">
              <button
                type="submit"
                className="button button-primary"
                disabled={!online || busy || !note.trim()}
              >
                Decline report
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
              onClick={onApprove}
            >
              Approve: mark out of stock
              <span className="visually-hidden">: {item.product.title}</span>
            </button>
            <button
              type="button"
              className="button button-outline"
              disabled={!online || busy}
              onClick={() => setDeclining(true)}
            >
              Decline
              <span className="visually-hidden">: {item.product.title}</span>
            </button>
          </div>
        ))}
    </li>
  );
}
