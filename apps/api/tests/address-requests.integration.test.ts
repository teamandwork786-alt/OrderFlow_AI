import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AddressChangeRequestListSchema,
  AddressChangeRequestSchema,
  AttentionSummarySchema,
  CustomerAddressRequestSchema,
  CustomerOrderSchema,
  OfflineSyncResponseSchema,
  OrderAddressChangeRequestsSchema,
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

async function setSetting(key: string, value: unknown) {
  await owner.query(
    `UPDATE system_settings SET value = $2::jsonb WHERE key = $1`,
    [key, JSON.stringify(value)]
  );
}

/** Synthetic requests left open by earlier runs would crowd the Owner's list. */
async function voidLeftovers() {
  await owner.query(
    `UPDATE address_change_requests
        SET status = 'VOID', decided_by = (SELECT id FROM users ORDER BY created_at LIMIT 1), decided_at = now()
      WHERE status = 'OPEN'`
  );
}

beforeAll(async () => {
  app = await createTestApp();
  await voidLeftovers();
});
beforeEach(async () => {
  await setSetting("address_change_window_hours", 4);
  await setSetting("allow_offline_dispatch_override", false);
});
afterAll(async () => {
  await voidLeftovers();
  await setSetting("address_change_window_hours", 4);
  await setSetting("allow_offline_dispatch_override", false);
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

interface Customer {
  id: string;
  session: TestSession;
}

async function customer(): Promise<Customer> {
  const { prisma } = await import("../src/db/prisma.js");
  const unique = randomUUID();
  const user = await prisma.user.create({
    data: {
      oidcSubject: `slice-4a-${unique}`,
      name: "Slice 4A customer",
      email: `slice-4a-${unique}@example.test`,
      userRoles: { create: { roleId: "customer" } }
    },
    select: { id: true }
  });
  return { id: user.id, session: await createSessionForUser(user.id) };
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

const OLD_ADDRESS = "House 1, Street 2, Gulberg III, Lahore";
const NEW_ADDRESS = "Flat 4B, Block 7, Clifton, Karachi 75600 (near Dolmen)";

interface Fixture {
  id: string;
  number: string;
}

type Status =
  | "PENDING_PAYMENT"
  | "PAID"
  | "PREPARING"
  | "DISPATCHED"
  | "DELIVERED"
  | "CANCELLED";

/** A synthetic storefront order owned by `owned`, placed `ageHours` ago, `done` steps complete. */
async function fixtureOrder(
  owned: Customer,
  options: { status?: Status; ageHours?: number; done?: number } = {}
): Promise<Fixture> {
  const status = options.status ?? "PAID";
  const done = options.done ?? 0;
  const paid = status !== "PENDING_PAYMENT" && status !== "CANCELLED";
  const insertStatus =
    status === "PREPARING" || status === "DISPATCHED" || status === "DELIVERED"
      ? "PAID"
      : status;
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, customer_user_id, recipient_name, recipient_phone,
       recipient_email, delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr, created_at, cancelled_at, cancellation_reason)
     VALUES ($1, 'STOREFRONT', $2, $3, '+923001234567', 'amna@example.test', $4,
       $5::text, CASE WHEN $6::boolean THEN now() - interval '30 minutes' END,
       500, 0, 500, now() - make_interval(hours => $7::int),
       CASE WHEN $5::text = 'CANCELLED' THEN now() - interval '5 minutes' END, CASE WHEN $5::text = 'CANCELLED' THEN 'Test fixture' END)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      owned.id,
      `Addr ${randomUUID().slice(0, 6)}`,
      OLD_ADDRESS,
      insertStatus,
      paid,
      options.ageHours ?? 0
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("fixture order missing");
  const who = await anyUser();
  for (let step = 1; step <= 5; step += 1) {
    const complete =
      step <= done || status === "DISPATCHED" || status === "DELIVERED";
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $4::uuid END)`,
      [row.id, step, complete, who]
    );
  }
  if (done > 0 || status === "DISPATCHED" || status === "DELIVERED") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
      [row.id]
    );
  }
  if (status === "DISPATCHED" || status === "DELIVERED") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now() WHERE id = $1`,
      [row.id]
    );
  }
  if (status === "DELIVERED") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DELIVERED', delivered_at = now(), delivered_by = $2 WHERE id = $1`,
      [row.id, who]
    );
  }
  return { id: row.id, number: row.order_number };
}

function fileRequest(
  session: TestSession | null,
  orderNumber: string,
  body: Record<string, unknown> = {},
  csrf = true
) {
  return authed(
    request(app).post("/api/v1/my/address-change-requests"),
    session,
    csrf
  ).send({
    request_id: randomUUID(),
    order_number: orderNumber,
    proposed_address: NEW_ADDRESS,
    ...body
  });
}

async function openRequestId(orderId: string): Promise<string> {
  const row = (
    await owner.query<{ id: string }>(
      `SELECT id FROM address_change_requests WHERE order_id = $1 AND status = 'OPEN'`,
      [orderId]
    )
  ).rows[0];
  if (!row) throw new Error("no open request");
  return row.id;
}

