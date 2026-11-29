import { randomBytes, randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  RefundApplicationSchema,
  RefundListSchema,
  StaffOrderSchema
} from "@orderflow/shared";
import {
  createSessionForRole,
  createTestApp,
  requireDatabaseUrl,
  type TestSession
} from "./support/runtime.js";

type App = Awaited<ReturnType<typeof createTestApp>>;

const owner = new Pool({
  connectionString: requireDatabaseUrl("IDENTITY_TEST_DATABASE_OWNER_URL")
});

let app: App;
let productId: string;

beforeAll(async () => {
  app = await createTestApp();
  const product = await owner.query<{ id: string }>(
    `INSERT INTO products (sku, title, description, category, finish,
       dimensions_cm, dimensions_in, price_pkr, availability)
     VALUES ($1, 'Refund test piece', 'Slice 5A test', 'Wall Art', 'Matte', '30 x 30', '11.8 x 11.8', 500.00, 'HIDDEN')
     RETURNING id`,
    [`T5A-${randomUUID().slice(0, 8)}`]
  );
  const row = product.rows[0];
  if (!row) throw new Error("product missing");
  productId = row.id;
});
afterAll(async () => {
  await owner.end();
});

function authed(
  call: request.Test,
  session: TestSession | null,
  csrf = true
): request.Test {
  if (!session) return call;
  call.set("Cookie", session.cookie);
  if (csrf) call.set("X-CSRF-Token", session.csrfToken);
  return call;
}

async function anyUser(): Promise<string> {
  const row = (
    await owner.query<{ id: string }>(
      `SELECT id FROM users ORDER BY created_at LIMIT 1`
    )
  ).rows[0];
  if (!row) throw new Error("no user");
  return row.id;
}

type Status =
  | "PENDING_PAYMENT"
  | "PAID"
  | "PREPARING"
  | "DISPATCHED"
  | "DELIVERED"
  | "CANCELLED";

interface Fixture {
  id: string;
  number: string;
  items: string[];
}

/**
 * A synthetic order with two lines (2 x 500 and 1 x 500, delivery 100). `paid`
 * false is only meaningful for PENDING_PAYMENT and CANCELLED.
 */
