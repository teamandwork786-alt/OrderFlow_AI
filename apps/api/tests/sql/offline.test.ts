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
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 2C user', $2) RETURNING id`,
    [`sql-2c-${unique}`, `sql-2c-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

async function preparedOrder(userId: string): Promise<string> {
  const result = await owner.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', 'SQL 2C', '+923001234567', '12 Test Street, Lahore',
       'PAID', now() - interval '1 hour', 600, 0, 600)
     RETURNING id`,
    [randomBytes(16).toString("hex")]
  );
  const id = must(result.rows[0]).id;
  for (let step = 1; step <= 5; step += 1) {
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, true, now(), $3)`,
      [id, step, userId]
    );
  }
  await owner.query(
    `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
    [id]
  );
  return id;
}

async function insertAuditEvent(): Promise<string> {
  const result = await owner.query<{ id: string }>(
    `INSERT INTO audit_events (event_type, actor_type, details, correlation_id)
     VALUES ('SQL_TEST_EVENT', 'SYSTEM', '{}'::jsonb, 'sql-2c')
     RETURNING id`
  );
  return must(result.rows[0]).id;
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

describe("Slice 2C SQL contracts (0009_offline)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("2C-S01 dispatches: online by default; a device time is allowed only on an offline dispatch", async () => {
    const user = await insertUser();
    const online = await preparedOrder(user);
    await app.query(
      `INSERT INTO dispatches (order_id, tracking_number, dispatched_by) VALUES ($1, 'TRK-ONLINE-1', $2)`,
      [online, user]
    );
    const row = await owner.query(
      `SELECT is_offline, client_occurred_at FROM dispatches WHERE order_id = $1`,
      [online]
    );
    expect(must(row.rows[0])).toMatchObject({
      is_offline: false,
      client_occurred_at: null
    });

    const withTime = await preparedOrder(user);
    await expectRejected(
      owner.query(
        `INSERT INTO dispatches (order_id, tracking_number, dispatched_by, client_occurred_at)
         VALUES ($1, 'TRK-ONLINE-2', $2, now())`,
        [withTime, user]
      ),
      /dispatches_client_time_needs_offline/
    );
    const offline = await preparedOrder(user);
    await app.query(
      `INSERT INTO dispatches (order_id, tracking_number, dispatched_by, is_offline, client_occurred_at)
       VALUES ($1, 'TRK-OFFLINE-1', $2, true, now() - interval '3 hours')`,
      [offline, user]
    );
    const stored = await owner.query(
      `SELECT is_offline, client_occurred_at FROM dispatches WHERE order_id = $1`,
      [offline]
    );
    expect(must(stored.rows[0]).is_offline).toBe(true);
    expect(must(stored.rows[0]).client_occurred_at).not.toBeNull();
  });

  it("2C-S02 the offline dispatch override is seeded off; the app role can change its value but not add or remove settings", async () => {
    const seeded = await owner.query(
      `SELECT value FROM system_settings WHERE key = 'allow_offline_dispatch_override'`
    );
    expect(seeded.rowCount).toBe(1);
    expect(must(seeded.rows[0]).value).toBe(false);
    await expectRejected(
      app.query(
        `INSERT INTO system_settings (key, value) VALUES ('another_switch', 'true'::jsonb)`
      ),
      /permission denied/
    );
    await expectRejected(
      app.query(
        `DELETE FROM system_settings WHERE key = 'allow_offline_dispatch_override'`
      ),
      /permission denied/
    );
  });

  it("2C-S03 conflict reviews: one per audit event, insert-only, immutable even for the owner role, hidden from the read-only role", async () => {
    const user = await insertUser();
    const eventId = await insertAuditEvent();
    await app.query(
      `INSERT INTO offline_conflict_reviews (audit_event_id, reviewed_by) VALUES ($1, $2)`,
      [eventId, user]
    );
    await expectRejected(
      app.query(
        `INSERT INTO offline_conflict_reviews (audit_event_id, reviewed_by) VALUES ($1, $2)`,
        [eventId, user]
      ),
      /duplicate key|offline_conflict_reviews_pkey/
    );
    await expectRejected(
      owner.query(
        `UPDATE offline_conflict_reviews SET reviewed_by = $2 WHERE audit_event_id = $1`,
        [eventId, user]
      ),
      /append-only/
    );
    await expectRejected(
      owner.query(
        `DELETE FROM offline_conflict_reviews WHERE audit_event_id = $1`,
        [eventId]
      ),
      /append-only/
    );
    await expectRejected(
      owner.query(`TRUNCATE offline_conflict_reviews`),
      /append-only/
    );
    await expectRejected(
      app.query(`UPDATE offline_conflict_reviews SET reviewed_at = now()`),
      /permission denied/
    );
    await expectRejected(
      readOnly.query(`SELECT count(*) FROM offline_conflict_reviews`),
      /permission denied/
    );
    await expectRejected(
      owner.query(
        `INSERT INTO offline_conflict_reviews (audit_event_id, reviewed_by) VALUES ($1, $2)`,
        [randomUUID(), user]
      ),
      /foreign key/
    );
  });

  it("2C-S04 the migration is recorded", async () => {
    const migration = await owner.query(
      `SELECT 1 FROM _prisma_migrations WHERE migration_name = '0009_offline' AND finished_at IS NOT NULL`
    );
    expect(migration.rowCount).toBe(1);
  });
});
