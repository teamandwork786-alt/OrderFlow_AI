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
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 2B user', $2) RETURNING id`,
    [`sql-2b-${unique}`, `sql-2b-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

/** A paid order with five checklist rows, `done` of them complete. */
const completedBy = await insertUser();

async function insertOrder(
  status: "PAID" | "PREPARING",
  done: number
): Promise<string> {
  const result = await owner.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', 'SQL 2B', '+923001234567', '12 Test Street, Lahore',
       $2, now() - interval '1 hour', 600, 0, 600)
     RETURNING id`,
    [randomBytes(16).toString("hex"), status]
  );
  const id = must(result.rows[0]).id;
  for (let step = 1; step <= 5; step += 1) {
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $4::uuid END)`,
      [id, step, step <= done, completedBy]
    );
  }
  return id;
}

async function insertDispatch(
  orderId: string,
  userId: string,
  tracking = "TRK-123456",
  pool: Pool = owner
) {
  return pool.query(
    `INSERT INTO dispatches (order_id, tracking_number, dispatched_by) VALUES ($1, $2, $3)`,
    [orderId, tracking, userId]
  );
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

describe("Slice 2B SQL contracts (0008_dispatch)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("2B-S01 tracking numbers must be 6 to 30 letters, digits or hyphens (scenario 13)", async () => {
    const user = await insertUser();
    const bad = [
      "ABCDE",
      "A".repeat(31),
      "TRK 12345",
      "TRK_12345",
      "TRK.12345",
      " TRK-123456",
      "TRK-123456 ",
      ""
    ];
    for (const value of bad) {
      const order = await insertOrder("PREPARING", 5);
      await expectRejected(
        insertDispatch(order, user, value),
        /dispatches_tracking_format|value too long/
      );
    }
    for (const value of ["ABCDEF", "a".repeat(30), "TRK-123456", "123456"]) {
      const order = await insertOrder("PREPARING", 5);
      await insertDispatch(order, user, value);
    }
  });

  it("2B-S02 a dispatch row is refused unless the order is PREPARING with five completed steps (scenario 9)", async () => {
    const user = await insertUser();
    await expectRejected(
      insertDispatch(await insertOrder("PAID", 5), user),
      /dispatch requires the order to be preparing/
    );
    await expectRejected(
      insertDispatch(await insertOrder("PREPARING", 4), user),
      /dispatch requires all five checklist steps/
    );
    await insertDispatch(await insertOrder("PREPARING", 5), user);
    // The application role is held to the same rule.
    await expectRejected(
      insertDispatch(
        await insertOrder("PREPARING", 2),
        user,
        "TRK-654321",
        app
      ),
      /dispatch requires all five checklist steps/
    );
  });

  it("2B-S03 only one dispatch can exist for an order (scenario 12)", async () => {
    const user = await insertUser();
    const order = await insertOrder("PREPARING", 5);
    await insertDispatch(order, user);
    await expectRejected(
      insertDispatch(order, user, "TRK-999999"),
      /dispatches_one_per_order|duplicate key/
    );
  });

  it("2B-S04 dispatches are facts: no UPDATE, DELETE or TRUNCATE, even for the owner role; the application role can only read and insert; the read-only role sees nothing", async () => {
    const user = await insertUser();
    const order = await insertOrder("PREPARING", 5);
    await insertDispatch(order, user);
    await expectRejected(
      owner.query(
        `UPDATE dispatches SET courier_name = 'X' WHERE order_id = $1`,
        [order]
      ),
      /append-only|not allowed|cannot be/i
    );
    await expectRejected(
      owner.query(`DELETE FROM dispatches WHERE order_id = $1`, [order]),
      /append-only|not allowed|cannot be/i
    );
    await expectRejected(
      owner.query(`TRUNCATE dispatches`),
      /append-only|not allowed|cannot be/i
    );
    await expectRejected(
      app.query(
        `UPDATE dispatches SET courier_name = 'X' WHERE order_id = $1`,
        [order]
      ),
      /permission denied/
    );
    await expectRejected(
      app.query(`DELETE FROM dispatches WHERE order_id = $1`, [order]),
      /permission denied/
    );
    await expectRejected(
      readOnly.query(`SELECT count(*) FROM dispatches`),
      /permission denied/
    );
    const read = await app.query(
      `SELECT count(*)::int AS total FROM dispatches WHERE order_id = $1`,
      [order]
    );
    expect(must(read.rows[0]).total).toBe(1);
  });

  it("2B-S05 orders.tracking_number: same format rule, only on a dispatched order, writable by the app role", async () => {
    const order = await insertOrder("PREPARING", 5);
    await expectRejected(
      owner.query(
        `UPDATE orders SET tracking_number = 'TRK-123456' WHERE id = $1`,
        [order]
      ),
      /orders_tracking_needs_dispatch/
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(), tracking_number = 'bad one' WHERE id = $1`,
        [order]
      ),
      /orders_tracking_format/
    );
    await app.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(), tracking_number = 'TRK-123456' WHERE id = $1`,
      [order]
    );
    const row = await owner.query(
      `SELECT tracking_number FROM orders WHERE id = $1`,
      [order]
    );
    expect(must(row.rows[0]).tracking_number).toBe("TRK-123456");
  });

  it("2B-S06 set-once columns cannot change: order number, public token, every timestamp, delivered_by, tracking number (scenario 16)", async () => {
    const user = await insertUser();
    const order = await insertOrder("PREPARING", 5);
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(), tracking_number = 'TRK-123456' WHERE id = $1`,
      [order]
    );
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DELIVERED', delivered_at = now(), delivered_by = $2 WHERE id = $1`,
      [order, user]
    );
    const attempts: Array<[string, unknown[]]> = [
      [`order_number = 'OF-999999'`, []],
      [`public_token = 'ffffffffffffffffffffffffffffffff'`, []],
      [`payment_verified_at = now()`, []],
      [`dispatched_at = now() - interval '1 minute'`, []],
      [`delivered_at = now() + interval '1 hour'`, []],
      [`delivered_by = (SELECT id FROM users WHERE id <> $2 LIMIT 1)`, [user]],
      [`tracking_number = 'TRK-OTHER-1'`, []],
      [`created_at = now()`, []]
    ];
    for (const [assignment, extra] of attempts) {
      await expectRejected(
        owner.query(`UPDATE orders SET ${assignment} WHERE id = $1`, [
          order,
          ...extra
        ]),
        /set-once|cannot be changed|violates/
      );
    }
    // A delivered order cannot go back.
    await expectRejected(
      owner.query(
        `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
        [order]
      ),
      /transition/
    );
  });

  it("2B-S07 the checklist cannot change once the order is dispatched, delivered or cancelled (scenario 8)", async () => {
    const order = await insertOrder("PREPARING", 5);
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(), tracking_number = 'TRK-123456' WHERE id = $1`,
      [order]
    );
    await expectRejected(
      app.query(
        `UPDATE checklist_steps SET is_completed = false, completed_at = NULL, completed_by = NULL WHERE order_id = $1 AND step_number = 5`,
        [order]
      ),
      /checklist is locked/
    );
    const open = await insertOrder("PREPARING", 3);
    await app.query(
      `UPDATE checklist_steps SET is_completed = true, completed_at = now(), completed_by = $2 WHERE order_id = $1 AND step_number = 4`,
      [open, completedBy]
    );
  });

  it("2B-S08 the migration is recorded and the tracking lookup index exists", async () => {
    const migration = await owner.query(
      `SELECT 1 FROM _prisma_migrations WHERE migration_name = '0008_dispatch' AND finished_at IS NOT NULL`
    );
    expect(migration.rowCount).toBe(1);
    const index = await owner.query(
      `SELECT 1 FROM pg_indexes WHERE indexname = 'orders_tracking_number_idx'`
    );
    expect(index.rowCount).toBe(1);
  });
});
