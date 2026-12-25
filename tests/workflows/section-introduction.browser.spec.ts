import { randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN" });

test("detail pages keep the save action at the right edge of the header", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1280, height: 850 });
  for (const path of [
    "/catalog/sections/9902001",
    "/catalog/courses/9901002/sections",
    "/catalog/teachers/1",
    "/catalog/young-organizers/school%3Afixture-young-organizer-a",
  ]) {
    await page.goto(path);
    const header = page.locator("header").filter({ has: page.locator("h1") });
    const save = header.getByRole("link", { name: /登录后收藏/ });
    await expect(save).toBeVisible();
    const bounds = await save.evaluate((el) => {
      const frame = el.closest("header")?.getBoundingClientRect();
      if (!frame) throw new Error("Missing page header");
      const button = el.getBoundingClientRect();
      return [
        Math.round(frame.right - button.right),
        Math.round(button.top - frame.top),
      ];
    });
    expect(bounds, path).toEqual([0, 0]);
  }
});

test("section codes match course codes and deadlines precede the marker", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902001");
  const code = page.locator("[data-slot=catalog-code]");
  const first = page.locator("#timeline li > div").first();
  await expect(first.locator("button")).toBeVisible();
  const layout = await first.evaluate((row) => {
    const bounds = row.getBoundingClientRect();
    const when = row.querySelector("[aria-label]");
    const button = row.querySelector("button");
    const heading = row.closest("ol")?.previousElementSibling;
    if (!when || !button || !heading) throw new Error("Missing dated homework");
    const time = when.getBoundingClientRect();
    const title = button.getBoundingClientRect();
    const date = heading.getBoundingClientRect();
    const marker = bounds.x + parseFloat(getComputedStyle(row, "::after").left);
    return {
      grouped: date.bottom <= bounds.top,
      markerBetween: time.right <= marker && marker < title.left,
      aligned: Math.abs(time.top - title.top) < 10,
    };
  });
  expect(layout).toEqual({ grouped: true, markerBetween: true, aligned: true });
  let color = "";
  await expect
    .poll(async () => {
      color = await code.evaluate((el) => getComputedStyle(el).color);
      return color;
    })
    .not.toBe("");
  await code.click();
  await expect(page.locator("p.font-mono").first()).toHaveCSS("color", color);
});

