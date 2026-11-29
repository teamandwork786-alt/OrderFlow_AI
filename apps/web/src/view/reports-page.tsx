import { useState, type FormEvent } from "react";
import { Navigate } from "react-router-dom";
import {
  PAID_OUTSIDE_LABEL,
  REFUND_LABEL,
  hasPermission,
  type DispatchPerformanceReport,
  type ReportBucket
} from "@orderflow/shared";
import {
  excludedText,
  formatDuration,
  formatKarachi,
  karachiToday,
  rangeProblem,
  useDispatchPerformance,
  useRefundApplicants
} from "../controller/reports.js";
import { usePageTitle } from "../controller/page.js";
import type { CurrentUser } from "../model/api-client.js";
import { formatPkr, parseMoney } from "../model/money.js";
import type { ReportRange } from "../model/reports-api.js";
import { PageFrame } from "./page-frame.js";
import { refundPillClass, refundStatusText } from "./refund-labels.js";

const BUCKETS: ReadonlyArray<{ value: ReportBucket; label: string }> = [
  { value: "none", label: "No grouping" },
  { value: "day", label: "Daily" },
  { value: "week", label: "Weekly" },
  { value: "month", label: "Monthly" }
];

const EXCLUDED_REASON_TEXT = {
  not_yet_dispatched: "Not yet dispatched",
  negative_duration: "Dispatch time is before payment time"
} as const;

function errorText(error: unknown): string {
  const problem = error as Error & { code?: string };
  if (problem.code === "REPORTS_UNAVAILABLE") {
    return "Reports are not available right now. Try again in a moment.";
  }
  if (problem.code === "REPORT_SERVICE_ERROR") {
    return "The report could not be built. Try again in a moment.";
  }
  return problem.message || "The report could not be loaded.";
}

/**
 * Reports (FR-12). Owner, Admin and the report capability read two reports:
 * dispatch performance and refund applicants. The page only displays what the
 * analytics service calculated; it never works out a figure itself.
 */
export function ReportsPage({ user }: { user: CurrentUser }) {
  usePageTitle("Reports · OrderFlow Operations");
  if (
    user.roles.includes("customer") ||
    !hasPermission(user.permissions, "report.view")
  ) {
    return <Navigate to="/no-access" replace />;
  }
  return (
    <PageFrame variant="operations" user={user}>
      <main className="content reports-layout">
        <h1>Reports</h1>
        <ReportsBody />
      </main>
    </PageFrame>
  );
}

