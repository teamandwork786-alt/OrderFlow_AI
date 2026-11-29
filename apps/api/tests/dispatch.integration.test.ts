import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import {
  CustomerOrderSchema,
  StaffOrderListSchema,
  StaffOrderSchema,
  TimelineSchema,
  TrackingStatusSchema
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
afterAll(async () => {
  await owner.end();
});

type Status = "PAID" | "PREPARING" | "DISPATCHED" | "CANCELLED";

interface Fixture {
  id: string;
  number: string;
  token: string;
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

async function customerId(): Promise<string> {
  const row = (
    await owner.query<{ id: string }>(
      `SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id
        WHERE ur.role_id = 'customer' ORDER BY u.oidc_subject LIMIT 1`
    )
  ).rows[0];
  if (!row) throw new Error("no customer user");
  return row.id;
}

/** A synthetic order in the given state with `done` checklist steps complete. */
async function fixtureOrder(options: {
  status?: Status;
  done?: number;
  storefront?: boolean;
  name?: string;
}): Promise<Fixture> {
  const status = options.status ?? "PREPARING";
  const token = randomBytes(16).toString("hex");
  const customer = options.storefront ? await customerId() : null;
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name,
       recipient_email, recipient_phone, delivery_address, lifecycle_status,
       payment_verified_at, subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, $2, $3, $4, $5, '+923001234567', 'House 1, Street 2, Lahore',
       'PAID', now() - interval '2 hours', 500, 0, 500)
     RETURNING id, order_number`,
    [
      token,
      options.storefront ? "STOREFRONT" : "MANUAL",
      customer,
      options.name ?? `DP ${randomUUID().slice(0, 6)}`,
      options.storefront ? "dp@example.test" : null
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("fixture order missing");
  const who = await anyUser();
  const done = options.done ?? (status === "PAID" ? 0 : 5);
  for (let step = 1; step <= 5; step += 1) {
    const complete = step <= done;
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $4::uuid END)`,
      [row.id, step, complete, who]
    );
  }
  if (status !== "PAID") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'PREPARING', order_version = 3 WHERE id = $1`,
      [row.id]
    );
  } else {
    await owner.query(`UPDATE orders SET order_version = 2 WHERE id = $1`, [
      row.id
    ]);
  }
  if (status === "DISPATCHED") {
    await owner.query(
      `INSERT INTO dispatches (order_id, tracking_number, dispatched_by) VALUES ($1, 'TRK-FIXED-1', $2)`,
      [row.id, who]
    );
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(),
              tracking_number = 'TRK-FIXED-1', order_version = 4 WHERE id = $1`,
      [row.id]
    );
  }
  if (status === "CANCELLED") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(), cancellation_reason = 'Test fixture' WHERE id = $1`,
      [row.id]
    );
  }
  return { id: row.id, number: row.order_number, token };
}

async function state(id: string) {
  const result = await owner.query<{
    lifecycle_status: string;
    order_version: number;
    tracking_number: string | null;
    dispatched_at: string | null;
    delivered_at: string | null;
    delivered_by: string | null;
    dispatches: number;
    audit: number;
  }>(
    `SELECT o.lifecycle_status, o.order_version, o.tracking_number, o.dispatched_at,
            o.delivered_at, o.delivered_by,
            (SELECT count(*)::int FROM dispatches d WHERE d.order_id = o.id) AS dispatches,
            (SELECT count(*)::int FROM audit_events a
              WHERE a.details ->> 'order_id' = o.id::text
                AND a.event_type IN ('ORDER_DISPATCHED', 'ORDER_DELIVERED')) AS audit
       FROM orders o WHERE o.id = $1`,
    [id]
  );
  const row = result.rows[0];
  if (!row) throw new Error("order missing");
  return row;
}

async function dispatch(
  session: TestSession | null,
  orderId: string,
  body: Record<string, unknown> = {}
) {
  const app = await createTestApp();
  const call = request(app).post(`/api/v1/orders/${orderId}/dispatch`);
  if (session)
    call.set("Cookie", session.cookie).set("X-CSRF-Token", session.csrfToken);
  return call.send({
    request_id: randomUUID(),
    expected_version: 3,
    tracking_number: "TRK-123456",
    ...body
  });
}

async function deliver(
  session: TestSession | null,
  orderId: string,
  body: Record<string, unknown> = {}
) {
  const app = await createTestApp();
  const call = request(app).post(`/api/v1/orders/${orderId}/deliver`);
  if (session)
    call.set("Cookie", session.cookie).set("X-CSRF-Token", session.csrfToken);
  return call.send({
    request_id: randomUUID(),
    expected_version: 4,
    ...body
  });
}

describe("Slice 2B dispatch", () => {
  it("2B-A01 dispatches a fully checked order once and records everything together (scenario 9)", async () => {
    const order = await fixtureOrder({});
    const session = await createSessionForRole("owner");
    const response = await dispatch(session, order.id, {
      tracking_number: "  TRK-123456  ",
      courier_name: "TCS"
    });
    expect(response.status).toBe(200);
    const detail = StaffOrderSchema.parse(response.body);
    expect(detail.lifecycle_status).toBe("DISPATCHED");
    expect(detail.tracking_number).toBe("TRK-123456");
    expect(detail.order_version).toBe(4);
    expect(detail.dispatched_at).not.toBeNull();

    const after = await state(order.id);
    expect(after).toMatchObject({
      lifecycle_status: "DISPATCHED",
      order_version: 4,
      tracking_number: "TRK-123456",
      dispatches: 1,
      audit: 1
    });
    const stored = await owner.query(
      `SELECT courier_name, dispatched_by FROM dispatches WHERE order_id = $1`,
      [order.id]
    );
    expect(stored.rows[0]?.courier_name).toBe("TCS");
    const audit = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events WHERE event_type = 'ORDER_DISPATCHED'
          AND details ->> 'order_id' = $1`,
      [order.id]
    );
    expect(Object.keys(audit.rows[0]?.details ?? {}).sort()).toEqual([
      "order_id",
      "order_number",
      "tracking_number"
    ]);
  });

  it("2B-A02 every precondition failure writes nothing", async () => {
    const session = await createSessionForRole("owner");
    const cases: Array<{
      fixture: Parameters<typeof fixtureOrder>[0];
      body?: Record<string, unknown>;
      status: number;
      code: string;
    }> = [
      {
        fixture: { status: "PAID", done: 0 },
        status: 409,
        code: "INVALID_LIFECYCLE",
        body: { expected_version: 2 }
      },
      { fixture: { done: 4 }, status: 409, code: "CHECKLIST_INCOMPLETE" },
      {
        fixture: { status: "CANCELLED", done: 5 },
        status: 409,
        code: "INVALID_LIFECYCLE"
      },
      {
        fixture: { status: "DISPATCHED" },
        status: 409,
        code: "ALREADY_DISPATCHED",
        body: { expected_version: 4 }
      }
    ];
    for (const entry of cases) {
      const order = await fixtureOrder(entry.fixture);
      const before = await state(order.id);
      const response = await dispatch(session, order.id, entry.body);
      expect(response.status).toBe(entry.status);
      expect(response.body.error.code).toBe(entry.code);
      expect(await state(order.id)).toEqual(before);
    }
    // An unpaid order is not even visible to staff; the Owner gets the state error.
    const unpaid = await owner.query<{ id: string }>(
      `INSERT INTO orders (public_token, source, recipient_name, recipient_phone, delivery_address,
         lifecycle_status, subtotal_pkr, delivery_charge_pkr, total_pkr)
       VALUES ($1, 'MANUAL', 'DP unpaid', '+923001234567', 'House 1, Street 2, Lahore',
         'PENDING_PAYMENT', 500, 0, 500) RETURNING id`,
      [randomBytes(16).toString("hex")]
    );
    const unpaidId = unpaid.rows[0]?.id ?? "";
    const response = await dispatch(session, unpaidId, { expected_version: 1 });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("INVALID_LIFECYCLE");
  });

  it("2B-A03 only dispatch.create holders can dispatch; staff outside scope get 404; unknown ids 404", async () => {
    const order = await fixtureOrder({});
    const app = await createTestApp();
    expect((await dispatch(null, order.id)).status).toBe(401);
    for (const role of [
      "staff_full",
      "staff_picker_packer",
      "staff_inspector",
      "cap_report",
      "customer"
    ]) {
      const session = await createSessionForRole(role);
      expect((await dispatch(session, order.id)).status).toBe(403);
    }
    const owner1 = await createSessionForRole("owner");
    const noCsrf = await request(app)
      .post(`/api/v1/orders/${order.id}/dispatch`)
      .set("Cookie", owner1.cookie)
      .send({
        request_id: randomUUID(),
        expected_version: 3,
        tracking_number: "TRK-123456"
      });
    expect(noCsrf.status).toBe(403);
    expect((await state(order.id)).dispatches).toBe(0);

    const unknown = await dispatch(owner1, randomUUID());
    expect(unknown.status).toBe(404);
    expect((await dispatch(owner1, "not-an-id")).status).toBe(404);

    // Admin and the dispatch capability can dispatch.
    const admin = await createSessionForRole("admin");
    expect((await dispatch(admin, order.id)).status).toBe(200);
    const second = await fixtureOrder({});
    const capability = await createSessionForRole("cap_dispatch");
    expect((await dispatch(capability, second.id)).status).toBe(200);
  });

  it("2B-A04 a stale expected_version returns 409 and writes nothing (scenario 10)", async () => {
    const order = await fixtureOrder({});
    const session = await createSessionForRole("owner");
    const before = await state(order.id);
    const response = await dispatch(session, order.id, { expected_version: 2 });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("ORDER_VERSION_CONFLICT");
    expect(await state(order.id)).toEqual(before);
  });

  it("2B-A05 the same request_id replays; a different payload under it conflicts (scenario 11)", async () => {
    const order = await fixtureOrder({});
    const session = await createSessionForRole("owner");
    const requestId = randomUUID();
    const first = await dispatch(session, order.id, { request_id: requestId });
    const replay = await dispatch(session, order.id, { request_id: requestId });
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    const conflict = await dispatch(session, order.id, {
      request_id: requestId,
      tracking_number: "TRK-OTHER-1"
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    const after = await state(order.id);
    expect(after.dispatches).toBe(1);
    expect(after.audit).toBe(1);
    expect(after.tracking_number).toBe("TRK-123456");
    // A different request id after success is a plain double dispatch.
    const again = await dispatch(session, order.id, { expected_version: 4 });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_DISPATCHED");
  });

  it("2B-A06 two simultaneous dispatches: exactly one succeeds (scenario 12)", async () => {
    const order = await fixtureOrder({});
    const session = await createSessionForRole("owner");
    const results = await Promise.all([
      dispatch(session, order.id, { tracking_number: "TRK-AAAAAA" }),
      dispatch(session, order.id, { tracking_number: "TRK-BBBBBB" })
    ]);
    const codes = results.map((r) => r.status).sort();
    expect(codes).toEqual([200, 409]);
    const after = await state(order.id);
    expect(after.dispatches).toBe(1);
    expect(after.audit).toBe(1);
    expect(after.order_version).toBe(4);
  });

  it("2B-A07 tracking number boundaries: 5 and 31 characters and bad punctuation are refused (scenario 13)", async () => {
    const session = await createSessionForRole("owner");
    const refused = [
      "ABCDE",
      "A".repeat(31),
      "TRK 12345",
      "TRK_12345",
      "TRK.12345",
      "TRK/12345",
      "   ",
      ""
    ];
    for (const value of refused) {
      const order = await fixtureOrder({});
      const before = await state(order.id);
      const response = await dispatch(session, order.id, {
        tracking_number: value
      });
      expect(response.status, value).toBe(400);
      expect(["INVALID_TRACKING", "VALIDATION_FAILED"]).toContain(
        response.body.error.code
      );
      expect(await state(order.id)).toEqual(before);
    }
    for (const value of ["ABCDEF", "a".repeat(30), "123456", "TRK-12-34"]) {
      const order = await fixtureOrder({});
      const response = await dispatch(session, order.id, {
        tracking_number: value
      });
      expect(response.status, value).toBe(200);
      expect(response.body.tracking_number).toBe(value);
    }
    const order = await fixtureOrder({});
    const long = await dispatch(session, order.id, {
      courier_name: "C".repeat(51)
    });
    expect(long.status).toBe(400);
    const missing = await dispatch(session, order.id, {
      request_id: undefined
    });
    expect(missing.status).toBe(400);
    expect((await state(order.id)).dispatches).toBe(0);
  });

  it("2B-A08 the checklist is locked after dispatch (scenario 8)", async () => {
    const order = await fixtureOrder({});
    const session = await createSessionForRole("owner");
    expect((await dispatch(session, order.id)).status).toBe(200);
    const app = await createTestApp();
    for (const action of ["undo", "complete"] as const) {
      const response = await request(app)
        .post(`/api/v1/orders/${order.id}/checklist/5/${action}`)
        .set("Cookie", session.cookie)
        .set("X-CSRF-Token", session.csrfToken)
        .send({ request_id: randomUUID(), checklist_epoch: 0 });
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("INVALID_LIFECYCLE");
    }
    const steps = await owner.query(
      `SELECT count(*)::int AS done FROM checklist_steps WHERE order_id = $1 AND is_completed`,
      [order.id]
    );
    expect(steps.rows[0]?.done).toBe(5);
  });
});

