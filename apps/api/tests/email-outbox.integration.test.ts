import { randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi
} from "vitest";
import { CustomerOrderSchema } from "@orderflow/shared";
import {
  createSessionForRole,
  createSessionForUser,
  createTestApp,
  requireDatabaseUrl,
  type TestSession
} from "./support/runtime.js";
import { MockEmailAdapter } from "../src/integrations/email/mock-email-adapter.js";

type App = Awaited<ReturnType<typeof createTestApp>>;

const owner = new Pool({
  connectionString: requireDatabaseUrl("IDENTITY_TEST_DATABASE_OWNER_URL")
});

const ADDRESS = "House 12, Street 4, Gulberg, Lahore";
const PHONE = "+923001234567";
const NAME = "Amna Khan";

function must<T>(value: T | undefined | null): T {
  if (value === undefined || value === null) {
    throw new Error("Expected a value in the test data.");
  }
  return value;
}

async function createProduct(price: string): Promise<string> {
  const sku = `E-${randomUUID().slice(0, 8)}`;
  const result = await owner.query<{ id: string }>(
    `INSERT INTO products (sku, title, description, category, finish,
       dimensions_cm, dimensions_in, price_pkr, availability)
     VALUES ($1, $2, 'Test piece', 'Wall Art', 'Matte', '30 x 30', '11.8 x 11.8', $3, 'AVAILABLE')
     RETURNING id`,
    [sku, `Test ${sku}`, price]
  );
  return must(result.rows[0]).id;
}

async function createCustomer(): Promise<TestSession & { userId: string }> {
  const { prisma } = await import("../src/db/prisma.js");
  const unique = randomUUID();
  const user = await prisma.user.create({
    data: {
      oidcSubject: `slice-1c-${unique}`,
      name: "Slice 1C customer",
      email: `slice-1c-${unique}@example.test`,
      userRoles: { create: { roleId: "customer" } }
    },
    select: { id: true }
  });
  return { userId: user.id, ...(await createSessionForUser(user.id)) };
}

function orderBody(
  productId: string,
  expectedTotal: string,
  requestId = randomUUID()
) {
  return {
    request_id: requestId,
    expected_total: expectedTotal,
    recipient_name: NAME,
    phone: PHONE,
    email: "amna.1c@example.test",
    delivery_address: ADDRESS,
    note: "Ring the bell",
    items: [{ product_id: productId, quantity: 2 }]
  };
}

function placeOrder(app: App, session: TestSession, body: object) {
  return request(app)
    .post("/api/v1/orders")
    .set("Cookie", session.cookie)
    .set("X-CSRF-Token", session.csrfToken)
    .send(body);
}

interface OutboxRow {
  id: string;
  order_id: string;
  to_address: string;
  subject: string;
  body_text: string;
  status: string;
  error_code: string | null;
}

async function outboxFor(orderNumber: string): Promise<OutboxRow[]> {
  const result = await owner.query<OutboxRow>(
    `SELECT e.id, e.order_id, e.to_address, e.subject, e.body_text, e.status, e.error_code
       FROM email_outbox e JOIN orders o ON o.id = e.order_id
      WHERE o.order_number = $1`,
    [orderNumber]
  );
  return result.rows;
}

async function tokenFor(orderNumber: string): Promise<string> {
  const result = await owner.query<{ public_token: string }>(
    `SELECT public_token FROM orders WHERE order_number = $1`,
    [orderNumber]
  );
  return must(result.rows[0]).public_token;
}

