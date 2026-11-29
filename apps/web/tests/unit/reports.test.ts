import { describe, expect, it } from "vitest";
import {
  DispatchPerformanceQuerySchema,
  PAID_OUTSIDE_LABEL,
  REPORT_MAX_RANGE_DAYS,
  RefundApplicantsQuerySchema
} from "@orderflow/shared";
import {
  excludedText,
  formatDuration,
  formatKarachi,
  karachiToday,
  rangeProblem
} from "../../src/controller/reports.js";

describe("Slice 5B report helpers and request shapes (FR-12)", () => {
  it("5B-U01 turnaround is shown as N/A when there is none, otherwise in days, hours and minutes (scenario 26)", () => {
    expect(formatDuration(null)).toBe("N/A");
    expect(formatDuration(0)).toBe("under 1 min");
    expect(formatDuration(59)).toBe("under 1 min");
    expect(formatDuration(60)).toBe("1 min");
    expect(formatDuration(7200)).toBe("2 h");
    expect(formatDuration(2 * 3600 + 5 * 60)).toBe("2 h 5 min");
    expect(formatDuration(36 * 3600)).toBe("1 d 12 h");
    expect(formatDuration(24 * 3600)).toBe("1 d");
  });

  it("5B-U02 the excluded line always names a count, singular or plural, including zero (scenario 26)", () => {
    expect(excludedText(0)).toBe("Excluded 0 orders without both timestamps");
    expect(excludedText(1)).toBe("Excluded 1 order without both timestamps");
    expect(excludedText(12)).toBe("Excluded 12 orders without both timestamps");
  });

  it("5B-U03 a custom range needs two valid dates in order and at most 366 days", () => {
    expect(rangeProblem("", "2026-01-02")).toMatch(/both/);
    expect(rangeProblem("2026-02-30", "2026-03-01")).toMatch(/both/);
    expect(rangeProblem("2026-03-02", "2026-03-01")).toMatch(/before/);
    expect(rangeProblem("2026-03-01", "2026-03-01")).toBeNull();
    expect(rangeProblem("2026-01-01", "2026-12-31")).toBeNull();
    expect(rangeProblem("2026-01-01", "2027-01-02")).toMatch(
      String(REPORT_MAX_RANGE_DAYS)
    );
  });

  it("5B-U04 today is the Karachi calendar day, not the UTC day", () => {
    // 20:00 UTC on 1 March is already 01:00 on 2 March in Karachi.
    expect(karachiToday(new Date("2026-03-01T20:00:00Z"))).toBe("2026-03-02");
    expect(karachiToday(new Date("2026-03-01T18:59:59Z"))).toBe("2026-03-01");
  });

  it("5B-U05 timestamps are written in Karachi time", () => {
    expect(formatKarachi(null)).toBe("-");
    expect(formatKarachi("2026-03-01T20:00:00Z")).toContain("02 Mar 2026");
    expect(formatKarachi("2026-03-01T20:00:00Z")).toContain("01:00");
  });

  it("5B-U06 the request schemas accept the documented shapes and refuse the rest", () => {
    expect(DispatchPerformanceQuerySchema.parse({ preset: "today" })).toEqual({
      preset: "today",
      bucket: "none"
    });
    expect(
      DispatchPerformanceQuerySchema.safeParse({
        from: "2026-03-01",
        to: "2026-03-02",
        bucket: "week"
      }).success
    ).toBe(true);
    for (const bad of [
      { preset: "custom" },
      { from: "2026-03-02", to: "2026-03-01" },
      { from: "2026-03-01", to: "2026-03-02", bucket: "hour" },
      { preset: "yesterday" }
    ]) {
      expect(DispatchPerformanceQuerySchema.safeParse(bad).success).toBe(false);
    }
    expect(
      RefundApplicantsQuerySchema.safeParse({ from: "2026-03-01" }).success
    ).toBe(false);
  });

  it("5B-U07 the paid-outside wording is the fixed label", () => {
    expect(PAID_OUTSIDE_LABEL).toBe("Recorded as paid outside OrderFlow");
  });
});