function ReportsBody() {
  const today = karachiToday();
  const [applied, setApplied] = useState<ReportRange>({
    preset: "today",
    from: today,
    to: today,
    bucket: "none"
  });
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [problem, setProblem] = useState<string | null>(null);

  const dispatch = useDispatchPerformance(applied);
  const report = dispatch.data;
  const refunds = useRefundApplicants(
    report ? { from: report.range.from, to: report.range.to } : null
  );

  function showToday() {
    setProblem(null);
    setFrom(today);
    setTo(today);
    setApplied((current) => ({ ...current, preset: "today" }));
  }

  function showRange(event: FormEvent) {
    event.preventDefault();
    const issue = rangeProblem(from, to);
    setProblem(issue);
    if (issue) return;
    setApplied((current) => ({ ...current, preset: "custom", from, to }));
  }

  return (
    <>
      <section className="card" aria-labelledby="report-range-heading">
        <h2 id="report-range-heading">Dispatch performance</h2>
        <p className="hint">
          Dates are Karachi calendar days (Asia/Karachi). A range runs from the
          start of the From day to the end of the To day.
        </p>
        <form className="report-controls" onSubmit={showRange} noValidate>
          <button
            type="button"
            className={applied.preset === "today" ? "chip chip-active" : "chip"}
            aria-pressed={applied.preset === "today"}
            onClick={showToday}
          >
            Today
          </button>
          <label>
            From
            <input
              type="date"
              value={from}
              onChange={(event) => setFrom(event.target.value)}
              aria-describedby={problem ? "report-range-problem" : undefined}
            />
          </label>
          <label>
            To
            <input
              type="date"
              value={to}
              onChange={(event) => setTo(event.target.value)}
              aria-describedby={problem ? "report-range-problem" : undefined}
            />
          </label>
          <button className="button" type="submit">
            Show range
          </button>
        </form>
        {problem && (
          <p className="form-error" role="alert" id="report-range-problem">
            {problem}
          </p>
        )}
        <div className="queue-filters" role="group" aria-label="Group by">
          {BUCKETS.map((bucket) => (
            <button
              key={bucket.value}
              type="button"
              className={
                bucket.value === applied.bucket ? "chip chip-active" : "chip"
              }
              aria-pressed={bucket.value === applied.bucket}
              onClick={() =>
                setApplied((current) => ({ ...current, bucket: bucket.value }))
              }
            >
              {bucket.label}
            </button>
          ))}
        </div>
        {dispatch.isPending && (
          <p className="status-message" role="status">
            Loading the report…
          </p>
        )}
        {dispatch.isError && (
          <p className="form-error" role="alert" data-testid="report-error">
            {errorText(dispatch.error)}
          </p>
        )}
        {report && <DispatchReport report={report} />}
      </section>

      <section className="card" aria-labelledby="refund-report-heading">
        <h2 id="refund-report-heading">Refund applicants</h2>
        <p className="refund-label">{REFUND_LABEL}</p>
        {refunds.isError && (
          <p className="form-error" role="alert">
            {errorText(refunds.error)}
          </p>
        )}
        {refunds.data && refunds.data.applicants.length === 0 && (
          <p
            className="status-message"
            role="status"
            data-testid="refunds-empty"
          >
            No refund applications were filed in this range.
          </p>
        )}
        {refunds.data && refunds.data.applicants.length > 0 && (
          <div className="table-scroll">
            <table className="detail-table" data-testid="refund-applicants">
              <thead>
                <tr>
                  <th scope="col">Application</th>
                  <th scope="col">Order</th>
                  <th scope="col">Customer</th>
                  <th scope="col">Items</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Status</th>
                  <th scope="col">Reviewer</th>
                  <th scope="col">Amounts</th>
                </tr>
              </thead>
              <tbody>
                {refunds.data.applicants.map((applicant) => (
                  <tr
                    key={applicant.application_number}
                    data-number={applicant.application_number}
                  >
                    <td>
                      {applicant.application_number}
                      <span className="hint-inline">
                        {" "}
                        {formatKarachi(applicant.applied_at)}
                      </span>
                    </td>
                    <td>{applicant.order_number}</td>
                    <td>{applicant.customer_name ?? "-"}</td>
                    <td>
                      <ul className="refund-mini-list">
                        {applicant.lines.map((line) => (
                          <li key={line.product_sku}>
                            {line.product_title} ({line.product_sku}) x{" "}
                            {line.quantity}
                          </li>
                        ))}
                      </ul>
                    </td>
                    <td>{applicant.reason}</td>
                    <td>
                      <span className={refundPillClass(applicant.status)}>
                        {refundStatusText(applicant.status)}
                      </span>
                    </td>
                    <td>
                      {applicant.reviewer_name ?? "-"}
                      {applicant.reviewed_at && (
                        <span className="hint-inline">
                          {" "}
                          {formatKarachi(applicant.reviewed_at)}
                        </span>
                      )}
                    </td>
                    <td>
                      {applicant.approved_amount_pkr
                        ? `Approved ${formatPkr(parseMoney(applicant.approved_amount_pkr))}`
                        : "-"}
                      {applicant.delivery_charge_pkr && (
                        <div className="hint-inline">
                          Delivery charge{" "}
                          {formatPkr(parseMoney(applicant.delivery_charge_pkr))}
                        </div>
                      )}
                      {applicant.paid_outside && (
                        <div>
                          <span className="pill pill-ok">
                            {PAID_OUTSIDE_LABEL}
                          </span>{" "}
                          {formatPkr(
                            parseMoney(applicant.paid_outside.amount_pkr)
                          )}
                          <span className="hint-inline">
                            {" "}
                            Ref {applicant.paid_outside.reference}
                          </span>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {refunds.data?.truncated && (
          <p className="hint">Only the newest 500 applications are shown.</p>
        )}
      </section>
    </>
  );
}

function DispatchReport({ report }: { report: DispatchPerformanceReport }) {
  const { summary, excluded } = report;
  const rangeLabel =
    report.range.from === report.range.to
      ? report.range.from
      : `${report.range.from} to ${report.range.to}`;
  const cards: ReadonlyArray<[string, string, string]> = [
    ["dispatched", "Orders dispatched", String(summary.dispatched_count)],
    ["delivered", "Orders delivered", String(summary.delivered_count)],
    ["offline", "Offline dispatches", String(summary.offline_dispatch_count)],
    [
      "average",
      "Average turnaround",
      formatDuration(summary.average_turnaround_seconds)
    ],
    [
      "median",
      "Median turnaround",
      formatDuration(summary.median_turnaround_seconds)
    ],
    [
      "fastest",
      "Fastest turnaround",
      formatDuration(summary.min_turnaround_seconds)
    ],
    [
      "slowest",
      "Slowest turnaround",
      formatDuration(summary.max_turnaround_seconds)
    ],
    [
      "sales",
      "Verified sales",
      formatPkr(parseMoney(summary.verified_sales_pkr))
    ],
    ["units", "Units sold", String(summary.units_sold)]
  ];
  return (
    <div data-testid="dispatch-report">
      <p className="hint" data-testid="report-range">
        Showing {rangeLabel} (Karachi time).{" "}
        {summary.orders_in_range === 0
          ? "No orders were verified or dispatched in this range."
          : `${summary.orders_in_range} ${summary.orders_in_range === 1 ? "order" : "orders"} in range.`}
      </p>
      <ul className="report-cards">
        {cards.map(([key, label, value]) => (
          <li key={key} className="report-card" data-testid={`kpi-${key}`}>
            <span className="report-card-label">{label}</span>
            <strong className="report-card-value">{value}</strong>
          </li>
        ))}
      </ul>
      <p
        className="report-excluded"
        role="status"
        data-testid="report-excluded"
      >
        {excludedText(excluded.excluded_missing_timestamps_count)}.
        <span className="hint-inline">
          {" "}
          Not yet dispatched: {excluded.not_yet_dispatched}. Dispatch time
          before payment time: {excluded.negative_duration}.
        </span>
      </p>

      {report.bucket !== "none" && (
        <div className="table-scroll">
          <table className="detail-table" data-testid="report-buckets">
            <caption>
              {BUCKETS.find((bucket) => bucket.value === report.bucket)?.label}{" "}
              figures. Each figure is counted on its own date.
              {report.bucket === "week" && " Weeks start on Monday."}
            </caption>
            <thead>
              <tr>
                <th scope="col">
                  {report.bucket === "month"
                    ? "Month starting"
                    : report.bucket === "week"
                      ? "Week starting"
                      : "Day"}
                </th>
                <th scope="col">Dispatched</th>
                <th scope="col">Delivered</th>
                <th scope="col">Average turnaround</th>
                <th scope="col">Median turnaround</th>
                <th scope="col">Verified sales</th>
                <th scope="col">Units</th>
              </tr>
            </thead>
            <tbody>
              {report.buckets.map((bucket) => (
                <tr key={bucket.bucket_start}>
                  <td>{bucket.bucket_start}</td>
                  <td>{bucket.dispatched_count}</td>
                  <td>{bucket.delivered_count}</td>
                  <td>{formatDuration(bucket.average_turnaround_seconds)}</td>
                  <td>{formatDuration(bucket.median_turnaround_seconds)}</td>
                  <td>{formatPkr(parseMoney(bucket.verified_sales_pkr))}</td>
                  <td>{bucket.units_sold}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h3>Orders in range</h3>
      {report.rows.length === 0 ? (
        <p
          className="status-message"
          role="status"
          data-testid="report-no-rows"
        >
          No orders to list.
        </p>
      ) : (
        <div className="table-scroll">
          <table className="detail-table" data-testid="report-rows">
            <thead>
              <tr>
                <th scope="col">Order</th>
                <th scope="col">Payment verified</th>
                <th scope="col">Dispatched</th>
                <th scope="col">Delivered</th>
                <th scope="col">Turnaround</th>
              </tr>
            </thead>
            <tbody>
              {report.rows.map((row) => (
                <tr key={row.order_number} data-order={row.order_number}>
                  <td>{row.order_number}</td>
                  <td>{formatKarachi(row.payment_verified_at)}</td>
                  <td>{formatKarachi(row.dispatched_at)}</td>
                  <td>{formatKarachi(row.delivered_at)}</td>
                  <td>
                    {row.excluded_reason ? (
                      <span className="hint-inline">
                        Excluded: {EXCLUDED_REASON_TEXT[row.excluded_reason]}
                      </span>
                    ) : (
                      formatDuration(row.turnaround_seconds)
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {report.rows_truncated && (
        <p className="hint">Only the newest 500 orders are listed.</p>
      )}
    </div>
  );
}
