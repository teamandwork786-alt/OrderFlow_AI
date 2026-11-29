import {
  PAID_OUTSIDE_LABEL,
  REPORT_TIME_ZONE,
  type RefundApplicantsQuery,
  type RefundApplicantsReport,
  type RefundStatus
} from "@orderflow/shared";
import type { Queryable } from "../db.js";

const APPLICATION_LIMIT = 500;
const TZ = `'${REPORT_TIME_ZONE}'`;

interface RefundRow extends Record<string, unknown> {
  application_id: string;
  application_number: string;
  applied_at: Date;
  order_number: string;
  customer_name: string | null;
  product_title: string;
  product_sku: string;
  quantity: number;
  reason: string;
  status: RefundStatus;
  reviewer_name: string | null;
  reviewed_at: Date | null;
  delivery_charge_pkr: string | null;
  approved_amount_pkr: string | null;
  paid_outside_amount: string | null;
  paid_outside_reference: string | null;
  paid_outside_recorded_at: Date | null;
}

/**
 * One entry per refund application filed in the range, with its lines. This
 * report lists records. It never states that a refund was issued: a paid
 * outside figure is shown only with its own label.
 */
export async function refundApplicants(
  db: Queryable,
  query: RefundApplicantsQuery
): Promise<RefundApplicantsReport> {
  const result = await db.query<RefundRow>(
    `WITH b AS (
       SELECT ($1::date)::timestamp AT TIME ZONE ${TZ} AS s,
              (($2::date + 1))::timestamp AT TIME ZONE ${TZ} AS e
     ),
     picked AS (
       SELECT DISTINCT r.application_id, r.applied_at
         FROM report_refunds_v r, b
        WHERE r.applied_at >= b.s AND r.applied_at < b.e
        ORDER BY r.applied_at DESC, r.application_id
        LIMIT ${APPLICATION_LIMIT + 1}
     )
     SELECT r.application_id, r.application_number, r.applied_at, r.order_number,
            r.customer_name, r.product_title, r.product_sku, r.quantity, r.reason,
            r.status, r.reviewer_name, r.reviewed_at,
            r.delivery_charge_pkr::text AS delivery_charge_pkr,
            r.approved_amount_pkr::text AS approved_amount_pkr,
            r.paid_outside_amount::text AS paid_outside_amount,
            r.paid_outside_reference, r.paid_outside_recorded_at
       FROM report_refunds_v r
       JOIN picked p ON p.application_id = r.application_id
      ORDER BY r.applied_at DESC, r.application_id, r.product_sku`,
    [query.from, query.to]
  );

  const byApplication = new Map<
    string,
    RefundApplicantsReport["applicants"][number]
  >();
  for (const row of result.rows) {
    let entry = byApplication.get(row.application_id);
    if (!entry) {
      entry = {
        application_number: row.application_number,
        applied_at: row.applied_at.toISOString(),
        order_number: row.order_number,
        customer_name: row.customer_name,
        reason: row.reason,
        status: row.status,
        reviewer_name: row.reviewer_name,
        reviewed_at: row.reviewed_at ? row.reviewed_at.toISOString() : null,
        delivery_charge_pkr: row.delivery_charge_pkr,
        approved_amount_pkr: row.approved_amount_pkr,
        paid_outside:
          row.paid_outside_amount !== null &&
          row.paid_outside_reference !== null &&
          row.paid_outside_recorded_at !== null
            ? {
                label: PAID_OUTSIDE_LABEL,
                amount_pkr: row.paid_outside_amount,
                reference: row.paid_outside_reference,
                recorded_at: row.paid_outside_recorded_at.toISOString()
              }
            : null,
        lines: []
      };
      byApplication.set(row.application_id, entry);
    }
    entry.lines.push({
      product_title: row.product_title,
      product_sku: row.product_sku,
      quantity: row.quantity
    });
  }

  const all = [...byApplication.values()];
  return {
    range: { from: query.from, to: query.to, time_zone: REPORT_TIME_ZONE },
    applicants: all.slice(0, APPLICATION_LIMIT),
    truncated: all.length > APPLICATION_LIMIT
  };
}
