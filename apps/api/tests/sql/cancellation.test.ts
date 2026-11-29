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
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 4B user', $2) RETURNING id`,
    [`sql-4b-${unique}`, `sql-4b-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

const actor = await insertUser();

/** An order in `PENDING_PAYMENT`, or `PAID` when `paid` is set. */
async function insertOrder(paid = false): Promise<string> {
  const result = await owner.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', 'SQL 4B', '+923001234567', '12 Old Street, Lahore',
       $2::text, CASE WHEN $3::boolean THEN now() - interval '30 minutes' END, 600, 0, 600)
     RETURNING id`,
    [randomBytes(16).toString("hex"), paid ? "PAID" : "PENDING_PAYMENT", paid]
  );
  return must(result.rows[0]).id;
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

describe("Slice 4B SQL contracts (0012_cancellation)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("4B-S01 CANCELLED, the reason and the time always come together (scenario 15)", async () => {
    const order = await insertOrder();
    // Status alone, a blank reason, or a reason without the status are all refused.
    await expectRejected(
      owner.query(
        `UPDATE orders SET lifecycle_status = 'CANCELLED' WHERE id = $1`,
        [order]
      ),
      /orders_cancellation_fields/
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(), cancellation_reason = '   ' WHERE id = $1`,
        [order]
      ),
      /orders_cancellation_fields/
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET cancellation_reason = 'Too early' WHERE id = $1`,
        [order]
      ),
      /orders_cancellation_fields/
    );
    await expectRejected(
      owner.query(`UPDATE orders SET cancelled_at = now() WHERE id = $1`, [
        order
      ]),
      /orders_cancellation_fields/
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(),
                cancellation_reason = $2 WHERE id = $1`,
        [order, "x".repeat(201)]
      ),
      /value too long/
    );
    const still = await owner.query<{ lifecycle_status: string }>(
      `SELECT lifecycle_status FROM orders WHERE id = $1`,
      [order]
    );
    expect(must(still.rows[0]).lifecycle_status).toBe("PENDING_PAYMENT");

    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(),
              cancellation_reason = 'Customer asked to cancel' WHERE id = $1`,
      [order]
    );
    // A new row cannot start cancelled without the fields either.
    await expectRejected(
      owner.query(
        `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
           delivery_address, lifecycle_status, subtotal_pkr, delivery_charge_pkr, total_pkr)
         VALUES ($1, 'MANUAL', 'SQL 4B', '+923001234567', 'x', 'CANCELLED', 1, 0, 1)`,
        [randomBytes(16).toString("hex")]
      ),
      /orders_cancellation_fields/
    );
  });

  it("4B-S02 the reason and the time are set once, and CANCELLED has no way out (scenario 15)", async () => {
    const order = await insertOrder(true);
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(),
              cancellation_reason = 'Duplicate order' WHERE id = $1`,
      [order]
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET cancellation_reason = 'Edited later' WHERE id = $1`,
        [order]
      ),
      /set-once/
    );
    await expectRejected(
      owner.query(
        `UPDATE orders SET cancelled_at = now() + interval '1 hour' WHERE id = $1`,
        [order]
      ),
      /set-once/
    );
    for (const target of [
      "PENDING_PAYMENT",
      "PAID",
      "PREPARING",
      "DISPATCHED",
      "DELIVERED"
    ]) {
      await expectRejected(
        owner.query(
          `UPDATE orders SET lifecycle_status = $2::text WHERE id = $1`,
          [order, target]
        ),
        /not allowed/
      );
    }
    // Cancelling is refused from DISPATCHED and DELIVERED by the same graph.
    for (const from of ["DISPATCHED", "DELIVERED"]) {
      const shipped = await insertOrder(true);
      await owner.query(
        `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
        [shipped]
      );
      await owner.query(
        `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(), tracking_number = 'TRK-4B-0001' WHERE id = $1`,
        [shipped]
      );
      if (from === "DELIVERED") {
        await owner.query(
          `UPDATE orders SET lifecycle_status = 'DELIVERED', delivered_at = now(), delivered_by = $2 WHERE id = $1`,
          [shipped, actor]
        );
      }
      await expectRejected(
        owner.query(
          `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(),
                  cancellation_reason = 'Too late' WHERE id = $1`,
          [shipped]
        ),
        /not allowed/
      );
    }
  });

  it("4B-S03 the app role may cancel and nothing more; the read-only role may not write (scenario 15)", async () => {
    const order = await insertOrder(true);
    await app.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', order_version = order_version + 1,
              cancelled_at = now(), cancellation_reason = 'Customer asked to cancel'
        WHERE id = $1`,
      [order]
    );
    await expectRejected(
      app.query(`DELETE FROM orders WHERE id = $1`, [order]),
      /permission denied/
    );
    await expectRejected(
      app.query(`TRUNCATE orders`),
      /permission denied|must be owner/
    );
    await expectRejected(
      readOnly.query(
        `UPDATE orders SET cancellation_reason = 'x' WHERE id = $1`,
        [order]
      ),
      /permission denied/
    );
    const columns = await app.query<{ privilege_type: string }>(
      `SELECT privilege_type FROM information_schema.column_privileges
        WHERE grantee = 'orderflow_app' AND table_name = 'orders'
          AND column_name IN ('cancellation_reason', 'cancelled_at')
          AND privilege_type = 'UPDATE'`
    );
    expect(columns.rowCount).toBe(2);
  });

  it("4B-S04 cancelling together with voiding an open address request clears the flag (scenario 52); migration recorded", async () => {
    const order = await insertOrder(true);
    await app.query(
      `INSERT INTO address_change_requests (order_id, requested_by, proposed_address)
       VALUES ($1, $2, 'House 7, Street 9, Gulberg, Lahore')`,
      [order, actor]
    );
    const flag = async () =>
      must(
        (
          await owner.query<{ flag: boolean }>(
            `SELECT has_pending_address_request AS flag FROM orders WHERE id = $1`,
            [order]
          )
        ).rows[0]
      ).flag;
    expect(await flag()).toBe(true);

    const client = await app.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `UPDATE address_change_requests
            SET status = 'VOID', decided_by = $2, decided_at = now()
          WHERE order_id = $1 AND status = 'OPEN'`,
        [order, actor]
      );
      await client.query(
        `UPDATE orders SET lifecycle_status = 'CANCELLED', order_version = order_version + 1,
                cancelled_at = now(), cancellation_reason = 'Address could not be confirmed'
          WHERE id = $1`,
        [order]
      );
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
    expect(await flag()).toBe(false);
    const closed = await owner.query<{ status: string }>(
      `SELECT status FROM address_change_requests WHERE order_id = $1`,
      [order]
    );
    expect(closed.rows.map((row) => row.status)).toEqual(["VOID"]);

    const recorded = await owner.query(
      `SELECT 1 FROM _prisma_migrations WHERE migration_name = '0012_cancellation' AND finished_at IS NOT NULL`
    );
    expect(recorded.rowCount).toBe(1);
  });
});
