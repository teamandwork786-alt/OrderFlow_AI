import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import pg from "pg";
import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { createAnalyticsApp } from "../src/app.js";
import { dispatchPerformance } from "../src/reports/dispatch-performance.js";

const ownerUrl = process.env.IDENTITY_TEST_DATABASE_OWNER_URL;
const roUrl = process.env.IDENTITY_TEST_DATABASE_RO_URL;
if (!ownerUrl || !roUrl) {
  throw new Error(
    "IDENTITY_TEST_DATABASE_{OWNER,RO}_URL must point to the isolated test database"
  );
}
const owner = new pg.Pool({ connectionString: ownerUrl });
const readOnly = new pg.Pool({ connectionString: roUrl });

const SECRET = randomBytes(32).toString("base64url");
const app = createAnalyticsApp({ db: readOnly, internalSecret: SECRET });
const auth = { "X-Internal-Secret": SECRET };

function must<T>(value: T | undefined): T {
  if (value === undefined)
    throw new Error("Expected a value in the test data.");
  return value;
}

// The test database is shared and orders are never deleted, so every run
// works in its own far-future window of calendar days.
const BASE_MS =
  Date.UTC(2200, 0, 1) + Math.floor(Math.random() * 100_000) * 86_400_000;
function day(offset: number): string {
  return new Date(BASE_MS + offset * 86_400_000).toISOString().slice(0, 10);
}
/** A Karachi (UTC+5) wall-clock time on a given day offset. */
function karachi(offset: number, time: string): string {
  return `${day(offset)}T${time}+05:00`;
}

const staff = must(
  (
    await owner.query<{ id: string }>(
      `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'Analytics staff', $2) RETURNING id`,
      [`an-${randomUUID()}`, `an-${randomUUID()}@example.test`]
    )
  ).rows[0]
).id;
const customer = must(
  (
    await owner.query<{ id: string }>(
      `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'Analytics customer', $2) RETURNING id`,
      [`an-${randomUUID()}`, `an-${randomUUID()}@example.test`]
    )
  ).rows[0]
).id;
const productId = must(
  (await owner.query<{ id: string }>(`SELECT id FROM products LIMIT 1`)).rows[0]
).id;

interface OrderSpec {
  verified: string;
  dispatched?: string;
  delivered?: string;
  offline?: boolean;
  cancelled?: boolean;
  quantity?: number;
  storefront?: boolean;
}

async function makeOrder(
  spec: OrderSpec
): Promise<{ id: string; number: string }> {
  const quantity = spec.quantity ?? 1;
  const created = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name,
       recipient_phone, recipient_email, delivery_address, lifecycle_status,
       payment_verified_at, payment_method, payment_reference, payment_confirmed_by,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, CASE WHEN $3::boolean THEN 'STOREFRONT' ELSE 'MANUAL' END,
       CASE WHEN $3::boolean THEN $4::uuid END, 'Analytics Person', '+923001112233',
       CASE WHEN $3::boolean THEN 'private-an@example.test' END,
       '9 Secret Lane, Karachi', 'PAID', $5::timestamptz, 'BANK_TRANSFER',
       'TX-AN-SECRET', $2, $6::numeric, 100, $6::numeric + 100)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      staff,
      spec.storefront ?? false,
      customer,
      spec.verified,
      quantity * 500
    ]
  );
  const order = must(created.rows[0]);
  await owner.query(
    `INSERT INTO order_items (order_id, product_id, product_title, product_sku,
       quantity, unit_price_pkr, line_total_pkr)
     VALUES ($1, $2, 'Analytics piece', 'AN-1', $3, 500, $3 * 500)`,
    [order.id, productId, quantity]
  );
  if (spec.cancelled) {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancellation_reason = 'Analytics test',
              cancelled_at = $2::timestamptz WHERE id = $1`,
      [order.id, spec.verified]
    );
    return { id: order.id, number: order.order_number };
  }
  if (spec.dispatched) {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
      [order.id]
    );
    for (let step = 1; step <= 5; step += 1) {
      await owner.query(
        `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
         VALUES ($1, $2, true, now(), $3)`,
        [order.id, step, staff]
      );
    }
    await owner.query(
      `INSERT INTO dispatches (order_id, tracking_number, dispatched_by, is_offline)
       VALUES ($1::uuid, 'TRK-AN-' || substr($1::uuid::text, 1, 6), $2, $3)`,
      [order.id, staff, spec.offline ?? false]
    );
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = $2::timestamptz WHERE id = $1`,
      [order.id, spec.dispatched]
    );
    if (spec.delivered) {
      await owner.query(
        `UPDATE orders SET lifecycle_status = 'DELIVERED', delivered_at = $2::timestamptz,
                delivered_by = $3 WHERE id = $1`,
        [order.id, spec.delivered, staff]
      );
    }
  }
  return { id: order.id, number: order.order_number };
}