describe("Slice 2B delivery", () => {
  it("2B-A09 delivery is permanent and a repeat is harmless (scenario 14)", async () => {
    const order = await fixtureOrder({ status: "DISPATCHED" });
    const session = await createSessionForRole("owner");
    const requestId = randomUUID();
    const first = await deliver(session, order.id, {
      request_id: requestId,
      note: "Left with the guard"
    });
    expect(first.status).toBe(200);
    const detail = StaffOrderSchema.parse(first.body);
    expect(detail.lifecycle_status).toBe("DELIVERED");
    expect(detail.delivered_at).not.toBeNull();
    expect(detail.order_version).toBe(5);
    expect(detail.exception_notes.map((note) => note.body)).toContain(
      "Left with the guard"
    );

    const replay = await deliver(session, order.id, {
      request_id: requestId,
      note: "Left with the guard"
    });
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    const conflict = await deliver(session, order.id, {
      request_id: requestId,
      note: "Different"
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");

    // A fresh request id on a delivered order returns the existing result.
    const repeat = await deliver(session, order.id, { expected_version: 4 });
    expect(repeat.status).toBe(200);
    expect(repeat.body.delivered_at).toBe(detail.delivered_at);
    const after = await state(order.id);
    expect(after.audit).toBe(1);
    expect(after.order_version).toBe(5);
    const notes = await owner.query(
      `SELECT count(*)::int AS total FROM order_notes WHERE order_id = $1`,
      [order.id]
    );
    expect(notes.rows[0]?.total).toBe(1);
  });

  it("2B-A10 delivery needs a dispatched order, the right permission, a current version and a short note", async () => {
    const session = await createSessionForRole("owner");
    const prepared = await fixtureOrder({});
    const early = await deliver(session, prepared.id, { expected_version: 3 });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe("INVALID_LIFECYCLE");

    const order = await fixtureOrder({ status: "DISPATCHED" });
    expect((await deliver(null, order.id)).status).toBe(401);
    for (const role of ["staff_full", "cap_dispatch", "customer"]) {
      expect(
        (await deliver(await createSessionForRole(role), order.id)).status
      ).toBe(403);
    }
    const stale = await deliver(session, order.id, { expected_version: 3 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("ORDER_VERSION_CONFLICT");
    const longNote = await deliver(session, order.id, {
      note: "N".repeat(201)
    });
    expect(longNote.status).toBe(400);
    expect((await state(order.id)).lifecycle_status).toBe("DISPATCHED");

    const noCsrf = await request(await createTestApp())
      .post(`/api/v1/orders/${order.id}/deliver`)
      .set("Cookie", session.cookie)
      .send({ request_id: randomUUID(), expected_version: 4 });
    expect(noCsrf.status).toBe(403);

    expect(
      (await deliver(await createSessionForRole("cap_delivery"), order.id))
        .status
    ).toBe(200);
    const another = await fixtureOrder({ status: "DISPATCHED" });
    expect(
      (await deliver(await createSessionForRole("admin"), another.id)).status
    ).toBe(200);
  });
});

describe("Slice 2B reads", () => {
  it("2B-A11 the timeline shows dispatch and delivery; staff can search by exact tracking number; views and rows show it", async () => {
    const order = await fixtureOrder({});
    const tracking = `TRK-${randomUUID().slice(0, 8)}`;
    const session = await createSessionForRole("owner");
    expect(
      (await dispatch(session, order.id, { tracking_number: tracking })).status
    ).toBe(200);
    expect((await deliver(session, order.id)).status).toBe(200);

    const app = await createTestApp();
    const timeline = TimelineSchema.parse(
      (
        await request(app)
          .get(`/api/v1/orders/${order.id}/timeline`)
          .set("Cookie", session.cookie)
      ).body
    );
    const kinds = timeline.items.map((item) => item.kind);
    expect(kinds).toContain("ORDER_DISPATCHED");
    expect(kinds.indexOf("ORDER_DISPATCHED")).toBeLessThan(
      kinds.indexOf("ORDER_DELIVERED")
    );
    expect(
      timeline.items.find((item) => item.kind === "ORDER_DISPATCHED")?.label
    ).toContain(tracking);

    const staff = await createSessionForRole("staff_full");
    const search = async (q: string, view = "completed") =>
      StaffOrderListSchema.parse(
        (
          await request(app)
            .get("/api/v1/orders")
            .query({ q, view })
            .set("Cookie", staff.cookie)
        ).body
      );
    const hit = await search(tracking);
    expect(hit.items.map((row) => row.id)).toEqual([order.id]);
    expect(hit.items[0]?.tracking_number).toBe(tracking);
    expect((await search(tracking.toLowerCase())).items).toHaveLength(0);
    expect((await search(tracking.slice(0, 8))).items).toHaveLength(0);
    expect((await search(tracking, "pending")).items).toHaveLength(0);
  });

  it("2B-A12 the customer sees the tracking number on My order and the status link, and only after dispatch", async () => {
    const order = await fixtureOrder({ storefront: true });
    const customer = await createSessionForRole("customer");
    const app = await createTestApp();
    const mine = async () =>
      CustomerOrderSchema.parse(
        (
          await request(app)
            .get(`/api/v1/my/orders/${order.number}`)
            .set("Cookie", customer.cookie)
        ).body
      );
    const status = async () =>
      TrackingStatusSchema.parse(
        (
          await request(app)
            .get(`/api/v1/storefront/orders/${order.number}`)
            .query({ token: order.token })
        ).body
      );
    expect((await mine()).tracking_number).toBeNull();
    expect((await status()).tracking_number).toBeNull();

    const session = await createSessionForRole("owner");
    expect(
      (await dispatch(session, order.id, { tracking_number: "TRK-CUST-77" }))
        .status
    ).toBe(200);
    expect((await mine()).tracking_number).toBe("TRK-CUST-77");
    const tracked = await status();
    expect(tracked.tracking_number).toBe("TRK-CUST-77");
    expect(tracked.lifecycle_status).toBe("DISPATCHED");
    expect(tracked.dispatched_at).not.toBeNull();
    // Still no staff-only data in either view.
    const text = JSON.stringify(
      (
        await request(app)
          .get(`/api/v1/my/orders/${order.number}`)
          .set("Cookie", customer.cookie)
      ).body
    );
    for (const forbidden of [
      "public_token",
      "customer_user_id",
      "checklist",
      "audit",
      "courier"
    ]) {
      expect(text).not.toContain(forbidden);
    }
    const wrongToken = await request(app)
      .get(`/api/v1/storefront/orders/${order.number}`)
      .query({ token: "0".repeat(32) });
    expect(wrongToken.status).toBe(404);
  });
});
