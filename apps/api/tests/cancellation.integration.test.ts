import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AttentionSummarySchema,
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

type App = Awaited<ReturnType<typeof createTestApp>>;

const owner = new Pool({
  connectionString: requireDatabaseUrl("IDENTITY_TEST_DATABASE_OWNER_URL")
});

let app: App;

beforeAll(async () => {
  app = await createTestApp();
  // Synthetic requests left open by earlier runs would crowd the Owner's lists.
  await owner.query(
    `UPDATE address_change_requests
        SET status = 'VOID', decided_by = (SELECT id FROM users ORDER BY created_at LIMIT 1), decided_at = now()
      WHERE status = 'OPEN'`
  );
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

interface Customer {
  id: string;
  session: TestSession;
}

async function customer(): Promise<Customer> {
  const { prisma } = await import("../src/db/prisma.js");
  const unique = randomUUID();
  const user = await prisma.user.create({
    data: {
      oidcSubject: `slice-4b-${unique}`,
      name: "Slice 4B customer",
      email: `slice-4b-${unique}@example.test`,
      userRoles: { create: { roleId: "customer" } }
    },
    select: { id: true }
  });
  return { id: user.id, session: await createSessionForUser(user.id) };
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
}

/** A synthetic order in `status`, `done` checklist steps complete, paid `paidHoursAgo` hours ago. */
async function fixtureOrder(
  options: {
    owned?: Customer;
    status?: Status;
    done?: number;
    paidHoursAgo?: number;
    productId?: string;
  } = {}
): Promise<Fixture> {
  const status = options.status ?? "PAID";
  const done =
    status === "PREPARING"
      ? Math.max(1, options.done ?? 1)
      : (options.done ?? 0);
  const paid = status !== "PENDING_PAYMENT" && status !== "CANCELLED";
  const insertStatus =
    status === "PREPARING" || status === "DISPATCHED" || status === "DELIVERED"
      ? "PAID"
      : status;
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name, recipient_phone,
       recipient_email, delivery_address, lifecycle_status, payment_verified_at, payment_method,
       payment_reference, payment_confirmed_by, subtotal_pkr, delivery_charge_pkr, total_pkr, cancelled_at, cancellation_reason)
     VALUES ($1, $2, $3, $4, '+923001234567', 'amna@example.test', 'House 1, Street 2, Gulberg III, Lahore',
       $5::text, CASE WHEN $6::boolean THEN now() - make_interval(hours => $7::int) END,
       CASE WHEN $6::boolean THEN 'BANK_TRANSFER' END, CASE WHEN $6::boolean THEN 'TX-4B-FIXTURE' END,
       CASE WHEN $6::boolean THEN $8::uuid END,
       500, 0, 500,
       CASE WHEN $5::text = 'CANCELLED' THEN now() END,
       CASE WHEN $5::text = 'CANCELLED' THEN 'Test fixture' END)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      options.owned ? "STOREFRONT" : "MANUAL",
      options.owned?.id ?? null,
      `Cancel ${randomUUID().slice(0, 6)}`,
      insertStatus,
      paid,
      options.paidHoursAgo ?? 0,
      await anyUser()
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("fixture order missing");
  const who = await anyUser();
  const finished = status === "DISPATCHED" || status === "DELIVERED";
  for (let step = 1; step <= 5; step += 1) {
    const complete = step <= done || finished;
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $4::uuid END)`,
      [row.id, step, complete, who]
    );
  }
  if (done > 0 || finished) {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
      [row.id]
    );
  }
  if (finished) {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(), tracking_number = 'TRK-4B-0001' WHERE id = $1`,
      [row.id]
    );
  }
  if (status === "DELIVERED") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DELIVERED', delivered_at = now(), delivered_by = $2 WHERE id = $1`,
      [row.id, who]
    );
  }
  if (options.productId) {
    await owner.query(
      `INSERT INTO order_items (order_id, product_id, product_title, product_sku,
         quantity, unit_price_pkr, line_total_pkr)
       SELECT $1, id, title, sku, 1, 500, 500 FROM products WHERE id = $2`,
      [row.id, options.productId]
    );
  }
  return { id: row.id, number: row.order_number };
}

