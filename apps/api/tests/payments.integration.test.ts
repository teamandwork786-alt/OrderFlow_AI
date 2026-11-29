import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import {
  ConfirmPaymentBodySchema,
  CustomerOrderSchema,
  StaffOrderListSchema,
  StaffOrderSchema
} from "@orderflow/shared";
import {
  createSessionForRole,
  createSessionForUser,
  createTestApp,
  requireDatabaseUrl,
  type TestSession
} from "./support/runtime.js";

const owner = new Pool({
  connectionString: requireDatabaseUrl("IDENTITY_TEST_DATABASE_OWNER_URL")
});
const secret = process.env.PAYMENT_WEBHOOK_SECRET ?? "";

async function signature(raw: string, key = secret): Promise<string> {
  const { signPayload } = await import("../src/integrations/payment/index.js");
  return signPayload(raw, key);
}

type Status = "PENDING_PAYMENT" | "PAID" | "CANCELLED";

async function fixtureOrder(
  status: Status = "PENDING_PAYMENT",
  total = "600.00",
  customerId: string | null = null
): Promise<{ id: string; number: string }> {
  const paid = status === "PAID";
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name,
       recipient_phone, recipient_email, delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr, cancelled_at, cancellation_reason)
     VALUES ($1, $2, $3, $4, '+923001234567', $8, 'House 1, Street 2, Lahore',
       $5::text, $6, $7, 0, $7,
       CASE WHEN $5::text = 'CANCELLED' THEN now() - interval '5 minutes' END, CASE WHEN $5::text = 'CANCELLED' THEN 'Test fixture' END)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      customerId ? "STOREFRONT" : "MANUAL",
      customerId,
      `PAY ${randomUUID().slice(0, 6)}`,
      status,
      paid ? new Date().toISOString() : null,
      total,
      customerId ? "fixture@example.test" : null
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("fixture order missing");
  for (let step = 1; step <= 5; step += 1) {
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number) VALUES ($1, $2)`,
      [row.id, step]
    );
  }
  return { id: row.id, number: row.order_number };
}

interface EventBody {
  event_id: string;
  order_number: string;
  amount: string;
  currency: string;
}

function eventFor(
  orderNumber: string,
  overrides: Partial<EventBody> = {}
): EventBody {
  return {
    event_id: `evt_${randomUUID()}`,
    order_number: orderNumber,
    amount: "600.00",
    currency: "PKR",
    ...overrides
  };
}

async function sendWebhook(
  body: EventBody | string,
  options: {
    sig?: string | null;
    app?: Awaited<ReturnType<typeof createTestApp>>;
  } = {}
) {
  const raw = typeof body === "string" ? body : JSON.stringify(body);
  const app = options.app ?? (await createTestApp());
  const call = request(app)
    .post("/api/v1/webhooks/payments")
    .set("Content-Type", "application/json");
  if (options.sig !== null) {
    call.set("X-Signature", options.sig ?? (await signature(raw)));
  }
  return call.send(raw);
}

async function orderRow(id: string) {
  const result = await owner.query<{
    lifecycle_status: string;
    order_version: number;
    payment_verified_at: Date | null;
    payment_method: string | null;
    payment_reference: string | null;
  }>(
    `SELECT lifecycle_status, order_version, payment_verified_at, payment_method,
            payment_reference FROM orders WHERE id = $1`,
    [id]
  );
  const row = result.rows[0];
  if (!row) throw new Error("order missing");
  return row;
}

async function eventsFor(orderId: string) {
  const result = await owner.query<{
    status: string;
    reason: string | null;
    provider_event_id: string;
    id: string;
    reviewed_at: Date | null;
  }>(
    `SELECT id, status, reason, provider_event_id, reviewed_at
       FROM payment_events WHERE order_id = $1 ORDER BY received_at`,
    [orderId]
  );
  return result.rows;
}

async function auditCount(eventType: string, orderId: string): Promise<number> {
  const result = await owner.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM audit_events
      WHERE event_type = $1 AND details->>'order_id' = $2`,
    [eventType, orderId]
  );
  return Number(result.rows[0]?.count);
}