async function orderState(orderId: string) {
  const result = await owner.query<{
    lifecycle_status: string;
    order_version: number;
    checklist_epoch: number;
    delivery_address: string;
    order_number: string;
    flag: boolean;
    done: number;
  }>(
    `SELECT lifecycle_status, order_version, checklist_epoch, delivery_address, order_number,
            has_pending_address_request AS flag,
            (SELECT count(*)::int FROM checklist_steps c WHERE c.order_id = o.id AND c.is_completed) AS done
       FROM orders o WHERE id = $1`,
    [orderId]
  );
  const row = result.rows[0];
  if (!row) throw new Error("order missing");
  return row;
}

function apply(
  session: TestSession | null,
  orderId: string,
  requestId: string,
  body: Record<string, unknown>,
  csrf = true
) {
  return authed(
    request(app).post(
      `/api/v1/orders/${orderId}/address-change-requests/${requestId}/apply`
    ),
    session,
    csrf
  ).send({ request_id: randomUUID(), ...body });
}

function decline(
  session: TestSession | null,
  orderId: string,
  requestId: string,
  body: Record<string, unknown>
) {
  return authed(
    request(app).post(
      `/api/v1/orders/${orderId}/address-change-requests/${requestId}/decline`
    ),
    session
  ).send({ request_id: randomUUID(), ...body });
}

async function auditFor(orderId: string, type: string) {
  const result = await owner.query<{ details: Record<string, unknown> }>(
    `SELECT details FROM audit_events WHERE event_type = $1 AND details ->> 'order_id' = $2`,
    [type, orderId]
  );
  return result.rows.map((row) => row.details);
}

function checklistCall(
  session: TestSession,
  orderId: string,
  step: number,
  epoch: number
) {
  return authed(
    request(app).post(`/api/v1/orders/${orderId}/checklist/${step}/complete`),
    session
  ).send({ request_id: randomUUID(), checklist_epoch: epoch });
}

