import { describe, expect, it } from "vitest";
import type { GuildRole } from "./index";

describe("types package", () => {
  it("exposes guild role union", () => {
    const role: GuildRole = "member";
    expect(role).toBe("member");
  });
});
