import { describe, expect, it } from "vitest";
import {
  AdminHealthSchema,
  RoleChangeBodySchema,
  ROLE_KEYS,
  roleCombinationProblem
} from "@orderflow/shared";
import { canRevoke, grantableRoles } from "../../src/model/users-api.js";

describe("Slice 5C role helpers (scenario 32)", () => {
  it("5C-U01 an Admin is never offered the Owner role; an Owner is", () => {
    expect(grantableRoles(["cap_report"], ["admin"])).not.toContain("owner");
    expect(grantableRoles(["cap_report"], ["owner"])).toContain("owner");
    expect(canRevoke("owner", ["admin"])).toBe(false);
    expect(canRevoke("owner", ["owner"])).toBe(true);
    expect(canRevoke("cap_dispatch", ["admin"])).toBe(true);
  });

  it("5C-U02 a customer account is offered no staff role, a staff account no customer role", () => {
    expect(grantableRoles(["customer"], ["owner"])).toEqual([]);
    const forStaff = grantableRoles(["cap_report"], ["owner"]);
    expect(forStaff).not.toContain("customer");
    expect(forStaff).not.toContain("cap_report");
    expect(forStaff).toContain("cap_dispatch");
  });

  it("5C-U03 an account with no role may be given any one of the ten roles", () => {
    expect(ROLE_KEYS).toHaveLength(10);
    expect(grantableRoles([], ["owner"])).toHaveLength(10);
    expect(grantableRoles([], ["admin"])).toHaveLength(9);
  });

  it("5C-U04 the shared combination rule agrees with the screen", () => {
    expect(roleCombinationProblem(["customer"], "admin")).not.toBeNull();
    expect(roleCombinationProblem(["admin"], "customer")).not.toBeNull();
    expect(roleCombinationProblem([], "customer")).toBeNull();
    expect(roleCombinationProblem(["customer"], "customer")).toBeNull();
  });

  it("5C-U05 request bodies are strict and health responses are validated", () => {
    expect(
      RoleChangeBodySchema.safeParse({
        request_id: crypto.randomUUID(),
        role: "cap_report"
      }).success
    ).toBe(true);
    expect(
      RoleChangeBodySchema.safeParse({
        request_id: crypto.randomUUID(),
        role: "cap_report",
        extra: 1
      }).success
    ).toBe(false);
    expect(AdminHealthSchema.safeParse({}).success).toBe(false);
  });
});
