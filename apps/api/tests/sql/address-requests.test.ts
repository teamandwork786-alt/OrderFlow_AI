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
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 4A user', $2) RETURNING id`,
    [`sql-4a-${unique}`, `sql-4a-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

const actor = await insertUser();

type Status =
  | "PENDING_PAYMENT"
  | "PAID"
  | "PREPARING"
  | "DISPATCHED"
  | "DELIVERED"
  | "CANCELLED";

/** An order placed `ageHours` ago, with five checklist rows (`done` complete). */
async function insertOrder(
  status: Status = "PAID",
  options: { ageHours?: number; done?: number } = {}
): Promise<string> {
  const paid = status !== "PENDING_PAYMENT" && status !== "CANCELLED";
  const dispatched = status === "DISPATCHED" || status === "DELIVERED";
  const result = await owner.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at, dispatched_at, delivered_at, delivered_by,
       subtotal_pkr, delivery_charge_pkr, total_pkr, created_at, cancelled_at, cancellation_reason)
     VALUES ($1, 'MANUAL', 'SQL 4A', '+923001234567', '12 Old Street, Lahore',
       $2::text, CASE WHEN $3::boolean THEN now() - interval '30 minutes' END,
       CASE WHEN $4::boolean THEN now() - interval '20 minutes' END,
       CASE WHEN $2::text = 'DELIVERED' THEN now() - interval '10 minutes' END,
       CASE WHEN $2::text = 'DELIVERED' THEN $5::uuid END,
       600, 0, 600, now() - make_interval(hours => $6::int),
       CASE WHEN $2::text = 'CANCELLED' THEN now() - interval '5 minutes' END, CASE WHEN $2::text = 'CANCELLED' THEN 'Test fixture' END)
     RETURNING id`,
    [
      randomBytes(16).toString("hex"),
      status,
      paid,
      dispatched,
      actor,
      options.ageHours ?? 0
    ]
  );
  const id = must(result.rows[0]).id;
  const done = options.done ?? 0;
  for (let step = 1; step <= 5; step += 1) {
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $4::uuid END)`,
      [id, step, step <= done, actor]
    );
  }
  return id;
}

async function insertRequest(
  connection: Pool,
  orderId: string,
  address = "House 7, Street 9, Gulberg, Lahore"
): Promise<string> {
  const result = await connection.query<{ id: string }>(
    `INSERT INTO address_change_requests (order_id, requested_by, proposed_address)
     VALUES ($1, $2, $3) RETURNING id`,
    [orderId, actor, address]
  );
  return must(result.rows[0]).id;
}

async function closeRequest(
  connection: Pool,
  id: string,
  status: "APPLIED" | "DECLINED" | "VOID"
) {
  await connection.query(
    `UPDATE address_change_requests
        SET status = $2::text, decided_by = $3, decided_at = now(),
            decision_reason = CASE WHEN $2::text = 'DECLINED' THEN 'Address looks right' END
      WHERE id = $1`,
    [id, status, actor]
  );
}

async function flagOf(orderId: string): Promise<boolean> {
  const result = await owner.query<{ flag: boolean }>(
    `SELECT has_pending_address_request AS flag FROM orders WHERE id = $1`,
    [orderId]
  );
  return must(result.rows[0]).flag;
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

describe("Slice 4A SQL contracts (0011_address_requests)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("4A-S01 only one OPEN request per order; a closed one does not block a new one (scenario 38)", async () => {
    const order = await insertOrder();
    const first = await insertRequest(app, order);
    await expectRejected(
      insertRequest(app, order),
      /duplicate key|address_change_requests_one_open/
    );
    await closeRequest(app, first, "DECLINED");
    await insertRequest(app, order);
    await insertRequest(app, await insertOrder());
  });

  it("4A-S02 the CHECK rules: blank address, status values, decision fields agree", async () => {
    const order = await insertOrder();
    await expectRejected(
      insertRequest(owner, order, "   "),
      /address_change_requests_address_not_blank/
    );

    await expectRejected(
      insertRequest(owner, order, "x".repeat(501)),
      /value too long/
    );
    const id = await insertRequest(app, order);
    await expectRejected(
      owner.query(
        `UPDATE address_change_requests
            SET status = 'MAYBE', decided_by = $2, decided_at = now()
          WHERE id = $1`,
        [id, actor]
      ),
      /address_change_requests_(status_check|decision_fields)/
    );
    await expectRejected(
      app.query(
        `UPDATE address_change_requests SET status = 'APPLIED' WHERE id = $1`,
        [id]
      ),
      /address_change_requests_decision_fields/
    );
    await expectRejected(
      app.query(
        `UPDATE address_change_requests
            SET status = 'DECLINED', decided_by = $2, decided_at = now()
          WHERE id = $1`,
        [id, actor]
      ),
      /address_change_requests_decision_fields/
    );
    await expectRejected(
      app.query(
        `UPDATE address_change_requests
            SET status = 'DECLINED', decided_by = $2, decided_at = now(), decision_reason = '  '
          WHERE id = $1`,
        [id, actor]
      ),
      /address_change_requests_decision_fields/
    );
  });

  it("4A-S03 the proposed address never changes, only an OPEN request can be decided, and rows are never deleted", async () => {
    const order = await insertOrder();
    const id = await insertRequest(app, order);
    await expectRejected(
      owner.query(
        `UPDATE address_change_requests SET proposed_address = 'Somewhere else' WHERE id = $1`,
        [id]
      ),
      /this column is set once/
    );
    await expectRejected(
      owner.query(
        `UPDATE address_change_requests SET requested_by = $2 WHERE id = $1`,
        [id, await insertUser()]
      ),
      /this column is set once/
    );
    await closeRequest(app, id, "APPLIED");
    for (const status of ["DECLINED", "VOID", "OPEN"] as const) {
      await expectRejected(
        owner.query(
          `UPDATE address_change_requests
              SET status = $2::text, decided_by = $3, decided_at = now(), decision_reason = 'again'
            WHERE id = $1`,
          [id, status, actor]
        ),
        /only an open request can be decided/
      );
    }
    await expectRejected(
      owner.query(`DELETE FROM address_change_requests WHERE id = $1`, [id]),
      /append-only|not allowed|cannot/i
    );
    await expectRejected(
      owner.query(`TRUNCATE address_change_requests`),
      /append-only|not allowed|cannot/i
    );
  });

  it("4A-S04 filing is refused after the window and for an order that is dispatched, delivered or cancelled (scenario 48)", async () => {
    await insertRequest(app, await insertOrder("PAID", { ageHours: 3 }));
    await insertRequest(
      app,
      await insertOrder("PENDING_PAYMENT", { ageHours: 1 })
    );
    await insertRequest(
      app,
      await insertOrder("PREPARING", { ageHours: 2, done: 2 })
    );
    await expectRejected(
      insertRequest(app, await insertOrder("PAID", { ageHours: 5 })),
      /the submission window has closed/
    );
    for (const status of ["DISPATCHED", "DELIVERED", "CANCELLED"] as const) {
      await expectRejected(
        insertRequest(app, await insertOrder(status)),
        /can no longer take an address change/
      );
    }
    await expectRejected(
      owner.query(
        `INSERT INTO address_change_requests (order_id, requested_by, proposed_address, status,
           decided_by, decided_at)
         VALUES ($1, $2, 'New street 1', 'APPLIED', $2, now())`,
        [await insertOrder(), actor]
      ),
      /a new request starts open/
    );
  });

  it("4A-S05 the pending flag follows the requests, leaves order_version alone, and cannot be written directly", async () => {
    const order = await insertOrder();
    expect(await flagOf(order)).toBe(false);
    const before = await owner.query<{ v: number }>(
      `SELECT order_version AS v FROM orders WHERE id = $1`,
      [order]
    );
    const id = await insertRequest(app, order);
    expect(await flagOf(order)).toBe(true);
    await closeRequest(app, id, "DECLINED");
    expect(await flagOf(order)).toBe(false);
    const second = await insertRequest(app, order);
    expect(await flagOf(order)).toBe(true);
    await closeRequest(app, second, "VOID");
    expect(await flagOf(order)).toBe(false);
    const after = await owner.query<{ v: number }>(
      `SELECT order_version AS v FROM orders WHERE id = $1`,
      [order]
    );
    expect(after.rows[0]).toEqual(before.rows[0]);
    await expectRejected(
      app.query(
        `UPDATE orders SET has_pending_address_request = true WHERE id = $1`,
        [order]
      ),
      /permission denied/
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET has_pending_address_request = true WHERE id = $1`,
        [order]
      ),
      /derived from address_change_requests/
    );
  });

  it("4A-S06 the delivery address changes only to the proposed address of an open request, before dispatch (scenario 39)", async () => {
    const order = await insertOrder("PREPARING", { done: 1 });
    await expectRejected(
      owner.query(
        `UPDATE orders SET delivery_address = 'Free edit 1' WHERE id = $1`,
        [order]
      ),
      /only by applying an open address change request/
    );
    const id = await insertRequest(
      app,
      order,
      "Flat 3, Block B, Clifton, Karachi"
    );
    await expectRejected(
      app.query(
        `UPDATE orders SET delivery_address = 'Not the proposal' WHERE id = $1`,
        [order]
      ),
      /only by applying an open address change request/
    );
    await app.query(
      `UPDATE orders SET delivery_address = 'Flat 3, Block B, Clifton, Karachi' WHERE id = $1`,
      [order]
    );
    await closeRequest(app, id, "APPLIED");
    await expectRejected(
      app.query(
        `UPDATE orders SET delivery_address = 'Free edit 2' WHERE id = $1`,
        [order]
      ),
      /only by applying an open address change request/
    );
    // After dispatch no request can be opened, so the address is frozen for good.
    const dispatched = await insertOrder("DISPATCHED");
    await expectRejected(
      owner.query(
        `UPDATE orders SET delivery_address = 'Free edit 3' WHERE id = $1`,
        [dispatched]
      ),
      /only by applying an open address change request/
    );
  });

  it("4A-S07 dispatch is refused while a request is OPEN and allowed again once it is decided (scenario 40)", async () => {
    const order = await insertOrder("PREPARING", { done: 5 });
    const id = await insertRequest(app, order);
    await expectRejected(
      owner.query(
        `INSERT INTO dispatches (order_id, tracking_number, dispatched_by) VALUES ($1, 'TRK-400001', $2)`,
        [order, actor]
      ),
      /blocked while an address change request is open/
    );
    await closeRequest(app, id, "DECLINED");
    await owner.query(
      `INSERT INTO dispatches (order_id, tracking_number, dispatched_by) VALUES ($1, 'TRK-400001', $2)`,
      [order, actor]
    );
  });

  it("4A-S08 revisions are append-only, one per request; grants; setting and migration recorded", async () => {
    const order = await insertOrder();
    const id = await insertRequest(app, order);
    await app.query(
      `INSERT INTO order_address_revisions (order_id, request_id, previous_address, changed_by)
       VALUES ($1, $2, '12 Old Street, Lahore', $3)`,
      [order, id, actor]
    );
    await expectRejected(
      app.query(
        `INSERT INTO order_address_revisions (order_id, request_id, previous_address, changed_by)
         VALUES ($1, $2, 'Again', $3)`,
        [order, id, actor]
      ),
      /duplicate key|order_address_revisions_one_per_request/
    );
    await expectRejected(
      owner.query(
        `UPDATE order_address_revisions SET previous_address = 'x' WHERE request_id = $1`,
        [id]
      ),
      /append-only|not allowed|cannot/i
    );
    await expectRejected(
      owner.query(`DELETE FROM order_address_revisions WHERE request_id = $1`, [
        id
      ]),
      /append-only|not allowed|cannot/i
    );
    await expectRejected(
      owner.query(`TRUNCATE order_address_revisions`),
      /append-only|not allowed|cannot/i
    );
    await expectRejected(
      app.query(`DELETE FROM address_change_requests WHERE id = $1`, [id]),
      /permission denied/
    );
    await expectRejected(
      app.query(
        `UPDATE address_change_requests SET proposed_address = 'x' WHERE id = $1`,
        [id]
      ),
      /permission denied/
    );
    await expectRejected(
      app.query(
        `UPDATE order_address_revisions SET previous_address = 'x' WHERE request_id = $1`,
        [id]
      ),
      /permission denied/
    );
    await expectRejected(
      readOnly.query(`SELECT 1 FROM address_change_requests LIMIT 1`),
      /permission denied/
    );
    await expectRejected(
      readOnly.query(`SELECT 1 FROM order_address_revisions LIMIT 1`),
      /permission denied/
    );
    const setting = await owner.query<{ value: unknown }>(
      `SELECT value FROM system_settings WHERE key = 'address_change_window_hours'`
    );
    expect(typeof must(setting.rows[0]).value).toBe("number");
    const migration = await owner.query(
      `SELECT 1 FROM _prisma_migrations WHERE migration_name = '0011_address_requests' AND finished_at IS NOT NULL`
    );
    expect(migration.rowCount).toBe(1);
  });
});
