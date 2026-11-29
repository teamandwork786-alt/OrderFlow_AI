import { Prisma } from "@prisma/client";
import {
  OWNER_ROLE,
  RoleKeySchema,
  roleCombinationProblem,
  type AdminUser,
  type AdminUserQuery,
  type RoleChangeBody
} from "@orderflow/shared";
import { prisma } from "../../db/prisma.js";
import { createAuditEvent } from "../audit/index.js";
import { DomainError } from "../errors/domain-error.js";
import {
  findStoredResult,
  hashPayload,
  lockKey,
  storeResult
} from "../idempotency/index.js";

/**
 * User and role management (PRD 2.3 and 2.4, scenario 32). Only the people
 * who hold `users.manage` reach this; the route checks that. The rules below
 * are enforced here, in the service, as AGENTS 7 requires:
 *
 * - only the Owner role grants or revokes the Owner role;
 * - nobody changes their own roles;
 * - a customer role and a staff role never share an account (the database
 *   trigger says the same);
 * - the last Owner never loses the Owner role (the database function says the
 *   same).
 *
 * A role is taken away through `revoke_user_role`, because the application
 * role has no DELETE on `user_roles`. An account left with no role is signed
 * out and, on its next sign-in, becomes a customer account like any new one.
 */

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RoleActor {
  id: string;
  roles: readonly string[];
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  created_at: Date;
  roles: string[];
}

function toView(row: UserRow): AdminUser {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    roles: row.roles.filter(
      (role): role is AdminUser["roles"][number] =>
        RoleKeySchema.safeParse(role).success
    ),
    created_at: row.created_at.toISOString()
  };
}

const SELECT_USERS = Prisma.sql`
  SELECT u.id::text AS id, u.name, u.email, u.created_at,
         COALESCE(
           array_agg(ur.role_id ORDER BY ur.role_id) FILTER (WHERE ur.role_id IS NOT NULL),
           ARRAY[]::varchar[]
         ) AS roles
    FROM users u
    LEFT JOIN user_roles ur ON ur.user_id = u.id`;

