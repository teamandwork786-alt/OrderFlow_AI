import { randomBytes } from "node:crypto";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  DispatchPerformanceReportSchema,
  RefundApplicantsReportSchema
} from "@orderflow/shared";
import { createAnalyticsApp } from "../../analytics/src/app.js";
import {
  createSessionForRole,
  createTestApp,
  requireDatabaseUrl,
  type TestSession
} from "./support/runtime.js";

type App = Awaited<ReturnType<typeof createTestApp>>;

const SECRET = randomBytes(32).toString("base64url");
const analyticsPool = new Pool({
  connectionString: requireDatabaseUrl("IDENTITY_TEST_DATABASE_RO_URL")
});
const analytics = createAnalyticsApp({
  db: analyticsPool,
  internalSecret: SECRET
});

interface Seen {
  url: string;
  headers: IncomingHttpHeaders;
}
const seen: Seen[] = [];
let stub: Server;
let app: App;
// "deliver" answers through the real analytics app; "fail" returns a server
// error; "garbage" returns JSON of the wrong shape; "down" closes the socket.
let mode: "deliver" | "fail" | "garbage" | "down" = "deliver";

beforeAll(async () => {
  stub = createServer((incoming, outgoing) => {
    seen.push({ url: incoming.url ?? "", headers: incoming.headers });
    if (mode === "fail") {
      outgoing.statusCode = 500;
      outgoing.end("{}");
      return;
    }
    if (mode === "garbage") {
      outgoing.setHeader("content-type", "application/json");
      outgoing.end(JSON.stringify({ unexpected: true }));
      return;
    }
    if (mode === "down") {
      incoming.socket.destroy();
      return;
    }
    analytics(incoming, outgoing);
  });
  await new Promise<void>((resolve) => stub.listen(0, "127.0.0.1", resolve));
  const { port } = stub.address() as AddressInfo;
  // Set before the API configuration is first read.
  process.env.ANALYTICS_URL = `http://127.0.0.1:${port}`;
  process.env.INTERNAL_SERVICE_SECRET = SECRET;
  app = await createTestApp();
});
afterAll(async () => {
  await new Promise<void>((resolve) => stub.close(() => resolve()));
  await analyticsPool.end();
});

function authed(call: request.Test, session: TestSession | null): request.Test {
  if (session) call.set("Cookie", session.cookie);
  return call;
}

const RANGE = "from=2199-01-01&to=2199-01-02";
const DISPATCH = `/api/v1/reports/dispatch-performance?${RANGE}`;
const REFUNDS = `/api/v1/reports/refund-applicants?${RANGE}`;

