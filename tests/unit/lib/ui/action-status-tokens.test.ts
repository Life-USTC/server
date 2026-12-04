import { describe, expect, it } from "vitest";
import { resolveStatusToken } from "#lib/ui/action-status-tokens.js";

describe("action-status-tokens", () => {
  it("maps Young and homework status labels onto status tokens", () => {
    expect(resolveStatusToken({ status: "进行中" })).toBe("active");
    expect(resolveStatusToken({ status: "报名中" })).toBe("open");
    expect(resolveStatusToken({ status: "逾期" })).toBe("overdue");
    expect(resolveStatusToken({ status: "已结束" })).toBe("ended");
    expect(resolveStatusToken({ overdue: true })).toBe("overdue");
    expect(resolveStatusToken({ isActive: true })).toBe("active");
    expect(resolveStatusToken({ isActive: false })).toBe("ended");
  });
});
