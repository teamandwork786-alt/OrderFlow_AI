import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  StaffOrderListSchema,
  StaffOrderSchema,
  TimelineSchema,
  AttentionSummarySchema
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
  "PENDING_PAYMENT" | "PAID" | "PREPARING" | "DISPATCHED" | "CANCELLED";

async function fixtureOrder(options: {
  status?: Status;
  stepsDone?: number;
  paidHoursAgo?: number;
  name?: string;
}): Promise<{ id: string; number: string }> {
  const status = options.status ?? "PAID";
  const paid = status !== "PENDING_PAYMENT" && status !== "CANCELLED";
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at, dispatched_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr, cancelled_at, cancellation_reason)
     VALUES ($1, 'MANUAL', $2, '+923001234567', 'House 1, Street 2, Lahore',
       $3::text, $4, $5, 500, 0, 500,
       CASE WHEN $3::text = 'CANCELLED' THEN now() - interval '5 minutes' END, CASE WHEN $3::text = 'CANCELLED' THEN 'Test fixture' END)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      options.name ?? `CL ${randomUUID().slice(0, 6)}`,
      status,
      paid
        ? new Date(
            Date.now() - (options.paidHoursAgo ?? 0) * 3_600_000
          ).toISOString()
        : null,
      status === "DISPATCHED" ? new Date().toISOString() : null
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("fixture order missing");
  const who = (
    await owner.query<{ id: string }>(
      `SELECT id FROM users ORDER BY created_at LIMIT 1`
    )
  ).rows[0]?.id;
  for (let step = 1; step <= 5; step += 1) {
    const done = step <= (options.stepsDone ?? 0);
    await owner.query(
      `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        row.id,
        step,
        done,
        done ? new Date().toISOString() : null,
        done ? who : null
      ]
    );
  }
  return { id: row.id, number: row.order_number };
}

async function orderState(id: string) {
  const result = await owner.query<{
    lifecycle_status: string;
    order_version: number;
    checklist_epoch: number;
    done: number;
  }>(
    `SELECT o.lifecycle_status, o.order_version, o.checklist_epoch,
            (SELECT count(*)::int FROM checklist_steps c WHERE c.order_id = o.id AND c.is_completed) AS done
       FROM orders o WHERE o.id = $1`,
    [id]
  );
  const row = result.rows[0];
  if (!row) throw new Error("order missing");
  return row;
}

async function act(
  session: TestSession | null,
  orderId: string,
  step: number,
  action: "complete" | "undo",
  body: Record<string, unknown> = {}
) {
  const app = await createTestApp();
  const call = request(app).post(
    `/api/v1/orders/${orderId}/checklist/${step}/${action}`
  );
  if (session)
    call.set("Cookie", session.cookie).set("X-CSRF-Token", session.csrfToken);
  return call.send({ request_id: randomUUID(), checklist_epoch: 0, ...body });
}

async function detail(session: TestSession, id: string) {
  const app = await createTestApp();
  return request(app).get(`/api/v1/orders/${id}`).set("Cookie", session.cookie);
}

async function setStaffMode(
  session: TestSession,
  enabled: boolean,
  reason = "Short staffed today"
) {
  const app = await createTestApp();
  return request(app)
    .patch("/api/v1/settings/admin-staff-mode")
    .set("Cookie", session.cookie)
    .set("X-CSRF-Token", session.csrfToken)
    .send({ enabled, reason });
}

beforeAll(async () => {
  await owner.query(
    `UPDATE system_settings SET value = 'false'::jsonb WHERE key = 'admin_can_perform_staff_tasks'`
  );
});
afterAll(async () => {
  await owner.query(
    `UPDATE system_settings SET value = 'false'::jsonb WHERE key = 'admin_can_perform_staff_tasks'`
  );
  await owner.end();
});

describe("Slice 2A checklist", () => {
  it("2A-A01 steps run in order, only the latest can be undone, step 1 moves the lifecycle (scenario 7)", async () => {
    const order = await fixtureOrder({});
    const staff = await createSessionForRole("staff_full");

    const outOfOrder = await act(staff, order.id, 2, "complete");
    expect(outOfOrder.status).toBe(409);
    expect(outOfOrder.body.error.code).toBe("STEP_OUT_OF_ORDER");

    const first = await act(staff, order.id, 1, "complete");
    expect(first.status).toBe(200);
    const parsed = StaffOrderSchema.parse(first.body);
    expect(parsed).toMatchObject({
      lifecycle_status: "PREPARING",
      completed_steps: 1,
      order_version: 2
    });
    expect(parsed.checklist[0]?.completed_by_name).toEqual(expect.any(String));

    const again = await act(staff, order.id, 1, "complete");
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe("STEP_ALREADY_DONE");

    for (const step of [2, 3, 4, 5]) {
      expect((await act(staff, order.id, step, "complete")).status).toBe(200);
    }
    const full = await orderState(order.id);
    expect(full).toMatchObject({
      lifecycle_status: "PREPARING",
      done: 5,
      order_version: 2
    });

    const notLatest = await act(staff, order.id, 3, "undo");
    expect(notLatest.status).toBe(409);
    expect(notLatest.body.error.code).toBe("STEP_NOT_LATEST");
    const notDone = await act(
      staff,
      (await fixtureOrder({ stepsDone: 1, status: "PREPARING" })).id,
      2,
      "undo"
    );
    expect(notDone.status).toBe(409);

    for (const step of [5, 4, 3, 2]) {
      expect((await act(staff, order.id, step, "undo")).status).toBe(200);
    }
    expect(await orderState(order.id)).toMatchObject({
      lifecycle_status: "PREPARING",
      done: 1,
      order_version: 2
    });
    const undoOne = await act(staff, order.id, 1, "undo");
    expect(undoOne.status).toBe(200);
    expect(StaffOrderSchema.parse(undoOne.body)).toMatchObject({
      lifecycle_status: "PAID",
      completed_steps: 0,
      order_version: 3
    });
  });

  it("2A-A02 each profile can act only on its steps; undo needs the same permission (scenario 33)", async () => {
    const picker = await createSessionForRole("staff_picker_packer");
    const inspector = await createSessionForRole("staff_inspector");
    const full = await createSessionForRole("staff_full");

    const order = await fixtureOrder({});
    expect((await act(picker, order.id, 1, "complete")).status).toBe(200);
    expect((await act(picker, order.id, 2, "complete")).status).toBe(200);
    const denied = await act(picker, order.id, 3, "complete");
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe("STEP_NOT_PERMITTED");
    expect((await act(inspector, order.id, 1, "undo")).status).toBe(403);
    expect((await act(inspector, order.id, 2, "undo")).status).toBe(403);
    for (const step of [3, 4, 5]) {
      expect((await act(inspector, order.id, step, "complete")).status).toBe(
        200
      );
    }
    const pickerUndo = await act(picker, order.id, 5, "undo");
    expect(pickerUndo.status).toBe(403);
    expect(pickerUndo.body.error.code).toBe("STEP_NOT_PERMITTED");
    expect((await act(inspector, order.id, 5, "undo")).status).toBe(200);

    const other = await fixtureOrder({});
    for (const step of [1, 2, 3, 4, 5]) {
      expect((await act(full, other.id, step, "complete")).status).toBe(200);
    }
    const inspectorFirst = await fixtureOrder({});
    const refused = await act(inspector, inspectorFirst.id, 1, "complete");
    expect(refused.status).toBe(403);
    expect(await orderState(inspectorFirst.id)).toMatchObject({
      lifecycle_status: "PAID",
      done: 0
    });
  });

  it("2A-A03 Admin cannot act by default, can after the Owner switches it on, and is refused again after it is off (scenarios 34, 64)", async () => {
    const ownerSession = await createSessionForRole("owner");
    const admin = await createSessionForRole("admin");
    const order = await fixtureOrder({});

    const before = await act(admin, order.id, 1, "complete");
    expect(before.status).toBe(403);
    expect(before.body.error.code).toBe("STEP_NOT_PERMITTED");

    const app = await createTestApp();
    const adminPatch = await setStaffMode(admin, true);
    expect(adminPatch.status).toBe(403);
    const noReason = await request(app)
      .patch("/api/v1/settings/admin-staff-mode")
      .set("Cookie", ownerSession.cookie)
      .set("X-CSRF-Token", ownerSession.csrfToken)
      .send({ enabled: true, reason: "  " });
    expect(noReason.status).toBe(400);
    const noCsrf = await request(app)
      .patch("/api/v1/settings/admin-staff-mode")
      .set("Cookie", ownerSession.cookie)
      .send({ enabled: true, reason: "x" });
    expect(noCsrf.status).toBe(403);

    const on = await setStaffMode(ownerSession, true, "Picker is out sick");
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({ admin_can_perform_staff_tasks: true });
    const audit = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events WHERE event_type = 'SETTING_CHANGED'
         AND details->>'key' = 'admin_can_perform_staff_tasks' ORDER BY created_at DESC LIMIT 1`
    );
    expect(audit.rows[0]?.details).toMatchObject({
      old_value: false,
      new_value: true,
      reason: "Picker is out sick"
    });

    const me = await request(app).get("/api/v1/me").set("Cookie", admin.cookie);
    expect(me.body.flags.admin_can_perform_staff_tasks).toBe(true);
    expect(me.body.allowed_checklist_steps).toEqual([1, 2, 3, 4, 5]);
    expect((await act(admin, order.id, 1, "complete")).status).toBe(200);

    const off = await setStaffMode(ownerSession, false, "Back to normal");
    expect(off.status).toBe(200);
    const after = await act(admin, order.id, 2, "complete");
    expect(after.status).toBe(403);
    expect(
      (await request(app).get("/api/v1/me").set("Cookie", admin.cookie)).body
        .allowed_checklist_steps
    ).toEqual([]);
    // The Owner is never restricted by the switch.
    expect((await act(ownerSession, order.id, 2, "complete")).status).toBe(200);
  });

  it("2A-A04 only PAID or PREPARING orders can be worked; others are refused or hidden", async () => {
    const staff = await createSessionForRole("staff_full");
    const ownerSession = await createSessionForRole("owner");
    const dispatched = await fixtureOrder({
      status: "DISPATCHED",
      stepsDone: 5
    });
    const response = await act(staff, dispatched.id, 5, "undo");
    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("INVALID_LIFECYCLE");

    const unpaid = await fixtureOrder({ status: "PENDING_PAYMENT" });
    expect((await act(staff, unpaid.id, 1, "complete")).status).toBe(404);
    const unpaidOwner = await act(ownerSession, unpaid.id, 1, "complete");
    expect(unpaidOwner.status).toBe(409);
    expect(unpaidOwner.body.error.code).toBe("INVALID_LIFECYCLE");

    const cancelled = await fixtureOrder({ status: "CANCELLED" });
    expect((await act(staff, cancelled.id, 1, "complete")).status).toBe(404);
    expect((await act(staff, randomUUID(), 1, "complete")).status).toBe(404);
    expect((await act(staff, "not-a-uuid", 1, "complete")).status).toBe(404);
    expect((await act(staff, dispatched.id, 9, "complete")).status).toBe(404);
  });

  it("2A-A05 a wrong checklist epoch, a repeated request id and a reused id are handled", async () => {
    const staff = await createSessionForRole("staff_full");
    const order = await fixtureOrder({});
    const stale = await act(staff, order.id, 1, "complete", {
      checklist_epoch: 3
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe("CHECKLIST_RESET");
    expect((await orderState(order.id)).done).toBe(0);

    const requestId = randomUUID();
    const first = await act(staff, order.id, 1, "complete", {
      request_id: requestId
    });
    const replay = await act(staff, order.id, 1, "complete", {
      request_id: requestId
    });
    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(replay.body).toEqual(first.body);
    const audits = await owner.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM audit_events
        WHERE event_type = 'CHECKLIST_STEP_COMPLETED' AND details->>'order_id' = $1`,
      [order.id]
    );
    expect(audits.rows[0]?.count).toBe("1");
    const reused = await act(staff, order.id, 2, "complete", {
      request_id: requestId
    });
    expect(reused.status).toBe(409);
    expect(reused.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("2A-A06 two staff completing the same step at once: exactly one succeeds", async () => {
    const one = await createSessionForRole("staff_full", 0);
    const two = await createSessionForRole("staff_full", 1);
    const order = await fixtureOrder({});
    const [left, right] = await Promise.all([
      act(one, order.id, 1, "complete"),
      act(two, order.id, 1, "complete")
    ]);
    expect([left.status, right.status].sort()).toEqual([200, 409]);
    expect(await orderState(order.id)).toMatchObject({
      done: 1,
      order_version: 2
    });
  });

  it("2A-A07 anonymous, customer and capability-only callers are refused; CSRF is required", async () => {
    const order = await fixtureOrder({});
    expect((await act(null, order.id, 1, "complete")).status).toBe(401);
    for (const role of ["customer", "cap_dispatch", "cap_report"]) {
      const session = await createSessionForRole(role);
      expect((await act(session, order.id, 1, "complete")).status).toBe(403);
    }
    const staff = await createSessionForRole("staff_full");
    const app = await createTestApp();
    const noCsrf = await request(app)
      .post(`/api/v1/orders/${order.id}/checklist/1/complete`)
      .set("Cookie", staff.cookie)
      .send({ request_id: randomUUID(), checklist_epoch: 0 });
    expect(noCsrf.status).toBe(403);
    const bad = await act(staff, order.id, 1, "complete", {
      request_id: "nope"
    });
    expect(bad.status).toBe(400);
    expect((await orderState(order.id)).done).toBe(0);
  });

  it("2A-A08 the detail carries the epoch, who completed a step and the notes", async () => {
    const staff = await createSessionForRole("staff_full");
    const order = await fixtureOrder({});
    await act(staff, order.id, 1, "complete");
    const body = StaffOrderSchema.parse((await detail(staff, order.id)).body);
    expect(body.checklist_epoch).toBe(0);
    expect(
      body.checklist.find((step) => step.step_number === 1)?.completed_by_name
    ).toEqual(expect.any(String));
    expect(
      body.checklist.find((step) => step.step_number === 2)?.completed_by_name
    ).toBeNull();
    expect(body.exception_notes).toEqual([]);
  });
});

describe("Slice 2A exception notes (scenario 63)", () => {
  async function addNote(
    session: TestSession | null,
    orderId: string,
    body: Record<string, unknown>
  ) {
    const app = await createTestApp();
    const call = request(app).post(`/api/v1/orders/${orderId}/notes`);
    if (session)
      call.set("Cookie", session.cookie).set("X-CSRF-Token", session.csrfToken);
    return call.send({ request_id: randomUUID(), ...body });
  }

  it("2A-A09 all three staff profiles, Admin and Owner can add a note; it is stored with its author", async () => {
    const order = await fixtureOrder({});
    for (const role of [
      "staff_picker_packer",
      "staff_inspector",
      "staff_full",
      "admin",
      "owner"
    ]) {
      const session = await createSessionForRole(role);
      const response = await addNote(session, order.id, {
        body: `Note from ${role}`
      });
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ body: `Note from ${role}` });
    }
    const owner1 = await createSessionForRole("owner");
    const notes = StaffOrderSchema.parse(
      (await detail(owner1, order.id)).body
    ).exception_notes;
    expect(notes.map((note) => note.body)).toHaveLength(5);
    expect(notes[0]?.author_name).toEqual(expect.any(String));
    const audit = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events WHERE event_type = 'ORDER_NOTE_ADDED' AND details->>'order_id' = $1`,
      [order.id]
    );
    expect(audit.rowCount).toBe(5);
    expect(JSON.stringify(audit.rows.map((row) => row.details))).not.toContain(
      "Note from"
    );
  });

  it("2A-A10 length, blank text, roles, scope, CSRF and idempotency are enforced", async () => {
    const order = await fixtureOrder({});
    const staff = await createSessionForRole("staff_full");
    expect(
      (await addNote(staff, order.id, { body: "x".repeat(500) })).status
    ).toBe(201);
    expect(
      (await addNote(staff, order.id, { body: "x".repeat(501) })).status
    ).toBe(400);
    expect((await addNote(staff, order.id, { body: "   " })).status).toBe(400);
    expect((await addNote(null, order.id, { body: "hi" })).status).toBe(401);
    for (const role of ["customer", "cap_dispatch"]) {
      expect(
        (
          await addNote(await createSessionForRole(role), order.id, {
            body: "hi"
          })
        ).status
      ).toBe(403);
    }
    const unpaid = await fixtureOrder({ status: "PENDING_PAYMENT" });
    expect((await addNote(staff, unpaid.id, { body: "hi" })).status).toBe(404);
    expect((await addNote(staff, randomUUID(), { body: "hi" })).status).toBe(
      404
    );
    const app = await createTestApp();
    const noCsrf = await request(app)
      .post(`/api/v1/orders/${order.id}/notes`)
      .set("Cookie", staff.cookie)
      .send({ request_id: randomUUID(), body: "hi" });
    expect(noCsrf.status).toBe(403);

    const requestId = randomUUID();
    const first = await addNote(staff, order.id, {
      request_id: requestId,
      body: "Same"
    });
    const replay = await addNote(staff, order.id, {
      request_id: requestId,
      body: "Same"
    });
    expect(replay.status).toBe(201);
    expect(replay.body).toEqual(first.body);
    const changed = await addNote(staff, order.id, {
      request_id: requestId,
      body: "Different"
    });
    expect(changed.status).toBe(409);
    const count = await owner.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM order_notes WHERE order_id = $1 AND body = 'Same'`,
      [order.id]
    );
    expect(count.rows[0]?.count).toBe("1");
  });
});

describe("Slice 2A timeline and Needs attention", () => {
  it("2A-A11 the timeline lists what happened in order, without personal data; payment problems are Owner-only", async () => {
    const staff = await createSessionForRole("staff_full");
    const ownerSession = await createSessionForRole("owner");
    const order = await fixtureOrder({});
    await act(staff, order.id, 1, "complete");
    await act(staff, order.id, 2, "complete");
    await act(staff, order.id, 2, "undo");
    const app = await createTestApp();
    await request(app)
      .post(`/api/v1/orders/${order.id}/notes`)
      .set("Cookie", staff.cookie)
      .set("X-CSRF-Token", staff.csrfToken)
      .send({ request_id: randomUUID(), body: "Frame has a scratch" });
    await owner.query(
      `INSERT INTO payment_events (provider, provider_event_id, order_id, amount, currency, status, reason)
       VALUES ('mock', $1, $2, 1, 'PKR', 'REJECTED', 'ORDER_NOT_PAYABLE')`,
      [`evt_${randomUUID()}`, order.id]
    );
    const staffView = TimelineSchema.parse(
      (
        await request(app)
          .get(`/api/v1/orders/${order.id}/timeline`)
          .set("Cookie", staff.cookie)
      ).body
    );
    const kinds = staffView.items.map((entry) => entry.kind);
    expect(kinds).toEqual(
      expect.arrayContaining([
        "CHECKLIST_STEP_COMPLETED",
        "CHECKLIST_STEP_UNDONE",
        "ORDER_NOTE_ADDED"
      ])
    );
    expect(kinds).not.toContain("PAYMENT_REJECTED");
    const times = staffView.items.map((entry) => Date.parse(entry.at));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    expect(JSON.stringify(staffView)).not.toMatch(/\+92|Street|@example/);
    const note = staffView.items.find(
      (entry) => entry.kind === "ORDER_NOTE_ADDED"
    );
    expect(note?.label).toContain("Frame has a scratch");

    expect(
      (
        await request(app)
          .get(`/api/v1/orders/${order.id}/timeline`)
          .set("Cookie", ownerSession.cookie)
      ).status
    ).toBe(200);
    const unpaid = await fixtureOrder({ status: "PENDING_PAYMENT" });
    expect(
      (
        await request(app)
          .get(`/api/v1/orders/${unpaid.id}/timeline`)
          .set("Cookie", staff.cookie)
      ).status
    ).toBe(404);
    expect(
      (
        await request(app)
          .get(`/api/v1/orders/${order.id}/timeline`)
          .set("Cookie", (await createSessionForRole("customer")).cookie)
      ).status
    ).toBe(403);
  });

  it("2A-A12 SLA_OVERDUE marks only paid orders with no step done that waited past the limit (scenario 46)", async () => {
    const tag = `SLA${randomUUID().slice(0, 5)}`;
    const late = await fixtureOrder({ paidHoursAgo: 30, name: `${tag} late` });
    const fresh = await fixtureOrder({ paidHoursAgo: 2, name: `${tag} fresh` });
    const started = await fixtureOrder({
      status: "PREPARING",
      stepsDone: 1,
      paidHoursAgo: 40,
      name: `${tag} started`
    });
    const staff = await createSessionForRole("staff_full");
    const ownerSession = await createSessionForRole("owner");
    const app = await createTestApp();
    const list = async (session: TestSession, query: Record<string, string>) =>
      StaffOrderListSchema.parse(
        (
          await request(app)
            .get("/api/v1/orders")
            .query({ q: tag, ...query })
            .set("Cookie", session.cookie)
        ).body
      );
    const rows = (await list(staff, {})).items;
    const byNumber = new Map(rows.map((row) => [row.order_number, row]));
    expect(byNumber.get(late.number)?.attention_reasons).toEqual([
      "SLA_OVERDUE"
    ]);
    expect(byNumber.get(fresh.number)?.attention_reasons).toEqual([]);
    expect(byNumber.get(started.number)?.attention_reasons).toEqual([]);

    const overdue = await list(staff, { reason: "SLA_OVERDUE" });
    expect(overdue.items.map((row) => row.order_number)).toEqual([late.number]);
    // Groups that belong to Owner and Admin return nothing for staff.
    expect((await list(staff, { reason: "PAYMENT_ISSUE" })).total).toBe(0);
    expect(
      (await list(ownerSession, { reason: "SLA_OVERDUE" })).items.map(
        (row) => row.order_number
      )
    ).toEqual([late.number]);
  });

  it("2A-A13 the attention summary returns each visible group with its count, by role", async () => {
    const tag = `ATT${randomUUID().slice(0, 5)}`;
    await fixtureOrder({ paidHoursAgo: 48, name: `${tag} a` });
    const issue = await fixtureOrder({
      status: "PENDING_PAYMENT",
      name: `${tag} b`
    });
    await owner.query(
      `INSERT INTO payment_events (provider, provider_event_id, order_id, amount, currency, status, reason)
       VALUES ('mock', $1, $2, 1, 'PKR', 'REJECTED', 'AMOUNT_MISMATCH')`,
      [`evt_${randomUUID()}`, issue.id]
    );
    const app = await createTestApp();
    const get = async (session: TestSession) =>
      AttentionSummarySchema.parse(
        (
          await request(app)
            .get("/api/v1/orders/attention")
            .set("Cookie", session.cookie)
        ).body
      ).groups;
    const staffGroups = await get(await createSessionForRole("staff_full"));
    expect(staffGroups.map((group) => group.reason)).toEqual(["SLA_OVERDUE"]);
    expect(staffGroups[0]?.count).toBeGreaterThanOrEqual(1);
    const ownerGroups = await get(await createSessionForRole("owner"));
    const reasons = ownerGroups.map((group) => group.reason);
    expect(reasons).toEqual(
      expect.arrayContaining(["PAYMENT_ISSUE", "SLA_OVERDUE"])
    );
    expect(
      ownerGroups.find((group) => group.reason === "PAYMENT_ISSUE")?.count
    ).toBeGreaterThanOrEqual(1);
    expect(
      (
        await request(app)
          .get("/api/v1/orders/attention")
          .set("Cookie", (await createSessionForRole("customer")).cookie)
      ).status
    ).toBe(403);
  });
});
