import { randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import request from "supertest";
import sharp from "sharp";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createSessionForRole,
  createSessionForUser,
  createTestApp,
  requireDatabaseUrl,
  type TestSession
} from "./support/runtime.js";

type App = Awaited<ReturnType<typeof createTestApp>>;

const owner = new Pool({
  connectionString: requireDatabaseUrl("IDENTITY_TEST_DATABASE_OWNER_URL")
});
const uploadDir = process.env.UPLOAD_DIR ?? "";
const MAX_BYTES = 5 * 1024 * 1024;

function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) {
    throw new Error("Expected a value in the test data.");
  }
  return value;
}

async function png(size = 32): Promise<Buffer> {
  return sharp({
    create: { width: size, height: size, channels: 3, background: "#b4532a" }
  })
    .png()
    .toBuffer();
}
async function jpeg(): Promise<Buffer> {
  return sharp({
    create: { width: 32, height: 32, channels: 3, background: "#0e5f78" }
  })
    .jpeg()
    .toBuffer();
}
async function webp(): Promise<Buffer> {
  return sharp({
    create: { width: 32, height: 32, channels: 3, background: "#17603a" }
  })
    .webp()
    .toBuffer();
}

function asUser(
  app: App,
  session: TestSession,
  method: "get" | "post" | "patch",
  path: string
) {
  const call = request(app)[method](path).set("Cookie", session.cookie);
  return method === "get" ? call : call.set("X-CSRF-Token", session.csrfToken);
}

async function createProduct(
  app: App,
  session: TestSession,
  overrides: Record<string, unknown> = {}
) {
  const response = await asUser(
    app,
    session,
    "post",
    "/api/v1/admin/products"
  ).send({
    title: `Catalogue ${randomUUID().slice(0, 8)}`,
    description: "A handmade test piece.",
    price_pkr: "1200.00",
    ...overrides
  });
  expect(response.status).toBe(201);
  return response.body as { id: string; sku: string; price_pkr: string };
}

async function uploadFiles(
  app: App,
  session: TestSession,
  productId: string,
  files: Array<{ buffer: Buffer; filename: string; contentType: string }>,
  fields: Record<string, string> = {}
) {
  const call = asUser(
    app,
    session,
    "post",
    `/api/v1/admin/products/${productId}/images`
  );
  for (const [key, value] of Object.entries(fields)) call.field(key, value);
  for (const file of files) {
    call.attach("images", file.buffer, {
      filename: file.filename,
      contentType: file.contentType
    });
  }
  return call;
}