describe("Slice 5B report routes (scenarios 62, 60)", () => {
  it("5B-R01 refuses signed-out requests and roles without report.view, and calls analytics for none of them (scenario 62)", async () => {
    mode = "deliver";
    const before = seen.length;
    expect((await request(app).get(DISPATCH)).status).toBe(401);
    expect((await request(app).get(REFUNDS)).status).toBe(401);
    for (const role of [
      "customer",
      "staff_full",
      "staff_picker_packer",
      "staff_inspector",
      "cap_dispatch",
      "cap_delivery",
      "cap_order_intake"
    ]) {
      const session = await createSessionForRole(role);
      for (const path of [DISPATCH, REFUNDS]) {
        const response = await authed(request(app).get(path), session);
        expect(response.status, `${role} ${path}`).toBe(403);
      }
    }
    expect(seen.length).toBe(before);
  });

  it("5B-R02 forwards for Owner, Admin and the report capability, with the secret and a correlation id but no cookies (scenario 62)", async () => {
    mode = "deliver";
    for (const role of ["owner", "admin", "cap_report"]) {
      const session = await createSessionForRole(role);
      const before = seen.length;
      const response = await authed(request(app).get(DISPATCH), session);
      expect(response.status, role).toBe(200);
      expect(
        DispatchPerformanceReportSchema.safeParse(response.body).success
      ).toBe(true);
      expect(response.headers["cache-control"]).toBe("no-store");
      const forwarded = seen[before];
      expect(forwarded?.headers["x-internal-secret"]).toBe(SECRET);
      expect(forwarded?.headers["x-correlation-id"]).toBe(
        response.headers["x-correlation-id"]
      );
      expect(forwarded?.headers.cookie).toBeUndefined();
      expect(forwarded?.headers.authorization).toBeUndefined();
      // Only the validated parameters are passed on.
      expect(forwarded?.url).toBe(
        "/internal/reports/dispatch-performance?preset=custom&bucket=none&from=2199-01-01&to=2199-01-02"
      );
    }
    const session = await createSessionForRole("owner");
    const refunds = await authed(request(app).get(REFUNDS), session);
    expect(refunds.status).toBe(200);
    expect(RefundApplicantsReportSchema.safeParse(refunds.body).success).toBe(
      true
    );
  });

  it("5B-R03 the secret never reaches the browser", async () => {
    const session = await createSessionForRole("owner");
    for (const path of [DISPATCH, REFUNDS]) {
      const response = await authed(request(app).get(path), session);
      expect(JSON.stringify(response.body)).not.toContain(SECRET);
      expect(JSON.stringify(response.headers)).not.toContain(SECRET);
    }
  });

  it("5B-R04 validates the query before forwarding", async () => {
    const session = await createSessionForRole("owner");
    const before = seen.length;
    const bad = [
      "/api/v1/reports/dispatch-performance",
      "/api/v1/reports/dispatch-performance?from=2199-01-05&to=2199-01-01",
      "/api/v1/reports/dispatch-performance?from=2199-01-01&to=2199-01-02&bucket=hour",
      "/api/v1/reports/refund-applicants?from=2199-13-01&to=2199-13-02",
      "/api/v1/reports/refund-applicants"
    ];
    for (const path of bad) {
      const response = await authed(request(app).get(path), session);
      expect(response.status, path).toBe(400);
      expect(response.body.error.code).toBe("VALIDATION_FAILED");
    }
    expect(seen.length).toBe(before);
  });

  it("5B-R05 the Today preset forwards no dates", async () => {
    const session = await createSessionForRole("owner");
    const before = seen.length;
    const response = await authed(
      request(app).get(
        "/api/v1/reports/dispatch-performance?preset=today&bucket=day&from=2000-01-01&to=2000-01-02"
      ),
      session
    );
    expect(response.status).toBe(200);
    expect(seen[before]?.url).toBe(
      "/internal/reports/dispatch-performance?preset=today&bucket=day"
    );
    expect(response.body.range.preset).toBe("today");
  });

  it("5B-R06 maps analytics failures to clear errors (scenario 62)", async () => {
    const session = await createSessionForRole("owner");
    mode = "fail";
    const failed = await authed(request(app).get(DISPATCH), session);
    expect(failed.status).toBe(502);
    expect(failed.body.error.code).toBe("REPORT_SERVICE_ERROR");
    mode = "garbage";
    const garbage = await authed(request(app).get(REFUNDS), session);
    expect(garbage.status).toBe(502);
    expect(garbage.body.error.code).toBe("REPORT_SERVICE_ERROR");
    mode = "down";
    const down = await authed(request(app).get(DISPATCH), session);
    expect(down.status).toBe(503);
    expect(down.body.error.code).toBe("REPORTS_UNAVAILABLE");
    for (const response of [failed, garbage, down]) {
      expect(response.body.error.correlation_id).toBeTruthy();
      expect(JSON.stringify(response.body)).not.toContain("127.0.0.1");
    }
    mode = "deliver";
  });

  it("5B-R07 the analytics service refuses a wrong secret itself (scenario 62)", async () => {
    const { port } = stub.address() as AddressInfo;
    const direct = await fetch(
      `http://127.0.0.1:${port}/internal/reports/dispatch-performance?${RANGE}`,
      { headers: { "X-Internal-Secret": "not-the-secret" } }
    );
    expect(direct.status).toBe(401);
    const missing = await fetch(
      `http://127.0.0.1:${port}/internal/reports/dispatch-performance?${RANGE}`
    );
    expect(missing.status).toBe(401);
  });

  it("5B-R08 the API reports module and route hold no SQL and never touch the database", () => {
    const files = [
      join(import.meta.dirname, "..", "src", "modules", "reports", "index.ts"),
      join(import.meta.dirname, "..", "src", "http", "routes", "reports.ts")
    ];
    for (const file of files) {
      const source = readFileSync(file, "utf8");
      expect(source, file).not.toMatch(/prisma|\$queryRaw|SELECT\s|FROM\s/);
    }
    // Only the analytics app may name the reporting views.
    const sources = join(import.meta.dirname, "..", "src");
    const stack = [sources];
    while (stack.length > 0) {
      const path = stack.pop() as string;
      for (const entry of readdirSync(path, { withFileTypes: true })) {
        const full = join(path, entry.name);
        if (entry.isDirectory()) stack.push(full);
        else if (full.endsWith(".ts")) {
          expect(readFileSync(full, "utf8"), full).not.toMatch(
            /report_[a-z_]+_v/
          );
        }
      }
    }
  });
});