async function staffDetail(session: TestSession, id: string) {
  const app = await createTestApp();
  return request(app).get(`/api/v1/orders/${id}`).set("Cookie", session.cookie);
}

function confirmBody(version: number, overrides: Record<string, unknown> = {}) {
  return {
    request_id: randomUUID(),
    expected_version: version,
    payment_method: "BANK_TRANSFER",
    payment_reference: `TXN-${randomUUID().slice(0, 8)}`,
    ...overrides
  };
}

async function confirm(session: TestSession | null, id: string, body: unknown) {
  const app = await createTestApp();
  const call = request(app).post(`/api/v1/orders/${id}/confirm-payment`);
  if (session) {
    call.set("Cookie", session.cookie).set("X-CSRF-Token", session.csrfToken);
  }
  return call.send(body as object);
}

afterAll(async () => {
  await owner.end();
});

describe("Slice 1F signed webhook", () => {
  it("1F-A01 a valid signed event for the exact total marks the order paid once (scenario 3)", async () => {
    const order = await fixtureOrder();
    const event = eventFor(order.number);
    const response = await sendWebhook(event);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "APPLIED" });
    const row = await orderRow(order.id);
    expect(row.lifecycle_status).toBe("PAID");
    expect(row.order_version).toBe(2);
    expect(row.payment_verified_at).not.toBeNull();
    expect(row.payment_method).toBeNull();
    expect(await eventsFor(order.id)).toMatchObject([{ status: "APPLIED" }]);
    expect(await auditCount("PAYMENT_VERIFIED", order.id)).toBe(1);
  });

  it("1F-A02 a wrong, missing or malformed signature changes and stores nothing (scenario 4)", async () => {
    const order = await fixtureOrder();
    const event = eventFor(order.number);
    const raw = JSON.stringify(event);
    for (const sig of [
      await signature(raw, "x".repeat(40)),
      "sha256=deadbeef",
      "not-a-signature",
      null
    ]) {
      const response = await sendWebhook(raw, { sig });
      expect(response.status).toBe(401);
    }
    expect((await orderRow(order.id)).lifecycle_status).toBe("PENDING_PAYMENT");
    expect(await eventsFor(order.id)).toHaveLength(0);
    const stored = await owner.query(
      `SELECT 1 FROM payment_events WHERE provider_event_id = $1`,
      [event.event_id]
    );
    expect(stored.rowCount).toBe(0);
  });

  it("1F-A03 a body changed after signing is refused", async () => {
    const order = await fixtureOrder();
    const original = eventFor(order.number, { amount: "1.00" });
    const sig = await signature(JSON.stringify(original));
    const tampered = JSON.stringify({ ...original, amount: "600.00" });
    const response = await sendWebhook(tampered, { sig });
    expect(response.status).toBe(401);
    expect((await orderRow(order.id)).lifecycle_status).toBe("PENDING_PAYMENT");
  });

  it("1F-A04 a wrong amount or currency is recorded as rejected and pays nothing (scenario 5)", async () => {
    const order = await fixtureOrder();
    const wrongAmount = await sendWebhook(
      eventFor(order.number, { amount: "599.99" })
    );
    expect(wrongAmount.status).toBe(200);
    expect(wrongAmount.body).toMatchObject({
      status: "REJECTED",
      reason: "AMOUNT_MISMATCH"
    });
    const wrongCurrency = await sendWebhook(
      eventFor(order.number, { currency: "USD" })
    );
    expect(wrongCurrency.body).toMatchObject({
      status: "REJECTED",
      reason: "CURRENCY_MISMATCH"
    });
    const row = await orderRow(order.id);
    expect(row.lifecycle_status).toBe("PENDING_PAYMENT");
    expect(row.order_version).toBe(1);
    expect((await eventsFor(order.id)).map((event) => event.reason)).toEqual([
      "AMOUNT_MISMATCH",
      "CURRENCY_MISMATCH"
    ]);
    expect(await auditCount("PAYMENT_REJECTED", order.id)).toBe(2);
  });

  it("1F-A05 the same event id applies once and replays its stored result (scenario 5)", async () => {
    const order = await fixtureOrder();
    const event = eventFor(order.number);
    const first = await sendWebhook(event);
    const second = await sendWebhook(event);
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await eventsFor(order.id)).toHaveLength(1);
    expect((await orderRow(order.id)).order_version).toBe(2);
    expect(await auditCount("PAYMENT_VERIFIED", order.id)).toBe(1);

    const rejected = eventFor(order.number, { amount: "1.00" });
    // The order is paid now, so this one is not payable; a replay still matches.
    const firstRejected = await sendWebhook(rejected);
    const replayed = await sendWebhook(rejected);
    expect(replayed.body).toEqual(firstRejected.body);
    expect(await eventsFor(order.id)).toHaveLength(2);
  });

  it("1F-A06 two simultaneous deliveries of one event apply it once", async () => {
    const order = await fixtureOrder();
    const event = eventFor(order.number);
    const [left, right] = await Promise.all([
      sendWebhook(event),
      sendWebhook(event)
    ]);
    expect([left.status, right.status]).toEqual([200, 200]);
    expect(left.body).toEqual(right.body);
    expect(await eventsFor(order.id)).toHaveLength(1);
    expect((await orderRow(order.id)).order_version).toBe(2);
  });

  it("1F-A07 an unknown order number is recorded without an order link", async () => {
    const event = eventFor("OF-999999");
    const response = await sendWebhook(event);
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "REJECTED",
      reason: "UNKNOWN_ORDER"
    });
    const stored = await owner.query<{ order_id: string | null }>(
      `SELECT order_id FROM payment_events WHERE provider_event_id = $1`,
      [event.event_id]
    );
    expect(stored.rows[0]?.order_id).toBeNull();
  });

  it("1F-A08 a correctly signed but malformed payload is refused with 400 and stored nowhere", async () => {
    const order = await fixtureOrder();
    for (const bad of [
      "not json",
      JSON.stringify({ order_number: order.number }),
      JSON.stringify({ ...eventFor(order.number), amount: "-5" }),
      JSON.stringify({ ...eventFor(order.number), extra: true })
    ]) {
      const response = await sendWebhook(bad);
      expect(response.status).toBe(400);
    }
    expect(await eventsFor(order.id)).toHaveLength(0);
  });

  it("1F-A09 repeated bad signatures from one address are throttled", async () => {
    const { createApp } = await import("../src/app.js");
    const app = createApp();
    const raw = JSON.stringify(eventFor("OF-000001"));
    let last = 0;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      last = (await sendWebhook(raw, { sig: "sha256=bad", app })).status;
    }
    expect(last).toBe(429);
  });
});

