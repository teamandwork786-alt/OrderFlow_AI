import {
  REPORT_TIME_ZONE,
  type DispatchPerformanceQuery,
  type DispatchPerformanceReport
} from "@orderflow/shared";
import type { Queryable } from "../db.js";

/** The relations a report reads. Production always uses the default views. */
export interface DispatchRelations {
  orders: string;
  items: string;
  dispatches: string;
}

export const REPORT_VIEWS: DispatchRelations = {
  orders: "report_orders_v",
  items: "report_order_items_v",
  dispatches: "report_dispatches_v"
};

const ROW_LIMIT = 500;
const TZ = `'${REPORT_TIME_ZONE}'`;

// Karachi calendar days become a half-open UTC interval: [from 00:00, to+1 00:00).
const BOUNDS = `(
  SELECT ($1::date)::timestamp AT TIME ZONE ${TZ} AS s,
         (($2::date + 1))::timestamp AT TIME ZONE ${TZ} AS e
)`;

function assertIdentifier(name: string): string {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) {
    throw new Error("Unsafe relation name.");
  }
  return name;
}

/**
 * Report scope (PRD FR-12). The population is every non-cancelled order whose
 * payment was verified, or that was dispatched, inside the range. An order is
 * included in the turnaround figures only when it has both timestamps and the
 * dispatch is not before the payment. Everything else is counted as excluded
 * and never silently dropped.
 */
function summarySql(r: DispatchRelations): string {
  const orders = assertIdentifier(r.orders);
  const items = assertIdentifier(r.items);
  const dispatches = assertIdentifier(r.dispatches);
  return `
WITH b AS ${BOUNDS},
pop AS (
  SELECT o.* FROM ${orders} o, b
   WHERE NOT o.is_cancelled
     AND ((o.payment_verified_at >= b.s AND o.payment_verified_at < b.e)
       OR (o.dispatched_at >= b.s AND o.dispatched_at < b.e))
),
inc AS (
  SELECT extract(epoch FROM (dispatched_at - payment_verified_at)) AS secs
    FROM pop
   WHERE payment_verified_at IS NOT NULL AND dispatched_at IS NOT NULL
     AND dispatched_at >= payment_verified_at
),
verified AS (
  SELECT o.order_id, o.total_pkr FROM ${orders} o, b
   WHERE NOT o.is_cancelled
     AND o.payment_verified_at >= b.s AND o.payment_verified_at < b.e
)
SELECT
  (SELECT count(*) FROM pop)::int AS orders_in_range,
  (SELECT count(*) FROM ${orders} o, b
    WHERE NOT o.is_cancelled AND o.dispatched_at >= b.s AND o.dispatched_at < b.e)::int AS dispatched_count,
  (SELECT count(*) FROM ${orders} o, b
    WHERE NOT o.is_cancelled AND o.delivered_at >= b.s AND o.delivered_at < b.e)::int AS delivered_count,
  (SELECT count(*) FROM ${dispatches} d, b
    WHERE d.is_offline AND d.dispatched_at >= b.s AND d.dispatched_at < b.e)::int AS offline_dispatch_count,
  (SELECT count(*) FROM inc)::int AS included_count,
  (SELECT round(avg(secs)) FROM inc) AS average_turnaround_seconds,
  (SELECT round(percentile_cont(0.5) WITHIN GROUP (ORDER BY secs)) FROM inc) AS median_turnaround_seconds,
  (SELECT round(min(secs)) FROM inc) AS min_turnaround_seconds,
  (SELECT round(max(secs)) FROM inc) AS max_turnaround_seconds,
  (SELECT count(*) FROM pop WHERE dispatched_at IS NULL)::int AS not_yet_dispatched,
  (SELECT count(*) FROM verified)::int AS verified_orders_count,
  (SELECT to_char(coalesce(sum(total_pkr), 0), 'FM999999999990.00') FROM verified) AS verified_sales_pkr,
  (SELECT coalesce(sum(i.quantity), 0)::int FROM ${items} i
     JOIN verified v ON v.order_id = i.order_id) AS units_sold`;
}

