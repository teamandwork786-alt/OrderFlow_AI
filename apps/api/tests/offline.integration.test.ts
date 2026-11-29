import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AttentionSummarySchema,
  OfflineConflictListSchema,
  OfflineSyncResponseSchema
} from "@orderflow/shared";
import {
  createSessionForRole,
  createSessionForUser,
  createTestApp,
  createUserForRole,
  requireDatabaseUrl,
  type TestSession
} from "./support/runtime.js";

const owner = new Pool({
  connectionString: requireDatabaseUrl("IDENTITY_TEST_DATABASE_OWNER_URL")
});

const OVERRIDE = "allow_offline_dispatch_override";
const STAFF_MODE = "admin_can_perform_staff_tasks";

async function setting(key: string, value: boolean) {
  await owner.query(
    `UPDATE system_settings SET value = $2::jsonb WHERE key = $1`,
    [key, JSON.stringify(value)]
  );
}

beforeAll(async () => {
  await setting(OVERRIDE, false);
  await setting(STAFF_MODE, false);
});
beforeEach(async () => {
  await setting(OVERRIDE, false);
  await setting(STAFF_MODE, false);
});
afterAll(async () => {
  await setting(OVERRIDE, false);
  await setting(STAFF_MODE, false);
  await owner.end();
});

interface Fixture {
  id: string;
  number: string;
}

async function anyUser(): Promise<string> {
  const row = (
    await owner.query<{ id: string }>(
      `SELECT id FROM users ORDER BY created_at LIMIT 1`
    )
  ).rows[0];
  // A fresh test database has no users until a test creates one.
  if (!row) return createUserForRole("customer");
  return row.id;
}

/** A synthetic manual order. `done` steps are complete; any step makes it PREPARING. */
async function fixtureOrder(
  options: { done?: number; status?: "CANCELLED" } = {}
): Promise<Fixture> {
  const done = options.done ?? 0;
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', $2, '+923001234567', 'House 1, Street 2, Lahore',
       'PAID', now() - interval '2 hours', 500, 0, 500)
     RETURNING id, order_number`,
    [randomBytes(16).toString("hex"), `Offline ${randomUUID().slice(0, 6)}`]
  );
  const row = result.rows[0];
  if (!row) throw new Error("fixture order missing");
  const who = await anyUser();
  for (let step = 1; step <= 5; step += 1) {
    const complete = step <= done;
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $4::uuid END)`,
      [row.id, step, complete, who]
    );
  }
  if (done > 0) {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
      [row.id]
    );
  }
  if (options.status === "CANCELLED") {
    await owner.query(
      `UPDATE orders SET lifecycle_status = 'CANCELLED', cancelled_at = now(), cancellation_reason = 'Test fixture' WHERE id = $1`,
      [row.id]
    );
  }
  return { id: row.id, number: row.order_number };
}

interface Item {
  request_id: string;
  type: "CHECKLIST_COMPLETE" | "CHECKLIST_UNDO" | "DISPATCH";
  order_id: string;
  checklist_epoch: number;
  payload: Record<string, unknown>;
  client_occurred_at: string;
}

function item(
  type: Item["type"],
  orderId: string,
  payload: Record<string, unknown>,
  overrides: Partial<Item> = {}
): Item {
  return {
    request_id: randomUUID(),
    type,
    order_id: orderId,
    checklist_epoch: 0,
    payload,
    client_occurred_at: new Date(Date.now() - 3 * 3_600_000).toISOString(),
    ...overrides
  };
}

const complete = (orderId: string, step: number, extra: Partial<Item> = {}) =>
  item("CHECKLIST_COMPLETE", orderId, { step }, extra);
const dispatchItem = (orderId: string, extra: Partial<Item> = {}) =>
  item("DISPATCH", orderId, { tracking_number: "TRK-OFF-123" }, extra);

async function sync(session: TestSession | null, items: unknown[]) {
  const app = await createTestApp();
  const call = request(app).post("/api/v1/offline-sync");
  if (session)
    call.set("Cookie", session.cookie).set("X-CSRF-Token", session.csrfToken);
  return call.send({ items });
}

async function results(session: TestSession, items: Item[]) {
  const response = await sync(session, items);
  expect(response.status).toBe(200);
  return OfflineSyncResponseSchema.parse(response.body).results;
}

