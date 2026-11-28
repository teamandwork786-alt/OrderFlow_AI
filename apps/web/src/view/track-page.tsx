import { Link, useSearchParams } from "react-router-dom";
import type { TrackingStatus } from "@orderflow/shared";
import { usePageTitle, useNoIndex } from "../controller/page.js";
import { useNoReferrer, useTrackingStatus } from "../controller/tracking.js";
import { PageFrame } from "./page-frame.js";

const STATUS_TEXT: Record<TrackingStatus["lifecycle_status"], string> = {
  PENDING_PAYMENT: "Awaiting payment",
  PAID: "Payment confirmed",
  PREPARING: "Being prepared",
  DISPATCHED: "On its way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled"
};

/** Public, status-only page behind the emailed link (no sign-in needed). */
export function TrackPage() {
  usePageTitle("Track your order · Ghar ki Ronak");
  useNoIndex();
  useNoReferrer();
  const [params] = useSearchParams();
  const orderNumber = params.get("order") ?? "";
  const token = params.get("token") ?? "";
  const status = useTrackingStatus(orderNumber, token);

  return (
    <PageFrame variant="customer">
      <main className="auth-panel">
        <div className="auth-card track-card">
          <p className="eyebrow">Order status</p>
          <h1>Track your order</h1>
          {(orderNumber === "" || token === "") && <NotFound />}
          {status.isPending && orderNumber !== "" && token !== "" && (
            <p className="status-message" role="status">
              Checking your order…
            </p>
          )}
          {status.isError && (
            <p className="form-error" role="alert">
              We could not check this order right now. Refresh the page to try
              again.
            </p>
          )}
          {status.isSuccess && status.data === null && <NotFound />}
          {status.isSuccess && status.data && <StatusView data={status.data} />}
        </div>
      </main>
    </PageFrame>
  );
}

function NotFound() {
  return (
    <>
      <p className="lead" role="alert">
        We could not find that order. Check the link in your confirmation email.
      </p>
      <Link className="button button-primary" to="/shop">
        Go to the shop
      </Link>
    </>
  );
}

function StatusView({ data }: { data: TrackingStatus }) {
  const rows: Array<[string, string | null]> = [
    ["Order placed", data.created_at],
    ["Payment confirmed", data.payment_verified_at],
    ["Dispatched", data.dispatched_at],
    ["Delivered", data.delivered_at]
  ];
  return (
    <>
      <p className="lead">
        Order{" "}
        <strong data-testid="track-order-number">{data.order_number}</strong>
      </p>
      <p className="track-status" data-testid="track-status">
        <span className={`pill pill-${data.lifecycle_status.toLowerCase()}`}>
          {STATUS_TEXT[data.lifecycle_status]}
        </span>
      </p>
      <dl className="track-times">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              {value ? (
                <time dateTime={value}>{new Date(value).toLocaleString()}</time>
              ) : (
                "Not yet"
              )}
            </dd>
          </div>
        ))}
        {data.tracking_number && (
          <div>
            <dt>Tracking number</dt>
            <dd>{data.tracking_number}</dd>
          </div>
        )}
      </dl>
      <p className="hint">
        This page shows status only. Keep the link private: anyone who has it
        can see this status.
      </p>
    </>
  );
}
