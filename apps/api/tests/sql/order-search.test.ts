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

async function insertManual(
  pool: Pool,
  extra: { phone?: string; reference?: string | null; source?: string } = {}
): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name,
       recipient_phone, recipient_email, delivery_address, external_reference,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, $2, NULL, 'Walk-in', $3, NULL, '12 Test Street, Lahore', $4,
       100, 0, 100)
     RETURNING id`,
    [
      randomBytes(16).toString("hex"),
      extra.source ?? "MANUAL",
      extra.phone ?? "+923001234567",
      extra.reference ?? null
    ]
  );
  return must(result.rows[0]).id;
}

async function expectRejected(promise: Promise<unknown>, pattern: RegExp) {
  await expect(promise).rejects.toThrow(pattern);
}

describe("Slice 1E SQL contracts (0005_order_search)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("1E-S01 phone_normalized is generated from the phone, digits only", async () => {
    const id = await insertManual(app, { phone: "+923001234567" });
    const row = await owner.query<{ phone_normalized: string }>(
      `SELECT phone_normalized FROM orders WHERE id = $1`,
      [id]
    );
    expect(must(row.rows[0]).phone_normalized).toBe("923001234567");
    await expectRejected(
      owner.query(
        `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
           phone_normalized, delivery_address, subtotal_pkr, delivery_charge_pkr, total_pkr)
         VALUES ($1, 'MANUAL', 'X', '03001234567', '1', '12 Test Street, Lahore', 1, 0, 1)`,
        [randomBytes(16).toString("hex")]
      ),
      /generated column|cannot insert/i
    );
  });

  it("1E-S02 indexes serve phone lookup, the pending queue and order-number prefixes", async () => {
    const result = await owner.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE tablename = 'orders'`
    );
    const names = result.rows.map((row) => row.indexname);
    expect(names).toEqual(
      expect.arrayContaining([
        "orders_phone_normalized_idx",
        "orders_queue_idx",
        "orders_number_prefix_idx"
      ])
    );
  });

  it("1E-S03 external_reference is only for manual orders and at most 100 characters", async () => {
    await expect(
      insertManual(app, { reference: "WhatsApp 2026-11-28 #12" })
    ).resolves.toBeDefined();
    await expectRejected(
      insertManual(owner, { reference: "x".repeat(101) }),
      /value too long|too long/i
    );
    const customer = await owner.query<{ id: string }>(
      `INSERT INTO users (oidc_subject, name, email)
       VALUES ($1, 'SQL 1E customer', $2) RETURNING id`,
      [`sql-1e-${randomUUID()}`, `sql-1e-${randomUUID()}@example.test`]
    );
    await expectRejected(
      owner.query(
        `INSERT INTO orders (public_token, source, customer_user_id, recipient_name,
           recipient_phone, recipient_email, delivery_address, external_reference,
           subtotal_pkr, delivery_charge_pkr, total_pkr)
         VALUES ($1, 'STOREFRONT', $2, 'X', '03001234567', 'a@example.test',
           '12 Test Street, Lahore', 'ref', 1, 0, 1)`,
        [randomBytes(16).toString("hex"), must(customer.rows[0]).id]
      ),
      /orders_external_reference_source/i
    );
  });

  it("1E-S04 the app role cannot rewrite the search columns afterwards", async () => {
    const id = await insertManual(app, { reference: "ref-1" });
    await expectRejected(
      app.query(`UPDATE orders SET external_reference = 'x' WHERE id = $1`, [
        id
      ]),
      /permission denied/i
    );
    await expectRejected(
      app.query(
        `UPDATE orders SET recipient_phone = '03000000000' WHERE id = $1`,
        [id]
      ),
      /permission denied/i
    );
  });

  it("1E-S05 the read-only role still has no access to orders", async () => {
    await expectRejected(
      readOnly.query(`SELECT phone_normalized FROM orders LIMIT 1`),
      /permission denied/i
    );
  });
});