function bucketsSql(r: DispatchRelations): string {
  const orders = assertIdentifier(r.orders);
  const items = assertIdentifier(r.items);
  return `
WITH b AS ${BOUNDS},
series AS (
  SELECT generate_series(
           date_trunc($3, $1::date::timestamp),
           date_trunc($3, $2::date::timestamp),
           ('1 ' || $3)::interval
         ) AS k
),
disp AS (
  SELECT date_trunc($3, o.dispatched_at AT TIME ZONE ${TZ}) AS k,
         count(*) AS dispatched_count,
         count(*) FILTER (WHERE o.payment_verified_at IS NOT NULL
                            AND o.dispatched_at >= o.payment_verified_at) AS included_count,
         round(avg(extract(epoch FROM (o.dispatched_at - o.payment_verified_at)))
               FILTER (WHERE o.payment_verified_at IS NOT NULL
                         AND o.dispatched_at >= o.payment_verified_at)) AS average_turnaround_seconds,
         round(percentile_cont(0.5) WITHIN GROUP
               (ORDER BY extract(epoch FROM (o.dispatched_at - o.payment_verified_at)))
               FILTER (WHERE o.payment_verified_at IS NOT NULL
                         AND o.dispatched_at >= o.payment_verified_at)) AS median_turnaround_seconds
    FROM ${orders} o, b
   WHERE NOT o.is_cancelled AND o.dispatched_at >= b.s AND o.dispatched_at < b.e
   GROUP BY 1
),
deliv AS (
  SELECT date_trunc($3, o.delivered_at AT TIME ZONE ${TZ}) AS k, count(*) AS delivered_count
    FROM ${orders} o, b
   WHERE NOT o.is_cancelled AND o.delivered_at >= b.s AND o.delivered_at < b.e
   GROUP BY 1
),
paid AS (
  SELECT date_trunc($3, o.payment_verified_at AT TIME ZONE ${TZ}) AS k,
         count(*) AS verified_orders_count,
         sum(o.total_pkr) AS sales,
         coalesce(sum((SELECT sum(i.quantity) FROM ${items} i WHERE i.order_id = o.order_id)), 0) AS units
    FROM ${orders} o, b
   WHERE NOT o.is_cancelled AND o.payment_verified_at >= b.s AND o.payment_verified_at < b.e
   GROUP BY 1
)
SELECT to_char(series.k, 'YYYY-MM-DD') AS bucket_start,
       coalesce(disp.dispatched_count, 0)::int AS dispatched_count,
       coalesce(deliv.delivered_count, 0)::int AS delivered_count,
       coalesce(disp.included_count, 0)::int AS included_count,
       disp.average_turnaround_seconds,
       disp.median_turnaround_seconds,
       coalesce(paid.verified_orders_count, 0)::int AS verified_orders_count,
       to_char(coalesce(paid.sales, 0), 'FM999999999990.00') AS verified_sales_pkr,
       coalesce(paid.units, 0)::int AS units_sold
  FROM series
  LEFT JOIN disp ON disp.k = series.k
  LEFT JOIN deliv ON deliv.k = series.k
  LEFT JOIN paid ON paid.k = series.k
 ORDER BY series.k`;
}

function rowsSql(r: DispatchRelations): string {
  const orders = assertIdentifier(r.orders);
  return `
WITH b AS ${BOUNDS}
SELECT o.order_number,
       o.payment_verified_at,
       o.dispatched_at,
       o.delivered_at,
       CASE WHEN o.payment_verified_at IS NOT NULL AND o.dispatched_at IS NOT NULL
             AND o.dispatched_at >= o.payment_verified_at
            THEN round(extract(epoch FROM (o.dispatched_at - o.payment_verified_at))) END AS turnaround_seconds,
       CASE WHEN o.dispatched_at IS NULL THEN 'not_yet_dispatched'
            WHEN o.payment_verified_at IS NULL OR o.dispatched_at < o.payment_verified_at
            THEN 'negative_duration' END AS excluded_reason
  FROM ${orders} o, b
 WHERE NOT o.is_cancelled
   AND ((o.payment_verified_at >= b.s AND o.payment_verified_at < b.e)
     OR (o.dispatched_at >= b.s AND o.dispatched_at < b.e))
 ORDER BY coalesce(o.dispatched_at, o.payment_verified_at) DESC, o.order_number DESC
 LIMIT ${ROW_LIMIT + 1}`;
}

interface SummaryRow extends Record<string, unknown> {
  orders_in_range: number;
  dispatched_count: number;
  delivered_count: number;
  offline_dispatch_count: number;
  included_count: number;
  average_turnaround_seconds: string | null;
  median_turnaround_seconds: string | null;
  min_turnaround_seconds: string | null;
  max_turnaround_seconds: string | null;
  not_yet_dispatched: number;
  verified_orders_count: number;
  verified_sales_pkr: string;
  units_sold: number;
}