test("section information prioritizes teachers and introduction on a dedicated tab", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: isMobile ? 320 : 1440, height: 900 });
  await page.goto("/catalog/sections/9902001");
  const agenda = page.getByRole("region", { name: "课程安排" });
  const sidebar = page.getByRole("complementary", { name: "班级信息" });
  const info = sidebar.getByRole("region", { name: "班级信息" });
  const introduction = page.getByRole("heading", { name: "简介", exact: true });
  const comments = page.getByRole("heading", { name: "评论", exact: true });
  const more = info.getByText("更多班级信息", { exact: true });
  const related = info.locator("summary").filter({ hasText: "其他班级" });
  const sibling = info.getByRole("link", {
    name: /2025年秋季学期.*IS3003\.02/,
  });
  await expect(agenda).toBeVisible();
  await expect(info).toHaveCount(0);
  await expect(page.getByRole("link", { name: "课程档案" })).toHaveCount(0);
  await expect(page.locator("[data-local-navigation] a")).toHaveText([
    "概览",
    /考试\s*1/,
    "班级信息",
    "课表",
    "作业",
    "评论",
  ]);
  await expect(page.getByRole("navigation", { name: "教学班" })).toHaveCount(0);
  await expect(agenda.locator(":scope > :first-child")).toHaveId("exams");
  await expect(
    page.locator('#schedule a[href="/campus/map?place=east.field"]'),
  ).toContainText("东校区体育场");
  await expect(
    page.locator('#schedule a[href^="/campus/map?room=101&date="]').first(),
  ).toContainText("一教101");
  await expect(page.locator("#exams time")).toHaveAttribute(
    "datetime",
    "2026-05-09",
  );
  await expect(page.locator("[data-detail-identity]")).toContainText(
    "林璟锵、王伟",
  );
  await expect(page.locator("[data-detail-identity]")).not.toContainText(
    "教授",
  );
  await expect(page.locator("[data-slot=catalog-code]")).toHaveText(
    "IS3003.01",
  );
  await expect(agenda.getByRole("table")).toHaveCount(2);
  await page.locator('[data-detail-identity] a[href$="#teachers"]').click();
  await expect(page).toHaveURL(/\?panel=info#teachers$/);
  await expect(agenda).toHaveCount(0);
  await expect(sidebar.locator("h2")).toHaveText([
    /教师\s*2/,
    "简介",
    "班级信息",
  ]);
  await expect(
    sidebar.locator('#teachers a[href^="/catalog/teachers/"]'),
  ).toHaveCount(2);
  await expect(sidebar.locator("#teachers")).not.toContainText("Jingqiang");
  await expect(info.getByText("行政班", { exact: true })).toBeHidden();
  await expect(info.locator("#overview")).toBeVisible();
  const [first, second] = await sidebar
    .locator("#teachers li")
    .evaluateAll((nodes) => nodes.map((el) => el.getBoundingClientRect().top));
  expect(first).toBe(second);
  const gap = await info.evaluate(
    (el) =>
      (el.querySelector("#other-sections")?.getBoundingClientRect().top ??
        NaN) -
      (el.querySelector("#overview")?.getBoundingClientRect().bottom ?? NaN),
  );
  expect(gap).toBeLessThanOrEqual(4);
  const summary = info.locator("dl").filter({
    has: page.getByText("校区", { exact: true }),
  });
  await expect(summary).toBeVisible();
  await expect(summary.locator("dt").or(more).or(related)).toHaveText([
    "校区",
    "学分",
    "考试形式",
    "学生数 / 容量",
    "更多班级信息",
    /其他班级\s*1/,
  ]);
  await expect(summary.locator("dd")).toHaveText([
    "东校区",
    "2.5",
    "闭卷",
    "58 / 80",
  ]);
  await expect(info.getByText("总学时", { exact: true })).toBeHidden();
  await expect(sibling).toBeHidden();
  await expect(introduction).toBeVisible();
  await expect(comments).toHaveCount(0);
  await related.press("Enter");
  await expect(sibling).toBeVisible();
  await expect(sibling).toHaveAttribute("href", "/catalog/sections/9902005");
  await related.press("Space");
  await expect(sibling).toBeHidden();
  await more.click();
  await expect(info.getByText("总学时", { exact: true })).toBeVisible();
  const columns = await info
    .locator("dl > div:first-child > dd")
    .evaluateAll((values) =>
      values.map((value) => value.getBoundingClientRect().x),
    );
  expect(columns).toHaveLength(2);
  expect(columns[0]).toBe(columns[1]);
  await expect(info.getByText("行政班", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("a section with only homework offers a calendar link for its dated work", async ({
  page,
  context,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const jwId = randomInt(60_000_000, 70_000_000);
  const homeworkId = `deadline-${jwId}`;
  await db.connect();
  try {
    const {
      rows: [section],
    } = await db.query<{ id: number }>(
      `INSERT INTO "Section" ("jwId", code, "courseId")
       SELECT $1, $2, "courseId" FROM "Section" WHERE "jwId" = 9902004 RETURNING id`,
      [jwId, `ICS.${jwId}`],
    );
    try {
      await db.query(
        `INSERT INTO "Homework" (id, title, "updatedAt", "sectionId", "submissionDueAt")
         VALUES ($1, '线性变换证明题', now(), $2, '2031-12-31 16:15'),
                ($3, '截止时间待定', now(), $2, NULL)`,
        [homeworkId, section.id, `undated-${jwId}`],
      );
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.goto(`/catalog/sections/${jwId}`);
      await expect(
        page.locator('[data-local-navigation] a[href$="?panel=exams"]'),
      ).toHaveText("考试");
      await expect(page.locator("#arrangements > :first-child")).toHaveId(
        "timeline",
      );
      await page.getByRole("button", { name: "添加到日历" }).click();
      const dialog = page.getByRole("dialog");
      const url = `${baseURL}/api/catalog/sections/${jwId}/calendar.ics`;
      await expect(dialog.getByRole("textbox")).toHaveValue(url);
      const copy = dialog.getByRole("button", { name: "复制", exact: true });
      await copy.press("Enter");
      const notices = page.getByRole("region", { name: "Notifications" });
      await expect(notices.getByText("日历链接已复制")).toBeVisible();
      await expect(dialog).not.toContainText("已复制");
      await expect(copy).toBeFocused();
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(url);
      const feed = await page.request.get(url);
      await expect(feed).toBeOK();
      const text = await feed.text();
      expect(text.match(/BEGIN:VEVENT/g)).toHaveLength(1);
      expect(text).toContain(`/homework/${homeworkId}\r\n`);
      expect(text).toContain("DTSTART;TZID=Asia/Shanghai:20320101T001500");
      expect(text).not.toContain("截止时间待定");
    } finally {
      await db.query('DELETE FROM "Section" WHERE id = $1', [section.id]);
    }
  } finally {
    await db.end();
  }
});

test("an open public calendar keeps its link and focus when the viewer arrives", async ({
  page,
  context,
  baseURL,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const shell = "**/_internal/shell-bootstrap";
  const pending = page.waitForRequest(shell);
  const release = Promise.withResolvers<void>();
  await page.route(shell, async (route) => {
    await release.promise;
    await route.continue();
  });
  const dialog = page.getByRole("dialog");
  const copy = dialog.getByRole("button", { name: "复制", exact: true });
  const url = `${baseURL}/api/catalog/sections/9902001/calendar.ics`;
  try {
    await page.goto("/catalog/sections/9902001");
    await pending;
    await page.getByRole("button", { name: "添加到日历" }).click();
    await expect(dialog.getByRole("textbox")).toHaveValue(url);
    await copy.focus();
  } finally {
    release.resolve();
  }
  await expect(page.locator("[data-detail-scroll-container]")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await expect(copy).toBeFocused();
  await copy.press("Enter");
  await expect(
    page.getByRole("region", { name: "Notifications" }),
  ).toContainText("日历链接已复制");
  await expect(dialog).not.toContainText("已复制");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
});

test("a denied calendar copy leaves the URL available and retry clears the warning", async ({
  page,
  context,
  baseURL,
}) => {
  await page.goto("/catalog/sections/9902001");
  const cdp = await context.newCDPSession(page);
  const { targetInfo } = await cdp.send("Target.getTargetInfo");
  const origin = new URL(page.url()).origin;
  await cdp.send("Browser.setPermission", {
    browserContextId: targetInfo.browserContextId,
    origin,
    permission: { name: "clipboard-write", allowWithoutSanitization: false },
    setting: "denied",
  });
  await page.getByRole("button", { name: "添加到日历" }).click();
  const dialog = page.getByRole("dialog");
  const copy = dialog.getByRole("button", { name: "复制", exact: true });
  const warning = dialog.getByText("自动复制失败，请选中上方链接手动复制。");
  const notices = page.getByRole("region", { name: "Notifications" });
  const url = `${baseURL}/api/catalog/sections/9902001/calendar.ics`;
  await copy.click();
  await expect(warning).toBeVisible();
  await expect(notices).toHaveCount(0);
  const link = dialog.getByRole("textbox");
  await expect(link).toHaveValue(url);
  await link.selectText();
  await expect(link).toHaveJSProperty("selectionEnd", url.length);
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin,
  });
  await copy.click();
  await expect(notices.getByText("日历链接已复制")).toBeVisible();
  await expect(warning).toHaveCount(0);
  await expect(dialog).not.toContainText("已复制");
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
});

test("section facts opened before hydration stay open only for this section", async ({
  page,
  isMobile,
}) => {
  // A short laptop uses an inner scroll pane, with the facts below the agenda.
  if (!isMobile) await page.setViewportSize({ width: 1100, height: 720 });
  const startup = Promise.withResolvers<void>();
  await page.route("**/_app/immutable/entry/start.*.js", async (route) => {
    await startup.promise;
    await route.continue();
  });
  const more = page.getByText("更多班级信息", { exact: true });
  const hours = page.getByText("总学时", { exact: true });
  const position = () =>
    more.evaluate((el) => {
      const { top, x, width } = el.getBoundingClientRect();
      return { top, x, width };
    });
  let openedAt: Awaited<ReturnType<typeof position>>;
  try {
    await page.goto("/catalog/sections/9902001?panel=info", {
      waitUntil: "commit",
    });
    await expect(
      page.locator("[data-local-navigation] [aria-current=page]"),
    ).toHaveAttribute("href", "/catalog/sections/9902001?panel=info");
    await expect(more).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await more.focus();
    await page.keyboard.press("Enter");
    await expect(hours).toBeVisible();
    openedAt = await position();
    expect(openedAt.width).toBeGreaterThan(0);
  } finally {
    startup.resolve();
  }

  await expect(page.locator("[data-detail-scroll-container]")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await expect(hours).toBeVisible();
  await expect(more).toBeInViewport();
  const current = await position();
  expect(Math.abs(current.top - openedAt.top)).toBeLessThanOrEqual(1);
  expect(current.x).toBe(openedAt.x);
  expect(current.width).toBe(openedAt.width);
  await expect(more).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(hours).toBeHidden();
  await more.click();
  await expect(hours).toBeVisible();

  const related = page.locator("summary").filter({ hasText: "其他班级" });
  await related.click();
  await page.getByRole("link", { name: /^2025年秋季学期/ }).click();
  await expect(page).toHaveURL(/\/catalog\/sections\/9902005$/);
  await page.locator('[data-local-navigation] a[href$="panel=info"]').click();
  await expect(related).toBeVisible();
  await expect(more).toHaveCount(0);
  await expect(
    page.getByRole("link", { name: /2026年春季学期.*IS3003\.01/ }),
  ).toBeHidden();
  await expect(hours).toBeHidden();
});

test("other sections stay open through startup and support keyboard navigation", async ({
  page,
}) => {
  const startup = Promise.withResolvers<void>();
  await page.route("**/_app/immutable/entry/start.*.js", async (route) => {
    await startup.promise;
    await route.continue();
  });
  const related = page.locator("summary").filter({ hasText: "其他班级" });
  const sibling = page.getByRole("link", {
    name: /2025年秋季学期.*IS3003\.02/,
  });
  try {
    await page.goto("/catalog/sections/9902001?panel=info", {
      waitUntil: "commit",
    });
    await related.press("Enter");
    await expect(sibling).toBeVisible();
    await page.keyboard.press("Tab");
    await expect(sibling).toBeFocused();
  } finally {
    startup.resolve();
  }
  await expect(page.locator("[data-detail-scroll-container]")).toHaveAttribute(
    "aria-busy",
    "false",
  );
  await expect(sibling).toBeInViewport();
  await expect(sibling).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/catalog/sections/9902005");
  await page.locator('[data-local-navigation] a[href$="panel=info"]').click();
  await expect(related).toBeVisible();
  await expect(page.locator("#other-sections")).toHaveJSProperty("open", false);
});

test("direct and legacy links reach the matching content in the complete overview", async ({
  page,
}) => {
  const path = "/catalog/sections/9902001";
  for (const [suffix, target] of [
    ["#timeline", "timeline"],
    ["#exams", "exams"],
    ["#homework", "homework"],
    ["#schedule", "schedule"],
    ["?view=table#arrangements", "exams"],
    ["?homeworkView=list", "homework"],
    ["?view=table#schedule", "schedule"],
  ]) {
    await page.goto(path + suffix);
    await expect(
      page.locator("[data-detail-scroll-container]"),
    ).toHaveAttribute("aria-busy", "false");
    await expect(page.locator(`#${target} h2`)).toBeInViewport();
    await expect(
      page.locator("[data-local-navigation] [aria-current=page]"),
    ).toHaveAttribute("href", "/catalog/sections/9902001");
    await expect(page.locator("#timeline time").first()).toBeVisible();
    await expect(page.locator("#arrangements table")).toHaveCount(2);
  }
});

test("legacy links reach the matching section content after the agenda loads", async ({
  page,
}) => {
  const path = "/catalog/sections/9902001";
  for (const anchor of ["teachers", "overview", "comments"]) {
    await page.goto(`${path}/${anchor}`);
    await expect(page).toHaveURL(`${path}#${anchor}`);
    await expect(
      page.locator("[data-detail-scroll-container]"),
    ).toHaveAttribute("aria-busy", "false");
    await expect(page.locator(`#${anchor}`)).toBeInViewport();
  }
});

test("a section with no comments uses the same single line as an empty introduction", async ({
  page,
}) => {
  const invite = "还没有评论，分享你的体验与建议。";
  for (const signedIn of [false, true]) {
    if (signedIn) {
      await expect(
        await page.request.post("/api/auth/sign-in/email", {
          data: {
            email: "dev-user@debug.local",
            password: "dev-debug-password",
          },
        }),
      ).toBeOK();
      await expect(
        await page.request.post("/api/account/preferences", {
          data: { locale: "zh-cn" },
        }),
      ).toBeOK();
      await page.reload();
    } else {
      await page.goto("/catalog/sections/9902004#comments");
    }
    const comments = page.locator("#comments");
    await expect(comments.getByText(invite, { exact: true })).toBeVisible();
    await expect(comments.getByText("暂无评论", { exact: true })).toHaveCount(
      0,
    );
    await expect(
      comments.getByRole(signedIn ? "button" : "link", {
        name: signedIn ? "发布评论" : "登录后评论",
      }),
    ).toBeVisible();
    await expect(page.locator("#other-sections")).toHaveCount(0);
    const message = comments.locator('[data-empty-variant="quiet"]');
    await expect(message).toHaveText(invite);
    const style = (el: Element) => {
      const { color, fontSize, lineHeight } = getComputedStyle(el);
      return {
        color,
        fontSize,
        lineHeight,
        height: el.getBoundingClientRect().height,
      };
    };
    const discussion = await message.evaluate(style);
    await page.goto("/catalog/sections/9902004?panel=info");
    const info = page.getByRole("complementary", { name: "班级信息" });
    await expect(
      info.getByRole(signedIn ? "button" : "link", {
        name: signedIn ? "编辑" : "登录后编辑",
        exact: true,
      }),
    ).toBeVisible();
    const intro = info.locator('[data-empty-variant="quiet"]');
    await expect(intro).toHaveText(/^暂无班级简介/);
    expect(await intro.evaluate(style)).toEqual(discussion);
    await page.goto("/catalog/sections/9902004#comments");
    if (signedIn) {
      await comments.getByRole("button", { name: "发布评论" }).click();
      await expect(comments.getByText(invite)).toBeHidden();
      await comments.getByRole("button", { name: "取消", exact: true }).click();
      await expect(comments.getByText(invite)).toBeVisible();
    }
  }
});

test("late homework respects a reader who left the link target and the open facts", async ({
  page,
  isMobile,
}) => {
  await page.setViewportSize({ width: isMobile ? 390 : 1100, height: 390 });
  const viewer = "**/_internal/catalog/sections/9902001/viewer";
  const pending = page.waitForRequest(viewer);
  const personal = Promise.withResolvers<void>();
  await page.route(viewer, async (route) => {
    await personal.promise;
    await route.continue();
  });
  const detail = page.locator("[data-detail-scroll-container]");
  const pane = isMobile
    ? page.locator("[data-shell-scroll-container]")
    : detail;
  const more = page.getByText("更多班级信息", { exact: true });
  try {
    await page.goto("/catalog/sections/9902001?panel=info");
    await pending;
    await more.click();
    await expect(page.locator("#overview[open]")).toBeVisible();
    await page.mouse.wheel(0, -4000);
    await expect(pane).toHaveJSProperty("scrollTop", 0);
    await expect(more).not.toBeInViewport();
  } finally {
    personal.resolve();
  }
  await expect(detail).toHaveAttribute("aria-busy", "false");
  await expect(pane).toHaveJSProperty("scrollTop", 0);
  await expect(more).not.toBeInViewport();
  await expect(page.locator("#overview[open]")).toBeVisible();
});

test("section materials include the ISBN and references, and key facts stand alone without disclosures", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const jwId = randomInt(60_000_000, 70_000_000);
  const introduction = "课程包含密码协议实验。";
  const textbook = "应用密码学，示例编写组";
  const reference = "密码协议实验手册";
  await db.connect();
  try {
    const {
      rows: [section],
    } = await db.query<{ id: number; courseId: number }>(
      `WITH course AS (
         INSERT INTO "Course" ("jwId", code, "nameCn") VALUES ($1, $2, '密码协议实验') RETURNING id
       )
       INSERT INTO "Section" ("jwId", code, "courseId", "officialProfile")
       SELECT $1, $2, id, $3::jsonb FROM course
       RETURNING id, "courseId"`,
      [
        jwId,
        `MATERIALS.${jwId}`,
        JSON.stringify({
          desc: { cn: introduction },
          credit: 0,
          grading: "百分制",
          textbook,
          textbooks: [
            {
              nameZh: "应用密码学",
              author: "示例编写组",
              isbn: "9787300000001",
            },
          ],
          ref: reference,
        }),
      ],
    );
    expect(section).toBeDefined();
    try {
      await page.goto(`/catalog/sections/${jwId}?panel=info`);
      const context = page.getByRole("main");
      await expect(
        context.getByText(introduction, { exact: true }),
      ).toBeVisible();
      const materials = context
        .locator("dl")
        .filter({ has: page.getByText("教材", { exact: true }) });
      await expect(materials.locator("dt")).toHaveText(["教材", "参考书"]);
      await expect(materials.locator("dd")).toHaveText([
        `${textbook}（ISBN：9787300000001）`,
        reference,
      ]);
      const info = context.getByRole("region", { name: "班级信息" });
      await expect(info).toBeVisible();
      await expect(info.locator("summary")).toHaveCount(0);
      await expect(info.locator("dt")).toHaveText(["学分", "评分制"]);
      await expect(info.locator("dd")).toHaveText(["0", "百分制"]);
      await expect(context.getByText("评分制", { exact: true })).toHaveCount(1);
    } finally {
      await db.query('DELETE FROM "Section" WHERE id = $1', [section.id]);
      await db.query('DELETE FROM "Course" WHERE id = $1', [section.courseId]);
    }
  } finally {
    await db.end();
  }
});

test("timeline, exams, homework and schedule stay together when following section links", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902003");
  const exams = page.locator("#exams");
  const homeworks = page.getByRole("heading", { name: "班级作业" });
  const schedule = page.getByRole("heading", { name: "上课安排" });
  const agenda = page.getByRole("region", { name: "时间线", exact: true });
  const report = agenda.getByRole("button", {
    name: "实验报告与误差分析",
    exact: true,
  });
  await expect(agenda.getByRole("heading", { name: "日期待定" })).toBeVisible();
  await expect(agenda.locator('[data-agenda-view="timeline"]')).toHaveText([
    /作业｜实验报告与误差分析/,
    /考试｜期中考试/,
  ]);
  await expect(report).toBeVisible();
  await expect(
    agenda.getByText("考试｜期中考试", { exact: true }),
  ).toBeVisible();
  await expect(agenda.getByText(/人数/)).toHaveCount(0);
  await expect(exams.getByRole("table")).toHaveCount(0);
  await expect(exams.getByRole("heading", { name: "日期待定" })).toBeVisible();
  const exam = exams.locator('[data-agenda-view="timeline"] #exam-3');
  await expect(exam).toContainText("期中考试");
  await expect(exam).toContainText("闭卷");
  await expect(exam).toContainText("一教101");
  await expect(exam).toContainText("09:00");
  await expect(exam).toContainText("11:00");
  await expect(page.locator("#exam-3")).toHaveCount(1);
  await expect(
    page.locator('[data-local-navigation] a[href$="?panel=exams"]'),
  ).toHaveText(/考试\s*1/);
  const order = await page
    .locator("#timeline, #exams, #homework, #schedule")
    .evaluateAll((sections) =>
      sections.map((section) => {
        const { x, width, top, bottom } = section.getBoundingClientRect();
        return { id: section.id, x, width, top, bottom };
      }),
    );
  expect(order.map(({ id }) => id)).toEqual([
    "exams",
    "timeline",
    "homework",
    "schedule",
  ]);
  for (const [i, item] of order.entries()) {
    expect(item.x).toEqual(order[0].x);
    expect(item.width).toEqual(order[0].width);
    if (i) expect(item.top).toBeGreaterThanOrEqual(order[i - 1].bottom);
  }
  await expect(homeworks).toBeVisible();
  await expect(schedule).toBeVisible();

  await page.goto("/catalog/sections/9902003/schedule#exam-3");
  await expect(page).toHaveURL(/\/catalog\/sections\/9902003#exam-3$/);
  await expect(exams.locator("#exam-3")).toBeInViewport();
  await expect(report).toBeVisible();
  await expect(homeworks).toBeVisible();
  await expect(schedule).toBeVisible();
});

test("section views open directly and keep the course reachable", async ({
  page,
}) => {
  const root = "/catalog/sections/9902001";
  await page.goto(root);
  const nav = page.locator("[data-local-navigation]");
  await expect(
    page.getByRole("link", { name: /查看所属课程 IS3003/ }),
  ).toHaveAttribute("href", /^\/catalog\/courses\/\d+$/);
  for (const [id, label, target] of [
    ["schedule", "课表", "schedule"],
    ["homework", "作业", "homework"],
    ["exams", "考试", "exams"],
    ["comments", "评论", "comments"],
    ["info", "班级信息", "section-info"],
  ]) {
    const name = id === "exams" ? /^\s*考试\s*1\s*$/ : label;
    await nav.getByRole("link", { name, exact: true }).click();
    await expect(page).toHaveURL(`${root}?panel=${id}`);
    await expect(page).toHaveTitle(new RegExp(`^${label} · `));
    await expect(nav.locator("[aria-current=page]")).toHaveText(name);
    await expect(page.locator(`#${target}`)).toBeVisible();
    await expect(page.locator("#timeline")).toHaveCount(0);
  }
  await page.reload();
  await expect(page.locator("#section-info")).toBeVisible();
  await page.goBack();
  await expect(page.locator("#comments")).toBeVisible();
  await nav.getByRole("link", { name: "概览" }).click();
  await expect(page.locator("#arrangements > section")).toHaveCount(4);
});

test("a 32-instructor lab keeps a two-name summary and an expandable two-column roster", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const jwId = randomInt(70_000_000, 79_999_960);
  await db.connect();
  try {
    await db.query(
      `WITH section AS (
        INSERT INTO "Section" ("jwId", code, "courseId")
        SELECT $1, $2, "courseId" FROM "Section" WHERE "jwId" = 9902004 RETURNING id
      ), teachers AS (
        INSERT INTO "Teacher" ("jwId", "nameCn", "nameEn")
        SELECT $1::int + i, '实验教师' || i, 'Lab instructor ' || i FROM generate_series(1,32) i RETURNING id
      )
      INSERT INTO "_SectionTeachers" ("A","B") SELECT section.id, teachers.id FROM section CROSS JOIN teachers`,
      [jwId, `LAB.${jwId}`],
    );
    await page.goto(`/catalog/sections/${jwId}`);
    const summary = page.locator('[data-detail-identity] a[href$="#teachers"]');
    await expect(summary).toHaveText(/实验教师\d+、实验教师\d+ \+30/);
    await summary.click();
    const teachers = page.locator("#teachers");
    await expect(teachers.locator("li:visible")).toHaveCount(4);
    await teachers.locator("summary").click();
    await expect(teachers.locator("li:visible")).toHaveCount(32);
    await expect(teachers).not.toContainText("Lab instructor");
    await teachers.locator("summary").click();
    await expect(teachers.locator("li:visible")).toHaveCount(4);
  } finally {
    await db.query(
      'DELETE FROM "_SectionTeachers" WHERE "A" IN (SELECT id FROM "Section" WHERE "jwId"=$1)',
      [jwId],
    );
    await db.query('DELETE FROM "Section" WHERE "jwId"=$1', [jwId]);
    await db.query(
      'DELETE FROM "Teacher" WHERE "jwId" BETWEEN $1::int+1 AND $1::int+32',
      [jwId],
    );
    await db.end();
  }
});

test("an exam-only timeline links to the single full exam schedule", async ({
  page,
}) => {
  await page.goto("/catalog/sections/9902005#timeline");
  const exam = page.locator("#exam-5");
  await expect(exam).toBeInViewport();
  await expect(page.locator("#arrangements")).not.toContainText("考试｜");
  await expect(page.locator("#timeline")).toHaveCount(1);
  await expect(page.locator("#timeline #exams #exam-5")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "时间线", exact: true }),
  ).toHaveCount(0);
  await expect(exam).toContainText("闭卷");
  await page.goto("/catalog/sections/9902005#exam-5");
  await expect(exam).toBeInViewport();
});