describe("Slice 1C confirmation email and status link", () => {
  let app: App;
  let productId: string;

  beforeAll(async () => {
    app = await createTestApp();
    productId = await createProduct("1500.50");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  afterAll(async () => {
    await owner.end();
  });

  it("1C-A01 stores exactly one confirmation email in the same transaction as the order", async () => {
    const customer = await createCustomer();
    const response = await placeOrder(
      app,
      customer,
      orderBody(productId, "3001.00")
    );
    expect(response.status).toBe(201);
    const order = CustomerOrderSchema.parse(response.body);
    const rows = await outboxFor(order.order_number);
    expect(rows).toHaveLength(1);
    const email = must(rows[0]);
    expect(email.status).toBe("STORED");
    expect(email.error_code).toBeNull();
    expect(email.to_address).toBe("amna.1c@example.test");
    expect(email.subject).toContain(order.order_number);
    expect(email.body_text).toContain(order.order_number);
    expect(email.body_text).toContain(NAME);
    const token = await tokenFor(order.order_number);
    expect(email.body_text).toContain(
      `/track?order=${order.order_number}&token=${token}`
    );
  });

  it("1C-A02 keeps address, phone and prices out of the email body and subject", async () => {
    const customer = await createCustomer();
    const response = await placeOrder(
      app,
      customer,
      orderBody(productId, "3001.00")
    );
    const order = CustomerOrderSchema.parse(response.body);
    const email = must((await outboxFor(order.order_number))[0]);
    const text = `${email.subject}\n${email.body_text}`;
    expect(text).not.toContain("Gulberg");
    expect(text).not.toContain("Street 4");
    expect(text).not.toContain("3001");
    expect(text).not.toContain("1500");
    expect(text).not.toContain("0300");
    expect(text).not.toContain("3001234567");
    expect(text).not.toContain("Ring the bell");
  });

  it("1C-A03 a replayed request id does not create a second email", async () => {
    const customer = await createCustomer();
    const body = orderBody(productId, "3001.00");
    const first = await placeOrder(app, customer, body);
    const second = await placeOrder(app, customer, body);
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    const order = CustomerOrderSchema.parse(first.body);
    expect(await outboxFor(order.order_number)).toHaveLength(1);
  });

  it("1C-A04 a refused order leaves no email row behind", async () => {
    const customer = await createCustomer();
    const before = await owner.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM email_outbox`
    );
    const response = await placeOrder(
      app,
      customer,
      orderBody(productId, "1.00")
    );
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("PRICE_CHANGED");
    const after = await owner.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM email_outbox`
    );
    expect(after.rows[0]?.count).toBe(before.rows[0]?.count);
  });

  it("1C-A05 a delivery failure never fails the order, marks the row FAILED and is audited without PII", async () => {
    vi.spyOn(MockEmailAdapter.prototype, "deliver").mockRejectedValueOnce(
      new Error("smtp exploded for amna.1c@example.test")
    );
    const customer = await createCustomer();
    const response = await placeOrder(
      app,
      customer,
      orderBody(productId, "3001.00")
    );
    expect(response.status).toBe(201);
    const order = CustomerOrderSchema.parse(response.body);
    const rows = await outboxFor(order.order_number);
    expect(rows).toHaveLength(1);
    expect(must(rows[0]).status).toBe("FAILED");
    expect(must(rows[0]).error_code).toBe("DELIVERY_FAILED");
    const audit = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events
        WHERE event_type = 'ORDER_CONFIRMATION_EMAIL_FAILED'
          AND details->>'order_number' = $1`,
      [order.order_number]
    );
    expect(audit.rows).toHaveLength(1);
    const details = must(audit.rows[0]).details;
    expect(Object.keys(details).sort()).toEqual([
      "error_code",
      "order_id",
      "order_number"
    ]);
    expect(JSON.stringify(details)).not.toContain("example.test");
  });

  it("1C-A06 Owner and Admin read the outbox; every other role and anonymous callers are refused", async () => {
    const customer = await createCustomer();
    const placed = await placeOrder(
      app,
      customer,
      orderBody(productId, "3001.00")
    );
    const order = CustomerOrderSchema.parse(placed.body);

    for (const role of ["owner", "admin"]) {
      const session = await createSessionForRole(role);
      const response = await request(app)
        .get("/api/v1/admin/email-outbox?page=1&page_size=50")
        .set("Cookie", session.cookie);
      expect(response.status).toBe(200);
      const items = response.body.items as Array<Record<string, unknown>>;
      expect(items.length).toBeGreaterThan(0);
      expect(response.body.total).toBeGreaterThan(0);
      const found = items.find(
        (item) => item.order_number === order.order_number
      );
      expect(found).toBeDefined();
      expect(Object.keys(must(found)).sort()).toEqual([
        "body_text",
        "created_at",
        "error_code",
        "id",
        "order_number",
        "status",
        "subject",
        "to_address"
      ]);
    }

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
      const response = await request(app)
        .get("/api/v1/admin/email-outbox")
        .set("Cookie", session.cookie);
      expect(response.status, role).toBe(403);
    }
    const anonymous = await request(app).get("/api/v1/admin/email-outbox");
    expect(anonymous.status).toBe(401);
  });

  it("1C-A07 the outbox list pages newest first and rejects bad paging", async () => {
    const session = await createSessionForRole("owner");
    const first = await request(app)
      .get("/api/v1/admin/email-outbox?page=1&page_size=1")
      .set("Cookie", session.cookie);
    expect(first.status).toBe(200);
    expect(first.body.items).toHaveLength(1);
    const all = await request(app)
      .get("/api/v1/admin/email-outbox?page=1&page_size=50")
      .set("Cookie", session.cookie);
    const stamps = (all.body.items as Array<{ created_at: string }>).map(
      (item) => Date.parse(item.created_at)
    );
    expect([...stamps].sort((a, b) => b - a)).toEqual(stamps);
    const bad = await request(app)
      .get("/api/v1/admin/email-outbox?page=0&page_size=500")
      .set("Cookie", session.cookie);
    expect(bad.status).toBe(400);
  });

  it("1C-A08 the status link returns status and timestamps only", async () => {
    const customer = await createCustomer();
    const placed = await placeOrder(
      app,
      customer,
      orderBody(productId, "3001.00")
    );
    const order = CustomerOrderSchema.parse(placed.body);
    const token = await tokenFor(order.order_number);
    const response = await request(app).get(
      `/api/v1/storefront/orders/${order.order_number}?token=${token}`
    );
    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual([
      "created_at",
      "delivered_at",
      "dispatched_at",
      "lifecycle_status",
      "order_number",
      "payment_verified_at",
      "tracking_number"
    ]);
    expect(response.body).toMatchObject({
      order_number: order.order_number,
      lifecycle_status: "PENDING_PAYMENT",
      payment_verified_at: null,
      dispatched_at: null,
      delivered_at: null,
      tracking_number: null
    });
    const text = JSON.stringify(response.body);
    expect(text).not.toContain("Gulberg");
    expect(text).not.toContain(NAME);
    expect(text).not.toContain("3001");
    expect(response.headers["referrer-policy"]).toBe("no-referrer");
    expect(response.headers["cache-control"]).toContain("no-store");
  });

  it("1C-A09 a wrong token, a missing token and an unknown number give the same 404", async () => {
    const customer = await createCustomer();
    const placed = await placeOrder(
      app,
      customer,
      orderBody(productId, "3001.00")
    );
    const order = CustomerOrderSchema.parse(placed.body);
    const wrongToken = "0".repeat(32);
    const responses = [
      await request(app).get(
        `/api/v1/storefront/orders/${order.order_number}?token=${wrongToken}`
      ),
      await request(app).get(`/api/v1/storefront/orders/${order.order_number}`),
      await request(app).get(
        `/api/v1/storefront/orders/${order.order_number}?token=not-hex`
      ),
      await request(app).get(
        `/api/v1/storefront/orders/OF-999999?token=${wrongToken}`
      )
    ];
    for (const response of responses) {
      expect(response.status).toBe(404);
      expect(response.body.error.code).toBe("NOT_FOUND");
    }
    const messages = new Set(
      responses.map((response) => response.body.error.message)
    );
    expect(messages.size).toBe(1);
  });

  it("1C-A10 the status link is rate limited per IP", async () => {
    const limited = await createTestApp();
    let lastStatus = 0;
    for (let index = 0; index < 40; index += 1) {
      const response = await request(limited).get(
        `/api/v1/storefront/orders/OF-000001?token=${"0".repeat(32)}`
      );
      lastStatus = response.status;
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
  });

  it("1C-A11 audit rejects unknown keys on the email failure event", async () => {
    const { prisma } = await import("../src/db/prisma.js");
    const { createAuditEvent } = await import("../src/modules/audit/index.js");
    await expect(
      prisma.$transaction((transaction) =>
        createAuditEvent(transaction, {
          eventType: "ORDER_CONFIRMATION_EMAIL_FAILED",
          actorType: "SYSTEM",
          details: {
            order_id: randomUUID(),
            order_number: "OF-000123",
            error_code: "DELIVERY_FAILED",
            to_address: "leak@example.test"
          },
          correlationId: "test"
        })
      )
    ).rejects.toMatchObject({ code: "VALIDATION_FAILED" });
  });
});