interface BucketRow extends Record<string, unknown> {
  bucket_start: string;
  dispatched_count: number;
  delivered_count: number;
  included_count: number;
  average_turnaround_seconds: string | null;
  median_turnaround_seconds: string | null;
  verified_orders_count: number;
  verified_sales_pkr: string;
  units_sold: number;
}

interface OrderRow extends Record<string, unknown> {
  order_number: string;
  payment_verified_at: Date | null;
  dispatched_at: Date | null;
  delivered_at: Date | null;
  turnaround_seconds: string | null;
  excluded_reason: "not_yet_dispatched" | "negative_duration" | null;
}

function seconds(value: string | null): number | null {
  return value === null ? null : Number(value);
}

function iso(value: Date | null): string | null {
  return value === null ? null : value.toISOString();
}

/** Today in Karachi, from the database clock, as YYYY-MM-DD. */
export async function karachiToday(db: Queryable): Promise<string> {
  const result = await db.query<{ today: string }>(
    `SELECT to_char((now() AT TIME ZONE ${TZ})::date, 'YYYY-MM-DD') AS today`
  );
  const row = result.rows[0];
  if (!row) throw new Error("The database returned no date.");
  return row.today;
}

export async function dispatchPerformance(
  db: Queryable,
  query: DispatchPerformanceQuery,
  relations: DispatchRelations = REPORT_VIEWS
): Promise<DispatchPerformanceReport> {
  let from: string;
  let to: string;
  if (query.preset === "today") {
    from = to = await karachiToday(db);
  } else if (query.from && query.to) {
    from = query.from;
    to = query.to;
  } else {
    throw new Error("A custom range needs both dates.");
  }

  const summaryResult = await db.query<SummaryRow>(summarySql(relations), [
    from,
    to
  ]);
  const summary = summaryResult.rows[0];
  if (!summary) throw new Error("The summary query returned no row.");

  const rowResult = await db.query<OrderRow>(rowsSql(relations), [from, to]);
  const truncated = rowResult.rows.length > ROW_LIMIT;
  const orderRows = rowResult.rows.slice(0, ROW_LIMIT);

  let buckets: BucketRow[] = [];
  if (query.bucket !== "none") {
    const bucketResult = await db.query<BucketRow>(bucketsSql(relations), [
      from,
      to,
      query.bucket
    ]);
    buckets = bucketResult.rows;
  }

  const excluded = summary.orders_in_range - summary.included_count;
  return {
    range: { preset: query.preset, from, to, time_zone: REPORT_TIME_ZONE },
    bucket: query.bucket,
    summary: {
      orders_in_range: summary.orders_in_range,
      dispatched_count: summary.dispatched_count,
      delivered_count: summary.delivered_count,
      offline_dispatch_count: summary.offline_dispatch_count,
      included_count: summary.included_count,
      average_turnaround_seconds: seconds(summary.average_turnaround_seconds),
      median_turnaround_seconds: seconds(summary.median_turnaround_seconds),
      min_turnaround_seconds: seconds(summary.min_turnaround_seconds),
      max_turnaround_seconds: seconds(summary.max_turnaround_seconds),
      verified_orders_count: summary.verified_orders_count,
      verified_sales_pkr: summary.verified_sales_pkr,
      units_sold: summary.units_sold
    },
    // Always present, even when zero (D-17).
    excluded: {
      excluded_missing_timestamps_count: excluded,
      not_yet_dispatched: summary.not_yet_dispatched,
      negative_duration: excluded - summary.not_yet_dispatched
    },
    buckets: buckets.map((row) => ({
      bucket_start: row.bucket_start,
      dispatched_count: row.dispatched_count,
      delivered_count: row.delivered_count,
      included_count: row.included_count,
      average_turnaround_seconds: seconds(row.average_turnaround_seconds),
      median_turnaround_seconds: seconds(row.median_turnaround_seconds),
      verified_orders_count: row.verified_orders_count,
      verified_sales_pkr: row.verified_sales_pkr,
      units_sold: row.units_sold
    })),
    rows: orderRows.map((row) => ({
      order_number: row.order_number,
      payment_verified_at: iso(row.payment_verified_at),
      dispatched_at: iso(row.dispatched_at),
      delivered_at: iso(row.delivered_at),
      turnaround_seconds: seconds(row.turnaround_seconds),
      excluded_reason: row.excluded_reason
    })),
    rows_truncated: truncated
  };
}
