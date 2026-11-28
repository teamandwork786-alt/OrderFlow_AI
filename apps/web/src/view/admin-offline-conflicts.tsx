import { useState } from "react";
import { Link } from "react-router-dom";
import { useOfflineConflicts, useReviewConflict } from "../controller/admin.js";
import { rejectText } from "../model/offline-sync.js";
import { OfflineNote, useIsOnline } from "./offline-note.js";

const TYPE_LABEL = {
  CHECKLIST_COMPLETE: "Checklist step done",
  CHECKLIST_UNDO: "Checklist step undone",
  DISPATCH: "Dispatch"
} as const;

type Filter = "open" | "reviewed" | "all";

/**
 * Offline sync issues (FR-07): queued actions the server refused. Owner and
 * Admin read what happened and mark each one reviewed (an audit event).
 */
export function OfflineConflictsSection() {
  const [status, setStatus] = useState<Filter>("open");
  const [page, setPage] = useState(1);
  const list = useOfflineConflicts(status, page);
  const review = useReviewConflict();
  const online = useIsOnline();
  const data = list.data;
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / data.page_size))
    : 1;
  return (
    <section className="card" aria-labelledby="conflicts-heading">
      <h2 id="conflicts-heading">Offline sync issues</h2>
      <p className="hint">
        When a device comes back online its queued actions are checked again.
        Anything the server refused is listed here. It contains the order, the
        kind of action and the reason, never an address or phone.
      </p>
      <div className="queue-filters" role="group" aria-label="Show">
        {(["open", "reviewed", "all"] as const).map((entry) => (
          <button
            key={entry}
            type="button"
            className={entry === status ? "chip chip-active" : "chip"}
            aria-pressed={entry === status}
            onClick={() => {
              setStatus(entry);
              setPage(1);
            }}
          >
            {entry === "open"
              ? "Needs review"
              : entry === "reviewed"
                ? "Reviewed"
                : "All"}
          </button>
        ))}
      </div>
      {list.isPending && (
        <p className="status-message" role="status">
          Loading offline sync issues…
        </p>
      )}
      {list.isError && !data && (
        <p className="form-error" role="alert">
          The list could not be loaded. Refresh the page to try again.
        </p>
      )}
      {review.isError && (
        <p className="form-error" role="alert">
          {review.error.message}
        </p>
      )}
      {data && data.items.length === 0 && (
        <p
          className="status-message"
          role="status"
          data-testid="conflicts-empty"
        >
          {status === "open"
            ? "Nothing needs review."
            : "No offline sync issues here."}
        </p>
      )}
      {data && data.items.length > 0 && (
        <ul className="outbox-list">
          {data.items.map((item) => (
            <li
              className="outbox-item"
              key={item.id}
              data-testid="offline-conflict"
            >
              <header className="outbox-head">
                <strong>
                  {item.order_number ?? "Unknown order"}:{" "}
                  {TYPE_LABEL[item.item_type]}
                </strong>
                <span
                  className={
                    item.reviewed_at ? "pill pill-ok" : "pill pill-bad"
                  }
                >
                  {item.reviewed_at ? "Reviewed" : "Needs review"}
                </span>
              </header>
              <p>{rejectText(item.code, item.code)}</p>
              <dl className="outbox-meta">
                <div>
                  <dt>Code</dt>
                  <dd>{item.code}</dd>
                </div>
                <div>
                  <dt>Queued by</dt>
                  <dd>{item.actor_name ?? "Unknown"}</dd>
                </div>
                <div>
                  <dt>Rejected</dt>
                  <dd>
                    <time dateTime={item.created_at}>
                      {new Date(item.created_at).toLocaleString()}
                    </time>
                  </dd>
                </div>
                {item.reviewed_at && (
                  <div>
                    <dt>Reviewed by</dt>
                    <dd>
                      {item.reviewed_by_name ?? "Unknown"},{" "}
                      {new Date(item.reviewed_at).toLocaleString()}
                    </dd>
                  </div>
                )}
              </dl>
              <div className="admin-actions">
                {item.order_number && (
                  <Link
                    className="button button-outline"
                    to={`/orders/${item.order_id}`}
                  >
                    Open order
                  </Link>
                )}
                {!item.reviewed_at && (
                  <button
                    type="button"
                    className="button button-primary"
                    disabled={!online || review.isPending}
                    onClick={() => review.mutate(item.id)}
                  >
                    Mark as reviewed
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <OfflineNote what="Marking an issue as reviewed" />
      {data && data.total > data.page_size && (
        <div className="pager">
          <button
            className="button button-outline"
            type="button"
            onClick={() => setPage((current) => Math.max(1, current - 1))}
            disabled={page <= 1}
          >
            Newer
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
            Older
          </button>
        </div>
      )}
    </section>
  );
}
