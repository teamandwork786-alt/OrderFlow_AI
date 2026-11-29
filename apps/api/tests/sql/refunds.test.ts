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

function must<T>(value: T | undefined): T {
  if (value === undefined)
    throw new Error("Expected a value in the test data.");
  return value;
}

async function insertUser(): Promise<string> {
  const unique = randomUUID();
  const result = await owner.query<{ id: string }>(
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 5A user', $2) RETURNING id`,
    [`sql-5a-${unique}`, `sql-5a-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

const actor = await insertUser();
// The file creates its own product so it does not depend on rows left by
// other test files (a fresh database has no products).
const productId = must(
  (
    await owner.query<{ id: string }>(
      `INSERT INTO products (sku, title, description, category, finish,
         dimensions_cm, dimensions_in, price_pkr, availability)
       VALUES ($1, $2, 'Test piece', 'Wall Art', 'Matte', '30 x 30', '11.8 x 11.8', 500, 'AVAILABLE')
       RETURNING id`,
      [`SQL-5A-${randomUUID().slice(0, 8)}`, "SQL 5A product"]
    )
  ).rows[0]
).id;

interface Fixture {
  order: string;
  line: string;
}

/**
 * A paid order (subtotal 1000, delivery charge 100, total 1100) with one line
 * of quantity 2. `PAID` is ineligible for a refund application; `CANCELLED`
 * (paid, then cancelled) is eligible.
 */
async function fixture(
  status: "PAID" | "CANCELLED" | "UNPAID_CANCELLED" = "CANCELLED"
): Promise<Fixture> {
  const paid = status !== "UNPAID_CANCELLED";
  const created = await owner.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at, payment_method,
       payment_reference, payment_confirmed_by, subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', 'SQL 5A', '+923001234567', '12 Old Street, Lahore',
       CASE WHEN $2::boolean THEN 'PAID' ELSE 'PENDING_PAYMENT' END,
       CASE WHEN $2::boolean THEN now() END,
       CASE WHEN $2::boolean THEN 'BANK_TRANSFER' END,
       CASE WHEN $2::boolean THEN 'TX-5A-SQL' END,
       CASE WHEN $2::boolean THEN $3::uuid END, 1000, 100, 1100)
     RETURNING id`,
    [randomBytes(16).toString("hex"), paid, actor]
  );
  const order = must(created.rows[0]).id;
  const line = await owner.query<{ id: string }>(
    `INSERT INTO order_items (order_id, product_id, product_title, product_sku,
       quantity, unit_price_pkr, line_total_pkr)
     VALUES ($1, $2, 'SQL 5A piece', 'SQL-5A', 2, 500, 1000) RETURNING id`,
    [order, productId]
  );
  if (status !== "PAID") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(),
              cancellation_reason = 'SQL fixture' WHERE id = $1`,
      [order]
    );
  }
  return { order, line: must(line.rows[0]).id };
}

async function application(
  data: Fixture,
  status = "SUBMITTED"
): Promise<string> {
  const created = await owner.query<{ id: string }>(
    `INSERT INTO refund_applications (order_id, submitted_by, reason)
     VALUES ($1, $2, 'SQL reason') RETURNING id`,
    [data.order, actor]
  );
  const id = must(created.rows[0]).id;
  await owner.query(
    `INSERT INTO refund_application_items (application_id, order_item_id, product_title, product_sku, quantity, unit_price_pkr)
     VALUES ($1, $2, 'SQL 5A piece', 'SQL-5A', 1, 500)`,
    [id, data.line]
  );
  if (status !== "SUBMITTED") {
    await owner.query(
      `UPDATE refund_applications SET status = $2, reviewed_by = $3, reviewed_at = now(),
              review_note = CASE WHEN $2 = 'DECLINED' THEN 'No' END
        WHERE id = $1`,
      [id, status, actor]
    );
  }
  return id;
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

describe("Slice 5A SQL contracts (0013_refunds)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("5A-S01 only a paid order that was dispatched, delivered or cancelled can have an application, and it names the order's customer (D-06)", async () => {
    const insert = (order: string, customer: string | null = null) =>
      owner.query(
        `INSERT INTO refund_applications (order_id, submitted_by, reason, customer_user_id)
         VALUES ($1, $2, 'SQL reason', $3)`,
        [order, actor, customer]
      );
    await expectRejected(
      insert((await fixture("PAID")).order),
      /only a paid order that was dispatched, delivered or cancelled/
    );
    await expectRejected(
      insert((await fixture("UNPAID_CANCELLED")).order),
      /only a paid order that was dispatched, delivered or cancelled/
    );
    const good = await fixture("CANCELLED");
    await expectRejected(
      insert(good.order, actor),
      /must be the order's customer/
    );
    await expectRejected(insert(randomUUID()), /foreign key|does not exist/);
    await insert(good.order);
  });

  it("5A-S02 CHECKs: status list, blank reason, review fields, decline note, amounts belong to an approval, one open per order", async () => {
    const data = await fixture();
    const id = await application(data);
    const update = (sql: string, ...values: unknown[]) =>
      owner.query(`UPDATE refund_applications SET ${sql}`, values);

    // A status outside the list (the guard handles updates; inserts meet the CHECK).
    await expectRejected(
      owner.query(
        `INSERT INTO refund_applications (order_id, submitted_by, reason, status)
         VALUES ($1, $2, 'SQL reason', 'REFUNDED')`,
        [(await fixture()).order, actor]
      ),
      /violates check constraint/
    );
    await expectRejected(
      update(`status = 'REFUNDED' WHERE id = $1`, id),
      /status cannot move/
    );
    await expectRejected(
      owner.query(
        `INSERT INTO refund_applications (order_id, submitted_by, reason) VALUES ($1, $2, '   ')`,
        [(await fixture()).order, actor]
      ),
      /refund_applications_reason_not_blank/
    );
    // A review status without a reviewer.
    await expectRejected(
      update(`status = 'UNDER_REVIEW' WHERE id = $1`, id),
      /refund_applications_review_fields/
    );
    // A decline needs its note.
    await expectRejected(
      update(
        `status = 'DECLINED', reviewed_by = $2, reviewed_at = now() WHERE id = $1`,
        id,
        actor
      ),
      /refund_applications_decline_note/
    );
    // Amounts need an approval.
    await expectRejected(
      update(
        `status = 'UNDER_REVIEW', reviewed_by = $2, reviewed_at = now(), approved_amount_pkr = 10 WHERE id = $1`,
        id,
        actor
      ),
      /refund_applications_amounts_need_approval/
    );
    // One open application per order.
    await expectRejected(
      owner.query(
        `INSERT INTO refund_applications (order_id, submitted_by, reason) VALUES ($1, $2, 'Second')`,
        [data.order, actor]
      ),
      /refund_applications_one_open/
    );
    await update(
      `status = 'DECLINED', reviewed_by = $2, reviewed_at = now(), review_note = 'No' WHERE id = $1`,
      id,
      actor
    );
    await owner.query(
      `INSERT INTO refund_applications (order_id, submitted_by, reason) VALUES ($1, $2, 'Second')`,
      [data.order, actor]
    );
  });

  it("5A-S03 the status graph, the set-once columns and the amount limits", async () => {
    const data = await fixture();
    const id = await application(data);
    const set = (sql: string, ...values: unknown[]) =>
      owner.query(`UPDATE refund_applications SET ${sql} WHERE id = $1`, [
        id,
        ...values
      ]);

    for (const column of [
      "reason = 'Changed'",
      "note = 'Changed'",
      "application_number = 'RF-999999'",
      "created_at = now()",
      "submitted_by = reviewed_by",
      `order_id = '${randomUUID()}'`
    ]) {
      await expectRejected(set(column), /set once|foreign key|violates/);
    }
    // SUBMITTED cannot be closed or reopened.
    await expectRejected(
      set(`status = 'CLOSED', reviewed_by = $2, reviewed_at = now()`, actor),
      /status cannot move/
    );
    await set(
      `status = 'UNDER_REVIEW', reviewed_by = $2, reviewed_at = now()`,
      actor
    );
    await expectRejected(
      set(`status = 'SUBMITTED', reviewed_by = NULL, reviewed_at = NULL`),
      /status cannot move/
    );
    // Amounts above the order limits.
    await expectRejected(
      set(`status = 'APPROVED_MANUALLY', approved_amount_pkr = 1100.01`),
      /above the order total/
    );
    await expectRejected(
      set(
        `status = 'APPROVED_MANUALLY', approved_amount_pkr = 100, delivery_charge_pkr = 100.01`
      ),
      /above the order delivery charge/
    );
    await expectRejected(
      set(`status = 'APPROVED_MANUALLY', approved_amount_pkr = 0`),
      /refund_applications_amounts_check/
    );
    await set(
      `status = 'APPROVED_MANUALLY', approved_amount_pkr = 600, delivery_charge_pkr = 100`
    );
    // Approved amounts are set once.
    await expectRejected(
      set(`approved_amount_pkr = 601`),
      /approved amount is set once/
    );
    await expectRejected(
      set(`delivery_charge_pkr = 50`),
      /delivery charge amount is set once/
    );
    await expectRejected(set(`status = 'UNDER_REVIEW'`), /status cannot move/);
    await set(`status = 'CLOSED'`);
    await expectRejected(
      set(`status = 'APPROVED_MANUALLY'`),
      /status cannot move/
    );
  });

  it("5A-S04 the paid-outside record: only while APPROVED_MANUALLY, once, all fields together, at most the order total, no account numbers (scenario 61)", async () => {
    const data = await fixture();
    const id = await application(data);
    const record = (amount: number | null, reference: string | null) =>
      owner.query(
        `UPDATE refund_applications
            SET paid_outside_amount = $2, paid_outside_reference = $3,
                paid_outside_recorded_by = $4, paid_outside_recorded_at = now()
          WHERE id = $1`,
        [id, amount, reference, actor]
      );
    // Not while SUBMITTED, and not while UNDER_REVIEW.
    await expectRejected(
      record(100, "Cash"),
      /needs an application in APPROVED_MANUALLY/
    );
    await owner.query(
      `UPDATE refund_applications SET status = 'UNDER_REVIEW', reviewed_by = $2, reviewed_at = now() WHERE id = $1`,
      [id, actor]
    );
    await expectRejected(
      record(100, "Cash"),
      /needs an application in APPROVED_MANUALLY/
    );
    await owner.query(
      `UPDATE refund_applications SET status = 'APPROVED_MANUALLY' WHERE id = $1`,
      [id]
    );
    // Not in the same update as a status change.
    await expectRejected(
      owner.query(
        `UPDATE refund_applications SET status = 'CLOSED',
                paid_outside_amount = 1, paid_outside_reference = 'x',
                paid_outside_recorded_by = $2, paid_outside_recorded_at = now() WHERE id = $1`,
        [id, actor]
      ),
      /needs an application in APPROVED_MANUALLY/
    );
    await expectRejected(record(1100.01, "Cash"), /above the order total/);
    await expectRejected(
      record(0, "Cash"),
      /refund_applications_paid_outside_fields/
    );
    await expectRejected(
      record(-5, "Cash"),
      /refund_applications_paid_outside_fields/
    );
    await expectRejected(
      record(100, "   "),
      /refund_applications_paid_outside_fields/
    );
    await expectRejected(
      record(100, "Card 4111 1111 1111 1111"),
      /refund_applications_reference_no_account_number/
    );
    await expectRejected(
      record(100, "PK36SCBL0000001123456702"),
      /refund_applications_reference_no_account_number/
    );
    // Part of the record alone is refused.
    await expectRejected(
      owner.query(
        `UPDATE refund_applications SET paid_outside_amount = 100 WHERE id = $1`,
        [id]
      ),
      /refund_applications_paid_outside_fields/
    );
    await record(1100, "Receipt 12 Nov, shop till");
    // Set once: no change, no clearing.
    await expectRejected(record(1000, "Receipt 12 Nov, shop till"), /set once/);
    await expectRejected(record(1100, "Another reference"), /set once/);
    await expectRejected(record(null, null), /set once/);
    // The status stays and the record survives closing.
    await owner.query(
      `UPDATE refund_applications SET status = 'CLOSED' WHERE id = $1`,
      [id]
    );
    const row = must(
      (
        await owner.query<{ status: string; paid_outside_amount: string }>(
          `SELECT status, paid_outside_amount FROM refund_applications WHERE id = $1`,
          [id]
        )
      ).rows[0]
    );
    expect(row).toEqual({ status: "CLOSED", paid_outside_amount: "1100.00" });
  });

  it("5A-S05 lines belong to the order, never exceed the quantity ordered, are written once, and nothing is deleted or truncated", async () => {
    const data = await fixture();
    const other = await fixture();
    const id = await application(data);
    const addLine = (item: string, quantity: number) =>
      owner.query(
        `INSERT INTO refund_application_items (application_id, order_item_id, product_title, product_sku, quantity, unit_price_pkr)
         VALUES ($1, $2, 'x', 'x', $3, 500)`,
        [id, item, quantity]
      );
    await expectRejected(
      addLine(other.line, 1),
      /not on the application's order/
    );
    await expectRejected(
      addLine(data.line, 3),
      /duplicate key|above the quantity ordered/
    );
    await expectRejected(
      addLine(data.line, 1),
      /refund_application_items_line_key/
    );
    // A new application on another order: quantity above what was ordered.
    const third = await fixture();
    const thirdId = await application(third);
    await expectRejected(
      owner.query(
        `INSERT INTO refund_application_items (application_id, order_item_id, product_title, product_sku, quantity, unit_price_pkr)
         VALUES ($1, $2, 'x', 'x', 0, 500)`,
        [thirdId, third.line]
      ),
      /refund_application_items_quantity_check|duplicate key/
    );
    await expectRejected(
      owner.query(
        `UPDATE refund_application_items SET quantity = 1 WHERE application_id = $1`,
        [id]
      ),
      /append-only/
    );
    await expectRejected(
      owner.query(
        `DELETE FROM refund_application_items WHERE application_id = $1`,
        [id]
      ),
      /append-only/
    );
    await expectRejected(
      owner.query(`DELETE FROM refund_applications WHERE id = $1`, [id]),
      /append-only/
    );
    await expectRejected(
      owner.query(
        `TRUNCATE refund_applications, refund_application_items CASCADE`
      ),
      /append-only|cannot truncate/
    );
  });

  it("5A-S06 grants: the app role inserts and changes only review columns; the read-only role cannot read these tables; migration recorded", async () => {
    const data = await fixture();
    const created = await app.query<{ id: string; application_number: string }>(
      `INSERT INTO refund_applications (order_id, submitted_by, reason)
       VALUES ($1, $2, 'App role') RETURNING id, application_number`,
      [data.order, actor]
    );
    const row = must(created.rows[0]);
    expect(row.application_number).toMatch(/^RF-[0-9]{6,}$/);
    await app.query(
      `INSERT INTO refund_application_items (application_id, order_item_id, product_title, product_sku, quantity, unit_price_pkr)
       VALUES ($1, $2, 'x', 'x', 1, 500)`,
      [row.id, data.line]
    );
    await app.query(
      `UPDATE refund_applications SET status = 'UNDER_REVIEW', reviewed_by = $2, reviewed_at = now() WHERE id = $1`,
      [row.id, actor]
    );
    for (const column of [
      "reason = 'x'",
      "note = 'x'",
      "order_id = order_id",
      "created_at = now()"
    ]) {
      await expectRejected(
        app.query(`UPDATE refund_applications SET ${column} WHERE id = $1`, [
          row.id
        ]),
        /permission denied/
      );
    }
    await expectRejected(
      app.query(
        `UPDATE refund_application_items SET quantity = 2 WHERE application_id = $1`,
        [row.id]
      ),
      /permission denied/
    );
    await expectRejected(
      app.query(`DELETE FROM refund_applications WHERE id = $1`, [row.id]),
      /permission denied/
    );
    await expectRejected(
      app.query(`TRUNCATE refund_applications`),
      /permission denied/
    );
    // The app role still cannot edit what a refund is about: the order's money.
    await expectRejected(
      app.query(`UPDATE orders SET total_pkr = 1 WHERE id = $1`, [data.order]),
      /permission denied/
    );
    await expectRejected(
      readOnly.query(`SELECT 1 FROM refund_applications`),
      /permission denied/
    );
    await expectRejected(
      readOnly.query(`SELECT 1 FROM refund_application_items`),
      /permission denied/
    );
    const migration = await owner.query(
      `SELECT 1 FROM _prisma_migrations WHERE migration_name = '0013_refunds' AND finished_at IS NOT NULL`
    );
    expect(migration.rowCount).toBe(1);
  });
});
