import { randomBytes, randomUUID } from "node:crypto";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AttentionSummarySchema,
  StaffOrderListSchema,
  StaffOrderSchema,
  StockRequestListSchema,
  StockRequestSchema,
  StorefrontProductListSchema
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

async function setHours(hours: number) {
  await owner.query(
    `UPDATE system_settings SET value = $1::jsonb WHERE key = 'stock_hold_hours'`,
    [JSON.stringify(hours)]
  );
}

beforeAll(async () => {
  app = await createTestApp();
});
beforeEach(async () => {
  await setHours(4);
});
afterAll(async () => {
  await setHours(4);
  await owner.end();
});

async function createProduct(availability = "AVAILABLE"): Promise<string> {
  const sku = `T3-${randomUUID().slice(0, 8)}`;
  const result = await owner.query<{ id: string }>(
    `INSERT INTO products (sku, title, description, category, finish,
       dimensions_cm, dimensions_in, price_pkr, availability)
     VALUES ($1, $2, 'Stock test piece', 'Wall Art', 'Matte', '30 x 30', '11.8 x 11.8', 500.00, $3)
     RETURNING id`,
    [sku, `Stock ${sku}`, availability]
  );
  return result.rows[0]?.id ?? "";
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

/** A synthetic paid order holding the given product. */
async function orderWith(
  productId: string,
  status: "PAID" | "PREPARING" | "PENDING_PAYMENT" = "PAID"
): Promise<{ id: string; number: string }> {
  const paid = status !== "PENDING_PAYMENT";
  const result = await owner.query<{ id: string; order_number: string }>(
    `INSERT INTO orders (public_token, source, recipient_name, recipient_phone,
       delivery_address, lifecycle_status, payment_verified_at,
       subtotal_pkr, delivery_charge_pkr, total_pkr)
     VALUES ($1, 'MANUAL', $2, '+923001234567', 'House 1, Street 2, Lahore',
       $3, ${paid ? "now() - interval '2 hours'" : "NULL"}, 500, 0, 500)
     RETURNING id, order_number`,
    [
      randomBytes(16).toString("hex"),
      `Stock ${randomUUID().slice(0, 6)}`,
      status === "PREPARING" ? "PAID" : status
    ]
  );
  const row = result.rows[0];
  if (!row) throw new Error("order fixture missing");
  await owner.query(
    `INSERT INTO order_items (order_id, product_id, product_title, product_sku,
       quantity, unit_price_pkr, line_total_pkr)
     SELECT $1, id, title, sku, 1, 500, 500 FROM products WHERE id = $2`,
    [row.id, productId]
  );
  if (status !== "PENDING_PAYMENT") {
    const who = await anyUser();
    for (let step = 1; step <= 5; step += 1) {
      await owner.query(
        `INSERT INTO checklist_steps (order_id, step_number, is_completed, completed_at, completed_by)
         VALUES ($1, $2, $3, CASE WHEN $3 THEN now() END, CASE WHEN $3 THEN $4::uuid END)`,
        [row.id, step, status === "PREPARING" && step === 1, who]
      );
    }
    if (status === "PREPARING") {
      await owner.query(
        `UPDATE orders SET lifecycle_status = 'PREPARING' WHERE id = $1`,
        [row.id]
      );
    }
  }
  return { id: row.id, number: row.order_number };
}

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

function report(
  session: TestSession | null,
  productId: string,
  body: Record<string, unknown> = {},
  csrf = true
) {
  return authed(
    request(app).post(`/api/v1/products/${productId}/out-of-stock-requests`),
    session,
    csrf
  ).send({ request_id: randomUUID(), ...body });
}

const approve = (session: TestSession | null, id: string) =>
  authed(
    request(app).post(`/api/v1/admin/out-of-stock-requests/${id}/approve`),
    session
  ).send({});
const decline = (session: TestSession | null, id: string, body: object) =>
  authed(
    request(app).post(`/api/v1/admin/out-of-stock-requests/${id}/decline`),
    session
  ).send(body);

async function customer(): Promise<TestSession> {
  const { prisma } = await import("../src/db/prisma.js");
  const unique = randomUUID();
  const user = await prisma.user.create({
    data: {
      oidcSubject: `slice-3-${unique}`,
      name: "Slice 3 customer",
      email: `slice-3-${unique}@example.test`,
      userRoles: { create: { roleId: "customer" } }
    },
    select: { id: true }
  });
  return createSessionForUser(user.id);
}

async function deliveryCharge(): Promise<number> {
  const list = StorefrontProductListSchema.parse(
    (await request(app).get("/api/v1/storefront/products")).body
  );
  return Number(list.delivery_charge_pkr);
}

async function placeOrder(productId: string) {
  const session = await customer();
  const total = (500 + (await deliveryCharge())).toFixed(2);
  return authed(request(app).post("/api/v1/orders"), session).send({
    request_id: randomUUID(),
    expected_total: total,
    recipient_name: "Amna Khan",
    phone: "+923001234567",
    email: "amna@example.test",
    delivery_address: "House 12, Street 4, Gulberg, Lahore",
    items: [{ product_id: productId, quantity: 1 }]
  });
}

async function storefront(productId: string) {
  const list = StorefrontProductListSchema.parse(
    (await request(app).get("/api/v1/storefront/products")).body
  );
  return list.items.find((item) => item.id === productId);
}

async function requestRow(id: string) {
  const result = await owner.query<{
    status: string;
    reviewed_by: string | null;
    decision_note: string | null;
    expires_at: Date;
    created_at: Date;
  }>(
    `SELECT status, reviewed_by, decision_note, expires_at, created_at
       FROM product_stock_requests WHERE id = $1`,
    [id]
  );
  return result.rows[0];
}

/** A request whose hold already ended (moving the clock into the past). */
async function lapsedRequest(productId: string): Promise<string> {
  const who = await anyUser();
  const result = await owner.query<{ id: string }>(
    `INSERT INTO product_stock_requests (product_id, requested_by, reason, created_at, expires_at)
     VALUES ($1, $2, 'Old report', now() - interval '6 hours', now() - interval '2 hours')
     RETURNING id`,
    [productId, who]
  );
  return result.rows[0]?.id ?? "";
}

async function auditCount(type: string, key: string, value: string) {
  const result = await owner.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM audit_events
      WHERE event_type = $1 AND details ->> $2 = $3`,
    [type, key, value]
  );
  return Number(result.rows[0]?.count);
}

describe("Slice 3 stock availability requests", () => {
  it("3-A01 every staff profile, Admin and Owner can report; capabilities, customers and anonymous callers cannot (scenario 57)", async () => {
    for (const role of [
      "staff_picker_packer",
      "staff_inspector",
      "staff_full",
      "admin",
      "owner"
    ]) {
      const product = await createProduct();
      const response = await report(await createSessionForRole(role), product, {
        reason: "Damaged in the store"
      });
      expect(response.status, role).toBe(201);
      const body = StockRequestSchema.parse(response.body);
      expect(body.status).toBe("PENDING");
      expect(body.hold_active).toBe(true);
      expect(body.lapsed).toBe(false);
      expect(body.reason).toBe("Damaged in the store");
      const hours =
        (Date.parse(body.expires_at) - Date.parse(body.created_at)) / 3_600_000;
      expect(hours).toBeCloseTo(4, 1);
    }
    const product = await createProduct();
    for (const role of ["cap_dispatch", "cap_delivery", "cap_report"]) {
      const response = await report(await createSessionForRole(role), product);
      expect(response.status, role).toBe(403);
    }
    expect((await report(await customer(), product)).status).toBe(403);
    expect((await report(null, product)).status).toBe(401);
    const staff = await createSessionForRole("staff_full");
    expect((await report(staff, product, {}, false)).status).toBe(403);
    expect(
      await owner
        .query(`SELECT 1 FROM product_stock_requests WHERE product_id = $1`, [
          product
        ])
        .then((r) => r.rowCount)
    ).toBe(0);
  });

  it("3-A02 a report holds the product: listed, flagged, refused at checkout; a second report is refused (scenario 55)", async () => {
    const product = await createProduct();
    const before = await placeOrder(product);
    expect(before.status).toBe(201);
    const staff = await createSessionForRole("staff_full");
    expect((await report(staff, product)).status).toBe(201);
    const listed = await storefront(product);
    expect(listed?.is_held).toBe(true);
    expect(listed?.availability).toBe("AVAILABLE");
    const refused = await placeOrder(product);
    expect(refused.status).toBe(422);
    expect(refused.body.error.code).toBe("PRODUCT_UNAVAILABLE");
    expect(refused.body.error.product_ids).toEqual([product]);
    const second = await report(await createSessionForRole("admin"), product);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("STOCK_REQUEST_EXISTS");
    const count = await owner.query(
      `SELECT 1 FROM product_stock_requests WHERE product_id = $1`,
      [product]
    );
    expect(count.rowCount).toBe(1);
  });

  it("3-A03 the same request id replays; a different body under it conflicts; one audit event", async () => {
    const product = await createProduct();
    const staff = await createSessionForRole("staff_inspector");
    const requestId = randomUUID();
    const first = await report(staff, product, {
      request_id: requestId,
      reason: "Cracked"
    });
    expect(first.status).toBe(201);
    const replay = await report(staff, product, {
      request_id: requestId,
      reason: "Cracked"
    });
    expect(replay.status).toBe(201);
    expect(replay.body.id).toBe(first.body.id);
    const conflict = await report(staff, product, {
      request_id: requestId,
      reason: "Something else"
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(await auditCount("STOCK_REPORTED", "product_id", product)).toBe(1);
  });

  it("3-A04 a hold ends by time alone; a new report closes the lapsed one as EXPIRED and starts a new hold (scenario 56)", async () => {
    const product = await createProduct();
    const lapsed = await lapsedRequest(product);
    expect((await storefront(product))?.is_held).toBe(false);
    expect((await placeOrder(product)).status).toBe(201);
    const response = await report(
      await createSessionForRole("staff_picker_packer"),
      product
    );
    expect(response.status).toBe(201);
    expect(response.body.id).not.toBe(lapsed);
    expect((await requestRow(lapsed))?.status).toBe("EXPIRED");
    expect((await requestRow(response.body.id))?.status).toBe("PENDING");
    expect((await storefront(product))?.is_held).toBe(true);
    expect(
      await auditCount("STOCK_REQUEST_EXPIRED", "request_id", lapsed)
    ).toBe(1);
  });

  it("3-A05 approve makes the product OUT_OF_STOCK (listed, not orderable); only Owner and Admin review; a repeat is refused (scenario 57)", async () => {
    const product = await createProduct();
    const created = await report(
      await createSessionForRole("staff_full"),
      product
    );
    const id = created.body.id as string;
    for (const role of ["staff_full", "staff_picker_packer", "cap_dispatch"]) {
      expect((await approve(await createSessionForRole(role), id)).status).toBe(
        403
      );
    }
    expect((await approve(await customer(), id)).status).toBe(403);
    expect((await approve(null, id)).status).toBe(401);
    expect((await requestRow(id))?.status).toBe("PENDING");

    const admin = await createSessionForRole("admin");
    const response = await approve(admin, id);
    expect(response.status).toBe(200);
    const body = StockRequestSchema.parse(response.body);
    expect(body.status).toBe("APPROVED");
    expect(body.hold_active).toBe(false);
    expect(body.reviewed_by_name).not.toBeNull();
    expect((await storefront(product))?.availability).toBe("OUT_OF_STOCK");
    const refused = await placeOrder(product);
    expect(refused.status).toBe(422);
    expect((await approve(admin, id)).body.error.code).toBe(
      "REQUEST_NOT_PENDING"
    );
    expect((await decline(admin, id, { note: "Too late" })).status).toBe(409);
    expect(await auditCount("STOCK_REQUEST_APPROVED", "request_id", id)).toBe(
      1
    );

    // Marking it back in stock restores ordering.
    const ownerSession = await createSessionForRole("owner");
    const patch = await authed(
      request(app).patch(`/api/v1/admin/products/${product}`),
      ownerSession
    ).send({ availability: "AVAILABLE" });
    expect(patch.status).toBe(200);
    expect((await placeOrder(product)).status).toBe(201);
  });

  it("3-A06 decline needs a note, lifts the hold and leaves the product available (scenario 57)", async () => {
    const product = await createProduct();
    const created = await report(
      await createSessionForRole("staff_full"),
      product
    );
    const id = created.body.id as string;
    const ownerSession = await createSessionForRole("owner");
    expect((await decline(ownerSession, id, {})).status).toBe(400);
    expect((await decline(ownerSession, id, { note: "   " })).status).toBe(400);
    expect(
      (await decline(ownerSession, id, { note: "x".repeat(201) })).status
    ).toBe(400);
    expect(
      (await decline(ownerSession, id, { note: "ok", extra: 1 })).status
    ).toBe(400);
    expect(
      (
        await decline(await createSessionForRole("staff_full"), id, {
          note: "no"
        })
      ).status
    ).toBe(403);
    expect((await requestRow(id))?.status).toBe("PENDING");
    const response = await decline(ownerSession, id, {
      note: "Counted two on the shelf"
    });
    expect(response.status).toBe(200);
    expect(StockRequestSchema.parse(response.body).decision_note).toBe(
      "Counted two on the shelf"
    );
    const listed = await storefront(product);
    expect(listed?.is_held).toBe(false);
    expect(listed?.availability).toBe("AVAILABLE");
    expect((await placeOrder(product)).status).toBe(201);
    // A declined product can be reported again.
    expect(
      (await report(await createSessionForRole("staff_full"), product)).status
    ).toBe(201);
  });

  it("3-A07 a lapsed request can still be approved or declined and records its real decision (scenario 56)", async () => {
    const productA = await createProduct();
    const productB = await createProduct();
    const lapsedA = await lapsedRequest(productA);
    const lapsedB = await lapsedRequest(productB);
    const admin = await createSessionForRole("admin");
    const a = await approve(admin, lapsedA);
    expect(a.status).toBe(200);
    expect(a.body.status).toBe("APPROVED");
    expect((await storefront(productA))?.availability).toBe("OUT_OF_STOCK");
    const b = await decline(admin, lapsedB, { note: "Back on the shelf" });
    expect(b.status).toBe(200);
    expect(b.body.status).toBe("DECLINED");
  });

  it("3-A08 report validation: unknown, malformed and out-of-stock products, long reason, extra fields, order checks", async () => {
    const staff = await createSessionForRole("staff_full");
    expect((await report(staff, randomUUID())).status).toBe(404);
    expect((await report(staff, "not-a-uuid")).status).toBe(404);
    const out = await createProduct("OUT_OF_STOCK");
    const alreadyOut = await report(staff, out);
    expect(alreadyOut.status).toBe(409);
    expect(alreadyOut.body.error.code).toBe("ALREADY_OUT_OF_STOCK");
    const product = await createProduct();
    expect(
      (await report(staff, product, { reason: "x".repeat(201) })).status
    ).toBe(400);
    expect((await report(staff, product, { extra: true })).status).toBe(400);
    expect((await report(staff, product, { request_id: "nope" })).status).toBe(
      400
    );
    expect((await report(staff, product, { order_id: "nope" })).status).toBe(
      400
    );
    const other = await createProduct();
    const orderOther = await orderWith(other);
    const mismatch = await report(staff, product, { order_id: orderOther.id });
    expect(mismatch.status).toBe(422);
    expect(mismatch.body.error.code).toBe("ORDER_PRODUCT_MISMATCH");
    const unpaid = await orderWith(product, "PENDING_PAYMENT");
    expect((await report(staff, product, { order_id: unpaid.id })).status).toBe(
      404
    );
    expect(
      (await report(staff, product, { order_id: randomUUID() })).status
    ).toBe(404);
    expect(
      (
        await owner.query(
          `SELECT 1 FROM product_stock_requests WHERE product_id = $1`,
          [product]
        )
      ).rowCount
    ).toBe(0);
    const paid = await orderWith(product);
    const ok = await report(staff, product, { order_id: paid.id });
    expect(ok.status).toBe(201);
    expect(ok.body.order_number).toBe(paid.number);
  });

  it("3-A09 the request list: pending (lapsed ones included) and reviewed views, paging, Owner and Admin only", async () => {
    // The test database is shared across runs and earlier runs leave pending
    // synthetic requests behind; close them so the list stays within one page.
    await owner.query(
      `UPDATE product_stock_requests
          SET status = 'DECLINED', reviewed_by = (SELECT id FROM users ORDER BY created_at LIMIT 1),
              reviewed_at = now(), decision_note = 'Test cleanup of leftovers'
        WHERE status = 'PENDING'`
    );
    const live = await createProduct();
    const lapsedProduct = await createProduct();
    const liveRequest = (
      await report(await createSessionForRole("staff_full"), live)
    ).body.id as string;
    const lapsedId = await lapsedRequest(lapsedProduct);
    const admin = await createSessionForRole("admin");
    const pending = StockRequestListSchema.parse(
      (
        await authed(
          request(app).get("/api/v1/admin/out-of-stock-requests?page_size=100"),
          admin
        )
      ).body
    );
    const liveItem = pending.items.find((item) => item.id === liveRequest);
    const lapsedItem = pending.items.find((item) => item.id === lapsedId);
    expect(liveItem?.hold_active).toBe(true);
    expect(liveItem?.lapsed).toBe(false);
    expect(liveItem?.product.id).toBe(live);
    expect(lapsedItem?.status).toBe("PENDING");
    expect(lapsedItem?.hold_active).toBe(false);
    expect(lapsedItem?.lapsed).toBe(true);

    await decline(admin, liveRequest, { note: "Seen it" });
    const reviewed = StockRequestListSchema.parse(
      (
        await authed(
          request(app).get(
            "/api/v1/admin/out-of-stock-requests?view=reviewed&page_size=100"
          ),
          admin
        )
      ).body
    );
    expect(reviewed.items.some((item) => item.id === liveRequest)).toBe(true);
    expect(reviewed.items.every((item) => item.status !== "PENDING")).toBe(
      true
    );
    const stillPending = StockRequestListSchema.parse(
      (
        await authed(
          request(app).get("/api/v1/admin/out-of-stock-requests?page_size=100"),
          admin
        )
      ).body
    );
    expect(stillPending.items.some((item) => item.id === liveRequest)).toBe(
      false
    );
    const paged = StockRequestListSchema.parse(
      (
        await authed(
          request(app).get(
            "/api/v1/admin/out-of-stock-requests?page=1&page_size=1"
          ),
          admin
        )
      ).body
    );
    expect(paged.items.length).toBe(1);
    expect(paged.total).toBeGreaterThanOrEqual(1);
    expect(
      (
        await authed(
          request(app).get("/api/v1/admin/out-of-stock-requests?view=bogus"),
          admin
        )
      ).status
    ).toBe(400);
    for (const role of ["staff_full", "cap_report"]) {
      expect(
        (
          await authed(
            request(app).get("/api/v1/admin/out-of-stock-requests"),
            await createSessionForRole(role)
          )
        ).status
      ).toBe(403);
    }
    expect(
      (await request(app).get("/api/v1/admin/out-of-stock-requests")).status
    ).toBe(401);
  });

  it("3-A10 STOCK_ISSUE holds exactly the paid or preparing orders with a held or out-of-stock product, for Owner and Admin only (scenario 58)", async () => {
    const held = await createProduct();
    const gone = await createProduct("OUT_OF_STOCK");
    const fine = await createProduct();
    const heldPaid = await orderWith(held);
    const heldPreparing = await orderWith(held, "PREPARING");
    const gonePaid = await orderWith(gone);
    const finePaid = await orderWith(fine);
    const heldUnpaid = await orderWith(held, "PENDING_PAYMENT");
    const staff = await createSessionForRole("staff_full");
    await report(staff, held);
    const admin = await createSessionForRole("admin");

    const find = async (session: TestSession, order: { number: string }) => {
      const response = await authed(
        request(app).get(`/api/v1/orders?reason=STOCK_ISSUE&q=${order.number}`),
        session
      );
      expect(response.status).toBe(200);
      return StaffOrderListSchema.parse(response.body).items;
    };
    expect(await find(admin, heldPaid)).toHaveLength(1);
    expect(await find(admin, heldPreparing)).toHaveLength(1);
    expect(await find(admin, gonePaid)).toHaveLength(1);
    expect(await find(admin, finePaid)).toHaveLength(0);
    expect(await find(admin, heldUnpaid)).toHaveLength(0);
    const row = (await find(admin, heldPaid))[0];
    expect(row?.attention_reasons).toContain("STOCK_ISSUE");
    expect(await find(staff, heldPaid)).toHaveLength(0);

    const summary = AttentionSummarySchema.parse(
      (await authed(request(app).get("/api/v1/orders/attention"), admin)).body
    );
    expect(
      summary.groups.find((g) => g.reason === "STOCK_ISSUE")?.count
    ).toBeGreaterThanOrEqual(3);
    const staffSummary = AttentionSummarySchema.parse(
      (await authed(request(app).get("/api/v1/orders/attention"), staff)).body
    );
    expect(staffSummary.groups.some((g) => g.reason === "STOCK_ISSUE")).toBe(
      false
    );

    // The group clears itself when the hold is lifted.
    const pending = await owner.query<{ id: string }>(
      `SELECT id FROM product_stock_requests WHERE product_id = $1 AND status = 'PENDING'`,
      [held]
    );
    await decline(admin, pending.rows[0]?.id ?? "", { note: "Fine" });
    expect(await find(admin, heldPaid)).toHaveLength(0);
    expect(await find(admin, gonePaid)).toHaveLength(1);
  });

  it("3-A11 order detail lines carry the product and its stock state", async () => {
    const product = await createProduct();
    const order = await orderWith(product);
    const staff = await createSessionForRole("staff_full");
    const read = async () =>
      StaffOrderSchema.parse(
        (await authed(request(app).get(`/api/v1/orders/${order.id}`), staff))
          .body
      ).items[0];
    expect((await read())?.product_id).toBe(product);
    expect((await read())?.stock_state).toBe("OK");
    await report(staff, product, { order_id: order.id });
    expect((await read())?.stock_state).toBe("HELD");
    await approve(
      await createSessionForRole("owner"),
      (
        await owner.query<{ id: string }>(
          `SELECT id FROM product_stock_requests WHERE product_id = $1`,
          [product]
        )
      ).rows[0]?.id ?? ""
    );
    expect((await read())?.stock_state).toBe("OUT_OF_STOCK");
  });

  it("3-A12 a checkout and a report on the same product are serialized: no order is created after the hold commits (scenario 59)", async () => {
    for (let round = 0; round < 4; round += 1) {
      const product = await createProduct();
      const staff = await createSessionForRole("staff_full");
      const [order, held] = await Promise.all([
        placeOrder(product),
        report(staff, product)
      ]);
      expect(held.status).toBe(201);
      expect([201, 422]).toContain(order.status);
      const orders = await owner.query(
        `SELECT 1 FROM order_items WHERE product_id = $1`,
        [product]
      );
      expect(orders.rowCount).toBe(order.status === 201 ? 1 : 0);
      // Whatever happened first, the hold now blocks every later order.
      const after = await placeOrder(product);
      expect(after.status).toBe(422);
      expect(
        (
          await owner.query(`SELECT 1 FROM order_items WHERE product_id = $1`, [
            product
          ])
        ).rowCount
      ).toBe(orders.rowCount);
    }
  });

  it("3-A13 stock_hold_hours is read from settings, validated, audited and changeable by Admin and Owner only", async () => {
    const admin = await createSessionForRole("admin");
    const read = await authed(request(app).get("/api/v1/settings"), admin);
    expect(read.body.stock_hold_hours).toBe(4);
    const patch = (session: TestSession, body: object) =>
      authed(request(app).patch("/api/v1/settings/operations"), session).send(
        body
      );
    expect(
      (await patch(admin, { stock_hold_hours: 0, reason: "x" })).status
    ).toBe(400);
    expect(
      (await patch(admin, { stock_hold_hours: 73, reason: "x" })).status
    ).toBe(400);
    expect(
      (await patch(admin, { stock_hold_hours: 1.5, reason: "x" })).status
    ).toBe(400);
    expect(
      (
        await patch(await createSessionForRole("staff_full"), {
          stock_hold_hours: 2,
          reason: "x"
        })
      ).status
    ).toBe(403);
    const changed = await patch(admin, {
      stock_hold_hours: 2,
      reason: "Shorter holds"
    });
    expect(changed.status).toBe(200);
    expect(changed.body.stock_hold_hours).toBe(2);
    const product = await createProduct();
    const created = await report(
      await createSessionForRole("staff_full"),
      product
    );
    const hours =
      (Date.parse(created.body.expires_at) -
        Date.parse(created.body.created_at)) /
      3_600_000;
    expect(hours).toBeCloseTo(2, 1);
    const events = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events WHERE event_type = 'SETTING_CHANGED'
        AND details ->> 'key' = 'stock_hold_hours' ORDER BY created_at DESC LIMIT 1`
    );
    expect(events.rows[0]?.details).toMatchObject({
      new_value: 2,
      old_value: 4
    });
  });

  it("3-A14 the audit trail names who and what, never the reason or note text (scenario 55)", async () => {
    const product = await createProduct();
    const staff = await createSessionForRole("staff_full");
    const created = await report(staff, product, {
      reason: "SECRET-REASON-TEXT"
    });
    await decline(await createSessionForRole("owner"), created.body.id, {
      note: "SECRET-NOTE-TEXT"
    });
    const events = await owner.query<{ event_type: string; details: unknown }>(
      `SELECT event_type, details FROM audit_events
        WHERE event_type IN ('STOCK_REPORTED', 'STOCK_REQUEST_DECLINED')
          AND details ->> 'product_id' = $1`,
      [product]
    );
    expect(events.rows.map((row) => row.event_type).sort()).toEqual([
      "STOCK_REPORTED",
      "STOCK_REQUEST_DECLINED"
    ]);
    const text = JSON.stringify(events.rows);
    expect(text).not.toContain("SECRET");
    const reported = events.rows.find(
      (row) => row.event_type === "STOCK_REPORTED"
    );
    expect(Object.keys(reported?.details as object).sort()).toEqual([
      "product_id",
      "request_id"
    ]);
    const actor = await owner.query(
      `SELECT actor_id FROM audit_events WHERE event_type = 'STOCK_REPORTED' AND details ->> 'product_id' = $1`,
      [product]
    );
    expect(actor.rows[0]?.actor_id).toBeTruthy();
  });

  it("3-A15 customers never see who reported or why: the storefront carries only the held flag", async () => {
    const product = await createProduct();
    await report(await createSessionForRole("staff_full"), product, {
      reason: "SECRET-REASON-TEXT"
    });
    const response = await request(app).get("/api/v1/storefront/products");
    const text = JSON.stringify(response.body);
    expect(text).not.toContain("SECRET-REASON-TEXT");
    expect(text).not.toContain("requested_by");
    expect(text).not.toContain("stock_request");
  });
});
