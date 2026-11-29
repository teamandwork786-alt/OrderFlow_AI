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
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 1F user', $2) RETURNING id`,
    [`sql-1f-${unique}`, `sql-1f-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

async function insertOrder(status = "PENDING_PAYMENT"): Promise<string> {
  const result = await owner.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', 'SQL 1F', '+923001234567', '12 Test Street, Lahore',
       $2, $3, 600, 0, 600)
     RETURNING id`,
    [
      randomBytes(16).toString("hex"),
      status,
      status === "PENDING_PAYMENT" ? null : new Date().toISOString()
    ]
  );
  return must(result.rows[0]).id;
}

async function insertEvent(
  pool: Pool,
  fields: {
    eventId?: string;
    orderId?: string | null;
    status?: string;
    reason?: string | null;
    amount?: string | null;
    currency?: string;
  } = {}
): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO payment_events (provider, provider_event_id, order_id, amount, currency, status, reason)
     VALUES ('mock', $1, $2, $3, $4, $5, $6) RETURNING id`,
    [
      fields.eventId ?? `evt_${randomUUID()}`,
      "orderId" in fields ? fields.orderId : null,
      "amount" in fields ? fields.amount : "600.00",
      fields.currency ?? "PKR",
      fields.status ?? "REJECTED",
      "reason" in fields ? fields.reason : "UNKNOWN_ORDER"
    ]
  );
  return must(result.rows[0]).id;
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

describe("Slice 1F SQL contracts (0006_payments)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("1F-S01 one event per provider and provider event id", async () => {
    const eventId = `evt_${randomUUID()}`;
    await expect(insertEvent(app, { eventId })).resolves.toBeDefined();
    await expectRejected(insertEvent(app, { eventId }), /unique|duplicate/i);
  });

  it("1F-S02 status, reason and order link stay consistent", async () => {
    const orderId = await insertOrder();
    await expect(
      insertEvent(app, { orderId, status: "APPLIED", reason: null })
    ).resolves.toBeDefined();
    await expectRejected(
      insertEvent(app, {
        orderId,
        status: "APPLIED",
        reason: "AMOUNT_MISMATCH"
      }),
      /payment_events_status_reason/i
    );
    await expectRejected(
      insertEvent(app, { orderId: null, status: "APPLIED", reason: null }),
      /payment_events_status_reason/i
    );
    await expectRejected(
      insertEvent(app, { status: "REJECTED", reason: null }),
      /payment_events_status_reason/i
    );
    await expectRejected(
      insertEvent(app, { status: "REJECTED", reason: "SOMETHING_ELSE" }),
      /payment_events_reason_check/i
    );
    await expectRejected(
      insertEvent(app, { status: "MAYBE", reason: null }),
      /payment_events_status_check/i
    );
  });

  it("1F-S03 amount and currency are well formed", async () => {
    await expectRejected(
      insertEvent(app, { amount: "-1.00" }),
      /payment_events_amount_nonnegative/i
    );
    await expectRejected(
      insertEvent(app, { currency: "pkr" }),
      /payment_events_currency_format/i
    );
    await expectRejected(
      insertEvent(app, { currency: "PKRS" }),
      /value too long|payment_events_currency_format/i
    );
  });

  it("1F-S04 review fields are set together, once, and nothing else can change", async () => {
    const reviewer = await insertUser();
    const eventId = await insertEvent(app, {
      status: "REJECTED",
      reason: "ORDER_NOT_PAYABLE",
      orderId: await insertOrder("PAID")
    });
    await expectRejected(
      app.query(`UPDATE payment_events SET reviewed_by = $2 WHERE id = $1`, [
        eventId,
        reviewer
      ]),
      /payment_events_review_pair/i
    );
    await expect(
      app.query(
        `UPDATE payment_events SET reviewed_by = $2, reviewed_at = now() WHERE id = $1`,
        [eventId, reviewer]
      )
    ).resolves.toBeDefined();
    await expectRejected(
      owner.query(
        `UPDATE payment_events SET reviewed_at = now() WHERE id = $1`,
        [eventId]
      ),
      /set-once|cannot be changed/i
    );
    await expectRejected(
      owner.query(
        `UPDATE payment_events SET status = 'APPLIED' WHERE id = $1`,
        [eventId]
      ),
      /immutable|cannot be changed/i
    );
    await expectRejected(
      owner.query(`UPDATE payment_events SET amount = 1 WHERE id = $1`, [
        eventId
      ]),
      /immutable|cannot be changed/i
    );
  });

  it("1F-S05 the app role may insert and review events but never delete or truncate them", async () => {
    const eventId = await insertEvent(app);
    await expectRejected(
      app.query(`UPDATE payment_events SET status = 'APPLIED' WHERE id = $1`, [
        eventId
      ]),
      /permission denied/i
    );
    await expectRejected(
      app.query(`DELETE FROM payment_events WHERE id = $1`, [eventId]),
      /permission denied/i
    );
    await expectRejected(
      app.query(`TRUNCATE payment_events`),
      /permission denied/i
    );
    await expectRejected(
      readOnly.query(`SELECT 1 FROM payment_events LIMIT 1`),
      /permission denied/i
    );
  });

  it("1F-S06 payment columns on orders are all set or all empty, and only with a verified payment", async () => {
    const confirmer = await insertUser();
    const unpaid = await insertOrder();
    await expectRejected(
      owner.query(
        `UPDATE orders SET payment_method = 'CASH', payment_reference = 'r1', payment_confirmed_by = $2, payment_verified_at = NULL WHERE id = $1`,
        [unpaid, confirmer]
      ),
      /orders_payment_columns/i
    );
    const paid = await insertOrder("PAID");
    await expectRejected(
      owner.query(`UPDATE orders SET payment_method = 'CASH' WHERE id = $1`, [
        paid
      ]),
      /orders_payment_columns/i
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET payment_method = 'BITCOIN', payment_reference = 'r1', payment_confirmed_by = $2 WHERE id = $1`,
        [paid, confirmer]
      ),
      /orders_payment_method_check/i
    );
    await expect(
      owner.query(
        `UPDATE orders SET payment_method = 'RAAST', payment_reference = 'r1', payment_confirmed_by = $2 WHERE id = $1`,
        [paid, confirmer]
      )
    ).resolves.toBeDefined();
    await expectRejected(
      owner.query(
        `UPDATE orders SET payment_reference = 'other' WHERE id = $1`,
        [paid]
      ),
      /set-once|cannot be changed/i
    );
  });

  it("1F-S07 the app role can move an order to PAID and set payment fields; other order columns are refused (the address only through an open request)", async () => {
    const confirmer = await insertUser();
    const orderId = await insertOrder();
    await expect(
      app.query(
        `UPDATE orders SET lifecycle_status = 'PAID', order_version = order_version + 1,
           payment_verified_at = now(), payment_method = 'CASH', payment_reference = 'cash-1',
           payment_confirmed_by = $2 WHERE id = $1`,
        [orderId, confirmer]
      )
    ).resolves.toBeDefined();
    for (const column of [
      "total_pkr = 1",
      "recipient_name = 'x'",
      "source = 'MANUAL'"
    ]) {
      await expectRejected(
        app.query(`UPDATE orders SET ${column} WHERE id = $1`, [orderId]),
        /permission denied/i
      );
    }
    // Slice 4A grants UPDATE on the delivery address; the guard trigger still
    // refuses every change that is not the proposal of an open request.
    await expectRejected(
      app.query(`UPDATE orders SET delivery_address = 'x' WHERE id = $1`, [
        orderId
      ]),
      /only by applying an open address change request/i
    );
    await expectRejected(
      app.query(`DELETE FROM orders WHERE id = $1`, [orderId]),
      /permission denied/i
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET payment_verified_at = now() WHERE id = $1`,
        [orderId]
      ),
      /set-once|cannot be changed/i
    );
  });

  it("1F-S08 the migration ships and its deploy is idempotent", async () => {
    const result = await owner.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "_prisma_migrations"
        WHERE migration_name = '0006_payments' AND finished_at IS NOT NULL`
    );
    expect(result.rows[0]?.count).toBe("1");
  });
});