function get(path: string, headers: Record<string, string> = auth) {
  return request(app).get(path).set(headers);
}

describe("Slice 5B analytics service (scenarios 26, 60, 62)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), readOnly.end()]);
  });

  it("5B-A01 refuses a missing, wrong or differently sized internal secret; health stays open (scenario 62)", async () => {
    const path = `/internal/reports/dispatch-performance?from=${day(0)}&to=${day(0)}`;
    expect((await request(app).get(path)).status).toBe(401);
    expect((await get(path, { "X-Internal-Secret": "wrong" })).status).toBe(
      401
    );
    expect((await get(path, { "X-Internal-Secret": "" })).status).toBe(401);
    expect(
      (await get(path, { "X-Internal-Secret": `${SECRET}x` })).status
    ).toBe(401);
    expect(
      (await get(path, { "X-Internal-Secret": SECRET.toUpperCase() })).status
    ).toBe(401);
    const refused = await request(app).get(path);
    expect(refused.body.error.code).toBe("UNAUTHENTICATED");
    expect(JSON.stringify(refused.body)).not.toContain(SECRET);
    expect((await get(path)).status).toBe(200);
    expect((await request(app).get("/health")).status).toBe(200);
    expect(
      (await request(app).get("/internal/reports/refund-applicants")).status
    ).toBe(401);
  });

  it("5B-A02 sets no cookies and no CORS headers (scenario 62)", async () => {
    const response = await get(
      `/internal/reports/dispatch-performance?from=${day(0)}&to=${day(0)}`,
      { ...auth, Origin: "http://evil.example" }
    );
    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    expect(response.headers["set-cookie"]).toBeUndefined();
    expect(response.headers["x-powered-by"]).toBeUndefined();
  });

  it("5B-A03 rejects bad ranges and parameters", async () => {
    const bad = [
      "preset=custom",
      `from=${day(0)}`,
      `from=${day(2)}&to=${day(0)}`,
      `from=${day(0)}&to=${day(400)}`,
      "from=2200-02-30&to=2200-03-01",
      "from=yesterday&to=today",
      `from=${day(0)}&to=${day(1)}&bucket=hour`,
      `preset=tomorrow`
    ];
    for (const query of bad) {
      const response = await get(
        `/internal/reports/dispatch-performance?${query}`
      );
      expect(response.status, query).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_FAILED");
    }
    expect(
      (await get(`/internal/reports/refund-applicants?from=${day(0)}`)).status
    ).toBe(400);
  });

  it("5B-A04 an empty range reports zero counts and N/A averages, with excluded always present (scenarios 26, 60)", async () => {
    const response = await get(
      `/internal/reports/dispatch-performance?from=${day(0)}&to=${day(3)}&bucket=day`
    );
    expect(response.status).toBe(200);
    expect(response.body.summary).toEqual({
      orders_in_range: 0,
      dispatched_count: 0,
      delivered_count: 0,
      offline_dispatch_count: 0,
      included_count: 0,
      average_turnaround_seconds: null,
      median_turnaround_seconds: null,
      min_turnaround_seconds: null,
      max_turnaround_seconds: null,
      verified_orders_count: 0,
      verified_sales_pkr: "0.00",
      units_sold: 0
    });
    expect(response.body.excluded).toEqual({
      excluded_missing_timestamps_count: 0,
      not_yet_dispatched: 0,
      negative_duration: 0
    });
    expect(response.body.rows).toEqual([]);
    expect(response.body.rows_truncated).toBe(false);
    expect(response.body.buckets).toHaveLength(4);
    expect(response.body.range.time_zone).toBe("Asia/Karachi");
  });

  it("5B-A05 applies the report definitions to a known set of orders (scenario 60)", async () => {
    // Window: days 10..12. Times are Karachi wall-clock.
    const a = await makeOrder({
      verified: karachi(10, "09:00:00"),
      dispatched: karachi(10, "11:00:00"),
      delivered: karachi(11, "10:00:00"),
      quantity: 2
    }); // included, 2 h
    const b = await makeOrder({
      verified: karachi(10, "10:00:00"),
      dispatched: karachi(10, "14:00:00"),
      offline: true,
      quantity: 3
    }); // included, 4 h, offline
    const c = await makeOrder({
      verified: karachi(11, "08:00:00"),
      dispatched: karachi(12, "08:00:00"),
      quantity: 1
    }); // included, 24 h
    const d = await makeOrder({
      verified: karachi(11, "12:00:00"),
      quantity: 4
    });
    // d: verified, not yet dispatched -> excluded (not_yet_dispatched)
    await makeOrder({
      verified: karachi(11, "13:00:00"),
      cancelled: true,
      quantity: 5
    }); // cancelled -> nowhere
    const e = await makeOrder({
      verified: karachi(9, "10:00:00"),
      dispatched: karachi(10, "22:00:00"),
      quantity: 1
    }); // verified before the window, dispatched inside it: in the population, included (36 h)

    const response = await get(
      `/internal/reports/dispatch-performance?from=${day(10)}&to=${day(12)}`
    );
    expect(response.status).toBe(200);
    const summary = response.body.summary;
    expect(summary.orders_in_range).toBe(5); // a b c d e
    expect(summary.dispatched_count).toBe(4); // a b c e
    expect(summary.delivered_count).toBe(1); // a
    expect(summary.offline_dispatch_count).toBe(1); // b
    expect(summary.included_count).toBe(4);
    // Durations in seconds: 2h, 4h, 24h, 36h
    expect(summary.min_turnaround_seconds).toBe(2 * 3600);
    expect(summary.max_turnaround_seconds).toBe(36 * 3600);
    expect(summary.average_turnaround_seconds).toBe(
      ((2 + 4 + 24 + 36) / 4) * 3600
    );
    expect(summary.median_turnaround_seconds).toBe(((4 + 24) / 2) * 3600);
    // Verified in window: a b c d (not e: verified before; not the cancelled one)
    expect(summary.verified_orders_count).toBe(4);
    expect(summary.units_sold).toBe(2 + 3 + 1 + 4);
    // total = quantity * 500 + 100 delivery: 1100 + 1600 + 600 + 2100
    expect(summary.verified_sales_pkr).toBe("5400.00");
    expect(response.body.excluded).toEqual({
      excluded_missing_timestamps_count: 1,
      not_yet_dispatched: 1,
      negative_duration: 0
    });
    const numbers = response.body.rows.map(
      (row: { order_number: string }) => row.order_number
    );
    expect(numbers).toEqual(
      expect.arrayContaining([a.number, b.number, c.number, d.number, e.number])
    );
    expect(numbers).toHaveLength(5);
    const rowD = response.body.rows.find(
      (row: { order_number: string }) => row.order_number === d.number
    );
    expect(rowD).toMatchObject({
      dispatched_at: null,
      turnaround_seconds: null,
      excluded_reason: "not_yet_dispatched"
    });
    const rowA = response.body.rows.find(
      (row: { order_number: string }) => row.order_number === a.number
    );
    expect(rowA.turnaround_seconds).toBe(7200);
    expect(rowA.delivered_at).not.toBeNull();
    expect(response.body.buckets).toEqual([]);
  });

  it("5B-A06 uses Karachi calendar days, half-open, for the range edges (scenario 26)", async () => {
    const lateOnLastDay = await makeOrder({
      verified: karachi(20, "23:59:59")
    });
    const firstOfNextDay = await makeOrder({
      verified: karachi(21, "00:00:00")
    });
    const firstOfDay = await makeOrder({ verified: karachi(20, "00:00:00") });
    const justBefore = await makeOrder({ verified: karachi(19, "23:59:59") });
    const response = await get(
      `/internal/reports/dispatch-performance?from=${day(20)}&to=${day(20)}`
    );
    const numbers = response.body.rows.map(
      (row: { order_number: string }) => row.order_number
    );
    expect(numbers).toContain(lateOnLastDay.number);
    expect(numbers).toContain(firstOfDay.number);
    expect(numbers).not.toContain(firstOfNextDay.number);
    expect(numbers).not.toContain(justBefore.number);
    expect(response.body.summary.verified_orders_count).toBe(2);
  });

  it("5B-A07 excludes and counts a negative duration (scenario 26)", async () => {
    // The orders table forbids a dispatch before its payment, so the rule is
    // checked on temporary copies of the view shapes in one owner session.
    const client = await owner.connect();
    try {
      await client.query(
        `CREATE TEMP TABLE tmp_orders AS SELECT * FROM report_orders_v WITH NO DATA`
      );
      await client.query(
        `CREATE TEMP TABLE tmp_items AS SELECT * FROM report_order_items_v WITH NO DATA`
      );
      await client.query(
        `CREATE TEMP TABLE tmp_dispatches AS SELECT * FROM report_dispatches_v WITH NO DATA`
      );
      const insert = (
        number: string,
        verified: string | null,
        dispatched: string | null
      ) =>
        client.query(
          `INSERT INTO tmp_orders (order_id, order_number, lifecycle_status, subtotal_pkr,
             delivery_charge_pkr, total_pkr, payment_verified_at, dispatched_at, is_cancelled)
           VALUES (gen_random_uuid(), $1, 'DISPATCHED', 500, 100, 600, $2::timestamptz,
             $3::timestamptz, false)`,
          [number, verified, dispatched]
        );
      await insert("NEG-1", karachi(30, "12:00:00"), karachi(30, "10:00:00"));
      await insert("OK-1", karachi(30, "09:00:00"), karachi(30, "10:00:00"));
      await insert("PEND-1", karachi(30, "09:00:00"), null);
      const report = await dispatchPerformance(
        client,
        { preset: "custom", from: day(30), to: day(30), bucket: "none" },
        {
          orders: "tmp_orders",
          items: "tmp_items",
          dispatches: "tmp_dispatches"
        }
      );
      expect(report.summary.orders_in_range).toBe(3);
      expect(report.summary.included_count).toBe(1);
      expect(report.summary.average_turnaround_seconds).toBe(3600);
      expect(report.excluded).toEqual({
        excluded_missing_timestamps_count: 2,
        not_yet_dispatched: 1,
        negative_duration: 1
      });
      const negative = report.rows.find((row) => row.order_number === "NEG-1");
      expect(negative).toMatchObject({
        turnaround_seconds: null,
        excluded_reason: "negative_duration"
      });
    } finally {
      client.release();
    }
  });

  it("5B-A08 buckets by day, Monday-start week and month, with empty buckets (scenario 60)", async () => {
    // Find a Wednesday so the week boundary is easy to see.
    let wednesday = 40;
    while (new Date(BASE_MS + wednesday * 86_400_000).getUTCDay() !== 3) {
      wednesday += 1;
    }
    const first = await makeOrder({
      verified: karachi(wednesday, "10:00:00"),
      dispatched: karachi(wednesday, "12:00:00")
    });
    const second = await makeOrder({
      verified: karachi(wednesday + 6, "10:00:00"), // next Tuesday
      dispatched: karachi(wednesday + 6, "13:00:00"),
      quantity: 2
    });
    void first;
    void second;
    const base = `/internal/reports/dispatch-performance?from=${day(wednesday)}&to=${day(wednesday + 7)}`;

    const daily = await get(`${base}&bucket=day`);
    expect(daily.body.buckets).toHaveLength(8);
    expect(daily.body.buckets[0].bucket_start).toBe(day(wednesday));
    expect(daily.body.buckets[0].dispatched_count).toBe(1);
    expect(daily.body.buckets[1].dispatched_count).toBe(0);
    expect(daily.body.buckets[6].dispatched_count).toBe(1);
    expect(daily.body.buckets[6].units_sold).toBe(2);

    const weekly = await get(`${base}&bucket=week`);
    const starts = weekly.body.buckets.map(
      (bucket: { bucket_start: string }) => bucket.bucket_start
    );
    expect(starts).toHaveLength(2);
    for (const start of starts) {
      expect(new Date(`${start}T00:00:00Z`).getUTCDay()).toBe(1); // Monday
    }
    expect(weekly.body.buckets[0].dispatched_count).toBe(1);
    expect(weekly.body.buckets[1].dispatched_count).toBe(1);
    expect(weekly.body.buckets[0].average_turnaround_seconds).toBe(7200);
    expect(weekly.body.buckets[1].median_turnaround_seconds).toBe(10_800);

    const monthly = await get(`${base}&bucket=month`);
    for (const bucket of monthly.body.buckets) {
      expect(bucket.bucket_start.endsWith("-01")).toBe(true);
    }
    const total = monthly.body.buckets.reduce(
      (sum: number, bucket: { dispatched_count: number }) =>
        sum + bucket.dispatched_count,
      0
    );
    expect(total).toBe(2);
  });

  it("5B-A09 the Today preset uses the Karachi day (scenario 60)", async () => {
    const fresh = await makeOrder({
      verified: new Date().toISOString()
    });
    const response = await get(
      "/internal/reports/dispatch-performance?preset=today"
    );
    expect(response.status).toBe(200);
    expect(response.body.range.preset).toBe("today");
    expect(response.body.range.from).toBe(response.body.range.to);
    const expectedToday = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Karachi"
    }).format(new Date());
    expect(response.body.range.from).toBe(expectedToday);
    expect(
      response.body.rows.map(
        (row: { order_number: string }) => row.order_number
      )
    ).toContain(fresh.number);
  });

  it("5B-A10 lists refund applicants without personal data, and never calls an application a refund", async () => {
    const order = await makeOrder({
      verified: karachi(50, "09:00:00"),
      storefront: true,
      cancelled: true,
      quantity: 2
    });
    const submitted = must(
      (
        await owner.query<{ id: string; application_number: string }>(
          `INSERT INTO refund_applications (order_id, customer_user_id, submitted_by, reason, created_at)
           VALUES ($1, $2, $3, 'Damaged in transit', $4::timestamptz)
           RETURNING id, application_number`,
          [order.id, customer, staff, karachi(50, "12:00:00")]
        )
      ).rows[0]
    );
    await owner.query(
      `INSERT INTO refund_application_items (application_id, order_item_id, product_title,
         product_sku, quantity, unit_price_pkr)
       SELECT $1, id, product_title, product_sku, 1, unit_price_pkr FROM order_items WHERE order_id = $2`,
      [submitted.id, order.id]
    );

    const response = await get(
      `/internal/reports/refund-applicants?from=${day(50)}&to=${day(50)}`
    );
    expect(response.status).toBe(200);
    expect(response.body.applicants).toHaveLength(1);
    expect(response.body.applicants[0]).toMatchObject({
      application_number: submitted.application_number,
      order_number: order.number,
      customer_name: "Analytics customer",
      reason: "Damaged in transit",
      status: "SUBMITTED",
      reviewer_name: null,
      paid_outside: null,
      lines: [
        { product_title: "Analytics piece", product_sku: "AN-1", quantity: 1 }
      ]
    });
    const text = JSON.stringify(response.body);
    expect(text).not.toMatch(/completed refund|refunded|has been refunded/i);
    expect(text).not.toContain("+923001112233");
    expect(text).not.toContain("9 Secret Lane");
    expect(text).not.toContain("private-an@example.test");
    expect(text).not.toContain("TX-AN-SECRET");

    // Approve, then record the payment made outside OrderFlow.
    await owner.query(
      `UPDATE refund_applications SET status = 'APPROVED_MANUALLY', reviewed_by = $2,
              reviewed_at = $3::timestamptz, delivery_charge_pkr = 100, approved_amount_pkr = 500
        WHERE id = $1`,
      [submitted.id, staff, karachi(51, "09:00:00")]
    );
    await owner.query(
      `UPDATE refund_applications SET paid_outside_amount = 500, paid_outside_reference = 'EASYPAISA-REF-9',
              paid_outside_recorded_by = $2, paid_outside_recorded_at = $3::timestamptz WHERE id = $1`,
      [submitted.id, staff, karachi(51, "10:00:00")]
    );
    const after = await get(
      `/internal/reports/refund-applicants?from=${day(50)}&to=${day(50)}`
    );
    expect(after.body.applicants[0]).toMatchObject({
      status: "APPROVED_MANUALLY",
      reviewer_name: "Analytics staff",
      approved_amount_pkr: "500.00",
      delivery_charge_pkr: "100.00",
      paid_outside: {
        label: "Recorded as paid outside OrderFlow",
        amount_pkr: "500.00",
        reference: "EASYPAISA-REF-9"
      }
    });
    const outside = await get(
      `/internal/reports/refund-applicants?from=${day(52)}&to=${day(52)}`
    );
    expect(outside.body.applicants).toEqual([]);
  });

  it("5B-A11 report SQL reads only the reporting views and never writes (scenario 62)", () => {
    const directory = join(import.meta.dirname, "..", "src");
    const files: string[] = [];
    const walk = (path: string) => {
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const full = join(path, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (full.endsWith(".ts")) files.push(full);
      }
    };
    walk(directory);
    expect(files.length).toBeGreaterThan(4);
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(
        /\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|TRUNCATE|CREATE\s+TABLE|DROP\s)/
      );
      for (const match of source.matchAll(
        /\b(?:FROM|JOIN)\s+([a-z_][a-z0-9_]*)/g
      )) {
        const name = must(match[1]);
        expect(
          /^report_[a-z_]+_v$/.test(name) ||
            [
              "pop",
              "inc",
              "verified",
              "series",
              "disp",
              "deliv",
              "paid",
              "picked",
              "b"
            ].includes(name),
          `${file}: ${name}`
        ).toBe(true);
      }
    }
  });
});
