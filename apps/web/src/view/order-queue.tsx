import { OfflineNote, useIsOnline } from "./offline-note.js";
import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { orderStage, type OrderStage, type QueueView } from "@orderflow/shared";
import { useStaffOrders } from "../controller/orders.js";
import { useQueueView } from "../controller/queue-view.js";
import type { CurrentUser } from "../model/api-client.js";
import { QUEUE_PAGE_SIZE } from "../model/orders-api.js";
import { OWNER_ADMIN_VIEWS, WORK_STAGE_VIEWS } from "../model/queue-view.js";
import { NeedsAttention, ATTENTION_LABEL } from "./needs-attention.js";
import { ProgressBar } from "./checklist-section.js";
import {
  LIFECYCLE_LABEL,
  PAYMENT_LABEL,
  paymentMethodLabel,
  lifecyclePillClass,
  paymentPillClass
} from "./order-labels.js";
import { STAGE_LABEL, VIEW_LABEL } from "./stage-labels.js";

/**
 * The left pane of Orders (FR-03). Slice 2A and later slices extend this
 * component with more columns and the Needs attention filter.
 */
export function OrderQueue({
  user,
  selectedId
}: {
  user: CurrentUser;
  selectedId: string | undefined;
}) {
  const { params, view, reason, flags, canViewAll, update } =
    useQueueView(user);
  const q = params.get("q") ?? "";
  const page = Math.max(1, Number(params.get("page") ?? "1") || 1);
  // A typed phone number stays in component state: it is never put in the
  // address bar or the browser history.
  const [phone, setPhone] = useState("");
  const [phoneDraft, setPhoneDraft] = useState("");
  const [draft, setDraft] = useState(q);
  const online = useIsOnline();
  const canSearchPhone =
    user.permissions.includes("order.address.read") && online;
  const canCreate = user.permissions.includes("orders.create");

  const searching = Boolean(q || phone);
  // Staff search for an order without knowing its stage, so a search from a
  // work-stage tab covers every order not yet dispatched (the "pending" view).
  // Flags open with nothing chosen yet: ask for a flag instead of a list.
  const chooseFlag =
    flags && !reason && !OWNER_ADMIN_VIEWS.includes(view) && !searching;
  const searchAcrossStages = searching && WORK_STAGE_VIEWS.includes(view);
  const orders = useStaffOrders({
    view: searchAcrossStages ? "pending" : view,
    reason,
    q,
    phone,
    page
  });
  const data = orders.data;
  const lastPage = data
    ? Math.max(1, Math.ceil(data.total / data.page_size))
    : 1;

  const searchText = (event: FormEvent) => {
    event.preventDefault();
    update({ q: draft.trim() || null, page: null });
  };

  const searchPhone = (event: FormEvent) => {
    event.preventDefault();
    setPhone(phoneDraft.trim());
    update({ page: null });
  };

  const clearSearch = () => {
    setDraft("");
    setPhoneDraft("");
    setPhone("");
    update({ q: null, page: null });
  };

  const renderTab = (entry: QueueView) => {
    const active = entry === view && !reason;
    return (
      <button
        key={entry}
        type="button"
        className={active ? "chip chip-active" : "chip"}
        aria-pressed={active}
        data-testid={`view-${entry}`}
        onClick={() =>
          update({ view: entry, reason: null, flags: "1", page: null })
        }
      >
        {VIEW_LABEL[entry]}
      </button>
    );
  };

  return (
    <section className="queue-pane" aria-labelledby="queue-heading">
      <header className="queue-head">
        <h1 id="queue-heading">Orders</h1>
        {canCreate && (
          <Link className="button button-primary" to="/orders/new">
            New manual order
          </Link>
        )}
      </header>

      <p className="queue-view-name" aria-live="polite">
        {reason
          ? ATTENTION_LABEL[reason]
          : flags && !OWNER_ADMIN_VIEWS.includes(view)
            ? "Flags"
            : VIEW_LABEL[view]}
      </p>
      {flags && (
        <div className="flags-panel">
          {canViewAll && (
            <div
              className="queue-filters queue-filters-secondary"
              role="group"
              aria-label="Payment and cancellation views"
            >
              {OWNER_ADMIN_VIEWS.map(renderTab)}
            </div>
          )}
          <NeedsAttention
            selected={reason}
            onSelect={(next) =>
              update({ reason: next, flags: "1", page: null })
            }
          />
        </div>
      )}

      <form className="queue-search" onSubmit={searchText} role="search">
        <label htmlFor="queue-q">Search by order number or customer name</label>
        <div className="queue-search-row">
          <input
            id="queue-q"
            value={draft}
            maxLength={100}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button className="button button-outline" type="submit">
            Search
          </button>
        </div>
      </form>

      {!online && user.permissions.includes("order.address.read") && (
        <OfflineNote what="Searching by phone number" />
      )}
      {canSearchPhone && (
        <form className="queue-search" onSubmit={searchPhone}>
          <label htmlFor="queue-phone">Search by full phone number</label>
          <div className="queue-search-row">
            <input
              id="queue-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={phoneDraft}
              maxLength={30}
              onChange={(event) => setPhoneDraft(event.target.value)}
            />
            <button className="button button-outline" type="submit">
              Find by phone
            </button>
          </div>
          <p className="hint">
            The whole number is needed; part of a number finds nothing.
          </p>
        </form>
      )}

      {searching && (
        <p className="hint">
          {searchAcrossStages
            ? "Showing search results from To Pick, Picked and Inspected. "
            : "Showing search results. "}
          <button className="link-button" type="button" onClick={clearSearch}>
            Clear search
          </button>
        </p>
      )}

      {chooseFlag && (
        <p className="queue-empty flags-prompt">
          Choose a flag above to see its orders.
        </p>
      )}
      {!chooseFlag && orders.isPending && (
        <p className="status-message" role="status">
          Loading orders…
        </p>
      )}
      {!chooseFlag && orders.isError && !data && (
        <p className="form-error" role="alert">
          {orders.error.message}
        </p>
      )}
      {!chooseFlag && data && (
        <>
          <p className="hint" role="status">
            {data.total === 1 ? "1 order" : `${data.total} orders`}
          </p>
          {data.items.length === 0 ? (
            <p className="queue-empty">No orders to show here.</p>
          ) : (
            <ul className="queue-list" aria-label="Orders">
              {data.items.map((row) => (
                <li key={row.id}>
                  <Link
                    to={{
                      pathname: `/orders/${row.id}`,
                      search: params.toString()
                    }}
                    className={
                      row.id === selectedId
                        ? "queue-row queue-row-selected"
                        : "queue-row"
                    }
                    aria-current={row.id === selectedId ? "true" : undefined}
                    data-testid="queue-row"
                    data-stage={
                      orderStage(row.lifecycle_status, row.completed_steps) ??
                      undefined
                    }
                  >
                    <span className="queue-row-top">
                      <strong>{row.order_number}</strong>
                      <span className="queue-row-tags">
                        <StageCue
                          stage={orderStage(
                            row.lifecycle_status,
                            row.completed_steps
                          )}
                        />
                        {row.source === "MANUAL" && (
                          <span className="pill pill-quiet">Manual</span>
                        )}
                      </span>
                    </span>
                    <span className="queue-row-name">{row.customer_name}</span>
                    <ProgressBar done={row.completed_steps} />
                    <span className="queue-row-status">
                      <span className={paymentPillClass(row.payment_status)}>
                        {PAYMENT_LABEL[row.payment_status]}
                        {row.payment_method
                          ? `: ${paymentMethodLabel(row.payment_method)}`
                          : ""}
                      </span>
                      <span
                        className={lifecyclePillClass(row.lifecycle_status)}
                      >
                        {LIFECYCLE_LABEL[row.lifecycle_status]}
                      </span>
                      <span className="queue-progress">
                        {row.completed_steps} of 5
                      </span>
                      {row.attention_reasons
                        // The payment status pill already says "Payment issue".
                        .filter((item) => item !== "PAYMENT_ISSUE")
                        .map((item) => (
                          <span key={item} className="pill pill-bad">
                            {ATTENTION_LABEL[item]}
                          </span>
                        ))}
                      {row.tracking_number && (
                        <span className="queue-tracking">
                          Tracking {row.tracking_number}
                        </span>
                      )}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {data.total > QUEUE_PAGE_SIZE && (
            <div className="pager">
              <button
                className="button button-outline"
                type="button"
                disabled={page <= 1}
                onClick={() => update({ page: String(page - 1) })}
              >
                Previous
              </button>
              <span role="status">
                Page {data.page} of {lastPage}
              </span>
              <button
                className="button button-outline"
                type="button"
                disabled={page >= lastPage}
                onClick={() => update({ page: String(page + 1) })}
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

/** The order's work stage as text and colour (the row's tab at a glance). */
function StageCue({ stage }: { stage: OrderStage | null }) {
  if (!stage) return null;
  return (
    <span className={`pill stage-pill stage-${stage}`}>
      {STAGE_LABEL[stage]}
    </span>
  );
}