describe("Slice 4A address change requests", () => {
  it("4A-A01 a customer files a request for their own order; a second is refused; a repeat replays (scenario 38)", async () => {
    const shopper = await customer();
    const order = await fixtureOrder(shopper);
    const before = await orderState(order.id);
    const requestId = randomUUID();
    const first = await fileRequest(shopper.session, order.number, {
      request_id: requestId
    });
    expect(first.status).toBe(201);
    const body = CustomerAddressRequestSchema.parse(first.body);
    expect(body.status).toBe("OPEN");
    expect(body.proposed_address).toBe(NEW_ADDRESS);
    const after = await orderState(order.id);
    expect(after.flag).toBe(true);
    expect(after.order_version).toBe(before.order_version);
    expect(after.delivery_address).toBe(OLD_ADDRESS);

    const replay = await fileRequest(shopper.session, order.number, {
      request_id: requestId
    });
    expect(replay.status).toBe(201);
    expect(replay.body).toEqual(first.body);
    const conflict = await fileRequest(shopper.session, order.number, {
      request_id: requestId,
      proposed_address: "Somewhere else entirely, Islamabad"
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");

    const second = await fileRequest(shopper.session, order.number);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("ADDRESS_REQUEST_EXISTS");
    const count = await owner.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM address_change_requests WHERE order_id = $1`,
      [order.id]
    );
    expect(count.rows[0]?.n).toBe("1");

    const events = await auditFor(order.id, "ADDRESS_CHANGE_REQUESTED");
    expect(events).toHaveLength(1);
    expect(JSON.stringify(events)).not.toContain("Clifton");
    expect(JSON.stringify(events)).not.toContain("Gulberg");
  });

  it("4A-A02 ownership, roles, CSRF and validation (scenarios 31, 37)", async () => {
    const shopper = await customer();
    const stranger = await customer();
    const order = await fixtureOrder(shopper);
    const other = await fileRequest(stranger.session, order.number);
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe("ORDER_NOT_FOUND");
    expect((await fileRequest(shopper.session, "OF-999999")).status).toBe(404);
    for (const role of [
      "staff_picker_packer",
      "staff_inspector",
      "staff_full",
      "admin",
      "owner",
      "cap_dispatch"
    ]) {
      const response = await fileRequest(
        await createSessionForRole(role),
        order.number
      );
      expect(response.status, role).toBe(403);
    }
    expect((await fileRequest(null, order.number)).status).toBe(401);
    expect(
      (await fileRequest(shopper.session, order.number, {}, false)).status
    ).toBe(403);
    for (const bad of [
      { proposed_address: "short" },
      { proposed_address: "x".repeat(501) },
      { proposed_address: "   " },
      { order_number: "ABC" },
      { request_id: "not-a-uuid" },
      { surprise: true }
    ]) {
      const response = await fileRequest(shopper.session, order.number, bad);
      expect(response.status, JSON.stringify(bad)).toBe(400);
    }
    expect((await orderState(order.id)).flag).toBe(false);
    // There is no way for a customer to edit the address in place.
    for (const call of [
      authed(
        request(app).patch(`/api/v1/my/orders/${order.number}`),
        shopper.session
      ),
      authed(
        request(app).put(`/api/v1/my/orders/${order.number}`),
        shopper.session
      ),
      authed(request(app).patch(`/api/v1/orders/${order.id}`), shopper.session)
    ]) {
      expect([404, 403]).toContain(
        (await call.send({ delivery_address: "Free edit 1, Lahore" })).status
      );
    }
    expect((await orderState(order.id)).delivery_address).toBe(OLD_ADDRESS);
  });

  it("4A-A03 the window and the lifecycle decide who may file (scenario 48)", async () => {
    const shopper = await customer();
    const late = await fixtureOrder(shopper, { ageHours: 5 });
    const closed = await fileRequest(shopper.session, late.number);
    expect(closed.status).toBe(409);
    expect(closed.body.error.code).toBe("ADDRESS_REQUEST_WINDOW_CLOSED");
    for (const status of ["DISPATCHED", "DELIVERED", "CANCELLED"] as const) {
      const order = await fixtureOrder(shopper, { status });
      const response = await fileRequest(shopper.session, order.number);
      expect(response.status, status).toBe(409);
      expect(response.body.error.code, status).toBe("INVALID_LIFECYCLE");
    }
    const unpaid = await fixtureOrder(shopper, {
      status: "PENDING_PAYMENT",
      ageHours: 3
    });
    expect((await fileRequest(shopper.session, unpaid.number)).status).toBe(
      201
    );
    const preparing = await fixtureOrder(shopper, { done: 2, ageHours: 3 });
    expect((await fileRequest(shopper.session, preparing.number)).status).toBe(
      201
    );

    const same = await fileRequest(
      shopper.session,
      (await fixtureOrder(shopper)).number,
      { proposed_address: `  ${OLD_ADDRESS}  ` }
    );
    expect(same.status).toBe(422);
    expect(same.body.error.code).toBe("ADDRESS_UNCHANGED");

    // The window governs filing only: an open request stays open and can be applied afterwards.
    const waiting = await fixtureOrder(shopper, { ageHours: 3 });
    expect((await fileRequest(shopper.session, waiting.number)).status).toBe(
      201
    );
    await setSetting("address_change_window_hours", 1);
    const stillOpen = await orderState(waiting.id);
    expect(stillOpen.flag).toBe(true);
    const ownerSession = await createSessionForRole("owner");
    const applied = await apply(
      ownerSession,
      waiting.id,
      await openRequestId(waiting.id),
      { expected_version: stillOpen.order_version }
    );
    expect(applied.status).toBe(200);
    const next = await fileRequest(shopper.session, waiting.number, {
      proposed_address: "Another place, 3rd Road, Rawalpindi"
    });
    expect(next.status).toBe(409);
    expect(next.body.error.code).toBe("ADDRESS_REQUEST_WINDOW_CLOSED");
  });

  it("4A-A04 staff cannot see, search, open, check off or dispatch an order with an open request (scenarios 40, 49, 53)", async () => {
    const shopper = await customer();
    const ready = await fixtureOrder(shopper, { done: 5 });
    const fresh = await fixtureOrder(shopper);
    const staff = await createSessionForRole("staff_full");
    const picker = await createSessionForRole("staff_picker_packer");
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    for (const order of [ready, fresh]) {
      expect(
        (await authed(request(app).get(`/api/v1/orders/${order.id}`), staff))
          .status
      ).toBe(200);
    }
    for (const order of [ready, fresh]) {
      expect((await fileRequest(shopper.session, order.number)).status).toBe(
        201
      );
    }
    for (const session of [staff, picker]) {
      for (const order of [ready, fresh]) {
        const detail = await authed(
          request(app).get(`/api/v1/orders/${order.id}`),
          session
        );
        expect(detail.status).toBe(404);
        const timeline = await authed(
          request(app).get(`/api/v1/orders/${order.id}/timeline`),
          session
        );
        expect(timeline.status).toBe(404);
        const search = StaffOrderListSchema.parse(
          (
            await authed(
              request(app).get(`/api/v1/orders?q=${order.number}&view=pending`),
              session
            )
          ).body
        );
        expect(search.items).toHaveLength(0);
      }
      const queue = StaffOrderListSchema.parse(
        (
          await authed(
            request(app).get("/api/v1/orders?view=pending&page_size=100"),
            session
          )
        ).body
      );
      const numbers = queue.items.map((item) => item.order_number);
      expect(numbers).not.toContain(ready.number);
      expect(numbers).not.toContain(fresh.number);
    }
    // Online checklist and dispatch: refused with the code, nothing changes.
    const step = await checklistCall(staff, fresh.id, 1, 0);
    expect(step.status).toBe(409);
    expect(step.body.error.code).toBe("ADDRESS_REQUEST_PENDING");
    const pickerStep = await checklistCall(picker, fresh.id, 1, 0);
    expect(pickerStep.body.error.code).toBe("ADDRESS_REQUEST_PENDING");
    const version = (await orderState(ready.id)).order_version;
    const dispatcher = await createSessionForRole("cap_dispatch");
    const dispatch = await authed(
      request(app).post(`/api/v1/orders/${ready.id}/dispatch`),
      dispatcher
    ).send({
      request_id: randomUUID(),
      expected_version: version,
      tracking_number: "TRK-A04-001"
    });
    expect(dispatch.status).toBe(409);
    expect(dispatch.body.error.code).toBe("ADDRESS_REQUEST_PENDING");
    expect((await orderState(fresh.id)).done).toBe(0);
    expect((await orderState(ready.id)).lifecycle_status).toBe("PREPARING");
    // Owner and Admin do see them, in the group, flagged.
    for (const session of [ownerSession, adminSession]) {
      const group = StaffOrderListSchema.parse(
        (
          await authed(
            request(app).get(
              "/api/v1/orders?reason=ADDRESS_CHANGE_REQUEST&page_size=100"
            ),
            session
          )
        ).body
      );
      const listed = group.items.filter((item) =>
        [ready.number, fresh.number].includes(item.order_number)
      );
      expect(listed).toHaveLength(2);
      for (const item of listed) {
        expect(item.attention_reasons).toContain("ADDRESS_CHANGE_REQUEST");
      }
      const summary = AttentionSummarySchema.parse(
        (await authed(request(app).get("/api/v1/orders/attention"), session))
          .body
      );
      const entry = summary.groups.find(
        (item) => item.reason === "ADDRESS_CHANGE_REQUEST"
      );
      expect(entry?.count).toBeGreaterThanOrEqual(2);
      const detail = StaffOrderSchema.parse(
        (await authed(request(app).get(`/api/v1/orders/${fresh.id}`), session))
          .body
      );
      expect(detail.address_request?.status).toBe("OPEN");
      expect(detail.address_request?.proposed_address).toBe(NEW_ADDRESS);
      expect(detail.address_request?.current_address).toBe(OLD_ADDRESS);
    }
    // Staff never see the group at all.
    const staffSummary = AttentionSummarySchema.parse(
      (await authed(request(app).get("/api/v1/orders/attention"), staff)).body
    );
    expect(
      staffSummary.groups.some(
        (item) => item.reason === "ADDRESS_CHANGE_REQUEST"
      )
    ).toBe(false);
    const staffGroup = StaffOrderListSchema.parse(
      (
        await authed(
          request(app).get("/api/v1/orders?reason=ADDRESS_CHANGE_REQUEST"),
          staff
        )
      ).body
    );
    expect(staffGroup.items).toHaveLength(0);
  });

  it("4A-A05 apply with steps done resets the checklist, returns PREPARING to PAID and uses exactly the proposed address (scenarios 38, 50)", async () => {
    const shopper = await customer();
    const order = await fixtureOrder(shopper, { done: 3 });
    expect((await fileRequest(shopper.session, order.number)).status).toBe(201);
    const before = await orderState(order.id);
    expect(before.lifecycle_status).toBe("PREPARING");
    const ownerSession = await createSessionForRole("owner");
    const requestId = await openRequestId(order.id);

    const preview = AddressChangeRequestSchema.parse(
      (
        await authed(
          request(app).get(
            `/api/v1/orders/${order.id}/address-change-requests`
          ),
          ownerSession
        )
      ).body.items[0]
    );
    expect(preview.steps_done).toBe(3);

    const response = await apply(ownerSession, order.id, requestId, {
      expected_version: before.order_version
    });
    expect(response.status).toBe(200);
    const detail = StaffOrderSchema.parse(response.body);
    expect(detail.lifecycle_status).toBe("PAID");
    expect(detail.address_request).toBeNull();
    expect(detail.checklist.every((step) => !step.is_completed)).toBe(true);
    expect(detail.checklist_epoch).toBe(before.checklist_epoch + 1);
    expect(detail.order_version).toBe(before.order_version + 1);
    expect(detail.delivery_address).toBe(NEW_ADDRESS);

    const after = await orderState(order.id);
    expect(after.delivery_address).toBe(NEW_ADDRESS);
    expect(after.order_number).toBe(order.number);
    expect(after.flag).toBe(false);
    expect(after.done).toBe(0);
    const cleared = await owner.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM checklist_steps
        WHERE order_id = $1 AND (completed_at IS NOT NULL OR completed_by IS NOT NULL)`,
      [order.id]
    );
    expect(cleared.rows[0]?.n).toBe("0");

    const revision = await owner.query<{
      previous_address: string;
      request_id: string;
    }>(
      `SELECT previous_address, request_id FROM order_address_revisions WHERE order_id = $1`,
      [order.id]
    );
    expect(revision.rows).toEqual([
      { previous_address: OLD_ADDRESS, request_id: requestId }
    ]);
    const row = await owner.query<{
      status: string;
      decided_by: string | null;
    }>(`SELECT status, decided_by FROM address_change_requests WHERE id = $1`, [
      requestId
    ]);
    expect(row.rows[0]?.status).toBe("APPLIED");
    expect(row.rows[0]?.decided_by).toBeTruthy();

    const resets = await auditFor(order.id, "CHECKLIST_RESET");
    expect(resets).toEqual([
      expect.objectContaining({
        steps_done: [1, 2, 3],
        checklist_epoch: before.checklist_epoch + 1
      })
    ]);
    const applied = await auditFor(order.id, "ADDRESS_CHANGE_APPLIED");
    expect(applied).toHaveLength(1);
    const everything = JSON.stringify([...resets, ...applied]);
    expect(everything).not.toContain("Clifton");
    expect(everything).not.toContain("Gulberg");

    // Back in the staff queue for fresh packing.
    const staff = await createSessionForRole("staff_full");
    const visible = await authed(
      request(app).get(`/api/v1/orders/${order.id}`),
      staff
    );
    expect(visible.status).toBe(200);
    const queue = StaffOrderListSchema.parse(
      (
        await authed(
          request(app).get(`/api/v1/orders?q=${order.number}&view=pending`),
          staff
        )
      ).body
    );
    expect(queue.items.map((item) => item.order_number)).toEqual([
      order.number
    ]);
    // Step 1 works again under the new epoch, and not under the old one.
    const stale = await checklistCall(
      staff,
      order.id,
      1,
      before.checklist_epoch
    );
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("CHECKLIST_RESET");
    const fresh = await checklistCall(
      staff,
      order.id,
      1,
      after.checklist_epoch
    );
    expect(fresh.status).toBe(200);
  });

  it("4A-A06 apply with no steps done keeps the epoch, still bumps the version, and works for Admin and on an unpaid order", async () => {
    const shopper = await customer();
    for (const status of ["PAID", "PENDING_PAYMENT"] as const) {
      const order = await fixtureOrder(shopper, { status });
      expect((await fileRequest(shopper.session, order.number)).status).toBe(
        201
      );
      const before = await orderState(order.id);
      const adminSession = await createSessionForRole("admin");
      const response = await apply(
        adminSession,
        order.id,
        await openRequestId(order.id),
        { expected_version: before.order_version }
      );
      expect(response.status, status).toBe(200);
      const after = await orderState(order.id);
      expect(after.lifecycle_status).toBe(status);
      expect(after.checklist_epoch).toBe(before.checklist_epoch);
      expect(after.order_version).toBe(before.order_version + 1);
      expect(after.delivery_address).toBe(NEW_ADDRESS);
      expect(await auditFor(order.id, "CHECKLIST_RESET")).toHaveLength(0);
    }
  });

  it("4A-A07 decline needs a reason, keeps progress and the version, and lets the customer ask again (scenario 50)", async () => {
    const shopper = await customer();
    const order = await fixtureOrder(shopper, { done: 2 });
    expect((await fileRequest(shopper.session, order.number)).status).toBe(201);
    const before = await orderState(order.id);
    const ownerSession = await createSessionForRole("owner");
    const requestId = await openRequestId(order.id);
    for (const bad of [
      {},
      { reason: "" },
      { reason: "   " },
      { reason: "x".repeat(201) }
    ]) {
      expect(
        (await decline(ownerSession, order.id, requestId, bad)).status,
        JSON.stringify(bad)
      ).toBe(400);
    }
    const response = await decline(ownerSession, order.id, requestId, {
      reason: "The address on the order matches the courier map"
    });
    expect(response.status).toBe(200);
    StaffOrderSchema.parse(response.body);
    const after = await orderState(order.id);
    expect(after.lifecycle_status).toBe("PREPARING");
    expect(after.done).toBe(2);
    expect(after.checklist_epoch).toBe(before.checklist_epoch);
    expect(after.order_version).toBe(before.order_version);
    expect(after.delivery_address).toBe(OLD_ADDRESS);
    expect(after.flag).toBe(false);
    const declined = await auditFor(order.id, "ADDRESS_CHANGE_DECLINED");
    expect(declined).toHaveLength(1);
    expect(JSON.stringify(declined)).not.toContain("courier map");

    const mine = CustomerOrderSchema.parse(
      (
        await authed(
          request(app).get(`/api/v1/my/orders/${order.number}`),
          shopper.session
        )
      ).body
    );
    expect(mine.address_request?.status).toBe("DECLINED");
    expect(mine.address_request?.decision_reason).toBe(
      "The address on the order matches the courier map"
    );
    expect(mine.address_change_allowed).toBe(true);
    const staff = await createSessionForRole("staff_full");
    expect(
      (await authed(request(app).get(`/api/v1/orders/${order.id}`), staff))
        .status
    ).toBe(200);
    expect(
      (
        await fileRequest(shopper.session, order.number, {
          proposed_address: "Plot 9, Sector F-7, Islamabad"
        })
      ).status
    ).toBe(201);
  });

  it("4A-A08 apply and decline refuse anything but one open request of that order (scenario 39)", async () => {
    const shopper = await customer();
    const order = await fixtureOrder(shopper);
    const ownerSession = await createSessionForRole("owner");
    const version = (await orderState(order.id)).order_version;
    // No request at all: nothing can change the address.
    const unknown = await apply(ownerSession, order.id, randomUUID(), {
      expected_version: version
    });
    expect(unknown.status).toBe(404);
    expect((await orderState(order.id)).delivery_address).toBe(OLD_ADDRESS);

    expect((await fileRequest(shopper.session, order.number)).status).toBe(201);
    const requestId = await openRequestId(order.id);
    const otherOrder = await fixtureOrder(shopper);
    const wrongOrder = await apply(ownerSession, otherOrder.id, requestId, {
      expected_version: (await orderState(otherOrder.id)).order_version
    });
    expect(wrongOrder.status).toBe(404);
    const stale = await apply(ownerSession, order.id, requestId, {
      expected_version: version + 5
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("ORDER_VERSION_CONFLICT");
    expect(stale.body.error.current_version ?? version).toBe(version);
    for (const bad of [
      {},
      { expected_version: 0 },
      { expected_version: "x" },
      { extra: 1, expected_version: version }
    ]) {
      expect((await apply(ownerSession, order.id, requestId, bad)).status).toBe(
        400
      );
    }
    for (const role of [
      "staff_full",
      "staff_picker_packer",
      "staff_inspector",
      "cap_dispatch"
    ]) {
      const forbidden = await apply(
        await createSessionForRole(role),
        order.id,
        requestId,
        {
          expected_version: version
        }
      );
      expect(forbidden.status, role).toBe(403);
    }
    expect(
      (
        await apply(shopper.session, order.id, requestId, {
          expected_version: version
        })
      ).status
    ).toBe(403);
    expect(
      (await apply(null, order.id, requestId, { expected_version: version }))
        .status
    ).toBe(401);
    expect(
      (
        await apply(
          ownerSession,
          order.id,
          requestId,
          { expected_version: version },
          false
        )
      ).status
    ).toBe(403);
    expect((await orderState(order.id)).delivery_address).toBe(OLD_ADDRESS);

    const key = randomUUID();
    const ok = await apply(ownerSession, order.id, requestId, {
      request_id: key,
      expected_version: version
    });
    expect(ok.status).toBe(200);
    const replay = await apply(ownerSession, order.id, requestId, {
      request_id: key,
      expected_version: version
    });
    expect(replay.status).toBe(200);
    const clash = await apply(ownerSession, order.id, requestId, {
      request_id: key,
      expected_version: version + 1
    });
    expect(clash.status).toBe(409);
    expect(clash.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    const revisions = await owner.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM order_address_revisions WHERE order_id = $1`,
      [order.id]
    );
    expect(revisions.rows[0]?.n).toBe("1");
    // Deciding it again, with a fresh key, finds no open request.
    const again = await apply(ownerSession, order.id, requestId, {
      expected_version: version + 1
    });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("NO_OPEN_ADDRESS_REQUEST");
    const declineAgain = await decline(ownerSession, order.id, requestId, {
      reason: "Too late"
    });
    expect(declineAgain.status).toBe(409);
    expect(declineAgain.body.error.code).toBe("NO_OPEN_ADDRESS_REQUEST");
  });

  it("4A-A09 apply is refused for an order that has already been dispatched (before dispatch only)", async () => {
    const shopper = await customer();
    const order = await fixtureOrder(shopper, { done: 5 });
    expect((await fileRequest(shopper.session, order.number)).status).toBe(201);
    const requestId = await openRequestId(order.id);
    // Force the impossible state directly, to prove the guard in the apply path.
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'DISPATCHED', dispatched_at = now(),
              order_version = order_version + 1 WHERE id = $1`,
      [order.id]
    );
    const ownerSession = await createSessionForRole("owner");
    const response = await apply(ownerSession, order.id, requestId, {
      expected_version: (await orderState(order.id)).order_version
    });
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("INVALID_LIFECYCLE");
    expect((await orderState(order.id)).delivery_address).toBe(OLD_ADDRESS);
  });

  it("4A-A10 the offline queue is held and reset the same way (scenarios 40, 49, 51)", async () => {
    const shopper = await customer();
    const staff = await createSessionForRole("staff_full");
    const adminSession = await createSessionForRole("admin");
    const sync = async (session: TestSession, items: unknown[]) => {
      const response = await authed(
        request(app).post("/api/v1/offline-sync"),
        session
      ).send({ items });
      expect(response.status).toBe(200);
      return OfflineSyncResponseSchema.parse(response.body).results;
    };
    const queued = (
      type: string,
      orderId: string,
      payload: Record<string, unknown>,
      epoch = 0
    ) => ({
      request_id: randomUUID(),
      type,
      order_id: orderId,
      checklist_epoch: epoch,
      payload,
      client_occurred_at: new Date(Date.now() - 3 * 3_600_000).toISOString()
    });

    // 49: a queued checklist action meets an open request.
    const held = await fixtureOrder(shopper);
    expect((await fileRequest(shopper.session, held.number)).status).toBe(201);
    const [heldResult] = await sync(staff, [
      queued("CHECKLIST_COMPLETE", held.id, { step: 1 })
    ]);
    expect(heldResult?.status).toBe("REJECTED");
    expect(heldResult?.code).toBe("ADDRESS_REQUEST_PENDING");
    expect((await orderState(held.id)).done).toBe(0);

    // 40: a queued dispatch meets an open request, even with the Owner override on.
    await setSetting("allow_offline_dispatch_override", true);
    const ready = await fixtureOrder(shopper, { done: 5 });
    expect((await fileRequest(shopper.session, ready.number)).status).toBe(201);
    const [dispatchResult] = await sync(adminSession, [
      queued("DISPATCH", ready.id, { tracking_number: "TRK-A10-001" })
    ]);
    expect(dispatchResult?.status).toBe("REJECTED");
    expect(dispatchResult?.code).toBe("ADDRESS_REQUEST_PENDING");
    expect((await orderState(ready.id)).lifecycle_status).toBe("PREPARING");
    await setSetting("allow_offline_dispatch_override", false);

    // 51: a checklist action queued before a reset is rejected with CHECKLIST_RESET.
    const packing = await fixtureOrder(shopper, { done: 2 });
    expect((await fileRequest(shopper.session, packing.number)).status).toBe(
      201
    );
    const ownerSession = await createSessionForRole("owner");
    expect(
      (
        await apply(ownerSession, packing.id, await openRequestId(packing.id), {
          expected_version: (await orderState(packing.id)).order_version
        })
      ).status
    ).toBe(200);
    const [reset] = await sync(staff, [
      queued("CHECKLIST_COMPLETE", packing.id, { step: 3 }, 0)
    ]);
    expect(reset?.status).toBe("REJECTED");
    expect(reset?.code).toBe("CHECKLIST_RESET");
    expect((await orderState(packing.id)).done).toBe(0);
    // The device reloads the order and queues again under the new epoch.
    const [replayed] = await sync(staff, [
      queued("CHECKLIST_COMPLETE", packing.id, { step: 1 }, 1)
    ]);
    expect(replayed?.status).toBe("APPLIED");
  });

  it("4A-A11 a request and a checklist action never interleave (concurrency)", async () => {
    const shopper = await customer();
    const staff = await createSessionForRole("staff_full");
    for (let round = 0; round < 4; round += 1) {
      const order = await fixtureOrder(shopper);
      const [filed, checked] = await Promise.all([
        fileRequest(shopper.session, order.number),
        checklistCall(staff, order.id, 1, 0)
      ]);
      expect(filed.status).toBe(201);
      expect([200, 409]).toContain(checked.status);
      const state = await orderState(order.id);
      expect(state.flag).toBe(true);
      if (checked.status === 200) {
        // The checklist committed first; the request then found a started order.
        expect(state.done).toBe(1);
        expect(state.lifecycle_status).toBe("PREPARING");
      } else {
        expect(checked.body.error.code).toBe("ADDRESS_REQUEST_PENDING");
        expect(state.done).toBe(0);
        expect(state.lifecycle_status).toBe("PAID");
      }
    }
  });

  it("4A-A12 the request lists and one order's history are for Owner and Admin only", async () => {
    const shopper = await customer();
    const order = await fixtureOrder(shopper, { done: 1 });
    expect((await fileRequest(shopper.session, order.number)).status).toBe(201);
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    for (const session of [ownerSession, adminSession]) {
      const open = AddressChangeRequestListSchema.parse(
        (
          await authed(
            request(app).get("/api/v1/address-change-requests"),
            session
          )
        ).body
      );
      const found = open.items.find(
        (item) => item.order_number === order.number
      );
      expect(found?.status).toBe("OPEN");
      expect(found?.proposed_address).toBe(NEW_ADDRESS);
      expect(found?.current_address).toBe(OLD_ADDRESS);
      expect(found?.steps_done).toBe(1);
      expect(found?.previous_address).toBeNull();
    }
    for (const role of [
      "staff_full",
      "staff_picker_packer",
      "cap_dispatch",
      "cap_report"
    ]) {
      const session = await createSessionForRole(role);
      expect(
        (
          await authed(
            request(app).get("/api/v1/address-change-requests"),
            session
          )
        ).status,
        role
      ).toBe(403);
      expect(
        (
          await authed(
            request(app).get(
              `/api/v1/orders/${order.id}/address-change-requests`
            ),
            session
          )
        ).status,
        role
      ).toBe(403);
    }
    expect(
      (
        await authed(
          request(app).get("/api/v1/address-change-requests"),
          shopper.session
        )
      ).status
    ).toBe(403);
    expect(
      (await authed(request(app).get("/api/v1/address-change-requests"), null))
        .status
    ).toBe(401);
    expect(
      (
        await authed(
          request(app).get("/api/v1/address-change-requests?status=SOON"),
          ownerSession
        )
      ).status
    ).toBe(400);

    expect(
      (
        await apply(ownerSession, order.id, await openRequestId(order.id), {
          expected_version: (await orderState(order.id)).order_version
        })
      ).status
    ).toBe(200);
    const stillOpen = AddressChangeRequestListSchema.parse(
      (
        await authed(
          request(app).get("/api/v1/address-change-requests?page_size=100"),
          ownerSession
        )
      ).body
    );
    expect(
      stillOpen.items.some((item) => item.order_number === order.number)
    ).toBe(false);
    const all = AddressChangeRequestListSchema.parse(
      (
        await authed(
          request(app).get(
            "/api/v1/address-change-requests?status=ALL&page_size=100"
          ),
          ownerSession
        )
      ).body
    );
    expect(all.items.some((item) => item.order_number === order.number)).toBe(
      true
    );
    const history = OrderAddressChangeRequestsSchema.parse(
      (
        await authed(
          request(app).get(
            `/api/v1/orders/${order.id}/address-change-requests`
          ),
          ownerSession
        )
      ).body
    );
    expect(history.items).toHaveLength(1);
    expect(history.items[0]?.status).toBe("APPLIED");
    expect(history.items[0]?.previous_address).toBe(OLD_ADDRESS);
    expect(history.items[0]?.current_address).toBe(NEW_ADDRESS);
    expect(history.items[0]?.decided_by_name).toBeTruthy();
    expect(
      (
        await authed(
          request(app).get(
            `/api/v1/orders/${randomUUID()}/address-change-requests`
          ),
          ownerSession
        )
      ).status
    ).toBe(404);
  });

  it("4A-A13 the customer sees the request state and nothing staff-only", async () => {
    const shopper = await customer();
    const stranger = await customer();
    const order = await fixtureOrder(shopper);
    const read = async (session: TestSession, number: string) =>
      authed(request(app).get(`/api/v1/my/orders/${number}`), session);
    const initial = CustomerOrderSchema.parse(
      (await read(shopper.session, order.number)).body
    );
    expect(initial.address_request).toBeNull();
    expect(initial.address_change_allowed).toBe(true);

    expect((await fileRequest(shopper.session, order.number)).status).toBe(201);
    const open = CustomerOrderSchema.parse(
      (await read(shopper.session, order.number)).body
    );
    expect(open.address_request?.status).toBe("OPEN");
    expect(open.address_request?.proposed_address).toBe(NEW_ADDRESS);
    expect(open.address_change_allowed).toBe(false);
    const listing = await authed(
      request(app).get("/api/v1/my/orders"),
      shopper.session
    );
    const listed = (
      listing.body.items as Array<{
        order_number: string;
        address_request: { status: string } | null;
      }>
    ).find((item) => item.order_number === order.number);
    expect(listed?.address_request?.status).toBe("OPEN");
    expect((await read(stranger.session, order.number)).status).toBe(404);

    const ownerSession = await createSessionForRole("owner");
    expect(
      (
        await apply(ownerSession, order.id, await openRequestId(order.id), {
          expected_version: (await orderState(order.id)).order_version
        })
      ).status
    ).toBe(200);
    const applied = await read(shopper.session, order.number);
    const appliedBody = CustomerOrderSchema.parse(applied.body);
    expect(appliedBody.address_request?.status).toBe("APPLIED");
    expect(appliedBody.delivery_address).toBe(NEW_ADDRESS);
    expect(appliedBody.address_change_allowed).toBe(true);
    const text = JSON.stringify(applied.body);
    expect(text).not.toContain("previous_address");
    expect(text).not.toContain(OLD_ADDRESS);
    expect(text).not.toContain("decided_by");

    const dispatched = await fixtureOrder(shopper, { status: "DISPATCHED" });
    const late = CustomerOrderSchema.parse(
      (await read(shopper.session, dispatched.number)).body
    );
    expect(late.address_change_allowed).toBe(false);
    const old = await fixtureOrder(shopper, { ageHours: 6 });
    const closed = CustomerOrderSchema.parse(
      (await read(shopper.session, old.number)).body
    );
    expect(closed.address_change_allowed).toBe(false);
  });

  it("4A-A14 address_change_window_hours is a setting for Owner and Admin, validated and audited", async () => {
    const ownerSession = await createSessionForRole("owner");
    const adminSession = await createSessionForRole("admin");
    const staff = await createSessionForRole("staff_full");
    const read = await authed(
      request(app).get("/api/v1/settings"),
      ownerSession
    );
    expect(read.body.address_change_window_hours).toBe(4);
    for (const bad of [
      { address_change_window_hours: 0, reason: "bad" },
      { address_change_window_hours: 73, reason: "bad" },
      { address_change_window_hours: 1.5, reason: "bad" },
      { address_change_window_hours: 6 }
    ]) {
      expect(
        (
          await authed(
            request(app).patch("/api/v1/settings/operations"),
            ownerSession
          ).send(bad)
        ).status,
        JSON.stringify(bad)
      ).toBe(400);
    }
    expect(
      (
        await authed(
          request(app).patch("/api/v1/settings/operations"),
          staff
        ).send({
          address_change_window_hours: 6,
          reason: "no"
        })
      ).status
    ).toBe(403);
    const changed = await authed(
      request(app).patch("/api/v1/settings/operations"),
      adminSession
    ).send({
      address_change_window_hours: 6,
      reason: "Longer window for the festival"
    });
    expect(changed.status).toBe(200);
    expect(changed.body.address_change_window_hours).toBe(6);
    const audit = await owner.query<{
      details: { key: string; old_value: number; new_value: number };
    }>(
      `SELECT details FROM audit_events WHERE event_type = 'SETTING_CHANGED'
          AND details ->> 'key' = 'address_change_window_hours' ORDER BY created_at DESC LIMIT 1`
    );
    expect(audit.rows[0]?.details).toMatchObject({
      old_value: 4,
      new_value: 6
    });
    // A longer window lets an older order file a request.
    const shopper = await customer();
    const order = await fixtureOrder(shopper, { ageHours: 5 });
    expect((await fileRequest(shopper.session, order.number)).status).toBe(201);
  });
});
