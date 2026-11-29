import { describe, expect, it } from "vitest";
import {
  defaultViewFor,
  resolveView,
  workViewsFor
} from "../../src/model/queue-view.js";

type Profile = Parameters<typeof defaultViewFor>[0];
const profile = (
  roles: string[],
  steps: number[],
  permissions: string[] = ["orders.read"]
): Profile => ({
  roles,
  allowed_checklist_steps: steps,
  permissions: permissions as Profile["permissions"]
});

const picker = profile(["staff_picker_packer"], [1, 2]);
const inspector = profile(["staff_inspector"], [3, 4, 5]);
const full = profile(["staff_full"], [1, 2, 3, 4, 5]);
const dispatcher = profile(
  ["staff_inspector", "cap_dispatch"],
  [3, 4, 5],
  ["orders.read", "dispatch.create"]
);
const dispatchOnly = profile(
  ["cap_dispatch"],
  [],
  ["orders.read", "dispatch.create"]
);
const owner = profile(
  ["owner"],
  [1, 2, 3, 4, 5],
  ["orders.read", "dispatch.create", "delivery.confirm"]
);
const admin = profile(["admin"], [], ["orders.read", "dispatch.create"]);

describe("staff work lists (role default tab)", () => {
  it("SIGNIN-U01 each profile opens on the stage that holds its own next actions", () => {
    expect(defaultViewFor(picker)).toBe("to_pick");
    expect(defaultViewFor(inspector)).toBe("picked");
    expect(defaultViewFor(dispatchOnly)).toBe("inspected");
    expect(defaultViewFor(full)).toBe("to_pick");
    expect(defaultViewFor(owner)).toBe("to_pick");
    expect(defaultViewFor(admin)).toBe("to_pick");
  });

  it("SIGNIN-U02 'Your work' marks follow the next step: picker To Pick, inspector Picked, dispatch Inspected; none for Owner and Admin", () => {
    expect(workViewsFor(picker)).toEqual(["to_pick"]);
    expect(workViewsFor(inspector)).toEqual(["picked"]);
    expect(workViewsFor(dispatcher)).toEqual(["picked", "inspected"]);
    expect(workViewsFor(full)).toEqual(["to_pick", "picked"]);
    expect(workViewsFor(owner)).toEqual([]);
    expect(workViewsFor(admin)).toEqual([]);
  });

  it("SIGNIN-U03 an explicit tab in the address bar wins; an unknown or forbidden one falls back to the user's default", () => {
    expect(resolveView(null, false, "picked")).toBe("picked");
    expect(resolveView("dispatched", false, "picked")).toBe("dispatched");
    expect(resolveView("pending", false, "picked")).toBe("picked");
    expect(resolveView("nonsense", false, "picked")).toBe("picked");
    expect(resolveView("awaiting_payment", false, "picked")).toBe("picked");
    expect(resolveView("awaiting_payment", true, "to_pick")).toBe(
      "awaiting_payment"
    );
    expect(resolveView(null, true)).toBe("to_pick");
  });
});
