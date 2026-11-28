import type { Request, Response } from "express";
import { describe, expect, it, vi } from "vitest";
import { phoneSearchGuard } from "../src/http/middleware/phone-search.js";

function call(permissions: string[], query: Record<string, string>) {
  const request = {
    query,
    path: "/orders",
    route: { path: "/orders" }
  } as unknown as Request;
  const response = {
    locals: {
      correlationId: "c",
      authenticated: { actor: { id: "u-1", permissions } }
    }
  } as unknown as Response;
  const next = vi.fn();
  return { run: () => phoneSearchGuard()(request, response, next), next };
}

describe("1E-U01 phone search guard", () => {
  it("passes requests without a phone value straight through", async () => {
    const { run, next } = call(["orders.read"], { q: "Amna" });
    await run();
    expect(next).toHaveBeenCalledWith();
  });

  it("refuses a phone search without order.address.read (scenario 45)", async () => {
    // The permission check also records a denial; stub it out of the database.
    vi.resetModules();
    vi.doMock("../src/db/prisma.js", () => ({
      prisma: { $transaction: vi.fn().mockResolvedValue(undefined) }
    }));
    const { phoneSearchGuard: guard } =
      await import("../src/http/middleware/phone-search.js");
    const request = {
      query: { phone: "+923001234567" },
      path: "/orders"
    } as unknown as Request;
    const response = {
      locals: {
        correlationId: "c",
        authenticated: { actor: { id: "u-2", permissions: ["orders.read"] } }
      }
    } as unknown as Response;
    const next = vi.fn();
    await guard()(request, response, next);
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0]?.[0]).toMatchObject({
      code: "FORBIDDEN",
      status: 403
    });
    vi.doUnmock("../src/db/prisma.js");
  });
});
