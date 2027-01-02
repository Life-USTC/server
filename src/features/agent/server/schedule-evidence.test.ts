import assert from "node:assert/strict";
import { test } from "node:test";
import { itemInterval, type Statement } from "./analysis";
import {
  groundedInterval,
  groundedTimeReference,
  quotedSchedule,
  titleContradictsSchedule,
} from "./schedule-evidence";

const article = {
  title: "2027年度校园安排",
  publishedAt: new Date("2026-12-06T03:00:00Z"),
};

function ground(
  body: string,
  start: string | null,
  end: string | null = null,
  kind: Statement["kind"] = "activity",
  evidence = body,
) {
  return groundedInterval(
    itemInterval({ start, end }),
    { ...article, body },
    evidence,
    kind,
  );
}

test("interpret both 12-hour and 24-hour Chinese clocks with calendar labels", () => {
  for (const body of [
    "活动时间：12月8日（星期二）下午4：15。",
    "活动时间：12月8日周二 下午16: 15。",
    "活动时间：12月8日（下周二）下午4:15。",
    "活动时间：12月8日，16:15。",
  ]) {
    assert.equal(ground(body, "2026-12-08T16:15"), true, body);
    assert.equal(ground(body, "2026-12-08T04:15"), false, body);
    assert.equal(ground(body, "2027-12-08T16:15"), false, body);
    assert.equal(ground(body, "2026-12-08"), false, body);
  }
});

test("normalize English meridiems and support literal seconds without rounding", () => {
  assert.equal(ground("2026-12-08, 2:30 p.m.", "2026-12-08T14:30"), true);
  assert.equal(ground("2026-12-08, 12:30 a.m.", "2026-12-08T00:30"), true);
  assert.equal(ground("2026-12-08, 12:30 pm", "2026-12-08T12:30"), true);
  assert.equal(ground("2026-12-08, 16:15:45", "2026-12-08T16:15:45"), true);
  assert.equal(ground("2026-12-08, 16:15:45", "2026-12-08T16:15"), false);
  assert.equal(ground("2026-12-08, 2:30 pm EST", "2026-12-08T14:30"), false);
  assert.equal(ground("2026-12-08T16:15+08:00", "2026-12-08T16:15"), true);
  assert.equal(ground("2026-12-08T16:15-06:00", "2026-12-08T16:15"), false);
});

test("an explicit rejected clock cannot establish an all-day activity or link", () => {
  const day = "2026-12-08";
  for (const suffix of [
    "T08:30Z",
    "T08:30-05:00",
    " 8:30 UTC",
    " 8:30:99",
    " 8:30:00.9",
    " 8:3",
    " 8:30—10:75",
  ]) {
    const body = day + suffix;
    assert.equal(ground(body, day), false, body);
    assert.equal(ground(body, day, null, "activity", day), false, body);
    assert.equal(quotedSchedule(body), undefined, body);
    assert.equal(quotedSchedule(day, body), undefined, body);
    assert.equal(
      groundedTimeReference(body, new Date(`${day}T00:00+08:00`), true, {
        ...article,
        body,
      }),
      false,
      body,
    );
  }
  assert.equal(quotedSchedule("8:30:99"), undefined);
  const range = `${day} 8:30–9:30`;
  const withZone = `${range} UTC`;
  assert.equal(quotedSchedule(range, withZone), undefined);
  assert.equal(
    ground(withZone, `${day}T08:30`, `${day}T09:30`, "activity", range),
    false,
  );
  assert.equal(ground(`${day} Sat`, day), true);
  assert.equal(quotedSchedule(day)?.day, "08");
});

test("parse a numeric month and day only with an attached clock", () => {
  assert.equal(ground("12/8（周二） 上午9:30", "2026-12-08T09:30"), true);
  assert.equal(ground("比例为12/8。", "2026-12-08"), false);
});

test("accept weekday punctuation and local hour and minute notation", () => {
  assert.equal(ground("2026.12.08 / Tue., 4:05 PM", "2026-12-08T16:05"), true);
  assert.equal(ground("2026.12.08, Tuesday, 4點半", "2026-12-08T04:30"), true);
  assert.equal(
    ground(
      "12月8日周二，下午4点半到5时10分。",
      "2026-12-08T16:30",
      "2026-12-08T17:10",
    ),
    true,
  );
  assert.equal(ground("12月8日下午4点整。", "2026-12-08T16:00"), true);
  assert.equal(ground("12月8日4点70分。", "2026-12-08T04:00"), false);
});

test("carry clock and calendar context only across explicit ranges", () => {
  assert.equal(
    ground(
      "时间：12月8日（周二）下午3:00—4:00。",
      "2026-12-08T15:00",
      "2026-12-08T16:00",
    ),
    true,
  );
  assert.equal(
    ground(
      "时间：2026年12月31日 22:30 至 1月1日 04:00。",
      "2026-12-31T22:30",
      "2027-01-01T04:00",
    ),
    true,
  );
  assert.equal(
    ground("活动日期：12月19-20日。", "2026-12-19", "2026-12-20"),
    true,
  );
  assert.equal(
    ground("日期：2026年12月31日至1日。", "2026-12-31", "2027-12-01"),
    false,
  );
  assert.equal(
    ground("日期：2026年12月31日至1月1日。", "2026-12-31", "2027-01-01"),
    true,
  );
  assert.equal(
    ground(
      "活动时间：12月8日，09:00-11:00；12月9日，14:00-16:00。",
      "2026-12-08T09:00",
      "2026-12-09T16:00",
    ),
    false,
  );
  assert.equal(
    ground(
      "活动时间：12月8日，09:00-11:00；12月9日，14:00-16:00。",
      "2026-12-09T14:00",
      "2026-12-09T16:00",
    ),
    true,
  );
  assert.equal(
    ground("12月8日上午9:00讲座开始。下午4:00另有报告。", "2026-12-08T16:00"),
    false,
  );
});

