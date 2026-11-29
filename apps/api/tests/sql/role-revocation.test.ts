import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";

const ownerUrl = process.env.IDENTITY_TEST_DATABASE_OWNER_URL;
const appUrl = process.env.IDENTITY_TEST_DATABASE_APP_URL;
const roUrl = process.env.IDENTITY_TEST_DATABASE_RO_URL;
if (!ownerUrl || !appUrl || !roUrl) {
  throw new Error(
    "IDENTITY_TEST_DATABASE_{OWNER,APP,RO}_URL must point to the isolated test database"
  );
}
const owner = new Pool({ connectionString: ownerUrl });
const app = new Pool({ connectionString: appUrl });
const readOnly = new Pool({ connectionString: roUrl });

function must<T>(value: T | undefined): T {
  if (value === undefined)
    throw new Error("Expected a value in the test data.");
  return value;
}

async function insertUser(roles: string[]): Promise<string> {
  const unique = randomUUID();
  const result = await owner.query<{ id: string }>(
    `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 5C user', $2) RETURNING id`,
    [`sql-5c-${unique}`, `sql-5c-${unique}@example.test`]
  );
  const id = must(result.rows[0]).id;
  for (const role of roles) {
    await owner.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)`,
      [id, role]
    );
  }
  return id;
}

async function rolesOf(userId: string): Promise<string[]> {
  const result = await owner.query<{ role_id: string }>(
    `SELECT role_id FROM user_roles WHERE user_id = $1 ORDER BY role_id`,
    [userId]
  );
  return result.rows.map((row) => row.role_id);
}

describe("Slice 5C SQL contracts (0015_role_revocation)", () => {
  afterAll(async () => {
    await Promise.all([owner.end(), app.end(), readOnly.end()]);
  });

  it("5C-S01 the app role cannot delete or truncate user_roles but can revoke through the function", async () => {
    const user = await insertUser(["cap_report", "cap_dispatch"]);
    await expect(
      app.query(`DELETE FROM user_roles WHERE user_id = $1`, [user])
    ).rejects.toThrow(/permission denied/);
    await expect(app.query(`TRUNCATE user_roles`)).rejects.toThrow(
      /permission denied/
    );
    const removed = await app.query<{ revoked: boolean }>(
      `SELECT revoke_user_role($1::uuid, $2::varchar) AS revoked`,
      [user, "cap_report"]
    );
    expect(must(removed.rows[0]).revoked).toBe(true);
    expect(await rolesOf(user)).toEqual(["cap_dispatch"]);
    const again = await app.query<{ revoked: boolean }>(
      `SELECT revoke_user_role($1::uuid, $2::varchar) AS revoked`,
      [user, "cap_report"]
    );
    expect(must(again.rows[0]).revoked).toBe(false);
    expect(await rolesOf(user)).toEqual(["cap_dispatch"]);
  });

  it("5C-S02 the function removes one pair only and touches no other user", async () => {
    const first = await insertUser(["staff_full"]);
    const second = await insertUser(["staff_full"]);
    await app.query(`SELECT revoke_user_role($1::uuid, 'staff_full')`, [first]);
    expect(await rolesOf(first)).toEqual([]);
    expect(await rolesOf(second)).toEqual(["staff_full"]);
  });

  it("5C-S03 the read-only role and PUBLIC cannot call the function", async () => {
    const user = await insertUser(["cap_report"]);
    await expect(
      readOnly.query(`SELECT revoke_user_role($1::uuid, 'cap_report')`, [user])
    ).rejects.toThrow(/permission denied/);
    expect(await rolesOf(user)).toEqual(["cap_report"]);
    const privileges = await owner.query<{ role: string; allowed: boolean }>(
      `SELECT r AS role,
              has_function_privilege(r, 'revoke_user_role(uuid, varchar)', 'EXECUTE') AS allowed
         FROM unnest(ARRAY['orderflow_app', 'orderflow_ro']) AS r`
    );
    expect(
      Object.fromEntries(privileges.rows.map((row) => [row.role, row.allowed]))
    ).toEqual({ orderflow_app: true, orderflow_ro: false });
  });

  it("5C-S04 the function is SECURITY DEFINER, owned by the owner role, with a fixed search path", async () => {
    const result = await owner.query<{
      security_definer: boolean;
      owner: string;
      config: string[] | null;
    }>(
      `SELECT p.prosecdef AS security_definer, pg_get_userbyid(p.proowner) AS owner, p.proconfig AS config
         FROM pg_proc p WHERE p.proname = 'revoke_user_role'`
    );
    expect(result.rows).toHaveLength(1);
    const row = must(result.rows[0]);
    expect(row.security_definer).toBe(true);
    expect(row.owner).toBe("orderflow_owner");
    expect(row.config?.join(",")).toMatch(/search_path=public, pg_temp/);
  });

  it("5C-S05 the last Owner cannot lose the Owner role; with a second Owner it can (rolled back)", async () => {
    const keeper = await insertUser(["owner"]);
    const client = await owner.connect();
    try {
      await client.query("BEGIN");
      // Leave exactly one Owner.
      await client.query(
        `DELETE FROM user_roles WHERE role_id = 'owner' AND user_id <> $1`,
        [keeper]
      );
      await expect(
        client.query(`SELECT revoke_user_role($1::uuid, 'owner')`, [keeper])
      ).rejects.toThrow(/last Owner/);
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(
        `DELETE FROM user_roles WHERE role_id = 'owner' AND user_id <> $1`,
        [keeper]
      );
      const second = await client.query<{ id: string }>(
        `INSERT INTO users (oidc_subject, name, email) VALUES ($1, 'SQL 5C second', $2) RETURNING id`,
        [`sql-5c-${randomUUID()}`, `sql-5c-${randomUUID()}@example.test`]
      );
      await client.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'owner')`,
        [must(second.rows[0]).id]
      );
      const done = await client.query<{ revoked: boolean }>(
        `SELECT revoke_user_role($1::uuid, 'owner') AS revoked`,
        [keeper]
      );
      expect(must(done.rows[0]).revoked).toBe(true);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
    expect(await rolesOf(keeper)).toEqual(["owner"]);
  });

  it("5C-S08 Owner revocations are serialized: a second one waits for the first, so two Owners cannot remove each other at once", async () => {
    // Added during the local integration (agent): the migration comment says
    // "one Owner change at a time"; this checks the advisory lock behind it.
    const first = await insertUser(["owner"]);
    const second = await insertUser(["owner"]);
    const a = await app.connect();
    const b = await app.connect();
    try {
      await a.query("BEGIN");
      await b.query("BEGIN");
      await a.query(`SELECT revoke_user_role($1::uuid, 'owner')`, [first]);
      let finished = false;
      const pending = b
        .query(`SELECT revoke_user_role($1::uuid, 'owner') AS revoked`, [
          second
        ])
        .then((result) => {
          finished = true;
          return result;
        });
      // The second call is blocked on the advisory lock the first one holds.
      await expect
        .poll(
          async () =>
            must(
              (
                await owner.query<{ waiting: number }>(
                  `SELECT count(*)::int AS waiting FROM pg_locks
                    WHERE locktype = 'advisory' AND NOT granted`
                )
              ).rows[0]
            ).waiting,
          { timeout: 5000 }
        )
        .toBe(1);
      expect(finished).toBe(false);
      await a.query("ROLLBACK");
      const done = await pending;
      expect(must(done.rows[0]).revoked).toBe(true);
      await b.query("ROLLBACK");
    } finally {
      // Never hand a connection with an open transaction back to the pool.
      await a.query("ROLLBACK").catch(() => undefined);
      await b.query("ROLLBACK").catch(() => undefined);
      a.release();
      b.release();
    }
    expect(await rolesOf(first)).toEqual(["owner"]);
    expect(await rolesOf(second)).toEqual(["owner"]);
  });

  it("5C-S06 customer and staff roles still cannot be combined, also after a revoke", async () => {
    const staff = await insertUser(["staff_full"]);
    await expect(
      app.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'customer')`,
        [staff]
      )
    ).rejects.toThrow(/cannot be combined/);
    await app.query(`SELECT revoke_user_role($1::uuid, 'staff_full')`, [staff]);
    await app.query(
      `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'customer')`,
      [staff]
    );
    expect(await rolesOf(staff)).toEqual(["customer"]);
    await expect(
      app.query(
        `INSERT INTO user_roles (user_id, role_id) VALUES ($1, 'cap_report')`,
        [staff]
      )
    ).rejects.toThrow(/cannot be combined/);
  });

  it("5C-S07 the migration is recorded", async () => {
    const result = await owner.query<{ migration_name: string }>(
      `SELECT migration_name FROM _prisma_migrations
        WHERE migration_name = '0015_role_revocation' AND finished_at IS NOT NULL`
    );
    expect(result.rows).toHaveLength(1);
  });
});
