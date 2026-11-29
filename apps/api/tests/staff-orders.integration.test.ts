import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, describe, expect, it, vi } from "vitest";
import {
  ManualOrderCreatedSchema,
  StaffOrderListSchema,
  StaffOrderSchema
} from "@orderflow/shared";
import {
  createSessionForRole,
  createTestApp,
  requireDatabaseUrl,
  type TestSession
} from "./support/runtime.js";

const owner = new Pool({
  connectionString: requireDatabaseUrl("IDENTITY_TEST_DATABASE_OWNER_URL")
});

type Status =
  | "PENDING_PAYMENT"
  | "PAID"
  | "PREPARING"
  | "DISPATCHED"
  | "DELIVERED"
  | "CANCELLED";

/** A short unique marker so each test finds only its own fixtures. */
const marker = () => `Q${randomUUID().slice(0, 8)}`;

async function anyUserId(): Promise<string> {
  const result = await owner.query<{ id: string }>(
    `SELECT id FROM users ORDER BY created_at LIMIT 1`
  );
  const id = result.rows[0]?.id;
  if (!id) throw new Error("no user for delivered_by");
  return id;
}

async function fixtureOrder(options: {
  status: Status;
  name: string;
  phone?: string;
  paidAt?: string;
  stepsDone?: number;
  source?: "STOREFRONT" | "MANUAL";
  address?: string;
}): Promise<{ id: string; number: string }> {
  const source = options.source ?? "MANUAL";
  let customerId: string | null = null;
  if (source === "STOREFRONT") {
    const user = await owner.query<{ id: string }>(
      `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'Fixture customer', $2) RETURNING id`,
      [`fx-${randomUUID()}`, `fx-${randomUUID()}@example.test`]
    );
    customerId = user.rows[0]?.id ?? null;
  }
  const paid =
    options.status !== "PENDING_PAYMENT" && options.status !== "CANCELLED";
  const paidAt = paid ? (options.paidAt ?? new Date().toISOString()) : null;
  const dispatchedAt =
    options.status === "DISPATCHED" || options.status === "DELIVERED"
      ? new Date().toISOString()
      : null;
  const deliveredAt =
    options.status === "DELIVERED" ? new Date().toISOString() : null;
  const inserted = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name,
       recipient_phone, recipient_email, delivery_address, lifecycle_status,
       payment_verified_at, dispatched_at, delivered_at, delivered_by,
       subtotal_pkr, delivery_charge_pkr, total_pkr, cancelled_at, cancellation_reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8::text, $9, $10, $11, $12, 500, 0, 500,
       CASE WHEN $8::text = 'CANCELLED' THEN now() - interval '5 minutes' END, CASE WHEN $8::text = 'CANCELLED' THEN 'Test fixture' END)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      source,
      customerId,
      options.name,
      options.phone ?? "+923001234567",
      source === "STOREFRONT" ? "fixture@example.test" : null,
      options.address ?? "House 9, Street 3, Gulberg, Lahore",
      options.status,
      paidAt,
      dispatchedAt,
      deliveredAt,
      deliveredAt ? await anyUserId() : null
    ]
  );
  const row = inserted.rows[0];
  if (!row) throw new Error("fixture order missing");
  for (let step = 1; step <= 5; step += 1) {
    const done = step <= (options.stepsDone ?? 0);
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at)
       VALUES ($1, $2, $3, $4)`,
      [row.id, step, done, done ? new Date().toISOString() : null]
    );
  }
  return { id: row.id, number: row.order_number };
}

async function productFixture(price: string): Promise<{ id: string }> {
  const sku = `T-${randomUUID().slice(0, 8)}`;
  const result = await owner.query<{ id: string }>(
    `INSERT INTO products (sku, title, description, category, finish,
       dimensions_cm, dimensions_in, price_pkr, availability)
     VALUES ($1, $2, 'Test piece', 'Wall Art', 'Matte', '30 x 30', '11.8 x 11.8', $3, 'AVAILABLE')
     RETURNING id`,
    [sku, `Test ${sku}`, price]
  );
  return { id: result.rows[0]?.id ?? "" };
}

async function list(
  session: TestSession,
  query: Record<string, string | number>
) {
  const app = await createTestApp();
  return request(app)
    .get("/api/v1/orders")
    .query(query)
    .set("Cookie", session.cookie);
}

afterAll(async () => {
  await owner.end();
});

describe("Slice 1E staff queue and search", () => {
  it("1E-A01 staff never receive an unpaid order, by list or by search (scenario 6)", async () => {
    const tag = marker();
    const unpaid = await fixtureOrder({
      status: "PENDING_PAYMENT",
      name: `${tag} Unpaid`
    });
    const paid = await fixtureOrder({ status: "PAID", name: `${tag} Paid` });
    const staff = await createSessionForRole("staff_full");

    const byName = await list(staff, { q: tag });
    expect(byName.status).toBe(200);
    const names = StaffOrderListSchema.parse(byName.body).items.map(
      (row) => row.order_number
    );
    expect(names).toContain(paid.number);
    expect(names).not.toContain(unpaid.number);

    const byNumber = await list(staff, { q: unpaid.number });
    expect(StaffOrderListSchema.parse(byNumber.body).total).toBe(0);

    const app = await createTestApp();
    const detail = await request(app)
      .get(`/api/v1/orders/${unpaid.id}`)
      .set("Cookie", staff.cookie);
    expect(detail.status).toBe(404);
    expect(detail.body.error.code).toBe("NOT_FOUND");
  });

  it("1E-A02 staff cannot ask for the Awaiting payment or Cancelled views", async () => {
    const staff = await createSessionForRole("staff_picker_packer");
    for (const view of ["awaiting_payment", "cancelled"]) {
      const response = await list(staff, { view });
      expect(response.status).toBe(403);
    }
  });

  it("1E-A03 Owner and Admin see unpaid and cancelled orders in their own views", async () => {
    const tag = marker();
    const unpaid = await fixtureOrder({
      status: "PENDING_PAYMENT",
      name: `${tag} Unpaid`
    });
    const cancelled = await fixtureOrder({
      status: "CANCELLED",
      name: `${tag} Cancelled`
    });
    for (const role of ["owner", "admin"]) {
      const session = await createSessionForRole(role);
      const awaiting = StaffOrderListSchema.parse(
        (await list(session, { view: "awaiting_payment", q: tag })).body
      );
      expect(awaiting.items.map((row) => row.order_number)).toEqual([
        unpaid.number
      ]);
      expect(awaiting.items[0]?.payment_status).toBe("AWAITING_PAYMENT");
      const gone = StaffOrderListSchema.parse(
        (await list(session, { view: "cancelled", q: tag })).body
      );
      expect(gone.items.map((row) => row.order_number)).toEqual([
        cancelled.number
      ]);
    }
  });

  it("1E-A04 the default view is Pending and each view holds the right lifecycle states", async () => {
    const tag = marker();
    const paid = await fixtureOrder({ status: "PAID", name: `${tag} A` });
    const preparing = await fixtureOrder({
      status: "PREPARING",
      name: `${tag} B`,
      stepsDone: 2
    });
    const dispatched = await fixtureOrder({
      status: "DISPATCHED",
      name: `${tag} C`,
      stepsDone: 5
    });
    const delivered = await fixtureOrder({
      status: "DELIVERED",
      name: `${tag} D`,
      stepsDone: 5
    });
    const staff = await createSessionForRole("staff_full");
    const numbers = async (query: Record<string, string>) =>
      StaffOrderListSchema.parse((await list(staff, { q: tag, ...query })).body)
        .items.map((row) => row.order_number)
        .sort();
    expect(await numbers({})).toEqual([paid.number, preparing.number].sort());
    expect(await numbers({ view: "pending" })).toEqual(
      [paid.number, preparing.number].sort()
    );
    expect(await numbers({ view: "dispatched" })).toEqual([dispatched.number]);
    expect(await numbers({ view: "completed" })).toEqual([delivered.number]);
  });

  it("1E-A05 each row carries the fields the queue shows", async () => {
    const tag = marker();
    const order = await fixtureOrder({
      status: "PREPARING",
      name: `${tag} Row`,
      stepsDone: 3
    });
    const staff = await createSessionForRole("staff_inspector");
    const body = StaffOrderListSchema.parse(
      (await list(staff, { q: tag })).body
    );
    const row = body.items.find((item) => item.order_number === order.number);
    expect(row).toMatchObject({
      customer_name: `${tag} Row`,
      payment_status: "VERIFIED",
      lifecycle_status: "PREPARING",
      completed_steps: 3,
      tracking_number: null,
      attention_reasons: [],
      source: "MANUAL",
      total_pkr: "500.00"
    });
    expect(row).not.toHaveProperty("delivery_address");
    expect(row).not.toHaveProperty("recipient_phone");
  });

  it("1E-A06 Pending is oldest payment first and paging reports the total (scenario 45 paging)", async () => {
    const tag = marker();
    const newer = await fixtureOrder({
      status: "PAID",
      name: `${tag} N`,
      paidAt: "2026-11-02T10:00:00Z"
    });
    const oldest = await fixtureOrder({
      status: "PAID",
      name: `${tag} O`,
      paidAt: "2026-11-01T10:00:00Z"
    });
    const middle = await fixtureOrder({
      status: "PAID",
      name: `${tag} M`,
      paidAt: "2026-11-01T18:00:00Z"
    });
    const staff = await createSessionForRole("staff_full");
    const all = StaffOrderListSchema.parse(
      (await list(staff, { q: tag })).body
    );
    expect(all.items.map((row) => row.order_number)).toEqual([
      oldest.number,
      middle.number,
      newer.number
    ]);
    expect(all.total).toBe(3);
    const second = StaffOrderListSchema.parse(
      (await list(staff, { q: tag, page: 2, page_size: 2 })).body
    );
    expect(second.items.map((row) => row.order_number)).toEqual([newer.number]);
    expect(second).toMatchObject({ page: 2, page_size: 2, total: 3 });
    expect((await list(staff, { page_size: 101 })).status).toBe(400);
    expect((await list(staff, { page: 0 })).status).toBe(400);
    expect((await list(staff, { view: "nonsense" })).status).toBe(400);
  });

  it("1E-A07 search matches order number prefixes and names, case-insensitively, never address or email", async () => {
    const tag = marker();
    const order = await fixtureOrder({
      status: "PAID",
      name: `Zainab ${tag}`,
      address: `Plot ${tag} Unique Road, Karachi`,
      source: "STOREFRONT"
    });
    const staff = await createSessionForRole("staff_full");
    const hit = async (q: string) =>
      StaffOrderListSchema.parse(
        (await list(staff, { q, page_size: 100 })).body
      ).items.map((row) => row.order_number);
    expect(await hit(order.number)).toContain(order.number);
    expect(await hit(order.number.slice(0, -1).toLowerCase())).toContain(
      order.number
    );
    expect(await hit(`zAiNaB ${tag.toLowerCase()}`)).toEqual([order.number]);
    expect(await hit(`Unique Road ${tag}`)).toEqual([]);
    expect(await hit("fixture@example.test")).toEqual([]);
    // Wildcard characters are literal text, not patterns.
    expect(await hit("%")).not.toContain(order.number);
    expect(await hit("_")).not.toContain(order.number);
  });

  it("1E-A08 phone search matches only the full normalized number (scenario 45)", async () => {
    const digits = `9230${Math.floor(10000000 + Math.random() * 89999999)}`;
    const tag = marker();
    const order = await fixtureOrder({
      status: "PAID",
      name: `${tag} Phone`,
      phone: `+${digits}`
    });
    const unpaid = await fixtureOrder({
      status: "PENDING_PAYMENT",
      name: `${tag} Hidden`,
      phone: `+${digits}`
    });
    const staff = await createSessionForRole("staff_full");
    const search = async (phone: string) =>
      StaffOrderListSchema.parse((await list(staff, { phone })).body).items.map(
        (row) => row.order_number
      );
    const found = await search(`+${digits}`);
    expect(found).toContain(order.number);
    expect(found).not.toContain(unpaid.number);
    expect(await search(digits)).toContain(order.number);
    expect(
      await search(
        `+${digits.slice(0, 2)} ${digits.slice(2, 5)}-${digits.slice(5)}`
      )
    ).toContain(order.number);
    expect(await search(digits.slice(0, -1))).toEqual([]);
    expect(await search(digits.slice(1))).toEqual([]);
    expect(await search("abc")).toEqual([]);
  });

  it("1E-A09 the typed phone number is never logged", async () => {
    const { logger } = await import("../src/observability/logger.js");
    const spies = [
      vi.spyOn(logger, "info"),
      vi.spyOn(logger, "warn"),
      vi.spyOn(logger, "error")
    ];
    const digits = "923009998877";
    const staff = await createSessionForRole("staff_full");
    const response = await list(staff, { phone: `+${digits}` });
    expect(response.status).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const logged = JSON.stringify(spies.flatMap((spy) => spy.mock.calls));
    expect(logged).not.toContain(digits);
    spies.forEach((spy) => spy.mockRestore());
  });

  it("1E-A10 phone search is limited to 30 per minute per user", async () => {
    const staff = await createSessionForRole("staff_full", 7);
    const app = await createTestApp();
    for (let attempt = 0; attempt < 30; attempt += 1) {
      const response = await request(app)
        .get("/api/v1/orders")
        .query({ phone: "+923001110000" })
        .set("Cookie", staff.cookie);
      expect(response.status).toBe(200);
    }
    const limited = await request(app)
      .get("/api/v1/orders")
      .query({ phone: "+923001110000" })
      .set("Cookie", staff.cookie);
    expect(limited.status).toBe(429);
    expect(limited.body.error.code).toBe("RATE_LIMITED");
    // Name search is not counted against the phone limiter, and other users are unaffected.
    expect((await list(staff, { q: "zzz" })).status).toBe(200);
    const other = await createSessionForRole("staff_full", 8);
    expect((await list(other, { phone: "+923001110000" })).status).toBe(200);
  });

  it("1E-A11 order detail honours the scope and shows items, steps and the address with permission", async () => {
    const tag = marker();
    const order = await fixtureOrder({
      status: "PREPARING",
      name: `${tag} Detail`,
      stepsDone: 2
    });
    // The test creates its own product so it does not depend on rows left by
    // other test files (a fresh database has no products).
    const product = await productFixture("250.00");
    await owner.query(
      `INSERT INTO order_items (order_id, product_id, product_title, product_sku, quantity, unit_price_pkr, line_total_pkr)
       SELECT $1, id, title, sku, 2, 250, 500 FROM products WHERE id = $2`,
      [order.id, product.id]
    );
    const staff = await createSessionForRole("staff_full");
    const app = await createTestApp();
    const response = await request(app)
      .get(`/api/v1/orders/${order.id}`)
      .set("Cookie", staff.cookie);
    expect(response.status).toBe(200);
    const detail = StaffOrderSchema.parse(response.body);
    expect(detail.delivery_address).toContain("Gulberg");
    expect(detail.recipient_phone).toBe("+923001234567");
    expect(detail.items).toHaveLength(1);
    expect(detail.items[0]).toMatchObject({
      quantity: 2,
      unit_price: "250.00",
      line_total: "500.00"
    });
    expect(detail.checklist.filter((step) => step.is_completed)).toHaveLength(
      2
    );
    expect(detail.order_version).toBe(1);
    expect(response.body).not.toHaveProperty("recipient_email");
    expect(response.body).not.toHaveProperty("public_token");

    const missing = await request(app)
      .get(`/api/v1/orders/${randomUUID()}`)
      .set("Cookie", staff.cookie);
    const malformed = await request(app)
      .get("/api/v1/orders/not-a-uuid")
      .set("Cookie", staff.cookie);
    expect(missing.status).toBe(404);
    expect(malformed.status).toBe(404);
    expect(malformed.body.error.code).toBe(missing.body.error.code);
  });

  it("1E-A12 customers, anonymous callers and capability-only roles cannot read the queue", async () => {
    const app = await createTestApp();
    expect((await request(app).get("/api/v1/orders")).status).toBe(401);
    for (const role of [
      "customer",
      "cap_order_intake",
      "cap_dispatch",
      "cap_report"
    ]) {
      const session = await createSessionForRole(role);
      const response = await request(app)
        .get("/api/v1/orders")
        .set("Cookie", session.cookie);
      expect(response.status).toBe(403);
      const id = randomUUID();
      const detail = await request(app)
        .get(`/api/v1/orders/${id}`)
        .set("Cookie", session.cookie);
      expect(detail.status).toBe(403);
    }
  });
});

describe("Slice 1E manual orders", () => {
  async function post(session: TestSession, body: Record<string, unknown>) {
    const app = await createTestApp();
    return request(app)
      .post("/api/v1/orders")
      .set("Cookie", session.cookie)
      .set("X-CSRF-Token", session.csrfToken)
      .send(body);
  }

  function manualBody(
    productId: string,
    total: string,
    overrides: Record<string, unknown> = {}
  ) {
    return {
      request_id: randomUUID(),
      expected_total: total,
      recipient_name: "Walk-in Customer",
      phone: "+923004445566",
      delivery_address: "Shop 4, Main Market, Lahore",
      items: [{ product_id: productId, quantity: 2 }],
      ...overrides
    };
  }

  it("1E-A13 Owner, Admin and Intake create a manual PENDING_PAYMENT order with source MANUAL (scenario 67)", async () => {
    const product = await productFixture("300.00");
    for (const role of ["owner", "admin", "cap_order_intake"]) {
      const session = await createSessionForRole(role);
      const response = await post(
        session,
        manualBody(product.id, "600.00", {
          external_reference: "WhatsApp chat 12",
          note: "Call before delivery"
        })
      );
      expect(response.status).toBe(201);
      const created = ManualOrderCreatedSchema.parse(response.body);
      expect(created).toMatchObject({
        lifecycle_status: "PENDING_PAYMENT",
        total_pkr: "600.00"
      });
      const row = await owner.query(
        `SELECT source, customer_user_id, recipient_email, external_reference,
                lifecycle_status, order_note
           FROM orders WHERE id = $1`,
        [created.id]
      );
      expect(row.rows[0]).toMatchObject({
        source: "MANUAL",
        customer_user_id: null,
        recipient_email: null,
        external_reference: "WhatsApp chat 12",
        lifecycle_status: "PENDING_PAYMENT",
        order_note: "Call before delivery"
      });
      const steps = await owner.query(
        `SELECT count(*)::int AS n FROM checklist_steps WHERE order_id = $1`,
        [created.id]
      );
      expect(steps.rows[0]?.n).toBe(5);
      const audit = await owner.query(
        `SELECT details FROM audit_events WHERE event_type = 'ORDER_CREATED' AND details->>'order_id' = $1`,
        [created.id]
      );
      expect(audit.rows[0]?.details).toMatchObject({
        source: "MANUAL",
        line_count: 1
      });
      expect(JSON.stringify(audit.rows[0]?.details)).not.toContain("Shop 4");
    }
  });

  it("1E-A14 the server prices the order and a stale total gives PRICE_CHANGED", async () => {
    const product = await productFixture("300.00");
    const session = await createSessionForRole("admin");
    const stale = await post(session, manualBody(product.id, "1.00"));
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({
      code: "PRICE_CHANGED",
      current_total: "600.00"
    });
    const tampered = await post(session, {
      ...manualBody(product.id, "600.00"),
      total_pkr: "1.00",
      items: [{ product_id: product.id, quantity: 2, unit_price: "1.00" }]
    });
    expect(tampered.status).toBe(201);
    expect(tampered.body.total_pkr).toBe("600.00");
  });

  it("1E-A15 a repeated request_id returns the same order; a different payload conflicts", async () => {
    const product = await productFixture("300.00");
    const session = await createSessionForRole("owner");
    const body = manualBody(product.id, "600.00");
    const first = await post(session, body);
    const second = await post(session, body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.id).toBe(first.body.id);
    const count = await owner.query(
      `SELECT count(*)::int AS n FROM orders WHERE id = $1`,
      [first.body.id]
    );
    expect(count.rows[0]?.n).toBe(1);
    const conflict = await post(session, {
      ...body,
      recipient_name: "Someone Else"
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("1E-A16 staff profiles and anonymous callers cannot create manual orders; CSRF is required", async () => {
    const product = await productFixture("300.00");
    const app = await createTestApp();
    const body = manualBody(product.id, "600.00");
    expect((await request(app).post("/api/v1/orders").send(body)).status).toBe(
      401
    );
    const staff = await createSessionForRole("staff_full");
    expect((await post(staff, body)).status).toBe(403);
    const admin = await createSessionForRole("admin");
    const noCsrf = await request(app)
      .post("/api/v1/orders")
      .set("Cookie", admin.cookie)
      .send(body);
    expect(noCsrf.status).toBe(403);
  });

  it("1E-A17 manual orders validate input like customer orders and refuse unavailable products", async () => {
    const product = await productFixture("300.00");
    const hidden = await productFixture("300.00");
    await owner.query(
      `UPDATE products SET availability = 'HIDDEN' WHERE id = $1`,
      [hidden.id]
    );
    const session = await createSessionForRole("admin");
    expect(
      (await post(session, manualBody(product.id, "600.00", { phone: "12ab" })))
        .status
    ).toBe(400);
    expect(
      (
        await post(
          session,
          manualBody(product.id, "600.00", { delivery_address: "x" })
        )
      ).status
    ).toBe(400);
    expect(
      (
        await post(
          session,
          manualBody(product.id, "600.00", {
            external_reference: "x".repeat(101)
          })
        )
      ).status
    ).toBe(400);
    expect(
      (
        await post(
          session,
          manualBody(product.id, "600.00", { email: "not-an-email" })
        )
      ).status
    ).toBe(400);
    const unavailable = await post(session, manualBody(hidden.id, "600.00"));
    expect(unavailable.status).toBe(422);
    expect(unavailable.body.error.code).toBe("PRODUCT_UNAVAILABLE");
  });

  it("1E-A18 an email is optional: none gives no outbox row, one gives exactly one", async () => {
    const product = await productFixture("300.00");
    const session = await createSessionForRole("admin");
    const without = await post(session, manualBody(product.id, "600.00"));
    const none = await owner.query(
      `SELECT count(*)::int AS n FROM email_outbox WHERE order_id = $1`,
      [without.body.id]
    );
    expect(none.rows[0]?.n).toBe(0);
    const withEmail = await post(
      session,
      manualBody(product.id, "600.00", { email: "walkin@example.test" })
    );
    const one = await owner.query(
      `SELECT count(*)::int AS n FROM email_outbox WHERE order_id = $1`,
      [withEmail.body.id]
    );
    expect(one.rows[0]?.n).toBe(1);
  });

  it("1E-A19 a manual order is visible to Owner/Admin as Awaiting payment and hidden from staff until paid", async () => {
    const product = await productFixture("300.00");
    const admin = await createSessionForRole("admin");
    const created = await post(
      admin,
      manualBody(product.id, "600.00", {
        recipient_name: `Visible ${marker()}`
      })
    );
    const ownerSession = await createSessionForRole("owner");
    const awaiting = StaffOrderListSchema.parse(
      (
        await list(ownerSession, {
          view: "awaiting_payment",
          q: created.body.order_number
        })
      ).body
    );
    expect(awaiting.items.map((row) => row.id)).toEqual([created.body.id]);
    const staff = await createSessionForRole("staff_full");
    const asStaff = StaffOrderListSchema.parse(
      (await list(staff, { q: created.body.order_number })).body
    );
    expect(asStaff.total).toBe(0);
  });

  it("1E-A20 the existing customer branch is unchanged", async () => {
    const app = await createTestApp();
    const customer = await createSessionForRole("customer");
    const product = await productFixture("300.00");
    const response = await request(app)
      .post("/api/v1/orders")
      .set("Cookie", customer.cookie)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        request_id: randomUUID(),
        expected_total: "300.00",
        recipient_name: "Amna",
        phone: "+923001234567",
        email: "amna@example.test",
        delivery_address: "House 12, Street 4, Lahore",
        items: [{ product_id: product.id, quantity: 1 }]
      });
    expect(response.status).toBe(201);
    expect(response.body.order_number).toMatch(/^OF-/);
    // A customer cannot use the manual-only fields to reach the staff branch.
    const row = await owner.query(
      `SELECT source, external_reference FROM orders WHERE order_number = $1`,
      [response.body.order_number]
    );
    expect(row.rows[0]).toMatchObject({
      source: "STOREFRONT",
      external_reference: null
    });
  });
});

describe("Slice 1E performance (NFR-02, scenario 67)", () => {
  it("1E-A21 queue API p95 stays under 1 second with 100 active orders", async () => {
    const tag = marker();
    for (let index = 0; index < 100; index += 1) {
      await fixtureOrder({
        status: index % 2 === 0 ? "PAID" : "PREPARING",
        name: `${tag} Load ${index}`,
        stepsDone: index % 2 === 0 ? 0 : 2
      });
    }
    const staff = await createSessionForRole("staff_full", 3);
    const app = await createTestApp();
    const timings: number[] = [];
    for (let run = 0; run < 40; run += 1) {
      const started = performance.now();
      const response = await request(app)
        .get("/api/v1/orders")
        .query({ ...(run % 2 === 0 ? { q: tag } : {}), page_size: 100 })
        .set("Cookie", staff.cookie);
      timings.push(performance.now() - started);
      expect(response.status).toBe(200);
    }
    timings.sort((a, b) => a - b);
    const p95 = timings[Math.ceil(timings.length * 0.95) - 1] ?? Infinity;
    console.log(
      `1E-A21 queue API: ${timings.length} requests, median ${timings[20]?.toFixed(0)} ms, p95 ${p95.toFixed(0)} ms, max ${timings[timings.length - 1]?.toFixed(0)} ms`
    );
    expect(p95).toBeLessThan(1000);
  });
});
