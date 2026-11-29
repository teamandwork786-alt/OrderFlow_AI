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
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 2A user', $2) RETURNING id`,
    [`sql-2a-${unique}`, `sql-2a-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

async function insertOrder(): Promise<string> {
  const result = await owner.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', 'SQL 2A', '+923001234567', '12 Test Street, Lahore',
       'PAID', now(), 600, 0, 600)
     RETURNING id`,
    [randomBytes(16).toString("hex")]
  );
  const id = must(result.rows[0]).id;
  for (let step = 1; step <= 5; step += 1) {
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number) VALUES ($1, $2)`,
      [id, step]
    );
  }
  return id;
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

describe("Slice 2A SQL contracts (0007_checklist_notes)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("2A-S01 order notes are append-only, even for the owner role (scenario 18)", async () => {
    const orderId = await insertOrder();
    const author = await insertUser();
    const inserted = await app.query<{ id: string }>(
      `INSERT INTO order_notes (order_id, author_id, body) VALUES ($1, $2, 'Box dented') RETURNING id`,
      [orderId, author]
    );
    const noteId = must(inserted.rows[0]).id;
    for (const pool of [app, owner]) {
      await expectRejected(
        pool.query(`UPDATE order_notes SET body = 'changed' WHERE id = $1`, [
          noteId
        ]),
        /append-only|permission denied/i
      );
      await expectRejected(
        pool.query(`DELETE FROM order_notes WHERE id = $1`, [noteId]),
        /append-only|permission denied/i
      );
      await expectRejected(
        pool.query(`TRUNCATE order_notes`),
        /append-only|permission denied/i
      );
    }
    await expectRejected(
      owner.query(`UPDATE order_notes SET body = 'changed' WHERE id = $1`, [
        noteId
      ]),
      /append-only/i
    );
    await expectRejected(owner.query(`TRUNCATE order_notes`), /append-only/i);
  });

  it("2A-S02 a note has an order, an author and 1 to 500 non-blank characters", async () => {
    const orderId = await insertOrder();
    const author = await insertUser();
    const add = (body: string, order = orderId, by = author) =>
      app.query(
        `INSERT INTO order_notes (order_id, author_id, body) VALUES ($1, $2, $3)`,
        [order, by, body]
      );
    await expect(add("x".repeat(500))).resolves.toBeDefined();
    await expectRejected(
      add("x".repeat(501)),
      /value too long|order_notes_body/i
    );
    await expectRejected(add("   "), /order_notes_body/i);
    await expectRejected(add("", orderId), /order_notes_body/i);
    await expectRejected(add("ok", randomUUID()), /foreign key/i);
    await expectRejected(add("ok", orderId, randomUUID()), /foreign key/i);
  });

  it("2A-S03 the checklist epoch starts at 0 and only increases (Slice 4A gives the app role the grant; the guard still refuses a decrease)", async () => {
    const orderId = await insertOrder();
    const read = async () =>
      Number(
        must(
          (
            await owner.query<{ checklist_epoch: number }>(
              `SELECT checklist_epoch FROM orders WHERE id = $1`,
              [orderId]
            )
          ).rows[0]
        ).checklist_epoch
      );
    expect(await read()).toBe(0);
    await owner.query(`UPDATE orders SET checklist_epoch = 1 WHERE id = $1`, [
      orderId
    ]);
    expect(await read()).toBe(1);
    await owner.query(`UPDATE orders SET checklist_epoch = 1 WHERE id = $1`, [
      orderId
    ]);
    await expectRejected(
      owner.query(`UPDATE orders SET checklist_epoch = 0 WHERE id = $1`, [
        orderId
      ]),
      /checklist_epoch/i
    );
    await expectRejected(
      owner.query(`UPDATE orders SET checklist_epoch = -1 WHERE id = $1`, [
        orderId
      ]),
      /orders_checklist_epoch|checklist_epoch/i
    );
    // Slice 4A grants the app role UPDATE on the epoch (the apply path is its
    // only writer); the trigger still refuses any decrease.
    await app.query(`UPDATE orders SET checklist_epoch = 2 WHERE id = $1`, [
      orderId
    ]);
    expect(await read()).toBe(2);
    await expectRejected(
      app.query(`UPDATE orders SET checklist_epoch = 1 WHERE id = $1`, [
        orderId
      ]),
      /checklist_epoch/i
    );
  });

  it("2A-S04 the app role may complete and undo steps, and change nothing else on them", async () => {
    const orderId = await insertOrder();
    const worker = await insertUser();
    await expect(
      app.query(
        `UPDATE checklist_steps SET is_completed = true, completed_at = now(), completed_by = $2
          WHERE order_id = $1 AND step_number = 1`,
        [orderId, worker]
      )
    ).resolves.toBeDefined();
    await expect(
      app.query(
        `UPDATE checklist_steps SET is_completed = false, completed_at = NULL, completed_by = NULL
          WHERE order_id = $1 AND step_number = 1`,
        [orderId]
      )
    ).resolves.toBeDefined();
    await expectRejected(
      app.query(
        `UPDATE checklist_steps SET is_completed = true WHERE order_id = $1 AND step_number = 2`,
        [orderId]
      ),
      /checklist_steps_completion_consistent/i
    );
    for (const column of ["step_number = 5", `order_id = '${randomUUID()}'`]) {
      await expectRejected(
        app.query(
          `UPDATE checklist_steps SET ${column} WHERE order_id = $1 AND step_number = 3`,
          [orderId]
        ),
        /permission denied/i
      );
    }
    await expectRejected(
      app.query(`DELETE FROM checklist_steps WHERE order_id = $1`, [orderId]),
      /permission denied/i
    );
  });

  it("2A-S05 admin_can_perform_staff_tasks is seeded false and the app role can only update its value", async () => {
    const row = await owner.query<{ value: unknown }>(
      `SELECT value FROM system_settings WHERE key = 'admin_can_perform_staff_tasks'`
    );
    expect(row.rows[0]?.value).toBe(false);
    await expectRejected(
      app.query(
        `DELETE FROM system_settings WHERE key = 'admin_can_perform_staff_tasks'`
      ),
      /permission denied/i
    );
    await expectRejected(
      app.query(
        `INSERT INTO system_settings (key, value) VALUES ('rogue', 'true')`
      ),
      /permission denied/i
    );
  });

  it("2A-S06 the read-only role cannot read notes; the audit lookup index exists; the migration is applied", async () => {
    await expectRejected(
      readOnly.query(`SELECT 1 FROM order_notes LIMIT 1`),
      /permission denied/i
    );
    const index = await owner.query(
      `SELECT 1 FROM pg_indexes WHERE indexname = 'audit_events_order_id_idx'`
    );
    expect(index.rowCount).toBe(1);
    const applied = await owner.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM "_prisma_migrations"
        WHERE migration_name = '0007_checklist_notes' AND finished_at IS NOT NULL`
    );
    expect(applied.rows[0]?.count).toBe("1");
  });
});