async function orderRow(orderId: string) {
  const result = await owner.query<{
    lifecycle_status: string;
    order_version: number;
    cancelled_at: Date | null;
    cancellation_reason: string | null;
    flag: boolean;
    payment_reference: string | null;
    payment_method: string | null;
    total_pkr: string;
    done: number;
  }>(
    `SELECT lifecycle_status, order_version, cancelled_at, cancellation_reason,
            has_pending_address_request AS flag, payment_reference, payment_method, total_pkr,
            (SELECT count(*)::int FROM checklist_steps c WHERE c.order_id = o.id AND c.is_completed) AS done
       FROM orders o WHERE id = $1`,
    [orderId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("order missing");
  return row;
}

async function auditEvents(orderId: string, type: string) {
  const result = await owner.query<{ details: Record<string, unknown> }>(
    `SELECT details FROM audit_events WHERE event_type = $1 AND details ->> 'order_id' = $2 ORDER BY created_at`,
    [type, orderId]
  );
  return result.rows.map((row) => row.details);
}

function cancel(
  session: TestSession | null,
  orderId: string,
  body: Record<string, unknown>,
  csrf = true
) {
  return authed(
    request(app).post(`/api/v1/orders/${orderId}/cancel`),
    session,
    csrf
  ).send({
    request_id: randomUUID(),
    reason: "Customer changed their mind",
    ...body
  });
}

const ADDRESS = "Flat 4B, Block 7, Clifton, Karachi 75600";

function fileAddressRequest(shopper: Customer, orderNumber: string) {
  return authed(
    request(app).post("/api/v1/my/address-change-requests"),
    shopper.session
  ).send({
    request_id: randomUUID(),
    order_number: orderNumber,
    proposed_address: ADDRESS
  });
}

async function version(orderId: string): Promise<number> {
  return (await orderRow(orderId)).order_version;
}

describe("Slice 4B cancellation and Needs attention", () => {
  it("4B-A01 an Owner or Admin cancels from PENDING_PAYMENT, PAID and PREPARING; reason and time are kept; no money moves (scenarios 15, 52)", async () => {
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    const cases: Array<[Status, number, TestSession]> = [
      ["PENDING_PAYMENT", 0, ownerSession],
      ["PAID", 0, adminSession],
      ["PREPARING", 2, ownerSession],
      ["PREPARING", 2, adminSession]
    ];
    for (const [status, steps, session] of cases) {
      const order = await fixtureOrder({ status, done: steps });
      const before = await orderRow(order.id);
      const response = await cancel(session, order.id, {
        expected_version: before.order_version,
        reason: "  Customer asked to cancel by phone  "
      });
      expect(response.status).toBe(200);
      const detail = StaffOrderSchema.parse(response.body);
      expect(detail.lifecycle_status).toBe("CANCELLED");
      expect(detail.cancellation_reason).toBe(
        "Customer asked to cancel by phone"
      );
      expect(detail.cancelled_at).not.toBeNull();
      expect(detail.order_version).toBe(before.order_version + 1);

      const after = await orderRow(order.id);
      expect(after.lifecycle_status).toBe("CANCELLED");
      expect(after.cancelled_at).not.toBeNull();
      // Cancelling moves no money and leaves the payment record alone.
      expect(after.total_pkr).toBe(before.total_pkr);
      expect(after.payment_method).toBe(before.payment_method);
      expect(after.payment_reference).toBe(before.payment_reference);
      // Checklist progress is kept as history; the order is simply closed.
      expect(after.done).toBe(before.done);

      const events = await auditEvents(order.id, "ORDER_CANCELLED");
      expect(events).toEqual([
        {
          order_id: order.id,
          order_number: order.number,
          from_status: status
        }
      ]);
      // The reason is free text and never goes into the audit trail.
      expect(JSON.stringify(events)).not.toContain("phone");

      const timeline = await authed(
        request(app).get(`/api/v1/orders/${order.id}/timeline`),
        session
      );
      expect(timeline.status).toBe(200);
      expect(
        timeline.body.items.map((item: { label: string }) => item.label)
      ).toContain("Cancelled");
    }
  });

  it("4B-A02 who may cancel: only order.cancel holders, with CSRF; the body is validated", async () => {
    const order = await fixtureOrder({ status: "PAID" });
    const v = await version(order.id);
    expect((await cancel(null, order.id, { expected_version: v })).status).toBe(
      401
    );
    for (const role of [
      "staff_full",
      "staff_picker_packer",
      "staff_inspector"
    ]) {
      const session = await createSessionForRole(role);
      const response = await cancel(session, order.id, { expected_version: v });
      expect(response.status).toBe(403);
    }
    const shopper = await customer();
    expect(
      (await cancel(shopper.session, order.id, { expected_version: v })).status
    ).toBe(403);
    const ownerSession = await createSessionForRole("owner");
    expect(
      (await cancel(ownerSession, order.id, { expected_version: v }, false))
        .status
    ).toBe(403);
    expect((await orderRow(order.id)).lifecycle_status).toBe("PAID");

    const bad: Array<Record<string, unknown>> = [
      { expected_version: v, reason: "" },
      { expected_version: v, reason: "   " },
      { expected_version: v, reason: "x".repeat(201) },
      { expected_version: 0 },
      { expected_version: "1" },
      { expected_version: v, request_id: "not-a-uuid" },
      { expected_version: v, extra: "no" }
    ];
    for (const body of bad) {
      const response = await cancel(ownerSession, order.id, body);
      expect(response.status).toBe(400);
    }
    const missingReason = await authed(
      request(app).post(`/api/v1/orders/${order.id}/cancel`),
      ownerSession
    ).send({ request_id: randomUUID(), expected_version: v });
    expect(missingReason.status).toBe(400);
    expect(
      (await cancel(ownerSession, randomUUID(), { expected_version: 1 })).status
    ).toBe(404);
    expect(
      (await cancel(ownerSession, "not-an-id", { expected_version: 1 })).status
    ).toBe(404);
    expect((await orderRow(order.id)).lifecycle_status).toBe("PAID");

    const ok = await cancel(ownerSession, order.id, {
      expected_version: v,
      reason: "x".repeat(200)
    });
    expect(ok.status).toBe(200);
  });

  it("4B-A03 never after dispatch, and CANCELLED is terminal (scenario 15)", async () => {
    const ownerSession = await createSessionForRole("owner");
    for (const status of ["DISPATCHED", "DELIVERED"] as const) {
      const order = await fixtureOrder({ status });
      const before = await orderRow(order.id);
      const response = await cancel(ownerSession, order.id, {
        expected_version: before.order_version
      });
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe("INVALID_LIFECYCLE");
      const after = await orderRow(order.id);
      expect(after.lifecycle_status).toBe(status);
      expect(after.cancelled_at).toBeNull();
      expect(after.order_version).toBe(before.order_version);
    }

    const order = await fixtureOrder({ status: "PREPARING", done: 3 });
    const first = await cancel(ownerSession, order.id, {
      expected_version: await version(order.id)
    });
    expect(first.status).toBe(200);
    const done = await orderRow(order.id);
    // A second cancel (new request id), a checklist action and a dispatch all fail.
    const again = await cancel(ownerSession, order.id, {
      expected_version: done.order_version
    });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("INVALID_LIFECYCLE");
    const step = await authed(
      request(app).post(`/api/v1/orders/${order.id}/checklist/4/complete`),
      ownerSession
    ).send({ request_id: randomUUID(), checklist_epoch: 0 });
    expect([404, 409]).toContain(step.status);
    const dispatch = await authed(
      request(app).post(`/api/v1/orders/${order.id}/dispatch`),
      ownerSession
    ).send({
      request_id: randomUUID(),
      expected_version: done.order_version,
      tracking_number: "TRK-4B-9999"
    });
    expect([404, 409]).toContain(dispatch.status);
    const after = await orderRow(order.id);
    expect(after.lifecycle_status).toBe("CANCELLED");
    expect(after.order_version).toBe(done.order_version);
    expect(after.done).toBe(3);

    // The database enforces it too: no way out of CANCELLED, no change of the reason.
    await expect(
      owner.query(
        `UPDATE orders SET lifecycle_status = 'PAID', cancelled_at = NULL, cancellation_reason = NULL WHERE id = $1`,
        [order.id]
      )
    ).rejects.toThrow(/not allowed|set-once/);
    await expect(
      owner.query(
        `UPDATE orders SET cancellation_reason = 'Edited later' WHERE id = $1`,
        [order.id]
      )
    ).rejects.toThrow(/set-once/);
  });

  it("4B-A04 a repeat is safe and a stale version conflicts", async () => {
    const ownerSession = await createSessionForRole("owner");
    const order = await fixtureOrder({ status: "PAID" });
    const v = await version(order.id);
    const requestId = randomUUID();
    const first = await cancel(ownerSession, order.id, {
      request_id: requestId,
      expected_version: v,
      reason: "Duplicate order"
    });
    expect(first.status).toBe(200);
    const replay = await cancel(ownerSession, order.id, {
      request_id: requestId,
      expected_version: v,
      reason: "Duplicate order"
    });
    expect(replay.status).toBe(200);
    expect(replay.body.lifecycle_status).toBe("CANCELLED");
    expect(await auditEvents(order.id, "ORDER_CANCELLED")).toHaveLength(1);
    expect(await version(order.id)).toBe(v + 1);
    const different = await cancel(ownerSession, order.id, {
      request_id: requestId,
      expected_version: v,
      reason: "A different reason"
    });
    expect(different.status).toBe(409);
    expect(different.body.error.code).toBe("IDEMPOTENCY_CONFLICT");

    const stale = await fixtureOrder({ status: "PAID" });
    const current = await version(stale.id);
    const conflict = await cancel(ownerSession, stale.id, {
      expected_version: current + 5
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("ORDER_VERSION_CONFLICT");
    expect(conflict.body.error.current_version).toBe(current);
    expect((await orderRow(stale.id)).lifecycle_status).toBe("PAID");
  });

  it("4B-A05 cancelling voids an open address request and clears the flag, even with steps done (scenario 52)", async () => {
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    for (const [session, done] of [
      [ownerSession, 0],
      [adminSession, 2]
    ] as const) {
      const shopper = await customer();
      const order = await fixtureOrder({
        owned: shopper,
        status: done > 0 ? "PREPARING" : "PAID",
        done
      });
      expect((await fileAddressRequest(shopper, order.number)).status).toBe(
        201
      );
      expect((await orderRow(order.id)).flag).toBe(true);
      const requestRow = (
        await owner.query<{ id: string }>(
          `SELECT id FROM address_change_requests WHERE order_id = $1 AND status = 'OPEN'`,
          [order.id]
        )
      ).rows[0];
      expect(requestRow).toBeDefined();
      const v = await version(order.id);
      const response = await cancel(session, order.id, {
        expected_version: v,
        reason: "Address could not be confirmed"
      });
      expect(response.status).toBe(200);
      const state = await orderRow(order.id);
      expect(state.lifecycle_status).toBe("CANCELLED");
      expect(state.flag).toBe(false);
      const closed = (
        await owner.query<{
          status: string;
          decided_by: string | null;
          decided_at: Date | null;
          decision_reason: string | null;
        }>(
          `SELECT status, decided_by, decided_at, decision_reason FROM address_change_requests WHERE id = $1`,
          [requestRow?.id]
        )
      ).rows[0];
      expect(closed?.status).toBe("VOID");
      expect(closed?.decided_by).not.toBeNull();
      expect(closed?.decided_at).not.toBeNull();
      expect(await auditEvents(order.id, "ADDRESS_CHANGE_VOIDED")).toEqual([
        {
          order_id: order.id,
          order_number: order.number,
          request_id: requestRow?.id
        }
      ]);
      // No address is stored in the audit trail.
      expect(
        JSON.stringify(await auditEvents(order.id, "ADDRESS_CHANGE_VOIDED"))
      ).not.toContain("Clifton");

      // Nothing is left to apply, and the open list no longer holds it.
      const apply = await authed(
        request(app).post(
          `/api/v1/orders/${order.id}/address-change-requests/${requestRow?.id}/apply`
        ),
        ownerSession
      ).send({
        request_id: randomUUID(),
        expected_version: state.order_version
      });
      expect(apply.status).toBe(409);
      // The cancelled order is refused first; the request itself is closed too.
      expect(apply.body.error.code).toBe("INVALID_LIFECYCLE");
      const open = await authed(
        request(app).get(
          "/api/v1/address-change-requests?status=OPEN&page_size=100"
        ),
        ownerSession
      );
      expect(
        open.body.items.map((item: { order_id: string }) => item.order_id)
      ).not.toContain(order.id);
      const history = await authed(
        request(app).get(`/api/v1/orders/${order.id}/address-change-requests`),
        ownerSession
      );
      expect(history.body.items[0].status).toBe("VOID");

      // The customer sees a closed request, cannot ask again, and never sees the reason.
      const mine = await authed(
        request(app).get(`/api/v1/my/orders/${order.number}`),
        shopper.session
      );
      const customerView = CustomerOrderSchema.parse(mine.body);
      expect(customerView.lifecycle_status).toBe("CANCELLED");
      expect(customerView.address_request?.status).toBe("VOID");
      expect(customerView.address_change_allowed).toBe(false);
      expect(JSON.stringify(mine.body)).not.toContain("could not be confirmed");
      expect(JSON.stringify(mine.body)).not.toContain("cancellation");
      const again = await fileAddressRequest(shopper, order.number);
      expect(again.status).toBe(409);
    }
  });

  it("4B-A06 a cancel and a checklist action never interleave (concurrency)", async () => {
    const ownerSession = await createSessionForRole("owner");
    const staff = await createSessionForRole("staff_full");
    for (let round = 0; round < 4; round += 1) {
      const order = await fixtureOrder({ status: "PAID" });
      const v = await version(order.id);
      const [cancelled, checked] = await Promise.all([
        cancel(ownerSession, order.id, { expected_version: v }),
        authed(
          request(app).post(`/api/v1/orders/${order.id}/checklist/1/complete`),
          staff
        ).send({ request_id: randomUUID(), checklist_epoch: 0 })
      ]);
      const state = await orderRow(order.id);
      if (checked.status === 200) {
        // The step committed first, so the version moved and the cancel is stale.
        expect(cancelled.status).toBe(409);
        expect(cancelled.body.error.code).toBe("ORDER_VERSION_CONFLICT");
        expect(state.lifecycle_status).toBe("PREPARING");
        expect(state.done).toBe(1);
      } else {
        expect(cancelled.status).toBe(200);
        expect([404, 409]).toContain(checked.status);
        expect(state.lifecycle_status).toBe("CANCELLED");
        expect(state.done).toBe(0);
      }
    }
  });

  it("4B-A07 who sees a cancelled order: the Cancelled view is for Owner and Admin; staff only a historic one they worked (scenario 15)", async () => {
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    const staff = await createSessionForRole("staff_full", 0);
    const other = await createSessionForRole("staff_picker_packer", 0);
    const order = await fixtureOrder({ status: "PAID" });
    // staff_full completes step 1, then the Owner cancels.
    const step = await authed(
      request(app).post(`/api/v1/orders/${order.id}/checklist/1/complete`),
      staff
    ).send({ request_id: randomUUID(), checklist_epoch: 0 });
    expect(step.status).toBe(200);
    const untouched = await fixtureOrder({ status: "PAID" });
    for (const target of [order, untouched]) {
      expect(
        (
          await cancel(ownerSession, target.id, {
            expected_version: await version(target.id),
            reason: "Out of the colour requested"
          })
        ).status
      ).toBe(200);
    }
    for (const session of [ownerSession, adminSession]) {
      const list = StaffOrderListSchema.parse(
        (
          await authed(
            request(app).get(`/api/v1/orders?view=cancelled&q=${order.number}`),
            session
          )
        ).body
      );
      expect(list.items.map((row) => row.order_number)).toEqual([order.number]);
      expect(list.items[0]?.lifecycle_status).toBe("CANCELLED");
      const detail = StaffOrderSchema.parse(
        (await authed(request(app).get(`/api/v1/orders/${order.id}`), session))
          .body
      );
      expect(detail.cancellation_reason).toBe("Out of the colour requested");
    }
    // Staff have no Cancelled view.
    const denied = await authed(
      request(app).get(`/api/v1/orders?view=cancelled&q=${order.number}`),
      staff
    );
    if (denied.status === 200) {
      expect(denied.body.items).toEqual([]);
    } else {
      expect(denied.status).toBe(403);
    }
    // They can open a cancelled order only if they worked on it.
    expect(
      (await authed(request(app).get(`/api/v1/orders/${order.id}`), staff))
        .status
    ).toBe(200);
    expect(
      (await authed(request(app).get(`/api/v1/orders/${untouched.id}`), staff))
        .status
    ).toBe(404);
    expect(
      (await authed(request(app).get(`/api/v1/orders/${order.id}`), other))
        .status
    ).toBe(404);
  });

  it("4B-A08 the Needs attention groups: the right orders for the right roles, and a cancel removes an order from them (scenarios 41, 52)", async () => {
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    const staff = await createSessionForRole("staff_full");
    const shopper = await customer();

    // 1 payment issue: unpaid order whose latest payment event was rejected.
    const payment = await fixtureOrder({ status: "PENDING_PAYMENT" });
    await owner.query(
      `INSERT INTO payment_events (provider, provider_event_id, order_id, amount, currency, status, reason)
       VALUES ('mock', $1, $2, 1, 'PKR', 'REJECTED', 'AMOUNT_MISMATCH')`,
      [`evt-4b-${randomUUID()}`, payment.id]
    );
    // 2 offline conflict: a rejected offline item nobody has reviewed.
    const offline = await fixtureOrder({ status: "PAID" });
    await owner.query(
      `INSERT INTO audit_events (event_type, actor_type, actor_id, details, correlation_id)
       VALUES ('OFFLINE_ACTION_REJECTED', 'USER', $1, $2::jsonb, $3)`,
      [
        await anyUser(),
        JSON.stringify({
          item_type: "CHECKLIST_COMPLETE",
          order_id: offline.id,
          code: "ORDER_VERSION_CONFLICT"
        }),
        randomUUID()
      ]
    );
    // 3 overdue: paid long ago, nothing started.
    const overdue = await fixtureOrder({ status: "PAID", paidHoursAgo: 30 });
    // 4 address change: an open request.
    const address = await fixtureOrder({ owned: shopper, status: "PAID" });
    expect((await fileAddressRequest(shopper, address.number)).status).toBe(
      201
    );
    // 5 stock issue: a paid order with an out-of-stock product.
    const product = (
      await owner.query<{ id: string }>(
        `INSERT INTO products (sku, title, description, category, finish,
           dimensions_cm, dimensions_in, price_pkr, availability)
         VALUES ($1, 'Group test piece', 'Needs attention test', 'Wall Art', 'Matte', '30 x 30', '11.8 x 11.8', 500.00, 'OUT_OF_STOCK')
         RETURNING id`,
        [`T4B-${randomUUID().slice(0, 8)}`]
      )
    ).rows[0]?.id;
    const stock = await fixtureOrder({ status: "PAID", productId: product });
    // A control order in no group.
    const calm = await fixtureOrder({ status: "PAID" });

    const expectations: Array<[Fixture, string[]]> = [
      [payment, ["PAYMENT_ISSUE"]],
      [offline, ["OFFLINE_CONFLICT"]],
      [overdue, ["SLA_OVERDUE"]],
      [address, ["ADDRESS_CHANGE_REQUEST"]],
      [stock, ["STOCK_ISSUE"]],
      [calm, []]
    ];
    const groupOrder = [
      "PAYMENT_ISSUE",
      "OFFLINE_CONFLICT",
      "SLA_OVERDUE",
      "ADDRESS_CHANGE_REQUEST",
      "STOCK_ISSUE"
    ];

    for (const session of [ownerSession, adminSession]) {
      const summary = AttentionSummarySchema.parse(
        (await authed(request(app).get("/api/v1/orders/attention"), session))
          .body
      );
      // All five groups, in the PRD order, each with at least our order in it.
      expect(summary.groups.map((group) => group.reason)).toEqual(groupOrder);
      for (const group of summary.groups) {
        expect(group.count).toBeGreaterThanOrEqual(1);
      }
      for (const [order, reasons] of expectations) {
        const one = StaffOrderListSchema.parse(
          (
            await authed(
              request(app).get(
                `/api/v1/orders?view=pending&q=${order.number}&reason=${reasons[0] ?? "SLA_OVERDUE"}`
              ),
              session
            )
          ).body
        );
        if (reasons.length === 0) {
          expect(one.items).toEqual([]);
        } else {
          expect(one.items.map((row) => row.order_number)).toEqual([
            order.number
          ]);
          expect(one.items[0]?.attention_reasons).toEqual(reasons);
        }
        // The order is in no other group.
        for (const reason of groupOrder.filter((r) => !reasons.includes(r))) {
          const none = StaffOrderListSchema.parse(
            (
              await authed(
                request(app).get(
                  `/api/v1/orders?q=${order.number}&reason=${reason}`
                ),
                session
              )
            ).body
          );
          expect(none.items).toEqual([]);
        }
      }
    }

    // Staff see only the overdue group, and no other reasons on any row.
    const staffSummary = AttentionSummarySchema.parse(
      (await authed(request(app).get("/api/v1/orders/attention"), staff)).body
    );
    expect(staffSummary.groups.map((group) => group.reason)).toEqual([
      "SLA_OVERDUE"
    ]);
    const overdueForStaff = StaffOrderListSchema.parse(
      (
        await authed(
          request(app).get(
            `/api/v1/orders?q=${overdue.number}&reason=SLA_OVERDUE`
          ),
          staff
        )
      ).body
    );
    expect(overdueForStaff.items.map((row) => row.order_number)).toEqual([
      overdue.number
    ]);
    for (const reason of [
      "PAYMENT_ISSUE",
      "OFFLINE_CONFLICT",
      "ADDRESS_CHANGE_REQUEST",
      "STOCK_ISSUE"
    ]) {
      const list = await authed(
        request(app).get(`/api/v1/orders?reason=${reason}&page_size=100`),
        staff
      );
      expect(list.status).toBe(200);
      expect(list.body.items).toEqual([]);
    }
    // Staff can open the offline and stock orders (paid, not held) but see no reasons;
    // the unpaid and the held orders are hidden from them completely.
    for (const visible of [offline, stock, calm]) {
      const row = StaffOrderListSchema.parse(
        (
          await authed(
            request(app).get(`/api/v1/orders?q=${visible.number}`),
            staff
          )
        ).body
      );
      expect(row.items).toHaveLength(1);
      expect(row.items[0]?.attention_reasons).toEqual([]);
    }
    for (const hidden of [payment, address]) {
      expect(
        (await authed(request(app).get(`/api/v1/orders/${hidden.id}`), staff))
          .status
      ).toBe(404);
    }

    // Cancelling takes an order out of the groups that only cover live orders.
    for (const target of [overdue, stock, address]) {
      const response = await cancel(ownerSession, target.id, {
        expected_version: await version(target.id),
        reason: "Cannot fulfil this order"
      });
      expect(response.status).toBe(200);
    }
    for (const [target, reason] of [
      [overdue, "SLA_OVERDUE"],
      [stock, "STOCK_ISSUE"],
      [address, "ADDRESS_CHANGE_REQUEST"]
    ] as const) {
      const list = StaffOrderListSchema.parse(
        (
          await authed(
            request(app).get(
              `/api/v1/orders?q=${target.number}&reason=${reason}`
            ),
            ownerSession
          )
        ).body
      );
      expect(list.items).toEqual([]);
    }

    // A payment event that arrives for the cancelled order is a payment issue
    // until someone reviews it (PRD FR-03, group 1, second kind).
    await owner.query(
      `INSERT INTO payment_events (provider, provider_event_id, order_id, amount, currency, status, reason)
       VALUES ('mock', $1, $2, 500, 'PKR', 'REJECTED', 'ORDER_NOT_PAYABLE')`,
      [`evt-4b-${randomUUID()}`, overdue.id]
    );
    const late = StaffOrderListSchema.parse(
      (
        await authed(
          request(app).get(
            `/api/v1/orders?q=${overdue.number}&reason=PAYMENT_ISSUE`
          ),
          ownerSession
        )
      ).body
    );
    expect(late.items.map((row) => row.order_number)).toEqual([overdue.number]);
    expect(late.items[0]?.lifecycle_status).toBe("CANCELLED");
  });
});
