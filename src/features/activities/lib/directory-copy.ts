import type { ItemState } from "@/features/agent/lib/timeline";

export function activityDirectoryCopy(locale: string) {
  const en = locale === "en-us";
  return {
    title: en ? "Activities" : "校园活动",
    description: en
      ? "Browse Second Classroom sessions and activities announced by the university."
      : "查看第二课堂和学校、院系发布的活动。",
    type: en ? "Activity type" : "活动类型",
    single: en ? "Single-day activities" : "单次活动",
    longTerm: en ? "Long-term activities" : "长时间活动",
    series: en ? "Activity series" : "系列活动",
    source: en ? "Activity source" : "活动来源",
    all: en ? "All sources" : "全部来源",
    young: en ? "Second Classroom" : "第二课堂",
    notice: en ? "Campus announcements" : "校园预告",
    timeUnspecified: en ? "Time unspecified" : "时刻未注明",
    period: en
      ? { from: "From", until: "Until", unknown: "Date to be announced" }
      : { from: "自", until: "至", unknown: "日期待定" },
    state: en
      ? {
          cancelled: "Cancelled",
          resolved: "Restored",
          ended: "Ended",
          past: "Past",
          active: "In progress",
          undated: "Date unknown",
          today: "Today",
          upcoming: "Upcoming",
          due: "Not yet due",
        }
      : ({
          cancelled: "已取消",
          resolved: "已恢复",
          ended: "已结束",
          past: "往期",
          active: "进行中",
          undated: "时间待定",
          today: "今天",
          upcoming: "未开始",
          due: "尚未截止",
        } satisfies Record<ItemState, string>),
  };
}