async function orderRow(id: string) {
  const row = (
    await owner.query<{
      lifecycle_status: string;
      dispatched_at: Date | null;
      order_version: number;
      done: number;
    }>(
      `SELECT lifecycle_status, dispatched_at, order_version,
              (SELECT count(*)::int FROM checklist_steps c WHERE c.order_id = o.id AND c.is_completed) AS done
         FROM orders o WHERE o.id = $1`,
      [id]
    )
  ).rows[0];
  if (!row) throw new Error("order missing");
  return row;
}

async function rejectedEvents(orderId: string) {
  return (
    await owner.query<{
      id: string;
      actor_id: string | null;
      details: Record<string, unknown>;
    }>(
      `SELECT id, actor_id, details FROM audit_events
        WHERE event_type = 'OFFLINE_ACTION_REJECTED' AND details ->> 'order_id' = $1
        ORDER BY created_at`,
      [orderId]
    )
  ).rows;
}

async function patchOverride(
  session: TestSession | null,
  body: Record<string, unknown>
) {
  const app = await createTestApp();
  const call = request(app).patch("/api/v1/settings/offline-dispatch-override");
  if (session)
    call.set("Cookie", session.cookie).set("X-CSRF-Token", session.csrfToken);
  return call.send(body);
}

describe("Slice 2C offline sync", () => {
  it("2C-A01 queued checklist actions replay in order and a repeat of the same request id is ALREADY_APPLIED (scenario 20)", async () => {
    const order = await fixtureOrder();
    const staff = await createSessionForRole("staff_full");
    const queue = [
      complete(order.id, 1),
      complete(order.id, 2),
      item("CHECKLIST_UNDO", order.id, { step: 2 })
    ];
    const first = await results(staff, queue);
    expect(first.map((entry) => entry.status)).toEqual([
      "APPLIED",
      "APPLIED",
      "APPLIED"
    ]);
    expect(first.map((entry) => entry.request_id)).toEqual(
      queue.map((entry) => entry.request_id)
    );
    expect(await orderRow(order.id)).toMatchObject({
      lifecycle_status: "PREPARING",
      done: 1
    });

    const again = await results(staff, queue);
    expect(again.map((entry) => entry.status)).toEqual([
      "ALREADY_APPLIED",
      "ALREADY_APPLIED",
      "ALREADY_APPLIED"
    ]);
    expect((await orderRow(order.id)).done).toBe(1);
  });

  it("2C-A02 each item has its own transaction: a rejected item does not block the items after it", async () => {
    const order = await fixtureOrder();
    const staff = await createSessionForRole("staff_full");
    const outcome = await results(staff, [
      complete(order.id, 1),
      complete(order.id, 3),
      complete(order.id, 2)
    ]);
    expect(outcome.map((entry) => entry.status)).toEqual([
      "APPLIED",
      "REJECTED",
      "APPLIED"
    ]);
    expect(outcome[1]).toMatchObject({ code: "STEP_OUT_OF_ORDER" });
    expect((await orderRow(order.id)).done).toBe(2);
  });

  it("2C-A03 a queued item from before a checklist reset is REJECTED: CHECKLIST_RESET and nothing changes", async () => {
    const order = await fixtureOrder();
    await owner.query(`UPDATE orders SET checklist_epoch = 1 WHERE id = $1`, [
      order.id
    ]);
    const staff = await createSessionForRole("staff_full");
    const [outcome] = await results(staff, [
      complete(order.id, 1, { checklist_epoch: 0 })
    ]);
    expect(outcome).toMatchObject({
      status: "REJECTED",
      code: "CHECKLIST_RESET"
    });
    expect(await orderRow(order.id)).toMatchObject({
      lifecycle_status: "PAID",
      done: 0
    });
  });

  it("2C-A04 step permissions still apply at sync, including Admin after staff mode is switched off (scenarios 20, 34)", async () => {
    const order = await fixtureOrder({ done: 2 });
    const picker = await createSessionForRole("staff_picker_packer");
    const [pickerOutcome] = await results(picker, [complete(order.id, 3)]);
    expect(pickerOutcome).toMatchObject({
      status: "REJECTED",
      code: "STEP_NOT_PERMITTED"
    });

    const admin = await createSessionForRole("admin");
    const [off] = await results(admin, [complete(order.id, 3)]);
    expect(off).toMatchObject({
      status: "REJECTED",
      code: "STEP_NOT_PERMITTED"
    });

    await setting(STAFF_MODE, true);
    const [on] = await results(admin, [complete(order.id, 3)]);
    expect(on?.status).toBe("APPLIED");
    await setting(STAFF_MODE, false);
    const [offAgain] = await results(admin, [complete(order.id, 4)]);
    expect(offAgain).toMatchObject({
      status: "REJECTED",
      code: "STEP_NOT_PERMITTED"
    });
    expect((await orderRow(order.id)).done).toBe(3);
  });

  it("2C-A05 staff, including a staff user with cap_dispatch, cannot dispatch from the queue even with the override on; a forged item is rejected (scenario 43)", async () => {
    await setting(OVERRIDE, true);
    const staff = await createSessionForRole("staff_full");
    // Make sure a bare cap_dispatch account exists before the combined one
    // below: createSessionForRole("cap_dispatch") in this and other test files
    // picks the first such account by subject, and it must stay capability-only.
    await createUserForRole("cap_dispatch");
    const unique = randomUUID();
    const withCapability = await owner.query<{ id: string }>(
      `INSERT INTO users (oidc_subject, name, email)
       VALUES ($1, 'SQL 2C staff with dispatch capability', $2) RETURNING id`,
      [`sync-2c-${unique}`, `sync-2c-${unique}@example.test`]
    );
    const capabilityId = withCapability.rows[0]?.id ?? "";
    await owner.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'staff_full'), ($1, 'cap_dispatch')`,
      [capabilityId]
    );
    const capability = await createSessionForUser(capabilityId);
    for (const session of [staff, capability]) {
      const order = await fixtureOrder({ done: 5 });
      const [outcome] = await results(session, [dispatchItem(order.id)]);
      expect(outcome).toMatchObject({
        status: "REJECTED",
        code: "OFFLINE_DISPATCH_NOT_AUTHORIZED"
      });
      expect(await orderRow(order.id)).toMatchObject({
        lifecycle_status: "PREPARING"
      });
      const dispatches = await owner.query(
        `SELECT 1 FROM dispatches WHERE order_id = $1`,
        [order.id]
      );
      expect(dispatches.rowCount).toBe(0);
    }
    // A bare cap_dispatch account has no order access, so the endpoint refuses it.
    const bare = await createSessionForRole("cap_dispatch");
    const order = await fixtureOrder({ done: 5 });
    expect((await sync(bare, [dispatchItem(order.id)])).status).toBe(403);
  });

  it("2C-A06 with the override off the Owner's queued dispatch is rejected too (scenario 21)", async () => {
    const order = await fixtureOrder({ done: 5 });
    const ownerSession = await createSessionForRole("owner");
    const [outcome] = await results(ownerSession, [dispatchItem(order.id)]);
    expect(outcome).toMatchObject({
      status: "REJECTED",
      code: "OFFLINE_DISPATCH_NOT_AUTHORIZED"
    });
    expect((await orderRow(order.id)).lifecycle_status).toBe("PREPARING");
  });

  it("2C-A07 with the override on, Owner and Admin dispatches are applied at sync time and flagged offline (scenario 23)", async () => {
    await setting(OVERRIDE, true);
    for (const role of ["owner", "admin"]) {
      const order = await fixtureOrder({ done: 5 });
      const session = await createSessionForRole(role);
      const deviceTime = new Date(Date.now() - 3 * 3_600_000).toISOString();
      const queued = dispatchItem(order.id, {
        client_occurred_at: deviceTime
      });
      const before = Date.now();
      const [outcome] = await results(session, [queued]);
      expect(outcome?.status).toBe("APPLIED");

      const row = await orderRow(order.id);
      expect(row.lifecycle_status).toBe("DISPATCHED");
      expect(row.dispatched_at?.getTime()).toBeGreaterThanOrEqual(
        before - 2000
      );
      const stored = (
        await owner.query<{
          is_offline: boolean;
          client_occurred_at: Date;
          tracking_number: string;
        }>(
          `SELECT is_offline, client_occurred_at, tracking_number FROM dispatches WHERE order_id = $1`,
          [order.id]
        )
      ).rows[0];
      expect(stored?.is_offline).toBe(true);
      expect(stored?.tracking_number).toBe("TRK-OFF-123");
      expect(stored?.client_occurred_at.toISOString()).toBe(deviceTime);
      const audit = await owner.query(
        `SELECT 1 FROM audit_events WHERE event_type = 'ORDER_DISPATCHED' AND details ->> 'order_id' = $1`,
        [order.id]
      );
      expect(audit.rowCount).toBe(1);

      const [replay] = await results(session, [queued]);
      expect(replay?.status).toBe("ALREADY_APPLIED");
      const count = await owner.query(
        `SELECT 1 FROM dispatches WHERE order_id = $1`,
        [order.id]
      );
      expect(count.rowCount).toBe(1);
    }
  });

  it("2C-A08 a queued dispatch is validated by state, not by version: dispatched elsewhere, incomplete, cancelled or reset are rejected", async () => {
    await setting(OVERRIDE, true);
    const ownerSession = await createSessionForRole("owner");

    const elsewhere = await fixtureOrder({ done: 5 });
    const online = await createTestApp();
    const version = (await orderRow(elsewhere.id)).order_version;
    const onlineResponse = await request(online)
      .post(`/api/v1/orders/${elsewhere.id}/dispatch`)
      .set("Cookie", ownerSession.cookie)
      .set("X-CSRF-Token", ownerSession.csrfToken)
      .send({
        request_id: randomUUID(),
        expected_version: version,
        tracking_number: "TRK-ONLINE-9"
      });
    expect(onlineResponse.status).toBe(200);
    const [second] = await results(ownerSession, [dispatchItem(elsewhere.id)]);
    expect(second).toMatchObject({
      status: "REJECTED",
      code: "ALREADY_DISPATCHED"
    });

    const incomplete = await fixtureOrder({ done: 4 });
    const [notDone] = await results(ownerSession, [
      dispatchItem(incomplete.id)
    ]);
    expect(notDone).toMatchObject({
      status: "REJECTED",
      code: "CHECKLIST_INCOMPLETE"
    });

    const cancelled = await fixtureOrder({ done: 5, status: "CANCELLED" });
    const [gone] = await results(ownerSession, [dispatchItem(cancelled.id)]);
    expect(gone).toMatchObject({
      status: "REJECTED",
      code: "INVALID_LIFECYCLE"
    });

    const reset = await fixtureOrder({ done: 5 });
    await owner.query(`UPDATE orders SET checklist_epoch = 2 WHERE id = $1`, [
      reset.id
    ]);
    const [stale] = await results(ownerSession, [
      dispatchItem(reset.id, { checklist_epoch: 0 })
    ]);
    expect(stale).toMatchObject({
      status: "REJECTED",
      code: "CHECKLIST_RESET"
    });
    expect((await orderRow(reset.id)).lifecycle_status).toBe("PREPARING");
  });

  it("2C-A09 every rejection is audited with type, order and code and no personal data (scenario 24)", async () => {
    const order = await fixtureOrder({ done: 5 });
    const staff = await createSessionForRole("staff_full");
    const [outcome] = await results(staff, [dispatchItem(order.id)]);
    expect(outcome?.status).toBe("REJECTED");
    const events = await rejectedEvents(order.id);
    expect(events).toHaveLength(1);
    expect(events[0]?.details).toEqual({
      item_type: "DISPATCH",
      order_id: order.id,
      code: "OFFLINE_DISPATCH_NOT_AUTHORIZED"
    });
    expect(events[0]?.actor_id).not.toBeNull();
    expect(JSON.stringify(events[0]?.details)).not.toMatch(
      /923001234567|House 1|TRK-OFF/
    );

    const unknownId = randomUUID();
    const [missing] = await results(staff, [complete(unknownId, 1)]);
    expect(missing).toMatchObject({ status: "REJECTED", code: "NOT_FOUND" });
    expect(await rejectedEvents(unknownId)).toHaveLength(1);
  });

  it("2C-A10 an ALREADY_APPLIED replay writes no new audit and a changed payload under the same request id is rejected", async () => {
    const order = await fixtureOrder();
    const staff = await createSessionForRole("staff_full");
    const first = complete(order.id, 1);
    await results(staff, [first]);
    const [replay] = await results(staff, [first]);
    expect(replay?.status).toBe("ALREADY_APPLIED");
    expect(await rejectedEvents(order.id)).toHaveLength(0);

    const [conflict] = await results(staff, [
      { ...first, type: "CHECKLIST_UNDO" }
    ]);
    expect(conflict).toMatchObject({
      status: "REJECTED",
      code: "IDEMPOTENCY_CONFLICT"
    });
  });

  it("2C-A11 the request is validated and guarded: 401, 403, CSRF, empty, oversized, unknown type, extra fields", async () => {
    const order = await fixtureOrder();
    const staff = await createSessionForRole("staff_full");
    expect((await sync(null, [complete(order.id, 1)])).status).toBe(401);
    const customer = await createSessionForRole("customer");
    expect((await sync(customer, [complete(order.id, 1)])).status).toBe(403);

    const app = await createTestApp();
    const noCsrf = await request(app)
      .post("/api/v1/offline-sync")
      .set("Cookie", staff.cookie)
      .send({ items: [complete(order.id, 1)] });
    expect(noCsrf.status).toBe(403);

    expect((await sync(staff, [])).status).toBe(400);
    expect(
      (
        await sync(
          staff,
          Array.from({ length: 101 }, () => complete(order.id, 1))
        )
      ).status
    ).toBe(400);
    expect(
      (
        await sync(staff, [
          item(
            "DISPATCH",
            order.id,
            { tracking_number: "x" },
            { type: "DELIVER" as never }
          )
        ])
      ).status
    ).toBe(400);
    expect(
      (await sync(staff, [{ ...complete(order.id, 1), expected_version: 3 }]))
        .status
    ).toBe(400);
    expect((await sync(staff, [complete(order.id, 9 as never)])).status).toBe(
      400
    );
    expect((await orderRow(order.id)).done).toBe(0);
  });
});

describe("Slice 2C offline dispatch override", () => {
  it("2C-A12 only the Owner can change the override, online, with a reason; each change is audited (scenario 22)", async () => {
    const ownerSession = await createSessionForRole("owner");
    const admin = await createSessionForRole("admin");
    const staff = await createSessionForRole("staff_full");
    const body = {
      request_id: randomUUID(),
      enabled: true,
      reason: "Internet is down all week"
    };

    expect((await patchOverride(null, body)).status).toBe(401);
    expect((await patchOverride(admin, body)).status).toBe(403);
    expect((await patchOverride(staff, body)).status).toBe(403);
    const app = await createTestApp();
    expect(
      (
        await request(app)
          .patch("/api/v1/settings/offline-dispatch-override")
          .set("Cookie", ownerSession.cookie)
          .send(body)
      ).status
    ).toBe(403);
    expect(
      (await patchOverride(ownerSession, { ...body, reason: "  " })).status
    ).toBe(400);
    expect(
      (await patchOverride(ownerSession, { enabled: true, reason: "x" })).status
    ).toBe(400);

    const eventsBefore = await owner.query(
      `SELECT 1 FROM audit_events WHERE event_type = 'SETTING_CHANGED' AND details ->> 'key' = $1`,
      [OVERRIDE]
    );
    const on = await patchOverride(ownerSession, body);
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ allow_offline_dispatch_override: true });
    const audit = await owner.query<{
      details: Record<string, unknown>;
      actor_id: string;
    }>(
      `SELECT details, actor_id FROM audit_events WHERE event_type = 'SETTING_CHANGED'
         AND details ->> 'key' = $1 ORDER BY created_at DESC LIMIT 1`,
      [OVERRIDE]
    );
    expect(audit.rows[0]?.details).toMatchObject({
      old_value: false,
      new_value: true,
      reason: "Internet is down all week"
    });

    const replay = await patchOverride(ownerSession, body);
    expect(replay.status).toBe(200);
    const events = await owner.query(
      `SELECT 1 FROM audit_events WHERE event_type = 'SETTING_CHANGED' AND details ->> 'key' = $1`,
      [OVERRIDE]
    );
    expect(events.rowCount).toBe((eventsBefore.rowCount ?? 0) + 1);

    const off = await patchOverride(ownerSession, {
      request_id: randomUUID(),
      enabled: false,
      reason: "Back online"
    });
    expect(off.body).toMatchObject({ allow_offline_dispatch_override: false });
  });

  it("2C-A13 the flag reaches Owner and Admin through /me and /settings; staff never see it as true", async () => {
    await setting(OVERRIDE, true);
    const app = await createTestApp();
    for (const [role, expected] of [
      ["owner", true],
      ["admin", true],
      ["staff_full", false],
      ["cap_dispatch", false]
    ] as const) {
      const session = await createSessionForRole(role);
      const me = await request(app)
        .get("/api/v1/me")
        .set("Cookie", session.cookie);
      expect(me.body.flags.allow_offline_dispatch_override).toBe(expected);
    }
    const ownerSession = await createSessionForRole("owner");
    const settings = await request(app)
      .get("/api/v1/settings")
      .set("Cookie", ownerSession.cookie);
    expect(settings.body.allow_offline_dispatch_override).toBe(true);
  });
});

describe("Slice 2C offline conflicts", () => {
  async function rejectOne(): Promise<Fixture> {
    const order = await fixtureOrder({ done: 5 });
    const staff = await createSessionForRole("staff_full");
    const [outcome] = await results(staff, [dispatchItem(order.id)]);
    expect(outcome?.status).toBe("REJECTED");
    return order;
  }

  it("2C-A14 a rejected item puts the order in the OFFLINE_CONFLICT group for Owner and Admin only (scenario 24)", async () => {
    const app = await createTestApp();
    const ownerSession = await createSessionForRole("owner");
    const admin = await createSessionForRole("admin");
    const picker = await createSessionForRole("staff_picker_packer");
    const count = async (session: TestSession) => {
      const response = await request(app)
        .get("/api/v1/orders/attention")
        .set("Cookie", session.cookie);
      const summary = AttentionSummarySchema.parse(response.body);
      return summary.groups.find((group) => group.reason === "OFFLINE_CONFLICT")
        ?.count;
    };
    // Rejected items left unreviewed by earlier runs of this shared database
    // would push the new order past the first page of the list below.
    await owner.query(
      `INSERT INTO offline_conflict_reviews (audit_event_id, reviewed_by)
       SELECT a.id, (SELECT id FROM users ORDER BY created_at LIMIT 1)
         FROM audit_events a
        WHERE a.event_type = 'OFFLINE_ACTION_REJECTED'
          AND NOT EXISTS (
            SELECT 1 FROM offline_conflict_reviews r WHERE r.audit_event_id = a.id)`
    );
    const before = await count(ownerSession);
    expect(before).toBeTypeOf("number");

    const order = await rejectOne();
    expect(await count(ownerSession)).toBe((before ?? 0) + 1);
    expect(await count(admin)).toBe((before ?? 0) + 1);
    expect(await count(picker)).toBeUndefined();

    const listed = await request(app)
      .get("/api/v1/orders?reason=OFFLINE_CONFLICT&page_size=100")
      .set("Cookie", ownerSession.cookie);
    expect(listed.status).toBe(200);
    const numbers = listed.body.items as Array<{
      order_number: string;
      attention_reasons: string[];
    }>;
    expect(numbers.some((row) => row.order_number === order.number)).toBe(true);
    const row = numbers.find((entry) => entry.order_number === order.number);
    expect(row?.attention_reasons).toContain("OFFLINE_CONFLICT");

    const staffList = await request(app)
      .get("/api/v1/orders?reason=OFFLINE_CONFLICT&page_size=100")
      .set("Cookie", picker.cookie);
    expect(staffList.body.items).toEqual([]);
  });

  it("2C-A15 Owner and Admin list the rejected items and mark one reviewed once; the audit trail records who (scenario 24)", async () => {
    const app = await createTestApp();
    const ownerSession = await createSessionForRole("owner");
    const admin = await createSessionForRole("admin");
    const staff = await createSessionForRole("staff_full");
    const order = await rejectOne();

    const list = await request(app)
      .get("/api/v1/admin/offline-conflicts?page_size=100")
      .set("Cookie", ownerSession.cookie);
    expect(list.status).toBe(200);
    const parsed = OfflineConflictListSchema.parse(list.body);
    const found = parsed.items.find((entry) => entry.order_id === order.id);
    expect(found).toMatchObject({
      item_type: "DISPATCH",
      code: "OFFLINE_DISPATCH_NOT_AUTHORIZED",
      order_number: order.number,
      reviewed_at: null
    });
    expect(JSON.stringify(found)).not.toMatch(/923001234567|House 1/);

    expect(
      (
        await request(app)
          .get("/api/v1/admin/offline-conflicts")
          .set("Cookie", staff.cookie)
      ).status
    ).toBe(403);

    const target = found?.id ?? "";
    const noCsrf = await request(app)
      .post(`/api/v1/admin/offline-conflicts/${target}/review`)
      .set("Cookie", admin.cookie);
    expect(noCsrf.status).toBe(403);
    const staffReview = await request(app)
      .post(`/api/v1/admin/offline-conflicts/${target}/review`)
      .set("Cookie", staff.cookie)
      .set("X-CSRF-Token", staff.csrfToken);
    expect(staffReview.status).toBe(403);

    const review = await request(app)
      .post(`/api/v1/admin/offline-conflicts/${target}/review`)
      .set("Cookie", admin.cookie)
      .set("X-CSRF-Token", admin.csrfToken);
    expect(review.status).toBe(200);
    expect(review.body).toMatchObject({ id: target });
    const again = await request(app)
      .post(`/api/v1/admin/offline-conflicts/${target}/review`)
      .set("Cookie", ownerSession.cookie)
      .set("X-CSRF-Token", ownerSession.csrfToken);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("ALREADY_REVIEWED");

    const open = await request(app)
      .get("/api/v1/admin/offline-conflicts?page_size=100")
      .set("Cookie", ownerSession.cookie);
    expect(
      OfflineConflictListSchema.parse(open.body).items.some(
        (entry) => entry.id === target
      )
    ).toBe(false);
    const reviewed = await request(app)
      .get("/api/v1/admin/offline-conflicts?status=reviewed&page_size=100")
      .set("Cookie", ownerSession.cookie);
    const reviewedItem = OfflineConflictListSchema.parse(
      reviewed.body
    ).items.find((entry) => entry.id === target);
    expect(reviewedItem?.reviewed_at).not.toBeNull();
    expect(reviewedItem?.reviewed_by_name).not.toBeNull();

    const audit = await owner.query(
      `SELECT 1 FROM audit_events WHERE event_type = 'OFFLINE_CONFLICT_REVIEWED' AND details ->> 'rejected_event_id' = $1`,
      [target]
    );
    expect(audit.rowCount).toBe(1);

    const unknown = await request(app)
      .post(`/api/v1/admin/offline-conflicts/${randomUUID()}/review`)
      .set("Cookie", ownerSession.cookie)
      .set("X-CSRF-Token", ownerSession.csrfToken);
    expect(unknown.status).toBe(404);
    const notRejected = await owner.query<{ id: string }>(
      `SELECT id FROM audit_events WHERE event_type <> 'OFFLINE_ACTION_REJECTED' LIMIT 1`
    );
    const wrongType = await request(app)
      .post(`/api/v1/admin/offline-conflicts/${notRejected.rows[0]?.id}/review`)
      .set("Cookie", ownerSession.cookie)
      .set("X-CSRF-Token", ownerSession.csrfToken);
    expect(wrongType.status).toBe(404);
    expect(
      (
        await request(app)
          .post("/api/v1/admin/offline-conflicts/not-a-uuid/review")
          .set("Cookie", ownerSession.cookie)
          .set("X-CSRF-Token", ownerSession.csrfToken)
      ).status
    ).toBe(404);
  });

  it("2C-A16 reviewing clears the order from the group, and the order timeline shows the rejection to Owner and Admin only", async () => {
    const app = await createTestApp();
    const ownerSession = await createSessionForRole("owner");
    const picker = await createSessionForRole("staff_picker_packer");
    const order = await rejectOne();

    const timeline = await request(app)
      .get(`/api/v1/orders/${order.id}/timeline`)
      .set("Cookie", ownerSession.cookie);
    const kinds = (timeline.body.items as Array<{ kind: string }>).map(
      (entry) => entry.kind
    );
    expect(kinds).toContain("OFFLINE_ACTION_REJECTED");
    const pickerTimeline = await request(app)
      .get(`/api/v1/orders/${order.id}/timeline`)
      .set("Cookie", picker.cookie);
    const pickerKinds = (
      (pickerTimeline.body.items ?? []) as Array<{ kind: string }>
    ).map((entry) => entry.kind);
    expect(pickerKinds).not.toContain("OFFLINE_ACTION_REJECTED");

    const event = (await rejectedEvents(order.id))[0];
    await request(app)
      .post(`/api/v1/admin/offline-conflicts/${event?.id}/review`)
      .set("Cookie", ownerSession.cookie)
      .set("X-CSRF-Token", ownerSession.csrfToken)
      .expect(200);
    const listed = await request(app)
      .get("/api/v1/orders?reason=OFFLINE_CONFLICT&page_size=100")
      .set("Cookie", ownerSession.cookie);
    expect(
      (listed.body.items as Array<{ order_number: string }>).some(
        (row) => row.order_number === order.number
      )
    ).toBe(false);
  });
});