describe("Slice 1F payment issues (scenario 54)", () => {
  it("1F-A10 an event for a paid or cancelled order is a payment issue until reviewed, and review is audited", async () => {
    const paid = await fixtureOrder("PAID");
    const cancelled = await fixtureOrder("CANCELLED");
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    const staff = await createSessionForRole("staff_full");

    for (const order of [paid, cancelled]) {
      const response = await sendWebhook(eventFor(order.number));
      expect(response.body).toMatchObject({
        status: "REJECTED",
        reason: "ORDER_NOT_PAYABLE"
      });
      expect((await orderRow(order.id)).lifecycle_status).not.toBe(
        "PENDING_PAYMENT"
      );
    }

    const before = StaffOrderSchema.parse(
      (await staffDetail(ownerSession, paid.id)).body
    );
    expect(before.payment_status).toBe("PAYMENT_ISSUE");
    expect(before.payment_events).toHaveLength(1);
    expect(before.payment_events[0]).toMatchObject({
      status: "REJECTED",
      reason: "ORDER_NOT_PAYABLE",
      reviewed_at: null
    });

    // Staff profiles never see the issue or the events.
    const staffView = StaffOrderSchema.parse(
      (await staffDetail(staff, paid.id)).body
    );
    expect(staffView.payment_status).toBe("VERIFIED");
    expect(staffView.payment_events).toEqual([]);
    expect(staffView.payment_reference).toBeNull();

    const app = await createTestApp();
    const eventId = before.payment_events[0]?.id ?? "";
    const denied = await request(app)
      .post(`/api/v1/admin/payment-events/${eventId}/review`)
      .set("Cookie", staff.cookie)
      .set("X-CSRF-Token", staff.csrfToken)
      .send({});
    expect(denied.status).toBe(403);
    const noCsrf = await request(app)
      .post(`/api/v1/admin/payment-events/${eventId}/review`)
      .set("Cookie", adminSession.cookie)
      .send({});
    expect(noCsrf.status).toBe(403);

    const reviewed = await request(app)
      .post(`/api/v1/admin/payment-events/${eventId}/review`)
      .set("Cookie", adminSession.cookie)
      .set("X-CSRF-Token", adminSession.csrfToken)
      .send({});
    expect(reviewed.status).toBe(200);
    const after = StaffOrderSchema.parse(
      (await staffDetail(ownerSession, paid.id)).body
    );
    expect(after.payment_status).toBe("VERIFIED");
    expect(after.payment_events[0]?.reviewed_at).not.toBeNull();
    const audit = await owner.query<{ details: Record<string, string> }>(
      `SELECT details FROM audit_events
        WHERE event_type = 'PAYMENT_EVENT_REVIEWED' AND details->>'order_id' = $1`,
      [paid.id]
    );
    expect(audit.rowCount).toBe(1);
    expect(JSON.stringify(audit.rows[0]?.details)).not.toMatch(
      /@|phone|address/i
    );

    const again = await request(app)
      .post(`/api/v1/admin/payment-events/${eventId}/review`)
      .set("Cookie", ownerSession.cookie)
      .set("X-CSRF-Token", ownerSession.csrfToken)
      .send({});
    expect(again.status).toBe(409);
    const unknown = await request(app)
      .post(`/api/v1/admin/payment-events/${randomUUID()}/review`)
      .set("Cookie", ownerSession.cookie)
      .set("X-CSRF-Token", ownerSession.csrfToken)
      .send({});
    expect(unknown.status).toBe(404);
  });

  it("1F-A11 a rejected event on an unpaid order marks it PAYMENT_ISSUE for Owner and Admin only", async () => {
    const order = await fixtureOrder();
    await sendWebhook(eventFor(order.number, { amount: "1.00" }));
    const ownerSession = await createSessionForRole("owner");
    const app = await createTestApp();
    const awaiting = StaffOrderListSchema.parse(
      (
        await request(app)
          .get("/api/v1/orders")
          .query({ view: "awaiting_payment", q: order.number })
          .set("Cookie", ownerSession.cookie)
      ).body
    );
    expect(awaiting.items[0]?.payment_status).toBe("PAYMENT_ISSUE");
    // A later valid payment settles the order, and the issue goes with it.
    await sendWebhook(eventFor(order.number));
    const detail = StaffOrderSchema.parse(
      (await staffDetail(ownerSession, order.id)).body
    );
    expect(detail.payment_status).toBe("VERIFIED");
    expect(detail.payment_method).toBe("GATEWAY");
  });
});