async function activeImageCount(productId: string): Promise<number> {
  const result = await owner.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM product_images WHERE product_id = $1 AND is_active`,
    [productId]
  );
  return Number(result.rows[0]?.count);
}

async function setCharge(app: App, session: TestSession, value: string) {
  return asUser(app, session, "patch", "/api/v1/settings/operations").send({
    delivery_charge_pkr: value,
    reason: "Slice 1D test"
  });
}

describe("Slice 1D catalogue, photos and delivery charge", () => {
  let app: App;
  let ownerSession: TestSession;
  let adminSession: TestSession;

  beforeAll(async () => {
    app = await createTestApp();
    ownerSession = await createSessionForRole("owner");
    adminSession = await createSessionForRole("admin");
  });
  afterAll(async () => {
    await owner.query(
      `UPDATE system_settings SET value = '"0.00"'::jsonb WHERE key = 'delivery_charge_pkr'`
    );
    await owner.end();
  });

  it("1D-A01 Owner and Admin create and edit products; the SKU is server generated", async () => {
    for (const session of [ownerSession, adminSession]) {
      const created = await createProduct(app, session);
      expect(created.sku).toMatch(/^[A-Z0-9-]{6,50}$/);
      const edited = await asUser(
        app,
        session,
        "patch",
        `/api/v1/admin/products/${created.id}`
      ).send({
        title: "Edited title",
        description: "Edited text.",
        price_pkr: "1999.50",
        availability: "OUT_OF_STOCK"
      });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({
        title: "Edited title",
        price_pkr: "1999.50",
        availability: "OUT_OF_STOCK",
        sku: created.sku
      });
    }
    const list = await asUser(
      app,
      ownerSession,
      "get",
      "/api/v1/admin/products"
    );
    expect(list.status).toBe(200);
    expect(list.body.items.length).toBeGreaterThan(1);
  });

  it("1D-A02 validates product input and ignores client-supplied identity fields", async () => {
    const base = { title: "Bad", description: "Text", price_pkr: "10.00" };
    for (const bad of [
      { ...base, price_pkr: "-1.00" },
      { ...base, price_pkr: "12.345" },
      { ...base, price_pkr: "abc" },
      { ...base, title: "" },
      { ...base, availability: "SOLD" }
    ]) {
      const response = await asUser(
        app,
        ownerSession,
        "post",
        "/api/v1/admin/products"
      ).send(bad);
      expect(response.status).toBe(400);
    }
    const created = await createProduct(app, ownerSession, {
      sku: "HIJACK-SKU",
      id: randomUUID()
    });
    expect(created.sku).not.toBe("HIJACK-SKU");
    const empty = await asUser(
      app,
      ownerSession,
      "patch",
      `/api/v1/admin/products/${created.id}`
    ).send({});
    expect(empty.status).toBe(400);
    const missing = await asUser(
      app,
      ownerSession,
      "patch",
      `/api/v1/admin/products/${randomUUID()}`
    ).send({ title: "Nope" });
    expect(missing.status).toBe(404);
  });

  it("1D-A03 every other role is refused; anonymous is 401; writes need CSRF", async () => {
    for (const role of [
      "customer",
      "staff_picker_packer",
      "staff_inspector",
      "staff_full",
      "cap_dispatch",
      "cap_delivery",
      "cap_report",
      "cap_order_intake"
    ]) {
      const session = await createSessionForRole(role);
      const calls = [
        asUser(app, session, "get", "/api/v1/admin/products"),
        asUser(app, session, "post", "/api/v1/admin/products").send({
          title: "x",
          description: "y",
          price_pkr: "1.00"
        }),
        asUser(app, session, "get", "/api/v1/settings"),
        asUser(app, session, "patch", "/api/v1/settings/operations").send({
          delivery_charge_pkr: "1.00",
          reason: "nope"
        })
      ];
      for (const call of calls) expect((await call).status, role).toBe(403);
    }
    expect((await request(app).get("/api/v1/admin/products")).status).toBe(401);
    expect((await request(app).get("/api/v1/settings")).status).toBe(401);
    const noCsrf = await request(app)
      .post("/api/v1/admin/products")
      .set("Cookie", ownerSession.cookie)
      .send({ title: "x", description: "y", price_pkr: "1.00" });
    expect(noCsrf.status).toBe(403);
  });

  it("1D-A04 a price edit never changes an existing order, and hidden products are not listed", async () => {
    const product = await createProduct(app, ownerSession, {
      price_pkr: "500.00"
    });
    const customerRow = await owner.query<{ id: string }>(
      `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'Cat customer', $2) RETURNING id`,
      [`cat-${randomUUID()}`, `cat-${randomUUID()}@example.test`]
    );
    const customerId = must(customerRow.rows[0]).id;
    await owner.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'customer')`,
      [customerId]
    );
    const customer = await createSessionForUser(customerId);
    const placed = await request(app)
      .post("/api/v1/orders")
      .set("Cookie", customer.cookie)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        request_id: randomUUID(),
        expected_total: "1000.00",
        recipient_name: "Amna Khan",
        phone: "+923001234567",
        email: "amna.1d@example.test",
        delivery_address: "House 12, Street 4, Gulberg, Lahore",
        items: [{ product_id: product.id, quantity: 2 }]
      });
    expect(placed.status).toBe(201);
    await asUser(
      app,
      ownerSession,
      "patch",
      `/api/v1/admin/products/${product.id}`
    ).send({
      price_pkr: "900.00",
      availability: "HIDDEN"
    });
    const order = await request(app)
      .get(`/api/v1/my/orders/${placed.body.order_number}`)
      .set("Cookie", customer.cookie);
    expect(order.body.total_pkr).toBe("1000.00");
    const listing = await request(app).get("/api/v1/storefront/products");
    expect(
      (listing.body.items as Array<{ id: string }>).some(
        (item) => item.id === product.id
      )
    ).toBe(false);
  });

  it("1D-A05 accepts JPEG, PNG and WebP, names files by UUID and ignores the uploaded name", async () => {
    const product = await createProduct(app, ownerSession);
    const response = await uploadFiles(app, ownerSession, product.id, [
      {
        buffer: await jpeg(),
        filename: "../../etc/passwd.jpg",
        contentType: "image/jpeg"
      },
      {
        buffer: await png(),
        filename: "my photo.png",
        contentType: "image/png"
      },
      { buffer: await webp(), filename: "x.webp", contentType: "image/webp" }
    ]);
    expect(response.status).toBe(201);
    const images = response.body.items as Array<{
      id: string;
      path: string;
      content_type: string;
      byte_size: number;
      is_active: boolean;
    }>;
    expect(images).toHaveLength(3);
    expect(images.map((image) => image.content_type).sort()).toEqual([
      "image/jpeg",
      "image/png",
      "image/webp"
    ]);
    for (const image of images) {
      expect(image.path).toMatch(
        /^\/uploads\/products\/[0-9a-f-]{36}\.(jpg|png|webp)$/
      );
      expect(image.path).not.toContain("passwd");
      expect(image.byte_size).toBeLessThanOrEqual(MAX_BYTES);
      expect(
        existsSync(
          join(uploadDir, "products", image.path.split("/").pop() ?? "")
        )
      ).toBe(true);
    }
    const audit = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events WHERE event_type = 'PRODUCT_IMAGE_ADDED'
        AND details->>'product_id' = $1`,
      [product.id]
    );
    expect(audit.rows).toHaveLength(3);
    for (const row of audit.rows) {
      expect(Object.keys(row.details).sort()).toEqual([
        "byte_size",
        "image_id",
        "product_id"
      ]);
    }
  });

  it("1D-A06 accepts exactly 5 MB and refuses one byte more with IMAGE_TOO_LARGE", async () => {
    const product = await createProduct(app, ownerSession);
    const base = await png();
    const atLimit = Buffer.concat([
      base,
      Buffer.alloc(MAX_BYTES - base.length)
    ]);
    const over = Buffer.concat([
      base,
      Buffer.alloc(MAX_BYTES + 1 - base.length)
    ]);
    expect(atLimit.length).toBe(MAX_BYTES);
    const accepted = await uploadFiles(app, ownerSession, product.id, [
      { buffer: atLimit, filename: "a.png", contentType: "image/png" }
    ]);
    expect(accepted.status).toBe(201);
    const refused = await uploadFiles(app, ownerSession, product.id, [
      { buffer: over, filename: "b.png", contentType: "image/png" }
    ]);
    expect(refused.status).toBe(413);
    expect(refused.body.error.code).toBe("IMAGE_TOO_LARGE");
    expect(await activeImageCount(product.id)).toBe(1);
  });

  it("1D-A07 refuses wrong content even with an image name or type", async () => {
    const product = await createProduct(app, ownerSession);
    const gif = Buffer.from(
      "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      "base64"
    );
    for (const file of [
      {
        buffer: Buffer.from("just some text"),
        filename: "a.jpg",
        contentType: "image/jpeg"
      },
      { buffer: gif, filename: "a.png", contentType: "image/png" },
      {
        buffer: Buffer.from("%PDF-1.4 fake"),
        filename: "a.webp",
        contentType: "image/webp"
      },
      {
        buffer: Buffer.concat([
          Buffer.from([0xff, 0xd8, 0xff]),
          Buffer.from("not a jpeg")
        ]),
        filename: "a.jpg",
        contentType: "image/jpeg"
      }
    ]) {
      const response = await uploadFiles(app, ownerSession, product.id, [file]);
      expect(response.status).toBe(415);
      expect(response.body.error.code).toBe("UNSUPPORTED_IMAGE_TYPE");
    }
    expect(await activeImageCount(product.id)).toBe(0);
  });

  it("1D-A08 refuses a sixth file, extra form fields and a missing file; nothing is stored", async () => {
    const product = await createProduct(app, ownerSession);
    const image = await png();
    const six = Array.from({ length: 6 }, (_, index) => ({
      buffer: image,
      filename: `${index}.png`,
      contentType: "image/png"
    }));
    const tooMany = await uploadFiles(app, ownerSession, product.id, six);
    expect(tooMany.status).toBe(400);
    expect(tooMany.body.error.code).toBe("TOO_MANY_FILES");
    const withField = await uploadFiles(
      app,
      ownerSession,
      product.id,
      six.slice(0, 1),
      {
        note: "sneaky"
      }
    );
    expect(withField.status).toBe(400);
    const none = await uploadFiles(app, ownerSession, product.id, []);
    expect(none.status).toBe(400);
    expect(await activeImageCount(product.id)).toBe(0);
  });

  it("1D-A09 allows ten active photos, refuses the eleventh, and a deactivated photo frees a slot", async () => {
    const product = await createProduct(app, ownerSession);
    const image = await png();
    const five = Array.from({ length: 5 }, (_, index) => ({
      buffer: image,
      filename: `${index}.png`,
      contentType: "image/png"
    }));
    const first = await uploadFiles(app, ownerSession, product.id, five);
    const second = await uploadFiles(app, ownerSession, product.id, five);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const refused = await uploadFiles(
      app,
      ownerSession,
      product.id,
      five.slice(0, 1)
    );
    expect(refused.status).toBe(422);
    expect(refused.body.error.code).toBe("IMAGE_LIMIT_REACHED");
    const target = must(first.body.items[0] as { id: string });
    const deactivated = await asUser(
      app,
      ownerSession,
      "patch",
      `/api/v1/admin/products/${product.id}/images/${target.id}`
    ).send({ is_active: false });
    expect(deactivated.status).toBe(200);
    expect(deactivated.body.is_active).toBe(false);
    const again = await uploadFiles(
      app,
      ownerSession,
      product.id,
      five.slice(0, 1)
    );
    expect(again.status).toBe(201);
    const reactivate = await asUser(
      app,
      ownerSession,
      "patch",
      `/api/v1/admin/products/${product.id}/images/${target.id}`
    ).send({ is_active: true });
    expect(reactivate.status).toBe(422);
    expect(reactivate.body.error.code).toBe("IMAGE_LIMIT_REACHED");
    // Files and rows are never deleted.
    const rows = await owner.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM product_images WHERE product_id = $1`,
      [product.id]
    );
    expect(Number(rows.rows[0]?.count)).toBe(11);
  });

  it("1D-A10 re-encoding strips embedded metadata such as location data", async () => {
    const product = await createProduct(app, ownerSession);
    const withExif = await sharp({
      create: { width: 32, height: 32, channels: 3, background: "#123456" }
    })
      .jpeg()
      .withExif({ IFD0: { Copyright: "SECRET-LOCATION-OWNER" } })
      .toBuffer();
    expect(withExif.includes(Buffer.from("SECRET-LOCATION-OWNER"))).toBe(true);
    const response = await uploadFiles(app, ownerSession, product.id, [
      { buffer: withExif, filename: "phone.jpg", contentType: "image/jpeg" }
    ]);
    expect(response.status).toBe(201);
    const stored = await readFile(
      join(uploadDir, "products", response.body.items[0].path.split("/").pop())
    );
    expect(stored.includes(Buffer.from("SECRET-LOCATION-OWNER"))).toBe(false);
    expect((await sharp(stored).metadata()).exif).toBeUndefined();
  });

  it("1D-A11 a database failure removes the file just written", async () => {
    const product = await createProduct(app, ownerSession);
    const before = existsSync(join(uploadDir, "products"))
      ? await readdir(join(uploadDir, "products"))
      : [];
    await owner.query(`
      CREATE OR REPLACE FUNCTION test_fail_image_insert() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'injected failure' USING ERRCODE = '23514'; END; $$`);
    await owner.query(
      `CREATE TRIGGER test_fail_image_insert BEFORE INSERT ON product_images
       FOR EACH ROW WHEN (NEW.product_id = '${product.id}') EXECUTE FUNCTION test_fail_image_insert()`
    );
    try {
      const response = await uploadFiles(app, ownerSession, product.id, [
        { buffer: await png(), filename: "a.png", contentType: "image/png" }
      ]);
      expect(response.status).toBeGreaterThanOrEqual(400);
    } finally {
      await owner.query(
        `DROP TRIGGER test_fail_image_insert ON product_images`
      );
      await owner.query(`DROP FUNCTION test_fail_image_insert()`);
    }
    const after = await readdir(join(uploadDir, "products"));
    expect(after.sort()).toEqual(before.sort());
    expect(await activeImageCount(product.id)).toBe(0);
  });

  it("1D-A12 serves photos read only with nosniff, and nothing else", async () => {
    const product = await createProduct(app, ownerSession);
    const uploaded = await uploadFiles(app, ownerSession, product.id, [
      { buffer: await png(), filename: "a.png", contentType: "image/png" }
    ]);
    const path = uploaded.body.items[0].path as string;
    const served = await request(app).get(path);
    expect(served.status).toBe(200);
    expect(served.headers["content-type"]).toContain("image/png");
    expect(served.headers["x-content-type-options"]).toBe("nosniff");
    expect(served.headers["cross-origin-resource-policy"]).toBe("cross-origin");
    expect((await request(app).get("/uploads/products/")).status).toBe(404);
    expect(
      (await request(app).get("/uploads/products/missing.png")).status
    ).toBe(404);
    expect(
      (await request(app).get("/uploads/products/..%2f..%2fpackage.json"))
        .status
    ).toBe(404);
    expect((await request(app).post(path)).status).toBe(404);
  });

  it("1D-A13 the storefront lists active photos in order and the delivery charge", async () => {
    const product = await createProduct(app, ownerSession);
    const uploaded = await uploadFiles(app, ownerSession, product.id, [
      { buffer: await png(), filename: "a.png", contentType: "image/png" },
      { buffer: await jpeg(), filename: "b.jpg", contentType: "image/jpeg" }
    ]);
    const [first, second] = uploaded.body.items as Array<{
      id: string;
      path: string;
    }>;
    await asUser(
      app,
      ownerSession,
      "patch",
      `/api/v1/admin/products/${product.id}/images/${must(first).id}`
    ).send({ sort_order: 5 });
    await asUser(
      app,
      ownerSession,
      "patch",
      `/api/v1/admin/products/${product.id}/images/${must(second).id}`
    ).send({ is_active: false });
    const listing = await request(app).get("/api/v1/storefront/products");
    expect(listing.body.delivery_charge_pkr).toMatch(/^[0-9]+\.[0-9]{2}$/);
    const item = (
      listing.body.items as Array<{
        id: string;
        images: Array<{ path: string }>;
      }>
    ).find((entry) => entry.id === product.id);
    expect(item?.images.map((image) => image.path)).toEqual([must(first).path]);
  });

  it("1D-A14 an image id from another product is a 404", async () => {
    const one = await createProduct(app, ownerSession);
    const two = await createProduct(app, ownerSession);
    const uploaded = await uploadFiles(app, ownerSession, one.id, [
      { buffer: await png(), filename: "a.png", contentType: "image/png" }
    ]);
    const response = await asUser(
      app,
      ownerSession,
      "patch",
      `/api/v1/admin/products/${two.id}/images/${uploaded.body.items[0].id}`
    ).send({ is_active: false });
    expect(response.status).toBe(404);
  });

  it("1D-A15 JSON routes still reject bodies over 100 KB while the image route allows 5 MB", async () => {
    const huge = "x".repeat(150 * 1024);
    const response = await asUser(
      app,
      ownerSession,
      "post",
      "/api/v1/admin/products"
    ).send({
      title: "Big",
      description: huge,
      price_pkr: "1.00"
    });
    expect(response.status).toBe(413);
    expect(response.body.error.code).toBe("PAYLOAD_TOO_LARGE");
  });

  it("1D-A16 settings: Owner and Admin read and change the delivery charge with a reason, audited", async () => {
    const read = await asUser(app, adminSession, "get", "/api/v1/settings");
    expect(read.status).toBe(200);
    expect(read.body).toMatchObject({
      delivery_charge_pkr: expect.stringMatching(/^[0-9]+\.[0-9]{2}$/),
      sla_unstarted_hours: expect.any(Number)
    });
    const changed = await setCharge(app, adminSession, "150.00");
    expect(changed.status).toBe(200);
    expect(changed.body.delivery_charge_pkr).toBe("150.00");
    const audit = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events WHERE event_type = 'SETTING_CHANGED'
        AND details->>'key' = 'delivery_charge_pkr' ORDER BY created_at DESC LIMIT 1`
    );
    expect(must(audit.rows[0]).details).toMatchObject({
      key: "delivery_charge_pkr",
      new_value: "150.00",
      reason: "Slice 1D test"
    });
    await setCharge(app, ownerSession, "0.00");
  });

  it("1D-A17 settings reject a missing reason and invalid values", async () => {
    for (const body of [
      { delivery_charge_pkr: "10.00" },
      { delivery_charge_pkr: "10.00", reason: "" },
      { delivery_charge_pkr: "-1.00", reason: "bad" },
      { delivery_charge_pkr: "1.234", reason: "bad" },
      { sla_unstarted_hours: 0, reason: "bad" },
      { sla_unstarted_hours: 100000, reason: "bad" },
      { reason: "nothing to change" },
      // Slice 4A made address_change_window_hours a real setting; this key is not one.
      { refund_window_days: 4, reason: "not a setting yet" }
    ]) {
      const response = await asUser(
        app,
        ownerSession,
        "patch",
        "/api/v1/settings/operations"
      ).send(body);
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
  });

  it("1D-A18 a changed delivery charge shows in the next order total and old totals give PRICE_CHANGED", async () => {
    const product = await createProduct(app, ownerSession, {
      price_pkr: "100.00"
    });
    const customerRow = await owner.query<{ id: string }>(
      `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'Charge customer', $2) RETURNING id`,
      [`chg-${randomUUID()}`, `chg-${randomUUID()}@example.test`]
    );
    const customerId = must(customerRow.rows[0]).id;
    await owner.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'customer')`,
      [customerId]
    );
    const customer = await createSessionForUser(customerId);
    await setCharge(app, ownerSession, "250.00");
    const order = (expected: string) =>
      request(app)
        .post("/api/v1/orders")
        .set("Cookie", customer.cookie)
        .set("X-CSRF-Token", customer.csrfToken)
        .send({
          request_id: randomUUID(),
          expected_total: expected,
          recipient_name: "Amna Khan",
          phone: "+923001234567",
          email: "amna.chg@example.test",
          delivery_address: "House 12, Street 4, Gulberg, Lahore",
          items: [{ product_id: product.id, quantity: 1 }]
        });
    const stale = await order("100.00");
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({
      code: "PRICE_CHANGED",
      current_total: "350.00"
    });
    const ok = await order("350.00");
    expect(ok.status).toBe(201);
    expect(ok.body).toMatchObject({
      subtotal_pkr: "100.00",
      delivery_charge_pkr: "250.00",
      total_pkr: "350.00"
    });
    await setCharge(app, ownerSession, "0.00");
  });
});
