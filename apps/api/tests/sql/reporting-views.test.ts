import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";

const ownerUrl = process.env.IDENTITY_TEST_DATABASE_OWNER_URL;
const appUrl = process.env.IDENTITY_TEST_DATABASE_APP_URL;
const roUrl = process.env.IDENTITY_TEST_DATABASE_RO_URL;
if (!ownerUrl || !appUrl || !roUrl) {
  throw new Error(
    "IDENTITY_TEST_DATABASE_{OWNER,APP,RO}_URL must point to the isolated test database"
  );
}
const owner = new Pool({ connectionString: ownerUrl });
const app = new Pool({ connectionString: appUrl });
const readOnly = new Pool({ connectionString: roUrl });

const VIEWS = [
  "report_orders_v",
  "report_order_items_v",
  "report_dispatches_v",
  "report_refunds_v"
];

function must<T>(value: T | undefined): T {
  if (value === undefined)
    throw new Error("Expected a value in the test data.");
  return value;
}

async function insertUser(name: string): Promise<string> {
  const unique = randomUUID();
  const result = await owner.query<{ id: string }>(
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, $2, $3) RETURNING id`,
    [`sql-5b-${unique}`, name, `sql-5b-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

const staff = await insertUser("SQL 5B staff");
const customer = await insertUser("SQL 5B customer");
const productId = must(
  (await owner.query<{ id: string }>(`SELECT id FROM products LIMIT 1`)).rows[0]
).id;

/** A paid, cancelled-after-payment order with one line, owned by `customer`. */
async function insertOrder(
  withCustomer = false
): Promise<{ id: string; number: string }> {
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name,
       recipient_phone, recipient_email, delivery_address, lifecycle_status,
       payment_verified_at, payment_method, payment_reference, payment_confirmed_by,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, CASE WHEN $3::boolean THEN 'STOREFRONT' ELSE 'MANUAL' END,
       CASE WHEN $3::boolean THEN $4::uuid END, 'SQL 5B', '+923009998877',
       CASE WHEN $3::boolean THEN 'hidden-5b@example.test' END,
       '77 Hidden Street, Lahore', 'PAID', now() - interval '2 hours',
       'BANK_TRANSFER', 'TX-5B-SECRET', $2, 1000, 100, 1100)
     RETURNING id, order_number`,
    [randomBytes(16).toString("hex"), staff, withCustomer, customer]
  );
  const row = must(result.rows[0]);
  await owner.query(
    `INSERT INTO order_items (order_id, product_id, product_title, product_sku,
       quantity, unit_price_pkr, line_total_pkr)
     VALUES ($1, $2, 'SQL 5B piece', 'SQL-5B', 2, 500, 1000)`,
    [row.id, productId]
  );
  return { id: row.id, number: row.order_number };
}

describe("Slice 5B SQL contracts (0014_reporting_views)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("5B-S01 the read-only role reads all four reporting views (scenario 62)", async () => {
    const order = await insertOrder();
    for (const view of VIEWS) {
      const result = await readOnly.query(`SELECT * FROM ${view} LIMIT 1`);
      expect(result.fields.length).toBeGreaterThan(0);
    }
    const found = await readOnly.query(
      `SELECT order_number, lifecycle_status, is_cancelled, total_pkr
         FROM report_orders_v WHERE order_id = $1`,
      [order.id]
    );
    expect(found.rows[0]).toMatchObject({
      order_number: order.number,
      lifecycle_status: "PAID",
      is_cancelled: false,
      total_pkr: "1100.00"
    });
    const items = await readOnly.query(
      `SELECT product_title, product_sku, quantity FROM report_order_items_v WHERE order_id = $1`,
      [order.id]
    );
    expect(items.rows).toEqual([
      { product_title: "SQL 5B piece", product_sku: "SQL-5B", quantity: 2 }
    ]);
  });

  it("5B-S02 the read-only role cannot read any base table (scenario 27)", async () => {
    const tables = [
      "orders",
      "order_items",
      "users",
      "audit_events",
      "dispatches",
      "refund_applications",
      "refund_application_items",
      "system_settings",
      "idempotency_keys",
      "email_outbox",
      "address_change_requests",
      "payment_events",
      "user_roles"
    ];
    for (const table of tables) {
      await expect(
        readOnly.query(`SELECT 1 FROM ${table} LIMIT 1`),
        table
      ).rejects.toThrow(/permission denied/);
    }
  });

  it("5B-S03 the read-only role cannot write, delete, truncate or create (scenario 27)", async () => {
    const attempts = [
      `INSERT INTO report_orders_v (order_id) VALUES (gen_random_uuid())`,
      `UPDATE report_orders_v SET order_number = 'X'`,
      `DELETE FROM report_orders_v`,
      `TRUNCATE report_orders_v`,
      `TRUNCATE orders`,
      `UPDATE orders SET total_pkr = 1`,
      `DELETE FROM orders`,
      `INSERT INTO audit_events (event_type) VALUES ('X')`,
      `CREATE TABLE ro_should_fail (id int)`,
      `SELECT nextval('order_number_seq')`
    ];
    for (const sql of attempts) {
      await expect(readOnly.query(sql), sql).rejects.toThrow(
        /permission denied|cannot|does not exist|must be owner|is not a table/
      );
    }
  });

  it("5B-S04 no view exposes a personal, payment or note column (scenario 27)", async () => {
    const columns = await owner.query<{
      table_name: string;
      column_name: string;
    }>(
      `SELECT table_name, column_name FROM information_schema.columns
        WHERE table_schema = 'public' AND table_name = ANY($1)`,
      [VIEWS]
    );
    expect(columns.rows.length).toBeGreaterThan(20);
    const forbidden =
      /phone|address|email|recipient|note|token|payment_ref|payment_method|oidc|secret|password|ip_|user_agent|metadata|payload/i;
    const offenders = columns.rows.filter(
      (row) =>
        forbidden.test(row.column_name) &&
        // The typed paid-outside reference is allowed: a CHECK keeps account
        // numbers out of it, and the report must show it.
        row.column_name !== "paid_outside_reference"
    );
    expect(offenders).toEqual([]);
  });

  it("5B-S05 the views are security barriers owned by the owner role (scenario 62)", async () => {
    const result = await owner.query<{
      relname: string;
      reloptions: string[] | null;
      owner: string;
    }>(
      `SELECT c.relname, c.reloptions, pg_get_userbyid(c.relowner) AS owner
         FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relname = ANY($1)`,
      [VIEWS]
    );
    expect(result.rows).toHaveLength(4);
    for (const row of result.rows) {
      expect(row.reloptions, row.relname).toContain("security_barrier=true");
      expect(row.owner).toBe("orderflow_owner");
    }
  });

  it("5B-S06 the read-only role holds privileges on the views only (scenario 62)", async () => {
    const grants = await owner.query<{
      table_name: string;
      privilege_type: string;
    }>(
      `SELECT table_name, privilege_type FROM information_schema.role_table_grants
        WHERE grantee = 'orderflow_ro' AND table_schema = 'public'`
    );
    const names = new Set(grants.rows.map((row) => row.table_name));
    expect([...names].sort()).toEqual([...VIEWS].sort());
    expect(new Set(grants.rows.map((row) => row.privilege_type))).toEqual(
      new Set(["SELECT"])
    );
  });

  it("5B-S07 the application role cannot read the reporting views", async () => {
    for (const view of VIEWS) {
      await expect(app.query(`SELECT 1 FROM ${view} LIMIT 1`)).rejects.toThrow(
        /permission denied/
      );
    }
  });

  it("5B-S08 report_dispatches_v shows the offline flag and the order dispatch time", async () => {
    const order = await insertOrder();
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
       VALUES ($1, 'TRK-5B-0001', $2, true)`,
      [order.id, staff]
    );
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now() WHERE id = $1`,
      [order.id]
    );
    const row = await readOnly.query<{
      is_offline: boolean;
      dispatched_at: Date;
    }>(
      `SELECT is_offline, dispatched_at FROM report_dispatches_v WHERE order_id = $1`,
      [order.id]
    );
    expect(row.rows).toHaveLength(1);
    expect(must(row.rows[0]).is_offline).toBe(true);
    expect(must(row.rows[0]).dispatched_at).toBeInstanceOf(Date);
  });

  it("5B-S09 report_refunds_v shows names, lines and the paid-outside record only", async () => {
    const order = await insertOrder(true);
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancellation_reason = 'SQL 5B',
              cancelled_at = now() WHERE id = $1`,
      [order.id]
    );
    // The customer is set on the application itself, as the module does.
    const application = await owner.query<{
      id: string;
      application_number: string;
    }>(
      `INSERT INTO refund_applications (order_id, customer_user_id, submitted_by, reason)
       VALUES ($1, $2, $3, 'Damaged in transit') RETURNING id, application_number`,
      [order.id, customer, staff]
    );
    const applicationId = must(application.rows[0]).id;
    await owner.query(
      `INSERT INTO refund_application_items (application_id, order_item_id, product_title,
         product_sku, quantity, unit_price_pkr)
       SELECT $1, id, product_title, product_sku, 1, unit_price_pkr
         FROM order_items WHERE order_id = $2`,
      [applicationId, order.id]
    );
    const row = await readOnly.query(
      `SELECT * FROM report_refunds_v WHERE application_id = $1`,
      [applicationId]
    );
    expect(row.rows).toHaveLength(1);
    expect(row.rows[0]).toMatchObject({
      application_number: must(application.rows[0]).application_number,
      order_number: order.number,
      customer_name: "SQL 5B customer",
      product_sku: "SQL-5B",
      quantity: 1,
      status: "SUBMITTED",
      reviewer_name: null,
      paid_outside_amount: null
    });
  });
});