async function fixtureOrder(
  status: Status,
  options: { paid?: boolean; workedBy?: string } = {}
): Promise<Fixture> {
  const paid = options.paid ?? status !== "PENDING_PAYMENT";
  const who = await anyUser();
  const created = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       recipient_email, delivery_address, lifecycle_status, payment_verified_at,
       payment_method, payment_reference, payment_confirmed_by,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', $2, '+923001234567', 'amna@example.test',
       'House 1, Street 2, Gulberg III, Lahore',
       CASE WHEN $3::boolean THEN 'PAID' ELSE 'PENDING_PAYMENT' END,
       CASE WHEN $3::boolean THEN now() END,
       CASE WHEN $3::boolean THEN 'BANK_TRANSFER' END,
       CASE WHEN $3::boolean THEN 'TX-5A-FIXTURE' END,
       CASE WHEN $3::boolean THEN $4::uuid END,
       1500, 100, 1600)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      `Refund ${randomUUID().slice(0, 6)}`,
      paid,
      who
    ]
  );
  const row = created.rows[0];
  if (!row) throw new Error("fixture order missing");
  const items: string[] = [];
  for (const quantity of [2, 1]) {
    const item = await owner.query<{ id: string }>(
      `INSERT INTO order_items (order_id, product_id, product_title, product_sku,
         quantity, unit_price_pkr, line_total_pkr)
       SELECT $1, id, title || ' x' || $3::text, sku, $3::int, 500, 500 * $3::int
         FROM products WHERE id = $2 RETURNING id`,
      [row.id, productId, quantity]
    );
    const itemRow = item.rows[0];
    if (!itemRow) throw new Error("fixture item missing");
    items.push(itemRow.id);
  }
  const finished = status === "DISPATCHED" || status === "DELIVERED";
  const worker = options.workedBy ?? who;
  for (let step = 1; step <= 5; step += 1) {
    const complete = finished || (status === "PREPARING" && step === 1);
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $4::uuid END)`,
      [row.id, step, complete, worker]
    );
  }
  if (status === "PREPARING" || finished) {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
      [row.id]
    );
  }
  if (finished) {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(), tracking_number = 'TRK-5A-0001' WHERE id = $1`,
      [row.id]
    );
  }
  if (status === "DELIVERED") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DELIVERED', delivered_at = now(), delivered_by = $2 WHERE id = $1`,
      [row.id, who]
    );
  }
  if (status === "CANCELLED") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(),
              cancellation_reason = 'Test fixture' WHERE id = $1`,
      [row.id]
    );
  }
  return { id: row.id, number: row.order_number, items };
}

async function orderSnapshot(orderId: string) {
  const result = await owner.query<Record<string, unknown>>(
    `SELECT lifecycle_status, order_version, payment_method, payment_reference,
            payment_verified_at, payment_confirmed_by, subtotal_pkr,
            delivery_charge_pkr, total_pkr, dispatched_at, delivered_at, cancelled_at
       FROM orders WHERE id = $1`,
    [orderId]
  );
  return result.rows[0];
}

async function auditEvents(orderId: string, type: string) {
  const result = await owner.query<{ details: Record<string, unknown> }>(
    `SELECT details FROM audit_events WHERE event_type = $1 AND details ->> 'order_id' = $2 ORDER BY created_at`,
    [type, orderId]
  );
  return result.rows.map((row) => row.details);
}

function submit(
  session: TestSession | null,
  orderId: string,
  body: Record<string, unknown>,
  csrf = true
) {
  return authed(
    request(app).post(`/api/v1/orders/${orderId}/refund-applications`),
    session,
    csrf
  ).send({ request_id: randomUUID(), reason: "Item arrived broken", ...body });
}

function review(
  session: TestSession | null,
  id: string,
  body: Record<string, unknown>,
  csrf = true
) {
  return authed(
    request(app).post(`/api/v1/refund-applications/${id}/review`),
    session,
    csrf
  ).send({ request_id: randomUUID(), ...body });
}

function paidOutside(
  session: TestSession | null,
  id: string,
  body: Record<string, unknown>,
  csrf = true
) {
  return authed(
    request(app).post(`/api/v1/refund-applications/${id}/paid-outside`),
    session,
    csrf
  ).send({
    request_id: randomUUID(),
    amount_pkr: "500.00",
    reference: "Cash handed over at the shop",
    ...body
  });
}

async function newApplication(
  status: Status = "DELIVERED",
  session?: TestSession
) {
  const fixture = await fixtureOrder(status);
  const who = session ?? (await createSessionForRole("staff_full"));
  const response = await submit(who, fixture.id, {
    lines: [{ order_item_id: fixture.items[0], quantity: 1 }]
  });
  expect(response.status).toBe(201);
  const application = RefundApplicationSchema.parse(response.body);
  return { fixture, application };
}

describe("Slice 5A refund applications", () => {
  it("5A-A01 staff submit for a dispatched, delivered or paid-then-cancelled order; the order does not change; replay makes no duplicate (scenario 25)", async () => {
    const staff = await createSessionForRole("staff_full");
    const ownerSession = await createSessionForRole("owner");
    for (const status of ["DISPATCHED", "DELIVERED", "CANCELLED"] as const) {
      const fixture = await fixtureOrder(status);
      const before = await orderSnapshot(fixture.id);
      const requestId = randomUUID();
      // Staff see a cancelled order only when they worked on it, so the Owner submits that one.
      const who = status === "CANCELLED" ? ownerSession : staff;
      const body = {
        request_id: requestId,
        reason: "Item arrived broken",
        note: "Customer sent a photo on WhatsApp",
        lines: [
          { order_item_id: fixture.items[0], quantity: 2 },
          { order_item_id: fixture.items[1], quantity: 1 }
        ]
      };
      const created = await submit(who, fixture.id, body);
      expect(created.status).toBe(201);
      const application = RefundApplicationSchema.parse(created.body);
      expect(application.application_number).toMatch(/^RF-[0-9]{6,}$/);
      expect(application.status).toBe("SUBMITTED");
      expect(application.lines).toHaveLength(2);
      expect(application.order.order_number).toBe(fixture.number);
      expect(application.approved_amount_pkr).toBeNull();
      expect(application.paid_outside).toBeNull();

      const replay = await submit(who, fixture.id, body);
      expect(replay.status).toBe(201);
      expect(replay.body.id).toBe(application.id);
      const count = await owner.query(
        `SELECT count(*)::int AS n FROM refund_applications WHERE order_id = $1`,
        [fixture.id]
      );
      expect(count.rows[0]).toEqual({ n: 1 });

      const conflict = await submit(who, fixture.id, {
        ...body,
        reason: "A different reason"
      });
      expect(conflict.status).toBe(409);
      expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");

      // Scenario 25: nothing about the order moved.
      expect(await orderSnapshot(fixture.id)).toEqual(before);
      const events = await auditEvents(fixture.id, "REFUND_SUBMITTED");
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        application_number: application.application_number
      });
      expect(JSON.stringify(events)).not.toContain("broken");
    }
  });

  it("5A-A02 only a paid order that was dispatched, delivered or cancelled, and only for staff who may see it", async () => {
    const staff = await createSessionForRole("staff_full");
    const lines = (fixture: Fixture) => ({
      lines: [{ order_item_id: fixture.items[0], quantity: 1 }]
    });
    for (const status of ["PAID", "PREPARING"] as const) {
      const fixture = await fixtureOrder(status);
      const response = await submit(staff, fixture.id, lines(fixture));
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("REFUND_NOT_ALLOWED");
    }
    const ownerSession = await createSessionForRole("owner");
    const unpaidCancelled = await fixtureOrder("PENDING_PAYMENT");
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(), cancellation_reason = 'x' WHERE id = $1`,
      [unpaidCancelled.id]
    );
    const unpaid = await submit(
      ownerSession,
      unpaidCancelled.id,
      lines(unpaidCancelled)
    );
    expect(unpaid.status).toBe(409);
    expect(unpaid.body.error.code).toBe("REFUND_NOT_ALLOWED");

    // Staff do not see a cancelled order they never worked on.
    const cancelled = await fixtureOrder("CANCELLED");
    const hidden = await submit(staff, cancelled.id, lines(cancelled));
    expect(hidden.status).toBe(404);
    const unknown = await submit(staff, randomUUID(), lines(cancelled));
    expect(unknown.status).toBe(404);
    const malformed = await submit(staff, "not-a-uuid", lines(cancelled));
    expect(malformed.status).toBe(404);
  });

  it("5A-A03 who may submit and read: refund.apply and refund.read holders, with CSRF; customers and visitors cannot", async () => {
    const delivered = await fixtureOrder("DELIVERED");
    const body = {
      lines: [{ order_item_id: delivered.items[0], quantity: 1 }]
    };
    expect((await submit(null, delivered.id, body)).status).toBe(401);
    const customer = await createSessionForRole("customer");
    expect((await submit(customer, delivered.id, body)).status).toBe(403);
    const staff = await createSessionForRole("staff_inspector");
    expect((await submit(staff, delivered.id, body, false)).status).toBe(403);
    const noCsrf = await authed(
      request(app).post(`/api/v1/orders/${delivered.id}/refund-applications`),
      staff,
      false
    ).send({ request_id: randomUUID(), reason: "x", ...body });
    expect(noCsrf.status).toBe(403);
    expect((await submit(staff, delivered.id, body)).status).toBe(201);

    for (const role of [
      "staff_picker_packer",
      "staff_inspector",
      "staff_full",
      "admin",
      "owner"
    ]) {
      const session = await createSessionForRole(role);
      const list = await authed(
        request(app).get("/api/v1/refund-applications"),
        session
      );
      expect(list.status).toBe(200);
      RefundListSchema.parse(list.body);
    }
    expect(
      (await authed(request(app).get("/api/v1/refund-applications"), customer))
        .status
    ).toBe(403);
    expect((await request(app).get("/api/v1/refund-applications")).status).toBe(
      401
    );
  });

  it("5A-A04 the request is validated: reason, lines, duplicates, extra fields, quantities and lines of another order", async () => {
    const staff = await createSessionForRole("staff_full");
    const fixture = await fixtureOrder("DELIVERED");
    const other = await fixtureOrder("DELIVERED");
    const line = { order_item_id: fixture.items[0], quantity: 1 };
    const cases: Array<[string, Record<string, unknown>, number, string]> = [
      ["no lines", { lines: [] }, 400, "VALIDATION_FAILED"],
      [
        "blank reason",
        { reason: "   ", lines: [line] },
        400,
        "VALIDATION_FAILED"
      ],
      [
        "long reason",
        { reason: "x".repeat(201), lines: [line] },
        400,
        "VALIDATION_FAILED"
      ],
      [
        "extra field",
        { lines: [line], status: "APPROVED_MANUALLY" },
        400,
        "VALIDATION_FAILED"
      ],
      ["duplicate line", { lines: [line, line] }, 400, "VALIDATION_FAILED"],
      [
        "zero quantity",
        { lines: [{ ...line, quantity: 0 }] },
        400,
        "VALIDATION_FAILED"
      ],
      [
        "more than ordered",
        { lines: [{ ...line, quantity: 3 }] },
        400,
        "REFUND_LINE_INVALID"
      ],
      [
        "line of another order",
        { lines: [{ order_item_id: other.items[0], quantity: 1 }] },
        400,
        "REFUND_LINE_INVALID"
      ],
      [
        "unknown line",
        { lines: [{ order_item_id: randomUUID(), quantity: 1 }] },
        400,
        "REFUND_LINE_INVALID"
      ]
    ];
    for (const [label, body, status, code] of cases) {
      const response = await submit(staff, fixture.id, body);
      expect([label, response.status, response.body.error?.code]).toEqual([
        label,
        status,
        code
      ]);
    }
    const none = await owner.query(
      `SELECT count(*)::int AS n FROM refund_applications WHERE order_id = $1`,
      [fixture.id]
    );
    expect(none.rows[0]).toEqual({ n: 0 });
  });

  it("5A-A05 one open application per order, even when two arrive together; a decline frees the order", async () => {
    const staff = await createSessionForRole("staff_full");
    const ownerSession = await createSessionForRole("owner");
    const fixture = await fixtureOrder("DISPATCHED");
    const body = { lines: [{ order_item_id: fixture.items[0], quantity: 1 }] };
    const [one, two] = await Promise.all([
      submit(staff, fixture.id, body),
      submit(staff, fixture.id, body)
    ]);
    expect([one.status, two.status].sort()).toEqual([201, 409]);
    const refused = one.status === 409 ? one : two;
    expect(refused.body.error.code).toBe("REFUND_APPLICATION_EXISTS");
    const created = RefundApplicationSchema.parse(
      (one.status === 201 ? one : two).body
    );
    const declined = await review(ownerSession, created.id, {
      decision: "DECLINED",
      note: "Photo shows no damage"
    });
    expect(declined.status).toBe(200);
    expect((await submit(staff, fixture.id, body)).status).toBe(201);
  });

  it("5A-A06 the list: views, order filter and paging; lines are included", async () => {
    const { fixture, application } = await newApplication("DELIVERED");
    const ownerSession = await createSessionForRole("owner");
    const forOrder = await authed(
      request(app).get(`/api/v1/refund-applications?order_id=${fixture.id}`),
      ownerSession
    );
    expect(forOrder.status).toBe(200);
    const list = RefundListSchema.parse(forOrder.body);
    expect(list.total).toBe(1);
    expect(list.items[0]?.id).toBe(application.id);
    expect(list.items[0]?.lines).toHaveLength(1);
    const decided = await authed(
      request(app).get(
        `/api/v1/refund-applications?order_id=${fixture.id}&view=decided`
      ),
      ownerSession
    );
    expect(RefundListSchema.parse(decided.body).total).toBe(0);
    await review(ownerSession, application.id, {
      decision: "DECLINED",
      note: "Not eligible"
    });
    const after = await authed(
      request(app).get(
        `/api/v1/refund-applications?order_id=${fixture.id}&view=decided`
      ),
      ownerSession
    );
    expect(RefundListSchema.parse(after.body).total).toBe(1);
    const open = await authed(
      request(app).get(
        `/api/v1/refund-applications?order_id=${fixture.id}&view=open`
      ),
      ownerSession
    );
    expect(RefundListSchema.parse(open.body).total).toBe(0);
    const bad = await authed(
      request(app).get("/api/v1/refund-applications?view=nope"),
      ownerSession
    );
    expect(bad.status).toBe(400);
  });

  it("5A-A07 review: only Owner and Admin, the status graph, notes, typed amounts and replay (scenario 25)", async () => {
    const staff = await createSessionForRole("staff_full");
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    const { fixture, application } = await newApplication("DELIVERED", staff);
    const before = await orderSnapshot(fixture.id);

    expect(
      (await review(staff, application.id, { decision: "UNDER_REVIEW" })).status
    ).toBe(403);
    expect(
      (await review(null, application.id, { decision: "UNDER_REVIEW" })).status
    ).toBe(401);
    expect(
      (
        await review(
          ownerSession,
          application.id,
          { decision: "UNDER_REVIEW" },
          false
        )
      ).status
    ).toBe(403);
    const missing = await review(ownerSession, randomUUID(), {
      decision: "UNDER_REVIEW"
    });
    expect(missing.status).toBe(404);

    // A decline needs a note; amounts belong to an approval.
    expect(
      (await review(ownerSession, application.id, { decision: "DECLINED" }))
        .status
    ).toBe(400);
    expect(
      (
        await review(ownerSession, application.id, {
          decision: "UNDER_REVIEW",
          approved_amount_pkr: "100.00"
        })
      ).status
    ).toBe(400);
    expect(
      (await review(ownerSession, application.id, { decision: "CLOSED" }))
        .status
    ).toBe(409);

    const reviewing = await review(adminSession, application.id, {
      decision: "UNDER_REVIEW"
    });
    expect(reviewing.status).toBe(200);
    expect(RefundApplicationSchema.parse(reviewing.body).status).toBe(
      "UNDER_REVIEW"
    );
    expect(reviewing.body.reviewed_by_name).toBeTruthy();

    // Amounts: above the total, zero, three decimals, above the delivery charge.
    const amountCases: Array<[Record<string, string>, string]> = [
      [{ approved_amount_pkr: "1600.01" }, "REFUND_AMOUNT_INVALID"],
      [{ approved_amount_pkr: "0.00" }, "REFUND_AMOUNT_INVALID"],
      [{ approved_amount_pkr: "10.123" }, "VALIDATION_FAILED"],
      [
        { approved_amount_pkr: "500.00", delivery_charge_pkr: "100.01" },
        "REFUND_AMOUNT_INVALID"
      ]
    ];
    for (const [amounts, code] of amountCases) {
      const refused = await review(ownerSession, application.id, {
        decision: "APPROVED_MANUALLY",
        ...amounts
      });
      expect([refused.status, refused.body.error.code]).toEqual([400, code]);
    }

    const requestId = randomUUID();
    const approveBody = {
      request_id: requestId,
      decision: "APPROVED_MANUALLY",
      note: "Agreed by phone",
      approved_amount_pkr: "1000.00",
      delivery_charge_pkr: "100.00"
    };
    const approved = await review(ownerSession, application.id, approveBody);
    expect(approved.status).toBe(200);
    const view = RefundApplicationSchema.parse(approved.body);
    expect(view.status).toBe("APPROVED_MANUALLY");
    expect(view.approved_amount_pkr).toBe("1000.00");
    expect(view.delivery_charge_pkr).toBe("100.00");
    expect(view.review_note).toBe("Agreed by phone");
    const replay = await review(ownerSession, application.id, approveBody);
    expect(replay.status).toBe(200);
    expect(replay.body.status).toBe("APPROVED_MANUALLY");
    const conflict = await review(ownerSession, application.id, {
      ...approveBody,
      approved_amount_pkr: "900.00"
    });
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    // Back to an earlier status is refused.
    const back = await review(ownerSession, application.id, {
      decision: "UNDER_REVIEW"
    });
    expect(back.status).toBe(409);
    expect(back.body.error.code).toBe("REFUND_INVALID_TRANSITION");

    const closed = await review(ownerSession, application.id, {
      decision: "CLOSED"
    });
    expect(closed.status).toBe(200);
    const closedView = RefundApplicationSchema.parse(closed.body);
    expect(closedView.status).toBe("CLOSED");
    // The amounts and the note stay when the application is closed.
    expect(closedView.approved_amount_pkr).toBe("1000.00");
    expect(closedView.review_note).toBe("Agreed by phone");
    const terminal = await review(ownerSession, application.id, {
      decision: "CLOSED"
    });
    expect(terminal.status).toBe(409);

    // Scenario 25: no change to the order, and no REFUNDED status exists.
    expect(await orderSnapshot(fixture.id)).toEqual(before);
    const events = await auditEvents(fixture.id, "REFUND_REVIEWED");
    expect(events.map((event) => event.to_status)).toEqual([
      "UNDER_REVIEW",
      "APPROVED_MANUALLY",
      "CLOSED"
    ]);
    expect(JSON.stringify(events)).not.toContain("Agreed by phone");
  });

  it("5A-A08 paid outside OrderFlow: only after APPROVED_MANUALLY, once, up to the order total, labelled, no status change (scenario 61)", async () => {
    const ownerSession = await createSessionForRole("owner");
    const staff = await createSessionForRole("staff_full");
    const { fixture, application } = await newApplication("DELIVERED", staff);

    // Not yet approved.
    const early = await paidOutside(ownerSession, application.id, {});
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("REFUND_NOT_APPROVED");

    await review(ownerSession, application.id, {
      decision: "APPROVED_MANUALLY",
      approved_amount_pkr: "1000.00"
    });
    const before = await orderSnapshot(fixture.id);

    expect((await paidOutside(staff, application.id, {})).status).toBe(403);
    expect((await paidOutside(null, application.id, {})).status).toBe(401);
    expect(
      (await paidOutside(ownerSession, application.id, {}, false)).status
    ).toBe(403);
    expect((await paidOutside(ownerSession, randomUUID(), {})).status).toBe(
      404
    );

    const refusals: Array<[string, Record<string, unknown>]> = [
      ["above the total", { amount_pkr: "1600.01" }],
      ["zero", { amount_pkr: "0.00" }],
      ["three decimals", { amount_pkr: "10.123" }],
      ["not a number", { amount_pkr: "ten" }],
      ["a card number", { reference: "Visa 4111 1111 1111 1111" }],
      ["an account number", { reference: "PK36SCBL0000001123456702" }],
      ["a long digit run", { reference: "Paid 123456789012" }],
      ["blank", { reference: "   " }],
      ["too long", { reference: "x".repeat(101) }],
      ["an extra field", { status: "CLOSED" }]
    ];
    for (const [label, body] of refusals) {
      const refused = await paidOutside(ownerSession, application.id, body);
      expect([label, refused.status]).toEqual([label, 400]);
    }
    const nothing = await owner.query(
      `SELECT paid_outside_amount FROM refund_applications WHERE id = $1`,
      [application.id]
    );
    expect(nothing.rows[0]).toEqual({ paid_outside_amount: null });

    const requestId = randomUUID();
    const recorded = await paidOutside(ownerSession, application.id, {
      request_id: requestId,
      amount_pkr: "1600.00",
      reference: "Bank transfer receipt on file, 12 Nov"
    });
    expect(recorded.status).toBe(200);
    const view = RefundApplicationSchema.parse(recorded.body);
    expect(view.status).toBe("APPROVED_MANUALLY");
    expect(view.paid_outside).toMatchObject({
      amount_pkr: "1600.00",
      reference: "Bank transfer receipt on file, 12 Nov"
    });
    expect(view.paid_outside?.recorded_by_name).toBeTruthy();

    // Replay with the same request id is the same record; a second record is refused.
    const replay = await paidOutside(ownerSession, application.id, {
      request_id: requestId,
      amount_pkr: "1600.00",
      reference: "Bank transfer receipt on file, 12 Nov"
    });
    expect(replay.status).toBe(200);
    const second = await paidOutside(ownerSession, application.id, {
      amount_pkr: "100.00"
    });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("REFUND_PAID_OUTSIDE_EXISTS");

    // Nothing about the order or the application's status moved (scenario 61).
    expect(await orderSnapshot(fixture.id)).toEqual(before);
    const events = await auditEvents(
      fixture.id,
      "REFUND_PAID_OUTSIDE_RECORDED"
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ amount_pkr: "1600.00" });
    expect(JSON.stringify(events)).not.toContain("Bank transfer");

    // The record survives closing the application.
    const closed = await review(ownerSession, application.id, {
      decision: "CLOSED"
    });
    expect(
      RefundApplicationSchema.parse(closed.body).paid_outside?.amount_pkr
    ).toBe("1600.00");
  });

  it("5A-A09 a declined application never takes a paid-outside record; two at once make one record", async () => {
    const ownerSession = await createSessionForRole("owner");
    const declined = await newApplication("DELIVERED");
    await review(ownerSession, declined.application.id, {
      decision: "DECLINED",
      note: "No damage"
    });
    const refused = await paidOutside(
      ownerSession,
      declined.application.id,
      {}
    );
    expect(refused.status).toBe(409);
    expect(refused.body.error.code).toBe("REFUND_NOT_APPROVED");

    const approved = await newApplication("DELIVERED");
    await review(ownerSession, approved.application.id, {
      decision: "APPROVED_MANUALLY"
    });
    const [one, two] = await Promise.all([
      paidOutside(ownerSession, approved.application.id, {
        amount_pkr: "300.00"
      }),
      paidOutside(ownerSession, approved.application.id, {
        amount_pkr: "400.00"
      })
    ]);
    expect([one.status, two.status].sort()).toEqual([200, 409]);
    const rows = await owner.query(
      `SELECT count(*)::int AS n FROM audit_events
        WHERE event_type = 'REFUND_PAID_OUTSIDE_RECORDED' AND details ->> 'application_id' = $1`,
      [approved.application.id]
    );
    expect(rows.rows[0]).toEqual({ n: 1 });
  });

  it("5A-A10 the order timeline lists refund events without amounts, and order lines carry their ids", async () => {
    const ownerSession = await createSessionForRole("owner");
    const staff = await createSessionForRole("staff_full");
    const { fixture, application } = await newApplication("DELIVERED", staff);
    await review(ownerSession, application.id, {
      decision: "APPROVED_MANUALLY",
      approved_amount_pkr: "777.00"
    });
    await paidOutside(ownerSession, application.id, { amount_pkr: "777.00" });

    for (const session of [ownerSession, staff]) {
      const timeline = await authed(
        request(app).get(`/api/v1/orders/${fixture.id}/timeline`),
        session
      );
      expect(timeline.status).toBe(200);
      const labels = (timeline.body.items as Array<{ label: string }>).map(
        (entry) => entry.label
      );
      expect(labels).toEqual(
        expect.arrayContaining([
          "Refund application submitted",
          "Refund application approved manually",
          "Recorded as paid outside OrderFlow"
        ])
      );
      expect(JSON.stringify(timeline.body)).not.toContain("777");
    }

    const detail = await authed(
      request(app).get(`/api/v1/orders/${fixture.id}`),
      staff
    );
    const order = StaffOrderSchema.parse(detail.body);
    expect(order.items.map((item) => item.id).sort()).toEqual(
      [...fixture.items].sort()
    );
    expect(order.lifecycle_status).toBe("DELIVERED");
  });
  it("5A-A11 no money-moving code path exists: the module never writes orders or payments, the payment adapter has no refund method, and only four refund routes exist (scenario 25)", () => {
    const root = join(import.meta.dirname, "..", "src");
    const module = readFileSync(
      join(root, "modules", "refunds", "index.ts"),
      "utf8"
    );
    expect(module).not.toMatch(/UPDATE\s+orders/i);
    expect(module).not.toMatch(/INSERT\s+INTO\s+(orders|payment_events)/i);
    expect(module).not.toMatch(
      /lifecycle\/index|payments\/index|payment-adapter|PaymentAdapter/
    );
    const adapterDirectory = join(root, "integrations", "payment");
    const adapters = readdirSync(adapterDirectory)
      .filter((name) => name.endsWith(".ts"))
      .map((name) => readFileSync(join(adapterDirectory, name), "utf8"))
      .join("\n");
    expect(adapters.length).toBeGreaterThan(0);
    expect(adapters).not.toMatch(/refund|payout|transfer/i);

    const routes = readFileSync(
      join(root, "http", "routes", "refunds.ts"),
      "utf8"
    );
    const declared = [
      ...routes.matchAll(/router\.(get|post|put|patch|delete)\(\s*"([^"]+)"/g)
    ].map((match) => `${match[1]?.toUpperCase()} ${match[2]}`);
    expect(declared.sort()).toEqual([
      "GET /refund-applications",
      "POST /orders/:id/refund-applications",
      "POST /refund-applications/:id/paid-outside",
      "POST /refund-applications/:id/review"
    ]);
    // No other route file mentions refunds, except the read-only report route
    // (Slice 5B), which may only declare GET routes.
    for (const file of readdirSync(join(root, "http", "routes"))) {
      if (file === "refunds.ts") continue;
      const source = readFileSync(join(root, "http", "routes", file), "utf8");
      if (file === "reports.ts") {
        const methods = [
          ...source.matchAll(/router\.(get|post|put|patch|delete)\(/g)
        ].map((match) => match[1]);
        expect(methods.length).toBeGreaterThan(0);
        expect(new Set(methods)).toEqual(new Set(["get"]));
        continue;
      }
      expect(source).not.toMatch(/refund/i);
    }
  });
});
