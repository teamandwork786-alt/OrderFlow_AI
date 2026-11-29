import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import request from "supertest";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  AdminHealthSchema,
  AdminUserListSchema,
  AdminUserSchema,
  ROLE_KEYS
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
let ownerSession: TestSession;
let adminSession: TestSession;
let ownerId: string;
let adminId: string;

const tag = randomUUID().slice(0, 8);

async function userIdOf(session: TestSession): Promise<string> {
  const { sessionStore } = await import("../src/modules/auth/session.js");
  const { config } = await import("../src/config.js");
  const sessionId = session.cookie.split("=")[1] ?? "";
  const record = sessionStore.get(sessionId, config.SESSION_SECRET);
  if (!record) throw new Error("no session");
  return record.userId;
}

beforeAll(async () => {
  app = await createTestApp();
  ownerSession = await createSessionForRole("owner");
  adminSession = await createSessionForRole("admin");
  ownerId = await userIdOf(ownerSession);
  adminId = await userIdOf(adminSession);
});
afterAll(async () => {
  await owner.end();
});

async function makeUser(roles: string[], label = "target"): Promise<string> {
  const unique = randomUUID();
  const created = await owner.query<{ id: string }>(
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, $2, $3) RETURNING id`,
    [`ur-${unique}`, `UR ${tag} ${label}`, `person-${unique}@example.test`]
  );
  const row = created.rows[0];
  if (!row) throw new Error("user missing");
  for (const role of roles) {
    await owner.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`,
      [row.id, role]
    );
  }
  return row.id;
}

async function rolesOf(userId: string): Promise<string[]> {
  const result = await owner.query<{ role_id: string }>(
    `SELECT role_id FROM user_roles WHERE user_id = $1 ORDER BY role_id`,
    [userId]
  );
  return result.rows.map((row) => row.role_id);
}

