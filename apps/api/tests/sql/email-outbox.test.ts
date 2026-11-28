import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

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

async function insertOrder(): Promise<string> {
  const unique = randomUUID();
  const user = await owner.query<{ id: string }>(
    `INSERT INTO users (oidc_subject, name, email)
     VALUES ($1, 'SQL 1C customer', $2) RETURNING id`,
    [`sql-1c-${unique}`, `sql-1c-${unique}@example.test`]
  );
  const order = await owner.query<{ id: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name,
       recipient_phone, recipient_email, delivery_address,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'STOREFRONT', $2, 'SQL 1C', '+923001234567', 'sql@example.test',
       'Address', 100, 0, 100) RETURNING id`,
    [randomBytes(16).toString("hex"), must(user.rows[0]).id]
  );
  return must(order.rows[0]).id;
}

async function insertOutbox(
  pool: Pool,
  orderId: string,
  overrides: { status?: string; error_code?: string | null } = {}
): Promise<string> {
  const result = await pool.query<{ id: string }>(
    `INSERT INTO email_outbox (order_id, to_address, subject, body_text, status, error_code)
     VALUES ($1, 'a@example.test', 'Subject', 'Body', $2, $3) RETURNING id`,
    [orderId, overrides.status ?? "STORED", overrides.error_code ?? null]
  );
  return must(result.rows[0]).id;
}

describe("Slice 1C email_outbox constraints", () => {
  let orderId: string;
  beforeAll(async () => {
    orderId = await insertOrder();
  });
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("1C-S01 allows one row per order and refuses a second", async () => {
    await insertOutbox(app, orderId);
    await expect(insertOutbox(app, orderId)).rejects.toMatchObject({
      code: "23505"
    });
  });

  it("1C-S02 requires an existing order", async () => {
    await expect(insertOutbox(app, randomUUID())).rejects.toMatchObject({
      code: "23503"
    });
  });

  it("1C-S03 limits status to STORED or FAILED and requires an error code for FAILED", async () => {
    const other = await insertOrder();
    await expect(
      insertOutbox(owner, other, { status: "SENT" })
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertOutbox(owner, other, { status: "FAILED", error_code: null })
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertOutbox(owner, other, { status: "STORED", error_code: "X" })
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertOutbox(owner, other, {
        status: "FAILED",
        error_code: "DELIVERY_FAILED"
      })
    ).resolves.toBeTruthy();
  });

  it("1C-S04 lets the app role update only status and error_code", async () => {
    const other = await insertOrder();
    const id = await insertOutbox(app, other);
    await expect(
      app.query(
        `UPDATE email_outbox SET status = 'FAILED', error_code = 'DELIVERY_FAILED' WHERE id = $1`,
        [id]
      )
    ).resolves.toBeTruthy();
    await expect(
      app.query(`UPDATE email_outbox SET subject = 'tampered' WHERE id = $1`, [
        id
      ])
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      app.query(
        `UPDATE email_outbox SET to_address = 'x@y.test' WHERE id = $1`,
        [id]
      )
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      app.query(
        `UPDATE email_outbox SET body_text = 'tampered' WHERE id = $1`,
        [id]
      )
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("1C-S05 never lets the app role delete or truncate", async () => {
    await expect(app.query(`DELETE FROM email_outbox`)).rejects.toMatchObject({
      code: "42501"
    });
    await expect(app.query(`TRUNCATE email_outbox`)).rejects.toMatchObject({
      code: "42501"
    });
  });

  it("1C-S06 gives the read-only analytics role no access", async () => {
    await expect(
      readOnly.query(`SELECT * FROM email_outbox`)
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("1C-S07 refuses a FAILED row going back to STORED", async () => {
    const other = await insertOrder();
    const id = await insertOutbox(owner, other, {
      status: "FAILED",
      error_code: "DELIVERY_FAILED"
    });
    await expect(
      owner.query(
        `UPDATE email_outbox SET status = 'STORED', error_code = NULL WHERE id = $1`,
        [id]
      )
    ).rejects.toThrow();
  });
});
