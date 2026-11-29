import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { Prisma } from "@prisma/client";
import { afterAll, describe, expect, it } from "vitest";
import {
  ORDER_STAGES,
  StaffOrderListSchema,
  StageCountsSchema,
  orderStage,
  type OrderStage,
  type QueueView,
  type StageCounts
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

type FixtureStatus = "PENDING_PAYMENT" | "PAID" | "PREPARING" | "CANCELLED";

/** A manual order with `stepsDone` completed steps (steps 1..n). */
async function fixtureOrder(
  status: FixtureStatus,
  stepsDone = 0
): Promise<{ id: string; number: string }> {
  const paid = status === "PAID" || status === "PREPARING";
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr, cancelled_at, cancellation_reason)
     VALUES ($1, 'MANUAL', $2, '+923001234567', 'House 1, Street 2, Lahore',
       $3::text, $4, 500, 0, 500,
       CASE WHEN $3::text = 'CANCELLED' THEN now() END,
       CASE WHEN $3::text = 'CANCELLED' THEN 'Test fixture' END)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      `STG ${randomUUID().slice(0, 6)}`,
      status,
      paid ? new Date().toISOString() : null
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
    const done = step <= stepsDone;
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

async function counts(session: TestSession): Promise<StageCounts> {
  const response = await request(await createTestApp())
    .get("/api/v1/orders/stage-counts")
    .set("Cookie", session.cookie);
  expect(response.status).toBe(200);
  return StageCountsSchema.parse(response.body);
}

/** The views (among the five stage views) whose list holds the order. */
async function viewsHolding(
  session: TestSession,
  orderNumber: string
): Promise<QueueView[]> {
  const found: QueueView[] = [];
  for (const view of [
    "to_pick",
    "picked",
    "inspected",
    "dispatched",
    "completed"
  ] as const) {
    const response = await request(await createTestApp())
      .get("/api/v1/orders")
      .query({ view, q: orderNumber })
      .set("Cookie", session.cookie);
    expect(response.status).toBe(200);
    const list = StaffOrderListSchema.parse(response.body);
    if (list.items.some((row) => row.order_number === orderNumber)) {
      found.push(view);
    }
  }
  return found;
}

async function post(session: TestSession, path: string, body: object) {
  return request(await createTestApp())
    .post(path)
    .set("Cookie", session.cookie)
    .set("X-CSRF-Token", session.csrfToken)
    .send({ request_id: randomUUID(), ...body });
}

async function step(
  session: TestSession,
  orderId: string,
  number: number,
  action: "complete" | "undo"
) {
  const response = await post(
    session,
    `/api/v1/orders/${orderId}/checklist/${number}/${action}`,
    { checklist_epoch: 0 }
  );
  expect(response.status).toBe(200);
}

async function version(orderId: string): Promise<number> {
  const row = (
    await owner.query<{ order_version: number }>(
      `SELECT order_version FROM orders WHERE id = $1`,
      [orderId]
    )
  ).rows[0];
  if (!row) throw new Error("order missing");
  return row.order_version;
}

function delta(after: StageCounts, before: StageCounts): StageCounts {
  return Object.fromEntries(
    ORDER_STAGES.map((stage) => [stage, after[stage] - before[stage]])
  ) as StageCounts;
}

describe("Order stage tabs", () => {
  it("STG-U01 the shared rule puts every paid, uncancelled order in exactly one stage", () => {
    expect(orderStage("PAID", 0)).toBe("to_pick");
    expect(orderStage("PREPARING", 1)).toBe("to_pick");
    expect(orderStage("PREPARING", 2)).toBe("picked");
    expect(orderStage("PREPARING", 4)).toBe("picked");
    expect(orderStage("PREPARING", 5)).toBe("inspected");
    expect(orderStage("DISPATCHED", 5)).toBe("dispatched");
    expect(orderStage("DELIVERED", 5)).toBe("delivered");
    expect(orderStage("PENDING_PAYMENT", 0)).toBeNull();
    expect(orderStage("CANCELLED", 3)).toBeNull();
  });

  it("STG-A01 each view lists exactly the orders of its stage and the counts move with them", async () => {
    const session = await createSessionForRole("owner");
    const before = await counts(session);
    const cases: Array<[FixtureStatus, number, QueueView[]]> = [
      ["PAID", 0, ["to_pick"]],
      ["PREPARING", 1, ["to_pick"]],
      ["PREPARING", 2, ["picked"]],
      ["PREPARING", 4, ["picked"]],
      ["PREPARING", 5, ["inspected"]],
      ["PENDING_PAYMENT", 0, []],
      ["CANCELLED", 0, []]
    ];
    for (const [status, done, expected] of cases) {
      const order = await fixtureOrder(status, done);
      expect(await viewsHolding(session, order.number)).toEqual(expected);
    }
    expect(delta(await counts(session), before)).toEqual({
      to_pick: 2,
      picked: 2,
      inspected: 1,
      dispatched: 0,
      delivered: 0
    });
  });

  it("STG-A02 checklist progress, undo, dispatch and delivery move the order across the tabs", async () => {
    const owner1 = await createSessionForRole("owner");
    const picker = await createSessionForRole("staff_picker_packer");
    const inspector = await createSessionForRole("staff_inspector");
    const order = await fixtureOrder("PAID");
    const at = async () => viewsHolding(owner1, order.number);

    expect(await at()).toEqual(["to_pick"]);
    await step(picker, order.id, 1, "complete");
    expect(await at()).toEqual(["to_pick"]);
    await step(picker, order.id, 2, "complete");
    expect(await at()).toEqual(["picked"]);
    await step(picker, order.id, 2, "undo");
    expect(await at()).toEqual(["to_pick"]);
    await step(picker, order.id, 2, "complete");
    for (const number of [3, 4, 5]) {
      await step(inspector, order.id, number, "complete");
    }
    expect(await at()).toEqual(["inspected"]);
    await step(inspector, order.id, 5, "undo");
    expect(await at()).toEqual(["picked"]);
    await step(inspector, order.id, 5, "complete");
    expect(await at()).toEqual(["inspected"]);

    const dispatched = await post(
      owner1,
      `/api/v1/orders/${order.id}/dispatch`,
      {
        expected_version: await version(order.id),
        tracking_number: "STG-123456"
      }
    );
    expect(dispatched.status).toBe(200);
    expect(await at()).toEqual(["dispatched"]);

    const delivered = await post(owner1, `/api/v1/orders/${order.id}/deliver`, {
      expected_version: await version(order.id)
    });
    expect(delivered.status).toBe(200);
    expect(await at()).toEqual(["completed"]);
  });

  it("STG-A03 counts respect role scope; customers and anonymous callers are refused", async () => {
    const picker = await createSessionForRole("staff_picker_packer");
    const before = await counts(picker);
    await fixtureOrder("PENDING_PAYMENT");
    await fixtureOrder("CANCELLED");
    expect(await counts(picker)).toEqual(before);
    await fixtureOrder("PAID");
    expect(delta(await counts(picker), before).to_pick).toBe(1);

    for (const role of ["admin", "staff_inspector", "staff_full"]) {
      const session = await createSessionForRole(role);
      expect(StageCountsSchema.safeParse(await counts(session)).success).toBe(
        true
      );
    }

    const customer = await createSessionForRole("customer");
    const refused = await request(await createTestApp())
      .get("/api/v1/orders/stage-counts")
      .set("Cookie", customer.cookie);
    expect(refused.status).toBe(403);
    const anonymous = await request(await createTestApp()).get(
      "/api/v1/orders/stage-counts"
    );
    expect(anonymous.status).toBe(401);
  });

  it("STG-A04 the SQL stage rule agrees with the shared orderStage for every order", async () => {
    await fixtureOrder("PREPARING", 3);
    const { STAGE_WHERE } = await import("../src/modules/orders/stages.js");
    const { prisma } = await import("../src/db/prisma.js");
    const all = await prisma.$queryRaw<
      Array<{ id: string; lifecycle_status: string; done: number }>
    >(Prisma.sql`
      SELECT o.id, o.lifecycle_status,
             (SELECT count(*)::int FROM checklist_steps c
               WHERE c.order_id = o.id AND c.is_completed) AS done
        FROM orders o`);
    const bySql = new Map<string, OrderStage>();
    for (const stage of ORDER_STAGES) {
      const rows = await prisma.$queryRaw<Array<{ id: string }>>(
        Prisma.sql`SELECT o.id FROM orders o WHERE ${STAGE_WHERE[stage]}`
      );
      for (const row of rows) {
        expect(bySql.has(row.id)).toBe(false);
        bySql.set(row.id, stage);
      }
    }
    for (const row of all) {
      const shared = orderStage(
        row.lifecycle_status as Parameters<typeof orderStage>[0],
        row.done
      );
      expect(bySql.get(row.id) ?? null).toBe(shared);
    }
  });
});
