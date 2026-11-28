import { randomUUID } from "node:crypto";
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

async function insertUser(): Promise<string> {
  const unique = randomUUID();
  const result = await owner.query<{ id: string }>(
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 1D', $2) RETURNING id`,
    [`sql-1d-${unique}`, `sql-1d-${unique}@example.test`]
  );
  return must(result.rows[0]).id;
}

async function insertProduct(): Promise<string> {
  const result = await owner.query<{ id: string }>(
    `INSERT INTO products (sku, title, description, category, finish,
       dimensions_cm, dimensions_in, price_pkr)
     VALUES ($1, 'SQL 1D product', 'x', 'Decor', 'Matte', '', '', 10) RETURNING id`,
    [`SQL-${randomUUID().slice(0, 12)}`]
  );
  return must(result.rows[0]).id;
}

async function insertImage(
  pool: Pool,
  productId: string,
  userId: string,
  overrides: {
    content_type?: string;
    byte_size?: number;
    file_name?: string;
  } = {}
): Promise<string> {
  const name = overrides.file_name ?? `${randomUUID()}.png`;
  const result = await pool.query<{ id: string }>(
    `INSERT INTO product_images (product_id, file_name, content_type, byte_size, created_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [
      productId,
      name,
      overrides.content_type ?? "image/png",
      overrides.byte_size ?? 1000,
      userId
    ]
  );
  return must(result.rows[0]).id;
}

describe("Slice 1D product_images and system_settings constraints", () => {
  let userId: string;
  beforeAll(async () => {
    userId = await insertUser();
  });
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("1D-S01 limits content type to JPEG, PNG and WebP", async () => {
    const productId = await insertProduct();
    for (const type of ["image/gif", "text/plain", "image/svg+xml"]) {
      await expect(
        insertImage(owner, productId, userId, { content_type: type })
      ).rejects.toMatchObject({ code: "23514" });
    }
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      await expect(
        insertImage(owner, productId, userId, { content_type: type })
      ).resolves.toBeTruthy();
    }
  });

  it("1D-S02 limits byte size to 1 through 5242880", async () => {
    const productId = await insertProduct();
    await expect(
      insertImage(owner, productId, userId, { byte_size: 5242881 })
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertImage(owner, productId, userId, { byte_size: 0 })
    ).rejects.toMatchObject({ code: "23514" });
    await expect(
      insertImage(owner, productId, userId, { byte_size: 5242880 })
    ).resolves.toBeTruthy();
  });

  it("1D-S03 file names are unique and only server style names are allowed", async () => {
    const productId = await insertProduct();
    const name = `${randomUUID()}.jpg`;
    await insertImage(owner, productId, userId, {
      file_name: name,
      content_type: "image/jpeg"
    });
    await expect(
      insertImage(owner, productId, userId, {
        file_name: name,
        content_type: "image/jpeg"
      })
    ).rejects.toMatchObject({ code: "23505" });
    for (const bad of [
      "../x.png",
      "my photo.png",
      `${randomUUID()}.gif`,
      "a/b.png"
    ]) {
      await expect(
        insertImage(owner, productId, userId, { file_name: bad })
      ).rejects.toMatchObject({ code: "23514" });
    }
  });

  it("1D-S04 the app role can insert and change only sort_order and is_active", async () => {
    const productId = await insertProduct();
    const imageId = await insertImage(app, productId, userId);
    await expect(
      app.query(
        `UPDATE product_images SET is_active = false, sort_order = 3 WHERE id = $1`,
        [imageId]
      )
    ).resolves.toBeTruthy();
    for (const column of [
      "file_name",
      "content_type",
      "byte_size",
      "product_id",
      "created_by"
    ]) {
      await expect(
        app.query(
          `UPDATE product_images SET ${column} = ${column} WHERE id = $1`,
          [imageId]
        )
      ).rejects.toMatchObject({ code: "42501" });
    }
    await expect(app.query(`DELETE FROM product_images`)).rejects.toMatchObject(
      {
        code: "42501"
      }
    );
    await expect(app.query(`TRUNCATE product_images`)).rejects.toMatchObject({
      code: "42501"
    });
  });

  it("1D-S05 the owner role cannot rewrite immutable image columns either", async () => {
    const productId = await insertProduct();
    const imageId = await insertImage(owner, productId, userId);
    await expect(
      owner.query(`UPDATE product_images SET byte_size = 5 WHERE id = $1`, [
        imageId
      ])
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("1D-S06 at most ten active images per product, including on reactivation", async () => {
    const productId = await insertProduct();
    const ids: string[] = [];
    for (let index = 0; index < 10; index += 1) {
      ids.push(await insertImage(app, productId, userId));
    }
    await expect(insertImage(app, productId, userId)).rejects.toMatchObject({
      code: "23514"
    });
    await app.query(
      `UPDATE product_images SET is_active = false WHERE id = $1`,
      [must(ids[0])]
    );
    const extra = await insertImage(app, productId, userId);
    expect(extra).toBeTruthy();
    await expect(
      app.query(`UPDATE product_images SET is_active = true WHERE id = $1`, [
        must(ids[0])
      ])
    ).rejects.toMatchObject({ code: "23514" });
  });

  it("1D-S07 concurrent inserts cannot exceed ten active images", async () => {
    const productId = await insertProduct();
    for (let index = 0; index < 8; index += 1) {
      await insertImage(app, productId, userId);
    }
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => insertImage(app, productId, userId))
    );
    expect(
      results.filter((result) => result.status === "fulfilled")
    ).toHaveLength(2);
    const count = await owner.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM product_images WHERE product_id = $1 AND is_active`,
      [productId]
    );
    expect(Number(count.rows[0]?.count)).toBe(10);
  });

  it("1D-S08 the read-only role cannot read images or settings", async () => {
    await expect(
      readOnly.query(`SELECT * FROM product_images`)
    ).rejects.toMatchObject({
      code: "42501"
    });
    await expect(
      readOnly.query(`SELECT * FROM system_settings`)
    ).rejects.toMatchObject({
      code: "42501"
    });
  });

  it("1D-S09 settings are seeded; the app role can change values only and cannot add or delete keys", async () => {
    const seeded = await owner.query<{ key: string; value: unknown }>(
      `SELECT key, value FROM system_settings WHERE key IN ('delivery_charge_pkr','sla_unstarted_hours')`
    );
    expect(seeded.rows).toHaveLength(2);
    await expect(
      app.query(
        `UPDATE system_settings SET value = '"0.00"'::jsonb, updated_by = $1, updated_at = now()
          WHERE key = 'delivery_charge_pkr'`,
        [userId]
      )
    ).resolves.toBeTruthy();
    await expect(
      app.query(
        `UPDATE system_settings SET key = 'other' WHERE key = 'sla_unstarted_hours'`
      )
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      app.query(
        `INSERT INTO system_settings (key, value) VALUES ('rogue', '1'::jsonb)`
      )
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      app.query(`DELETE FROM system_settings`)
    ).rejects.toMatchObject({
      code: "42501"
    });
  });

  it("1D-S10 the app role can insert products and edit only catalogue columns", async () => {
    const result = await app.query<{ id: string }>(
      `INSERT INTO products (sku, title, description, category, finish, dimensions_cm, dimensions_in, price_pkr)
       VALUES ($1, 'App product', 'x', 'Decor', 'Matte', '', '', 5) RETURNING id`,
      [`APP-${randomUUID().slice(0, 12)}`]
    );
    const id = must(result.rows[0]).id;
    await expect(
      app.query(
        `UPDATE products SET title = 'T', description = 'D', price_pkr = 6, availability = 'HIDDEN', updated_at = now() WHERE id = $1`,
        [id]
      )
    ).resolves.toBeTruthy();
    await expect(
      app.query(`UPDATE products SET sku = 'CHANGED' WHERE id = $1`, [id])
    ).rejects.toMatchObject({ code: "42501" });
    await expect(app.query(`DELETE FROM products`)).rejects.toMatchObject({
      code: "42501"
    });
  });
});
