import { describe, expect, it } from "vitest";
import {
  groupYoungEventsByStartDate,
  youngCapacity,
  youngClockTime,
  youngDateRange,
  youngDateTime,
  youngDetailFacts,
  youngEventStatusLabel,
  youngLegacyOrganizerLabel,
  youngListDayLabel,
  youngListTimeLabel,
  youngMonthDay,
} from "@/features/young/lib/young-event-display";

const copy = { startsAt: "开始：{value}", endsAt: "截止：{value}" };

describe("young event display", () => {
  it("hides a legacy organizer label derived only from a sponsor", () => {
    const sponsorOnly = {
      organizer: "School",
      sponsor: "School",
      upstreamOrganizerIds: [],
    };
    expect(youngLegacyOrganizerLabel(sponsorOnly)).toBeNull();
    expect(
      youngLegacyOrganizerLabel({
        ...sponsorOnly,
        upstreamOrganizerIds: ["school"],
      }),
    ).toBe("School");
  });

  it("distinguishes unknown occupancy from a known zero", () => {
    expect(youngCapacity(null, 20, "未提供")).toBe("未提供 / 20");
    expect(youngCapacity(0, 20, "未提供")).toBe("0 / 20");
    expect(youngCapacity(null, null, "未提供")).toBe("未提供");
    expect(youngCapacity(7, null, "未提供")).toBe("7");
    expect(youngCapacity(0, 0, "未提供")).toBe("0 / 0");
  });

  for (const [locale, current, historical] of [
    ["en-us", "Current signup list", "Historical activity list"],
    ["zh-cn", "当前报名列表", "历史活动列表"],
  ] as const) {
    it(`keeps source membership independent of signup phase and activity time in ${locale}`, () => {
      const labels = { statusActive: current, statusEnded: historical };
      for (const [event, expected] of [
        [
          {
            status: null,
            isActive: true,
            requiresSignup: false,
            applyStartAt: null,
            applyEndAt: null,
          },
          current,
        ],
        [
          {
            status: "",
            isActive: true,
            requiresSignup: true,
            applyStartAt: "2090-01-01T09:00:00+08:00",
            applyEndAt: "2090-02-01T09:00:00+08:00",
          },
          current,
        ],
        [
          {
            status: null,
            isActive: true,
            requiresSignup: true,
            applyStartAt: "2000-01-01T09:00:00+08:00",
            applyEndAt: "2000-02-01T09:00:00+08:00",
          },
          current,
        ],
        [
          {
            status: null,
            isActive: false,
            startAt: "2090-01-01T09:00:00+08:00",
            sourceMissing: false,
          },
          historical,
        ],
        [{ status: "", isActive: false, sourceMissing: true }, historical],
        [{ status: null, isActive: true, sourceMissing: true }, current],
        [{ status: " 审核中 ", isActive: false }, "审核中"],
        [{ status: "Open for signup", isActive: false }, "Open for signup"],
        [{ status: "Ended", isActive: true }, "Ended"],
      ] as const)
        expect(youngEventStatusLabel(Object.freeze(event), labels)).toBe(
          expected,
        );
    });
  }

  it("renders UTC instants and upstream local venue times in Shanghai", () => {
    expect(youngDateTime("2026-09-24T00:30:00Z")).toBe("2026-09-24 08:30");
    expect(youngDateTime("2026-09-24 08:30:00")).toBe("2026-09-24 08:30");
    expect(youngDateTime(null)).toBeNull();
  });

  it("groups a page into Shanghai start dates and keeps a short clock", () => {
    expect(youngClockTime("2026-10-16T12:30:00+08:00")).toBe("12:30");
    expect(youngMonthDay("2026-10-16T12:30:00+08:00")).toBe("10-16");
    expect(youngListDayLabel("", "zh-cn", "时间待公布")).toBe("时间待公布");
    const groups = groupYoungEventsByStartDate([
      { startAt: "2026-09-28T12:20:00+08:00", name: "later" },
      { startAt: "2026-09-27T20:00:00+08:00", name: "evening" },
      { startAt: "2026-09-27T15:00:00+08:00", name: "afternoon" },
      { startAt: null, name: "unknown" },
    ]);
    expect(groups.map((group) => group.key)).toEqual([
      "2026-09-27",
      "2026-09-28",
      "",
    ]);
    expect(groups[0]?.events.map((event) => event.name)).toEqual([
      "afternoon",
      "evening",
    ]);
  });

  it("young-event.web-list-scan", () => {
    const groups = groupYoungEventsByStartDate([
      { startAt: "2026-09-28T12:20:00+08:00", name: "later" },
      { startAt: "2026-09-27T20:00:00+08:00", name: "evening" },
      { startAt: "2026-09-27T15:00:00+08:00", name: "afternoon" },
      { startAt: null, name: "unknown" },
    ]);
    expect(groups.map((group) => group.key)).toEqual([
      "2026-09-27",
      "2026-09-28",
      "",
    ]);
    expect(groups.find((group) => group.key === "")?.events).toEqual([
      { startAt: null, name: "unknown" },
    ]);
    expect(
      youngEventStatusLabel(
        { status: null, isActive: true },
        { statusActive: "当前报名列表", statusEnded: "历史活动列表" },
      ),
    ).toBe("当前报名列表");
    expect(
      youngEventStatusLabel(
        { status: " 进行中 ", isActive: false },
        { statusActive: "当前报名列表", statusEnded: "历史活动列表" },
      ),
    ).toBe("进行中");
    expect(
      youngListTimeLabel(null, true, {
        unknownTime: "时间待公布",
        unknownValue: "未提供",
      }),
    ).toBe("时间待公布");
    expect(
      youngListTimeLabel(null, false, {
        unknownTime: "时间待公布",
        unknownValue: "未提供",
      }),
    ).toBe("未提供");
    expect(
      youngDetailFacts({
        time: "2026-09-27 15:00–16:00",
        place: "东区",
        hours: "2.5 学时",
        capacity: "3 / 20",
        deadline: "2026-09-20 12:00",
      }),
    ).toEqual([
      "2026-09-27 15:00–16:00",
      "东区",
      "2.5 学时",
      "3 / 20",
      "2026-09-20 12:00",
    ]);
  });

  it("labels partial ranges rather than presenting a missing endpoint as a date", () => {
    expect(youngDateRange(null, null, copy)).toBeNull();
    expect(youngDateRange("2026-09-24T08:30:00+08:00", null, copy)).toBe(
      "开始：2026-09-24 08:30",
    );
    expect(youngDateRange(null, "2026-09-24T09:30:00+08:00", copy)).toBe(
      "截止：2026-09-24 09:30",
    );
    expect(
      youngDateRange("2026-09-24 08:30:00", "2026-09-24 09:30:00", copy),
    ).toBe("2026-09-24 08:30–09:30");
  });
});
