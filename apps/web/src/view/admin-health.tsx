import { useAdminHealth } from "../controller/users.js";

function formatTime(value: string | null): string {
  return value ? new Date(value).toLocaleString() : "No payment events yet";
}

/**
 * The status panel (FR-14). Counts, times and switch states only. Each count
 * names where to look when it is not zero.
 */
export function HealthSection() {
  const health = useAdminHealth();
  const data = health.data;
  return (
    <section className="card" aria-labelledby="health-heading">
      <h2 id="health-heading">System health</h2>
      <p className="hint">
        Figures refresh every minute. They hold counts and times only, never an
        address, phone or secret.
      </p>
      {health.isPending && (
        <p className="status-message" role="status">
          Loading health figures…
        </p>
      )}
      {health.isError && !data && (
        <p className="form-error" role="alert">
          The health figures could not be loaded. Refresh the page to try again.
        </p>
      )}
      {health.isError && data && (
        <p className="form-error" role="alert">
          The latest refresh failed. Showing the last figures.
        </p>
      )}
      {data && (
        <>
          <p className="hint" data-testid="health-checked">
            Checked{" "}
            <time dateTime={data.checked_at}>
              {new Date(data.checked_at).toLocaleTimeString()}
            </time>
          </p>
          <dl className="health-grid">
            <Figure
              label="Database"
              testId="health-database"
              value={data.database_state === "ok" ? "Working" : "Unavailable"}
              bad={data.database_state !== "ok"}
            />
            <Figure
              label="Last payment event"
              testId="health-last-payment"
              value={formatTime(data.last_payment_event_at)}
            />
            <Figure
              label="Rejected payment events (24 hours)"
              testId="health-rejected-payments"
              value={String(data.rejected_payment_events_24h)}
              bad={data.rejected_payment_events_24h > 0}
              hint="Open an order's Payment section to review one."
            />
            <Figure
              label="Offline sync issues to review"
              testId="health-offline-issues"
              value={String(data.unreviewed_offline_issues)}
              bad={data.unreviewed_offline_issues > 0}
              hint="See Offline sync issues."
            />
            <Figure
              label="Open address change requests"
              testId="health-address-requests"
              value={String(data.open_address_requests)}
              hint="They appear in Needs attention on Orders."
            />
            <Figure
              label="Active stock holds"
              testId="health-stock-holds"
              value={String(data.active_stock_holds)}
            />
            <Figure
              label="Pending stock requests"
              testId="health-stock-requests"
              value={String(data.pending_stock_requests)}
              hint="See Stock requests."
            />
            <Figure
              label="Failed emails (24 hours)"
              testId="health-failed-emails"
              value={String(data.failed_emails_24h)}
              bad={data.failed_emails_24h > 0}
              hint="See Email outbox."
            />
            <Figure
              label="Offline dispatch override"
              testId="health-override"
              value={data.allow_offline_dispatch_override ? "On" : "Off"}
              hint="Changed under Settings."
            />
            <Figure
              label="Admin can do staff tasks"
              testId="health-staff-mode"
              value={data.admin_can_perform_staff_tasks ? "On" : "Off"}
              hint="Changed under Settings."
            />
            <Figure
              label="Payment adapter"
              testId="health-payment-adapter"
              value={data.payment_adapter === "mock" ? "Mock" : "Not enabled"}
            />
            <Figure
              label="Email adapter"
              testId="health-email-adapter"
              value="Mock"
            />
          </dl>
        </>
      )}
    </section>
  );
}

function Figure(props: {
  label: string;
  value: string;
  testId: string;
  bad?: boolean;
  hint?: string;
}) {
  return (
    <div className="health-figure">
      <dt>{props.label}</dt>
      <dd data-testid={props.testId}>
        <span className={props.bad ? "health-value is-bad" : "health-value"}>
          {props.value}
        </span>
        {props.hint && props.bad !== false && (
          <span className="hint"> {props.hint}</span>
        )}
      </dd>
    </div>
  );
}