test("do not turn a stated deadline into an activity or infer exact dates", () => {
  for (const [body, time] of [
    ["报名截止时间：12月8日下午4:00。", "2026-12-08T16:00"],
    ["请于12月8日16:00前在线提交材料。", "2026-12-08T16:00"],
    ["活动定于2027年1月中旬。", "2027-01-15"],
    ["活动定于2027年1月。", "2027-01-01"],
  ]) {
    assert.equal(ground(body, time), false, body);
  }
  assert.equal(
    ground(
      "报名截止时间：12月8日下午4:00。",
      null,
      "2026-12-08T16:00",
      "deadline",
    ),
    true,
  );
  assert.equal(
    ground("活动时间：12月8日下午4:00。", null, "2026-12-08T16:00", "deadline"),
    false,
  );
  assert.equal(
    ground(
      "请于12月8日16:00前完成材料提交。",
      "2026-12-08T16:00",
      null,
      "activity",
      "12月8日16:00",
    ),
    false,
  );
  assert.equal(ground("期限为12月7日至12月8日前。", "2026-12-07"), false);
  for (const label of [
    "报名时间",
    "申请时间",
    "提交时间",
    "Application window",
  ]) {
    const body = `${label}：12月8日至12月9日。`;
    assert.equal(ground(body, "2026-12-08", "2026-12-09"), false, body);
    assert.equal(
      ground(body, "2026-12-08", "2026-12-09", "deadline"),
      true,
      body,
    );
    assert.equal(quotedSchedule("12月8日", body), undefined, body);
  }
  assert.equal(
    ground(
      "报名时间：12月8日至12月9日。活动时间：12月10日。",
      "2026-12-08",
      "2026-12-10",
      "deadline",
    ),
    false,
  );
});

test("a legacy quote may use a neighboring schedule but cannot borrow a date from another item", () => {
  const text = "图书馆东门暂停开放。\n时间：12月8日8:00—16:00。";
  assert.equal(
    ground(
      text,
      "2026-12-08T08:00",
      "2026-12-08T16:00",
      "service_change",
      "图书馆东门暂停开放。",
    ),
    true,
  );
  assert.equal(
    ground(text, "2026-12-08T08:00", null, "activity", "缺失的证据"),
    false,
  );
  assert.equal(
    ground("12月8日16:15举行。", "2026-12-08", null, "activity", "12月8日"),
    false,
  );
  assert.equal(
    ground(
      "12月8日16:15:30举行。",
      "2026-12-08T16:15",
      null,
      "activity",
      "12月8日16:15",
    ),
    false,
  );
});

test("a previous activity reference needs one quoted date of matching precision", () => {
  const at = new Date("2026-12-08T08:15:00Z");
  const body = "12月8日（星期二）下午4:15";
  assert.equal(
    groundedTimeReference(body, at, false, { ...article, body }),
    true,
  );
  assert.equal(
    groundedTimeReference(body, at, true, { ...article, body }),
    false,
  );
  assert.equal(
    groundedTimeReference(`${body}—5:00`, at, false, { ...article, body }),
    false,
  );
});

test("a specific date in the title can contradict a poster schedule", () => {
  const slot = itemInterval({ start: "2026-12-08T16:15", end: null });
  for (const [title, conflict] of [
    ["2026.12.09 学术报告", true],
    ["12月8日下午4:30 学术报告", true],
    ["12月8日 学术报告", false],
    ["2027年度学术报告", false],
    ["第12/8期 学术报告", false],
    ["12月9日截止，学术报告征集", false],
    ["12月7日至12月9日 学术报告系列", false],
  ] as const) {
    assert.equal(
      titleContradictsSchedule(slot, { ...article, title, body: "" }),
      conflict,
      title,
    );
  }
});

test("a list inherits the window label without becoming a continuous interval", () => {
  const quote = "提交时间：2026年12月8日、12月10日";
  assert.equal(ground(quote, "2026-12-10"), false);
  assert.equal(ground(quote, null, "2026-12-10", "deadline"), true);
  assert.equal(ground(quote, "2026-12-08", "2026-12-10", "deadline"), false);
});

test("independent poster readings cannot combine unrelated slots or dates", () => {
  for (const text of [
    "教学楼东侧：12月5日10:00—17:00。教学楼西侧：12月6日8:00—17:00。",
    "教学楼东侧：12月5日8:00—11:00。教学楼西侧：12月5日14:00—17:00。",
  ]) {
    assert.equal(
      ground(text, "2026-12-05T08:00", "2026-12-05T17:00", "service_change"),
      false,
    );
  }
  assert.equal(
    ground(
      "12月7日 10:00有培训，12月8日 17:00有讲座。",
      "2026-12-07T10:00",
      "2026-12-08T17:00",
    ),
    false,
  );
  assert.equal(
    ground(
      "申请开放时间：2026年12月17日\n报到截止时间：2027年3月1日",
      "2026-12-17",
      "2027-03-01",
      "deadline",
    ),
    false,
  );
});
