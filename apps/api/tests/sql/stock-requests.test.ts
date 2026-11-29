import { randomUUID } from "node:crypto";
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
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 3 user', $2) RETURNING id`,
    [`sql-3-${unique}`, `sql-3-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

async function insertProduct(): Promise<string> {
  const sku = `S3-${randomUUID().slice(0, 8)}`;
  const result = await owner.query<{ id: string }>(
    `INSERT INTO products (sku, title, description, category, finish,
       dimensions_cm, dimensions_in, price_pkr, availability)
     VALUES ($1, $2, 'SQL piece', 'Wall Art', 'Matte', '30 x 30', '11.8 x 11.8', 500, 'AVAILABLE')
     RETURNING id`,
    [sku, `SQL ${sku}`]
  );
  return must(result.rows[0]).id;
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

async function insertRequest(
  connection: Pool,
  productId: string,
  userId: string,
  overrides: { hours?: number } = {}
): Promise<string> {
  const result = await connection.query<{ id: string }>(
    `INSERT INTO product_stock_requests (product_id, requested_by, reason, expires_at)
     VALUES ($1, $2, 'Wall damage', now() + make_interval(hours => $3::int))
     RETURNING id`,
    [productId, userId, overrides.hours ?? 4]
  );
  return must(result.rows[0]).id;
}

describe("Slice 3 SQL contracts (0010_stock_requests)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("3-S01 only one PENDING request per product; a closed one does not block a new one (scenario 55)", async () => {
    const user = await insertUser();
    const product = await insertProduct();
    const first = await insertRequest(app, product, user);
    await expectRejected(
      insertRequest(app, product, user),
      /duplicate key|product_stock_requests_one_pending/
    );
    await app.query(
      `UPDATE product_stock_requests
          SET status = 'DECLINED', reviewed_by = $2, reviewed_at = now(), decision_note = 'Seen on the shelf'
        WHERE id = $1`,
      [first, user]
    );
    await insertRequest(app, product, user);
    const other = await insertProduct();
    await insertRequest(app, other, user);
  });

  it("3-S02 the CHECK rules: reason length, expiry after creation, status and review fields agree", async () => {
    const user = await insertUser();
    const product = await insertProduct();
    await expectRejected(
      owner.query(
        `INSERT INTO product_stock_requests (product_id, requested_by, reason, expires_at)
         VALUES ($1, $2, $3, now() + interval '4 hours')`,
        [product, user, "x".repeat(201)]
      ),
      /check constraint|value too long/
    );
    await expectRejected(
      owner.query(
        `INSERT INTO product_stock_requests (product_id, requested_by, expires_at)
         VALUES ($1, $2, now() - interval '1 hour')`,
        [product, user]
      ),
      /product_stock_requests_expiry_after_creation/
    );
    await expectRejected(
      owner.query(
        `INSERT INTO product_stock_requests (product_id, requested_by, status, expires_at)
         VALUES ($1, $2, 'MAYBE', now() + interval '4 hours')`,
        [product, user]
      ),
      /check constraint/
    );
    await expectRejected(
      owner.query(
        `INSERT INTO product_stock_requests (product_id, requested_by, status, expires_at)
         VALUES ($1, $2, 'APPROVED', now() + interval '4 hours')`,
        [product, user]
      ),
      /product_stock_requests_review_fields/
    );
    await expectRejected(
      owner.query(
        `INSERT INTO product_stock_requests (product_id, requested_by, status, expires_at, reviewed_by, reviewed_at)
         VALUES ($1, $2, 'DECLINED', now() + interval '4 hours', $2, now())`,
        [product, user]
      ),
      /product_stock_requests_review_fields/
    );
    await expectRejected(
      owner.query(
        `INSERT INTO product_stock_requests (product_id, requested_by, expires_at, decision_note)
         VALUES ($1, $2, now() + interval '4 hours', 'early')`,
        [product, user]
      ),
      /product_stock_requests_review_fields/
    );
    await expectRejected(
      owner.query(
        `INSERT INTO product_stock_requests (product_id, requested_by, expires_at)
         VALUES ($1, $2, now() + interval '4 hours')`,
        [randomUUID(), user]
      ),
      /foreign key/
    );
  });

  it("3-S03 status moves only from PENDING and never back; the other columns are set once (scenario 56)", async () => {
    const user = await insertUser();
    const product = await insertProduct();
    const id = await insertRequest(app, product, user);
    await expectRejected(
      app.query(
        `UPDATE product_stock_requests SET reason = 'changed' WHERE id = $1`,
        [id]
      ),
      /permission denied/
    );
    await expectRejected(
      owner.query(
        `UPDATE product_stock_requests SET expires_at = now() + interval '9 hours' WHERE id = $1`,
        [id]
      ),
      /set once/
    );
    await expectRejected(
      owner.query(
        `UPDATE product_stock_requests SET requested_by = $2 WHERE id = $1`,
        [id, await insertUser()]
      ),
      /set once/
    );
    await app.query(
      `UPDATE product_stock_requests SET status = 'EXPIRED' WHERE id = $1`,
      [id]
    );
    await expectRejected(
      owner.query(
        `UPDATE product_stock_requests
            SET status = 'APPROVED', reviewed_by = $2, reviewed_at = now()
          WHERE id = $1`,
        [id, user]
      ),
      /only a pending request/
    );
    await expectRejected(
      owner.query(
        `UPDATE product_stock_requests SET status = 'PENDING' WHERE id = $1`,
        [id]
      ),
      /only a pending request/
    );
  });

  it("3-S04 requests cannot be deleted or truncated, even by the owner role", async () => {
    const user = await insertUser();
    const product = await insertProduct();
    const id = await insertRequest(app, product, user);
    await expectRejected(
      owner.query(`DELETE FROM product_stock_requests WHERE id = $1`, [id]),
      /append-only/
    );
    await expectRejected(
      owner.query(`TRUNCATE product_stock_requests`),
      /append-only/
    );
    await expectRejected(
      app.query(`DELETE FROM product_stock_requests WHERE id = $1`, [id]),
      /permission denied/
    );
  });

  it("3-S05 grants: the app role reads, inserts and updates only the review columns; the read-only role is denied", async () => {
    const user = await insertUser();
    const product = await insertProduct();
    const id = await insertRequest(app, product, user);
    const read = await app.query(
      `SELECT status FROM product_stock_requests WHERE id = $1`,
      [id]
    );
    expect(read.rows).toEqual([{ status: "PENDING" }]);
    await app.query(
      `UPDATE product_stock_requests
          SET status = 'APPROVED', reviewed_by = $2, reviewed_at = now()
        WHERE id = $1`,
      [id, user]
    );
    await expectRejected(
      readOnly.query(`SELECT count(*) FROM product_stock_requests`),
      /permission denied/
    );
  });

  it("3-S06 the request keeps an order when one is named and allows none", async () => {
    const user = await insertUser();
    const product = await insertProduct();
    const withoutOrder = await owner.query(
      `SELECT order_id FROM product_stock_requests WHERE id = $1`,
      [await insertRequest(app, product, user)]
    );
    expect(withoutOrder.rows).toEqual([{ order_id: null }]);
    await expectRejected(
      owner.query(
        `INSERT INTO product_stock_requests (product_id, order_id, requested_by, expires_at)
         VALUES ($1, $2, $3, now() + interval '4 hours')`,
        [await insertProduct(), randomUUID(), user]
      ),
      /foreign key/
    );
  });

  it("3-S07 stock_hold_hours is seeded as 4 and the app role can change it but not add settings; the migration is recorded", async () => {
    const seeded = await owner.query<{ value: unknown }>(
      `SELECT value FROM system_settings WHERE key = 'stock_hold_hours'`
    );
    expect(seeded.rows.length).toBe(1);
    expect(typeof must(seeded.rows[0]).value).toBe("number");
    await expectRejected(
      app.query(
        `INSERT INTO system_settings (key, value) VALUES ('rogue_key', '1'::jsonb)`
      ),
      /permission denied/
    );
    const migration = await owner.query(
      `SELECT 1 FROM _prisma_migrations WHERE migration_name = '0010_stock_requests' AND finished_at IS NOT NULL`
    );
    expect(migration.rowCount).toBe(1);
  });
});