describe("Slice 1F manual confirmation", () => {
  it("1F-A12 Owner confirms a payment with method and reference; the order becomes PAID", async () => {
    const order = await fixtureOrder();
    const session = await createSessionForRole("owner");
    const body = confirmBody(1, {
      payment_method: "RAAST",
      payment_reference: "RAAST-8841"
    });
    const response = await confirm(session, order.id, body);
    expect(response.status).toBe(200);
    const detail = StaffOrderSchema.parse(response.body);
    expect(detail).toMatchObject({
      lifecycle_status: "PAID",
      payment_status: "VERIFIED",
      payment_method: "RAAST",
      payment_reference: "RAAST-8841",
      order_version: 2
    });
    const row = await orderRow(order.id);
    expect(row.payment_method).toBe("RAAST");
    expect(await auditCount("PAYMENT_VERIFIED_MANUAL", order.id)).toBe(1);
    const audit = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events WHERE event_type = 'PAYMENT_VERIFIED_MANUAL'
        AND details->>'order_id' = $1`,
      [order.id]
    );
    expect(JSON.stringify(audit.rows[0]?.details)).not.toContain("RAAST-8841");

    // A staff profile now sees the method but not the reference.
    const staff = await createSessionForRole("staff_full");
    const staffView = StaffOrderSchema.parse(
      (await staffDetail(staff, order.id)).body
    );
    expect(staffView.payment_method).toBe("RAAST");
    expect(staffView.payment_reference).toBeNull();
  });

  it("1F-A13 the same request id replays; a different payload under it conflicts; one audit row", async () => {
    const order = await fixtureOrder();
    const session = await createSessionForRole("admin");
    const body = confirmBody(1);
    const first = await confirm(session, order.id, body);
    const replay = await confirm(session, order.id, body);
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    expect(await auditCount("PAYMENT_VERIFIED_MANUAL", order.id)).toBe(1);
    expect((await orderRow(order.id)).order_version).toBe(2);
    const changed = await confirm(session, order.id, {
      ...body,
      payment_method: "CASH"
    });
    expect(changed.status).toBe(409);
    expect(changed.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("1F-A14 a stale version or an order that is not awaiting payment conflicts", async () => {
    const session = await createSessionForRole("owner");
    const stale = await fixtureOrder();
    const staleResponse = await confirm(session, stale.id, confirmBody(7));
    expect(staleResponse.status).toBe(409);
    expect(staleResponse.body.error.code).toBe("ORDER_VERSION_CONFLICT");

    const paid = await fixtureOrder("PAID");
    const paidResponse = await confirm(session, paid.id, confirmBody(1));
    expect(paidResponse.status).toBe(409);
    expect(paidResponse.body.error.code).toBe("ORDER_NOT_PAYABLE");
    const cancelled = await fixtureOrder("CANCELLED");
    expect((await confirm(session, cancelled.id, confirmBody(1))).status).toBe(
      409
    );
    expect((await orderRow(stale.id)).lifecycle_status).toBe("PENDING_PAYMENT");
  });

  it("1F-A15 only payment.confirm holders can confirm, with a CSRF token", async () => {
    const order = await fixtureOrder();
    for (const role of ["staff_full", "cap_dispatch", "customer"]) {
      const session = await createSessionForRole(role);
      expect((await confirm(session, order.id, confirmBody(1))).status).toBe(
        403
      );
    }
    expect((await confirm(null, order.id, confirmBody(1))).status).toBe(401);
    const session = await createSessionForRole("owner");
    const app = await createTestApp();
    const noCsrf = await request(app)
      .post(`/api/v1/orders/${order.id}/confirm-payment`)
      .set("Cookie", session.cookie)
      .send(confirmBody(1));
    expect(noCsrf.status).toBe(403);
    expect((await orderRow(order.id)).lifecycle_status).toBe("PENDING_PAYMENT");
  });

  it("1F-A16 the reference is validated: no card numbers, no empty or oversized values, a known method", async () => {
    const order = await fixtureOrder();
    const session = await createSessionForRole("owner");
    const cases: Array<Record<string, unknown>> = [
      { payment_reference: "4111 1111 1111 1111" },
      { payment_reference: "4111-1111-1111-1111" },
      { payment_reference: "   " },
      { payment_reference: "x".repeat(101) },
      { payment_method: "BITCOIN" }
    ];
    for (const overrides of cases) {
      const response = await confirm(
        session,
        order.id,
        confirmBody(1, overrides)
      );
      expect(response.status).toBe(400);
    }
    expect((await confirm(session, "not-a-uuid", confirmBody(1))).status).toBe(
      404
    );
    expect((await orderRow(order.id)).lifecycle_status).toBe("PENDING_PAYMENT");
    // A normal receipt number that is not a card still passes.
    const ok = await confirm(
      session,
      order.id,
      confirmBody(1, { payment_reference: "TRX 1234567890123" })
    );
    expect(ok.status).toBe(200);
    expect(
      ConfirmPaymentBodySchema.safeParse(
        confirmBody(1, { payment_reference: "REF-1" })
      ).success
    ).toBe(true);
  });

  it("1F-A17 a webhook and a manual confirmation racing for one order: exactly one wins", async () => {
    const order = await fixtureOrder();
    const session = await createSessionForRole("owner");
    const [hook, manual] = await Promise.all([
      sendWebhook(eventFor(order.number)),
      confirm(session, order.id, confirmBody(1))
    ]);
    expect(hook.status).toBe(200);
    const row = await orderRow(order.id);
    expect(row.lifecycle_status).toBe("PAID");
    expect(row.order_version).toBe(2);
    const applied = (await eventsFor(order.id)).filter(
      (event) => event.status === "APPLIED"
    ).length;
    const manualWon = manual.status === 200;
    expect(applied + (manualWon ? 1 : 0)).toBe(1);
    if (!manualWon) expect(manual.status).toBe(409);
  });
});

describe("Slice 1F mock gateway routes (scenarios 29 and 30)", () => {
  async function customerWithOrder() {
    const { prisma } = await import("../src/db/prisma.js");
    const unique = randomUUID();
    const user = await prisma.user.create({
      data: {
        oidcSubject: `slice-1f-${unique}`,
        name: "Slice 1F customer",
        email: `slice-1f-${unique}@example.test`,
        userRoles: { create: { roleId: "customer" } }
      },
      select: { id: true }
    });
    const order = await fixtureOrder("PENDING_PAYMENT", "600.00", user.id);
    return {
      userId: user.id,
      session: await createSessionForUser(user.id),
      order
    };
  }

  it("1F-A18 without PAYMENT_ADAPTER=mock the webhook and gateway routes do not exist", async () => {
    const { createApp } = await import("../src/app.js");
    const app = createApp({ paymentAdapter: undefined });
    const order = await fixtureOrder();
    const hook = await request(app)
      .post("/api/v1/webhooks/payments")
      .set("Content-Type", "application/json")
      .set("X-Signature", await signature("{}"))
      .send("{}");
    expect(hook.status).toBe(404);
    const session = await createSessionForRole("owner");
    const pay = await request(app)
      .post(`/api/v1/mock-gateway/orders/${order.number}/pay`)
      .set("Cookie", session.cookie)
      .set("X-CSRF-Token", session.csrfToken)
      .send({});
    expect(pay.status).toBe(404);
    expect((await orderRow(order.id)).lifecycle_status).toBe("PENDING_PAYMENT");
  });

  it("1F-A19 a customer pays their own order through the demo gateway; others cannot", async () => {
    const mine = await customerWithOrder();
    const other = await customerWithOrder();
    const app = await createTestApp();
    const pageBefore = await request(app)
      .get(`/api/v1/my/orders/${mine.order.number}`)
      .set("Cookie", mine.session.cookie);
    expect(CustomerOrderSchema.parse(pageBefore.body).checkout_url).toBe(
      `/pay/${mine.order.number}`
    );

    const foreign = await request(app)
      .post(`/api/v1/mock-gateway/orders/${mine.order.number}/pay`)
      .set("Cookie", other.session.cookie)
      .set("X-CSRF-Token", other.session.csrfToken)
      .send({});
    expect(foreign.status).toBe(404);
    const noCsrf = await request(app)
      .post(`/api/v1/mock-gateway/orders/${mine.order.number}/pay`)
      .set("Cookie", mine.session.cookie)
      .send({});
    expect(noCsrf.status).toBe(403);
    const staff = await createSessionForRole("owner");
    const staffTry = await request(app)
      .post(`/api/v1/mock-gateway/orders/${mine.order.number}/pay`)
      .set("Cookie", staff.cookie)
      .set("X-CSRF-Token", staff.csrfToken)
      .send({});
    expect(staffTry.status).toBe(403);
    expect((await orderRow(mine.order.id)).lifecycle_status).toBe(
      "PENDING_PAYMENT"
    );

    const paid = await request(app)
      .post(`/api/v1/mock-gateway/orders/${mine.order.number}/pay`)
      .set("Cookie", mine.session.cookie)
      .set("X-CSRF-Token", mine.session.csrfToken)
      .send({});
    expect(paid.status).toBe(200);
    expect(paid.body).toMatchObject({ status: "APPLIED" });
    expect((await orderRow(mine.order.id)).lifecycle_status).toBe("PAID");

    const pageAfter = await request(app)
      .get(`/api/v1/my/orders/${mine.order.number}`)
      .set("Cookie", mine.session.cookie);
    const after = CustomerOrderSchema.parse(pageAfter.body);
    expect(after.lifecycle_status).toBe("PAID");
    expect(after.checkout_url).toBeNull();
    // Paying twice does not pay twice: the second attempt is not payable.
    const twice = await request(app)
      .post(`/api/v1/mock-gateway/orders/${mine.order.number}/pay`)
      .set("Cookie", mine.session.cookie)
      .set("X-CSRF-Token", mine.session.csrfToken)
      .send({});
    expect(twice.status).toBe(409);
    expect((await orderRow(mine.order.id)).order_version).toBe(2);
  });

  it("1F-A20 a real checkout order stays hidden from staff until the webhook pays it, then joins the queue", async () => {
    const { prisma } = await import("../src/db/prisma.js");
    const unique = randomUUID();
    const user = await prisma.user.create({
      data: {
        oidcSubject: `slice-1f-real-${unique}`,
        name: "Slice 1F real customer",
        email: `slice-1f-real-${unique}@example.test`,
        userRoles: { create: { roleId: "customer" } }
      },
      select: { id: true }
    });
    const customer = await createSessionForUser(user.id);
    const sku = `T-${unique.slice(0, 8)}`;
    const product = await owner.query<{ id: string }>(
      `INSERT INTO products (sku, title, description, category, finish,
         dimensions_cm, dimensions_in, price_pkr, availability)
       VALUES ($1, $2, 'Test piece', 'Wall Art', 'Matte', '30 x 30', '11.8 x 11.8', 750.00, 'AVAILABLE')
       RETURNING id`,
      [sku, `Test ${sku}`]
    );
    const app = await createTestApp();
    const list = await request(app).get("/api/v1/storefront/products");
    const delivery = String(list.body.delivery_charge_pkr);
    const total = (750 + Number(delivery)).toFixed(2);
    const placed = await request(app)
      .post("/api/v1/orders")
      .set("Cookie", customer.cookie)
      .set("X-CSRF-Token", customer.csrfToken)
      .send({
        request_id: randomUUID(),
        expected_total: total,
        recipient_name: "Real Path",
        phone: "+923001234567",
        email: "real@example.test",
        delivery_address: "House 5, Street 6, Lahore",
        items: [{ product_id: product.rows[0]?.id, quantity: 1 }]
      });
    expect(placed.status).toBe(201);
    const number = CustomerOrderSchema.parse(placed.body).order_number;
    expect(placed.body.checkout_url).toBe(`/pay/${number}`);

    const staff = await createSessionForRole("staff_full");
    const search = async () =>
      StaffOrderListSchema.parse(
        (
          await request(app)
            .get("/api/v1/orders")
            .query({ q: number })
            .set("Cookie", staff.cookie)
        ).body
      );
    expect((await search()).total).toBe(0);

    const paid = await sendWebhook(eventFor(number, { amount: total }));
    expect(paid.body).toMatchObject({ status: "APPLIED" });
    const found = await search();
    expect(found.items.map((row) => row.order_number)).toEqual([number]);
    expect(found.items[0]).toMatchObject({
      payment_status: "VERIFIED",
      payment_method: "GATEWAY",
      lifecycle_status: "PAID",
      completed_steps: 0
    });
  });
});