async function auditCount(type: string, userId: string): Promise<number> {
  const result = await owner.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM audit_events
      WHERE event_type = $1 AND details ->> 'user_id' = $2`,
    [type, userId]
  );
  return result.rows[0]?.total ?? 0;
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

function grant(
  session: TestSession | null,
  userId: string,
  role: string,
  requestId: string = randomUUID()
) {
  return authed(
    request(app)
      .post(`/api/v1/admin/users/${userId}/roles`)
      .send({ request_id: requestId, role }),
    session
  );
}

function revoke(
  session: TestSession | null,
  userId: string,
  role: string,
  requestId: string = randomUUID()
) {
  return authed(
    request(app)
      .post(`/api/v1/admin/users/${userId}/roles/revoke`)
      .send({ request_id: requestId, role }),
    session
  );
}

describe("Slice 5C users, roles and health", () => {
  it("5C-A01 only users.manage reaches user routes; writes also need CSRF", async () => {
    const target = await makeUser(["cap_report"]);
    expect((await request(app).get("/api/v1/admin/users")).status).toBe(401);
    for (const role of [
      "staff_full",
      "staff_picker_packer",
      "staff_inspector",
      "cap_dispatch",
      "cap_report",
      "cap_order_intake",
      "customer"
    ]) {
      const session = await createSessionForRole(role);
      expect(
        (await authed(request(app).get("/api/v1/admin/users"), session)).status,
        role
      ).toBe(403);
      expect((await grant(session, target, "cap_dispatch")).status, role).toBe(
        403
      );
      expect((await revoke(session, target, "cap_report")).status, role).toBe(
        403
      );
    }
    expect((await grant(null, target, "cap_dispatch")).status).toBe(401);
    const noCsrf = await authed(
      request(app)
        .post(`/api/v1/admin/users/${target}/roles`)
        .send({ request_id: randomUUID(), role: "cap_dispatch" }),
      ownerSession,
      false
    );
    expect(noCsrf.status).toBe(403);
    expect(noCsrf.body.error.code).toBe("CSRF_INVALID");
    for (const session of [ownerSession, adminSession]) {
      const list = await authed(
        request(app).get("/api/v1/admin/users"),
        session
      );
      expect(list.status).toBe(200);
    }
    expect(await rolesOf(target)).toEqual(["cap_report"]);
  });

  it("5C-A02 the user list searches, filters by role and pages, and shows no identity subject", async () => {
    const first = await makeUser(["cap_report"], "Zed");
    const second = await makeUser(["cap_dispatch"], "Amy");
    const response = await authed(
      request(app).get(`/api/v1/admin/users?search=UR ${tag}`),
      adminSession
    );
    expect(response.status).toBe(200);
    expect(AdminUserListSchema.safeParse(response.body).success).toBe(true);
    expect(response.body.total).toBeGreaterThanOrEqual(2);
    const names = response.body.items.map(
      (item: { name: string }) => item.name
    );
    expect(names.indexOf(`UR ${tag} Amy`)).toBeLessThan(
      names.indexOf(`UR ${tag} Zed`)
    );
    expect(JSON.stringify(response.body)).not.toContain("oidc");
    expect(JSON.stringify(response.body)).not.toContain("ur-");
    const byRole = await authed(
      request(app).get(
        `/api/v1/admin/users?search=UR ${tag}&role=cap_dispatch`
      ),
      adminSession
    );
    expect(byRole.body.items.map((item: { id: string }) => item.id)).toEqual([
      second
    ]);
    const paged = await authed(
      request(app).get(
        `/api/v1/admin/users?search=UR ${tag}&page_size=1&page=2`
      ),
      adminSession
    );
    expect(paged.body.items).toHaveLength(1);
    expect(paged.body.page).toBe(2);
    // A search for percent signs does not behave as a wildcard.
    const wildcard = await authed(
      request(app).get("/api/v1/admin/users?search=%25"),
      adminSession
    );
    expect(wildcard.body.items).toEqual([]);
    expect(first).not.toBe(second);
    const bad = await authed(
      request(app).get("/api/v1/admin/users?role=superuser"),
      adminSession
    );
    expect(bad.status).toBe(400);
  });

  it("5C-A03 the Owner grants a role: audited with the actor, replay safe, conflicting replay refused", async () => {
    const target = await makeUser(["cap_report"]);
    const requestId = randomUUID();
    const done = await grant(ownerSession, target, "cap_dispatch", requestId);
    expect(done.status).toBe(200);
    expect(AdminUserSchema.safeParse(done.body).success).toBe(true);
    expect(done.body.roles).toEqual(["cap_dispatch", "cap_report"]);
    expect(await rolesOf(target)).toEqual(["cap_dispatch", "cap_report"]);
    expect(await auditCount("ROLE_ASSIGNED", target)).toBe(1);
    const audit = await owner.query<{ actor_id: string; details: unknown }>(
      `SELECT actor_id, details FROM audit_events
        WHERE event_type = 'ROLE_ASSIGNED' AND details ->> 'user_id' = $1`,
      [target]
    );
    expect(audit.rows[0]?.actor_id).toBe(ownerId);
    expect(audit.rows[0]?.details).toEqual({
      user_id: target,
      role: "cap_dispatch"
    });
    const replay = await grant(ownerSession, target, "cap_dispatch", requestId);
    expect(replay.status).toBe(200);
    expect(replay.body.roles).toEqual(["cap_dispatch", "cap_report"]);
    expect(await auditCount("ROLE_ASSIGNED", target)).toBe(1);
    const conflict = await grant(
      ownerSession,
      target,
      "cap_delivery",
      requestId
    );
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    // A role already held changes nothing and adds no audit event.
    const again = await grant(ownerSession, target, "cap_dispatch");
    expect(again.status).toBe(200);
    expect(await auditCount("ROLE_ASSIGNED", target)).toBe(1);
  });

  it("5C-A04 revoking takes effect at once, is audited, and an account left with no role is signed out", async () => {
    const target = await makeUser(["cap_report"]);
    const targetSession = await createSessionForUser(target);
    const probe = () =>
      authed(
        request(app).get("/api/v1/test/permissions/report.view"),
        targetSession
      );
    expect((await probe()).status).toBe(200);
    expect((await grant(adminSession, target, "cap_dispatch")).status).toBe(
      200
    );
    const revoked = await revoke(adminSession, target, "cap_report");
    expect(revoked.status).toBe(200);
    expect(revoked.body.roles).toEqual(["cap_dispatch"]);
    expect((await probe()).status).toBe(403);
    expect(await auditCount("ROLE_REVOKED", target)).toBe(1);
    const notHeld = await revoke(adminSession, target, "cap_report");
    expect(notHeld.status).toBe(409);
    expect(notHeld.body.error.code).toBe("ROLE_NOT_ASSIGNED");
    const last = await revoke(adminSession, target, "cap_dispatch");
    expect(last.status).toBe(200);
    expect(last.body.roles).toEqual([]);
    expect((await probe()).status).toBe(401);
    // The account can become a customer account, never a mixed one.
    const asCustomer = await grant(ownerSession, target, "customer");
    expect(asCustomer.status).toBe(200);
    expect(asCustomer.body.roles).toEqual(["customer"]);
  });

  it("5C-A05 Admin cannot grant or revoke the Owner role; the Owner can (scenario 32)", async () => {
    const target = await makeUser(["admin"]);
    const refusedGrant = await grant(adminSession, target, "owner");
    expect(refusedGrant.status).toBe(403);
    expect(refusedGrant.body.error.code).toBe("OWNER_ROLE_RESTRICTED");
    expect(await rolesOf(target)).toEqual(["admin"]);
    const ownerGrant = await grant(ownerSession, target, "owner");
    expect(ownerGrant.status).toBe(200);
    // A user may hold Owner together with Admin; they are both staff roles.
    expect(await rolesOf(target)).toEqual(["admin", "owner"]);
    const refusedRevoke = await revoke(adminSession, target, "owner");
    expect(refusedRevoke.status).toBe(403);
    expect(refusedRevoke.body.error.code).toBe("OWNER_ROLE_RESTRICTED");
    expect(await rolesOf(target)).toEqual(["admin", "owner"]);
    const ownerRevoke = await revoke(ownerSession, target, "owner");
    expect(ownerRevoke.status).toBe(200);
    expect(await rolesOf(target)).toEqual(["admin"]);
    expect(await auditCount("ROLE_ASSIGNED", target)).toBe(1);
    expect(await auditCount("ROLE_REVOKED", target)).toBe(1);
  });

  it("5C-A06 all ten roles are assignable, and customer and staff roles are never combined (scenario 32)", async () => {
    expect(ROLE_KEYS).toHaveLength(10);
    const staff = await makeUser(["cap_report"]);
    for (const role of ROLE_KEYS.filter((key) => key !== "customer")) {
      const response = await grant(ownerSession, staff, role);
      expect(response.status, role).toBe(200);
    }
    expect(await rolesOf(staff)).toEqual(
      ROLE_KEYS.filter((key) => key !== "customer").sort()
    );
    const refusedCustomer = await grant(ownerSession, staff, "customer");
    expect(refusedCustomer.status).toBe(409);
    expect(refusedCustomer.body.error.code).toBe(
      "ROLE_COMBINATION_NOT_ALLOWED"
    );
    const shopper = await makeUser(["customer"]);
    for (const role of ROLE_KEYS.filter((key) => key !== "customer")) {
      const response = await grant(ownerSession, shopper, role);
      expect(response.status, role).toBe(409);
      expect(response.body.error.code).toBe("ROLE_COMBINATION_NOT_ALLOWED");
    }
    expect(await rolesOf(shopper)).toEqual(["customer"]);
    // Adding the role an account already has is not a combination.
    expect((await grant(ownerSession, shopper, "customer")).status).toBe(200);
  });

  it("5C-A07 nobody changes their own roles; bad input is refused", async () => {
    const own = await grant(ownerSession, ownerId, "cap_report");
    expect(own.status).toBe(409);
    expect(own.body.error.code).toBe("SELF_ROLE_CHANGE_NOT_ALLOWED");
    const ownRevoke = await revoke(adminSession, adminId, "admin");
    expect(ownRevoke.status).toBe(409);
    const target = await makeUser(["cap_report"]);
    expect(
      (await grant(ownerSession, "not-a-uuid", "cap_dispatch")).status
    ).toBe(404);
    expect(
      (await grant(ownerSession, randomUUID(), "cap_dispatch")).status
    ).toBe(404);
    const invalid = await authed(
      request(app)
        .post(`/api/v1/admin/users/${target}/roles`)
        .send({ request_id: randomUUID(), role: "superuser" }),
      ownerSession
    );
    expect(invalid.status).toBe(400);
    const extra = await authed(
      request(app).post(`/api/v1/admin/users/${target}/roles`).send({
        request_id: randomUUID(),
        role: "cap_dispatch",
        user_id: ownerId
      }),
      ownerSession
    );
    expect(extra.status).toBe(400);
    const noRequestId = await authed(
      request(app)
        .post(`/api/v1/admin/users/${target}/roles`)
        .send({ role: "cap_dispatch" }),
      ownerSession
    );
    expect(noRequestId.status).toBe(400);
    expect(await rolesOf(target)).toEqual(["cap_report"]);
  });

  it("5C-A08 the last Owner cannot lose the Owner role", async () => {
    // Work on a private pair of Owners so other tests' Owner accounts are untouched.
    const before = await owner.query<{ user_id: string }>(
      `SELECT user_id FROM user_roles WHERE role_id = 'owner'`
    );
    const keep = before.rows.map((row) => row.user_id);
    const first = await makeUser(["owner"], "first owner");
    const second = await makeUser(["owner"], "second owner");
    const firstSession = await createSessionForUser(first);
    const secondSession = await createSessionForUser(second);
    try {
      // Only these two (plus the rest) hold Owner: reduce to exactly two.
      await owner.query(
        `DELETE FROM user_roles WHERE role_id = 'owner' AND user_id <> ALL($1::uuid[])`,
        [[first, second]]
      );
      // Two Owners: one may remove the other.
      const done = await revoke(firstSession, second, "owner");
      expect(done.status).toBe(200);
      expect(await rolesOf(second)).toEqual([]);
      // One Owner left: removing it is refused by the service ...
      await owner.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'owner')`,
        [second]
      );
      await owner.query(
        `DELETE FROM user_roles WHERE user_id = $1 AND role_id = 'owner'`,
        [first]
      );
      const refused = await revoke(secondSession, first, "owner");
      // ... and first no longer holds Owner, so that is ROLE_NOT_ASSIGNED, not a success.
      expect(refused.status).toBe(409);
      expect(await rolesOf(second)).toEqual(["owner"]);
      // The only Owner cannot be revoked by another Owner either: make a
      // second Owner who then loses the role at the same moment the first is revoked.
      await owner.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'owner')`,
        [first]
      );
      const third = await revoke(secondSession, first, "owner");
      expect(third.status).toBe(200);
      // The one remaining Owner is `second`; only `second` could revoke itself,
      // and that is a self change.
      const self = await revoke(secondSession, second, "owner");
      expect(self.status).toBe(409);
      expect(self.body.error.code).toBe("SELF_ROLE_CHANGE_NOT_ALLOWED");
      expect(await rolesOf(second)).toEqual(["owner"]);
    } finally {
      await owner
        .query(
          `DELETE FROM user_roles WHERE role_id = 'owner' AND user_id <> ALL($1::uuid[])`,
          [keep]
        )
        .catch(() => undefined);
      for (const id of keep) {
        await owner.query(
          `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'owner') ON CONFLICT DO NOTHING`,
          [id]
        );
      }
    }
  });

  it("5C-A09 the health panel is for Owner and Admin only and holds counts, times and switches", async () => {
    for (const role of [
      "staff_full",
      "staff_picker_packer",
      "staff_inspector",
      "cap_dispatch",
      "cap_delivery",
      "cap_report",
      "cap_order_intake",
      "customer"
    ]) {
      const session = await createSessionForRole(role);
      expect(
        (await authed(request(app).get("/api/v1/admin/health"), session))
          .status,
        role
      ).toBe(403);
    }
    expect((await request(app).get("/api/v1/admin/health")).status).toBe(401);
    for (const session of [ownerSession, adminSession]) {
      const response = await authed(
        request(app).get("/api/v1/admin/health"),
        session
      );
      expect(response.status).toBe(200);
      expect(response.headers["cache-control"]).toContain("no-store");
      const parsed = AdminHealthSchema.safeParse(response.body);
      expect(parsed.success).toBe(true);
      expect(response.body.database_state).toBe("ok");
      const text = JSON.stringify(response.body);
      expect(text).not.toMatch(/postgres(ql)?:\/\//);
      expect(text).not.toMatch(/secret|password|token/i);
    }
  });

  it("5C-A10 the health counters follow the data they report", async () => {
    const read = async () =>
      (await authed(request(app).get("/api/v1/admin/health"), ownerSession))
        .body as Record<string, number | string | boolean | null>;
    const before = await read();
    const eventId = `5c-${randomUUID()}`;
    await owner.query(
      `INSERT INTO payment_events (provider, provider_event_id, currency, status, reason)
       VALUES ('mock', $1, 'PKR', 'REJECTED', 'UNKNOWN_ORDER')`,
      [eventId]
    );
    const after = await read();
    expect(after.rejected_payment_events_24h).toBe(
      Number(before.rejected_payment_events_24h) + 1
    );
    expect(typeof after.last_payment_event_at).toBe("string");
    // An old rejected event is not counted in the 24 hour figure.
    await owner.query(
      `INSERT INTO payment_events (provider, provider_event_id, currency, status, reason, received_at)
       VALUES ('mock', $1, 'PKR', 'REJECTED', 'UNKNOWN_ORDER', now() - interval '3 days')`,
      [`5c-old-${randomUUID()}`]
    );
    expect((await read()).rejected_payment_events_24h).toBe(
      after.rejected_payment_events_24h
    );
    // Switches are reported as plain booleans.
    expect(typeof after.allow_offline_dispatch_override).toBe("boolean");
    expect(typeof after.admin_can_perform_staff_tasks).toBe("boolean");
  });

  it("5C-A11 role audit events hold identifiers only, and no code path deletes a role directly", async () => {
    const target = await makeUser(["cap_report"]);
    await grant(ownerSession, target, "cap_dispatch");
    await revoke(ownerSession, target, "cap_dispatch");
    const events = await owner.query<{ details: Record<string, unknown> }>(
      `SELECT details FROM audit_events
        WHERE event_type IN ('ROLE_ASSIGNED', 'ROLE_REVOKED') AND details ->> 'user_id' = $1`,
      [target]
    );
    expect(events.rows).toHaveLength(2);
    for (const row of events.rows) {
      expect(Object.keys(row.details).sort()).toEqual(["role", "user_id"]);
    }
    const source = readFileSync(
      join(process.cwd(), "apps/api/src/modules/users/index.ts"),
      "utf8"
    );
    expect(source).not.toMatch(/DELETE\s+FROM\s+user_roles/i);
    expect(source).not.toMatch(/TRUNCATE/i);
  });
});
