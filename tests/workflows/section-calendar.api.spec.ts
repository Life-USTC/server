import { expect, test } from "@playwright/test";

test("public section feeds include classes, exams and each shared homework deadline once", async ({
  request,
}) => {
  const single = await request.get(
    "/api/catalog/sections/9902001/calendar.ics",
  );
  const combined = await request.get(
    "/api/catalog/sections/calendar.ics?sectionIds=3,2,2",
  );
  expect(new URL(combined.url()).searchParams.get("sectionIds")).toBe("2,3");
  for (const [feed, classes, exams, deadlines] of [
    [single, 3, 1, 4],
    [combined, 5, 2, 5],
  ] as const) {
    await expect(feed).toBeOK();
    expect(feed.headers()["content-type"]).toContain("text/calendar");
    const text = (await feed.text()).replace(/\r\n[ \t]/g, "");
    const events = text.split("BEGIN:VEVENT").slice(1);
    const ids = Array.from(text.matchAll(/^UID:(.+)$/gm), (match) => match[1]);
    expect(events).toHaveLength(classes + exams + deadlines);
    expect(ids).toHaveLength(events.length);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => id.includes("/schedule/"))).toHaveLength(classes);
    expect(ids.filter((id) => id.includes("/exam/"))).toHaveLength(exams);
    expect(ids.filter((id) => id.includes("/homework/"))).toHaveLength(
      deadlines,
    );
    const first = events.find((event) => event.includes("迭代一需求拆解"));
    expect(first).toContain(
      "SUMMARY:密码工程原理与实践 - 作业截止：迭代一需求拆解",
    );
    expect(first).toContain("DTSTART;TZID=Asia/Shanghai:20260427T200000");
    expect(first).toContain("作业要求：提交仓库链接和测试截图。");
    expect(text).not.toContain("已删除作业");
    expect(text).not.toContain("线性变换证明题");
    expect(text.includes("历史学期复盘作业")).toBe(feed === combined);
  }
});
