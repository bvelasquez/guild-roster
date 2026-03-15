import { describe, expect, it } from "vitest";
import { buildEventTimes } from "./time.js";

describe("buildEventTimes", () => {
  it("creates UTC timestamps from local zone inputs", () => {
    const result = buildEventTimes({
      dateIso: "2026-03-16",
      timezone: "America/Los_Angeles",
      prepTimeLocal: "17:30",
      startTimeLocal: "18:00",
      durationMinutes: 60
    });

    expect(result.startAtUtc).toContain("T01:00:00");
    expect(result.prepAtUtc).toContain("T00:30:00");
    expect(result.endAtUtc).toContain("T02:00:00");
  });
});