function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export async function listUsers(
  query: AdminUserQuery
): Promise<{ items: AdminUser[]; total: number }> {
  const conditions: Prisma.Sql[] = [];
  if (query.search) {
    const pattern = `%${escapeLike(query.search)}%`;
    conditions.push(
      Prisma.sql`(u.name ILIKE ${pattern} OR u.email ILIKE ${pattern})`
    );
  }
  if (query.role) {
    conditions.push(
      Prisma.sql`EXISTS (SELECT 1 FROM user_roles f WHERE f.user_id = u.id AND f.role_id = ${query.role})`
    );
  }
  const where =
    conditions.length > 0
      ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`
      : Prisma.empty;
  const [rows, counted] = await Promise.all([
    prisma.$queryRaw<UserRow[]>(Prisma.sql`
      ${SELECT_USERS} ${where}
       GROUP BY u.id
       ORDER BY lower(u.name), u.id
       LIMIT ${query.page_size} OFFSET ${(query.page - 1) * query.page_size}`),
    prisma.$queryRaw<Array<{ total: number }>>(
      Prisma.sql`SELECT count(*)::int AS total FROM users u ${where}`
    )
  ]);
  return { items: rows.map(toView), total: counted[0]?.total ?? 0 };
}

async function readUser(
  transaction: Prisma.TransactionClient,
  userId: string
): Promise<AdminUser | null> {
  const rows = await transaction.$queryRaw<UserRow[]>(Prisma.sql`
    ${SELECT_USERS} WHERE u.id = ${userId}::uuid GROUP BY u.id`);
  const row = rows[0];
  return row ? toView(row) : null;
}

function replayConflict(): DomainError {
  return new DomainError(
    "IDEMPOTENCY_CONFLICT",
    "This request id was already used with different details.",
    409
  );
}

type Change = "grant" | "revoke";

async function changeRole(
  change: Change,
  actor: RoleActor,
  userId: string,
  body: RoleChangeBody,
  correlationId: string
): Promise<AdminUser> {
  if (!UUID_PATTERN.test(userId)) {
    throw new DomainError("NOT_FOUND", "User was not found.", 404);
  }
  if (body.role === OWNER_ROLE && !actor.roles.includes(OWNER_ROLE)) {
    throw new DomainError(
      "OWNER_ROLE_RESTRICTED",
      "Only the Owner can grant or revoke the Owner role.",
      403
    );
  }
  if (userId === actor.id) {
    throw new DomainError(
      "SELF_ROLE_CHANGE_NOT_ALLOWED",
      "You cannot change your own roles. Ask another Owner or Admin.",
      409
    );
  }
  const payloadHash = hashPayload({
    action: `role-${change}`,
    user_id: userId,
    role: body.role
  });

  return prisma.$transaction(async (transaction) => {
    await lockKey(transaction, actor.id, body.request_id);
    const stored = await findStoredResult(
      transaction,
      actor.id,
      body.request_id
    );
    if (stored) {
      if (stored.payloadHash !== payloadHash) throw replayConflict();
      const replayed = await readUser(transaction, userId);
      if (!replayed) {
        throw new DomainError("NOT_FOUND", "User was not found.", 404);
      }
      return replayed;
    }

    // The same row lock the database trigger takes, so two changes to one
    // account never interleave.
    const locked = await transaction.$queryRaw<Array<{ id: string }>>`
      SELECT id::text AS id FROM users WHERE id = ${userId}::uuid FOR UPDATE`;
    if (!locked[0]) {
      throw new DomainError("USER_NOT_FOUND", "User was not found.", 404);
    }
    const before = await readUser(transaction, userId);
    const held: string[] = before?.roles ?? [];

    let changed = false;
    if (change === "grant") {
      const problem = roleCombinationProblem(held, body.role);
      if (problem) {
        throw new DomainError("ROLE_COMBINATION_NOT_ALLOWED", problem, 409);
      }
      if (!held.includes(body.role)) {
        await transaction.$executeRaw`
          INSERT INTO user_roles (user_id, role_id)
          VALUES (${userId}::uuid, ${body.role})`;
        changed = true;
      }
    } else {
      if (!held.includes(body.role)) {
        throw new DomainError(
          "ROLE_NOT_ASSIGNED",
          "This account does not have that role.",
          409
        );
      }
      if (body.role === OWNER_ROLE) {
        await assertNotLastOwner(transaction);
      }
      await transaction.$queryRaw`
        SELECT revoke_user_role(${userId}::uuid, ${body.role}::varchar)`;
      changed = true;
    }

    if (changed) {
      await createAuditEvent(transaction, {
        eventType: change === "grant" ? "ROLE_ASSIGNED" : "ROLE_REVOKED",
        actorType: "USER",
        actorId: actor.id,
        details: { user_id: userId, role: body.role },
        correlationId
      });
    }
    await storeResult(transaction, {
      actorId: actor.id,
      requestId: body.request_id,
      payloadHash,
      responseStatus: 200,
      responseBody: { user_id: userId }
    });
    const after = await readUser(transaction, userId);
    if (!after) throw new DomainError("NOT_FOUND", "User was not found.", 404);
    return after;
  });
}

async function assertNotLastOwner(
  transaction: Prisma.TransactionClient
): Promise<void> {
  const rows = await transaction.$queryRaw<Array<{ owners: number }>>`
    SELECT count(*)::int AS owners FROM user_roles WHERE role_id = ${OWNER_ROLE}`;
  if ((rows[0]?.owners ?? 0) <= 1) {
    throw new DomainError(
      "LAST_OWNER",
      "The last Owner cannot lose the Owner role.",
      409
    );
  }
}

export function grantRole(
  actor: RoleActor,
  userId: string,
  body: RoleChangeBody,
  correlationId: string
): Promise<AdminUser> {
  return changeRole("grant", actor, userId, body, correlationId);
}

export function revokeRole(
  actor: RoleActor,
  userId: string,
  body: RoleChangeBody,
  correlationId: string
): Promise<AdminUser> {
  return changeRole("revoke", actor, userId, body, correlationId);
}
