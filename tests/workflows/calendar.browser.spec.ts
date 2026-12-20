import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("check the account before rotating a calendar link after signing in again", async ({
  page,
  isMobile,
  playwright,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const signIn = async (email: string, password: string) => {
    await expect(
      await page.request.post("/api/auth/sign-in/email", {
        data: { email, password },
      }),
    ).toBeOK();
    await expect(
      await page.request.post("/api/account/preferences", {
        data: { locale: isMobile ? "zh-cn" : "en-us" },
      }),
    ).toBeOK();
  };
  const calendarLink = async () => {
    const tab = await page.context().newPage();
    try {
      await tab.goto("/workspace/subscriptions?calendarLink=1");
      const link = tab.getByRole("dialog").getByRole("textbox");
      await expect(link).toHaveValue(/\/api\/calendar-feeds\/.*\.ics/);
      return await link.inputValue();
    } finally {
      await tab.close();
    }
  };

  await signIn("dev-user@debug.local", "dev-debug-password");
  const original = await calendarLink();
  const session = await page.request.get("/api/auth/get-session");
  await expect(session).toBeOK();
  const { id } = (await session.json()).session;
  await page.goto("/account/settings/security");
  const rotate = page.getByRole("button", {
    name: isMobile ? "轮换私人日历链接" : "Rotate private calendar link",
  });
  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", {
    name: isMobile ? "确认轮换" : "Rotate link",
  });
  await rotate.click();
  const db = new Client({ connectionString });
  await db.connect();
  const subscriber = await playwright.request.newContext();
  try {
    // The page stays open while the recent sign-in window elapses.
    const aged = await db.query(
      `UPDATE "Session" SET "createdAt" = NOW() - INTERVAL '16 minutes' WHERE id = $1`,
      [id],
    );
    expect(aged.rowCount).toBe(1);
    await confirm.click();
    await expect(dialog.getByRole("alert")).toContainText(
      isMobile ? "退出并重新登录" : "sign out and sign in again",
    );
    expect((await subscriber.get(original)).status()).toBe(200);

    // Signing in from a second tab can select a different account.
    await expect(
      await page.request.post("/api/auth/sign-out", { data: {} }),
    ).toBeOK();
    await signIn("dev-admin@debug.local", "dev-admin-password");
    const current = await calendarLink();
    expect(current !== original).toBe(true);
    await confirm.click();
    await expect(dialog.getByRole("alert")).toContainText(
      isMobile ? "日历链接未更改" : "Calendar link unchanged",
    );
    await expect(confirm).toHaveCount(0);
    expect((await subscriber.get(original)).status()).toBe(200);
    expect((await subscriber.get(current)).status()).toBe(200);
    const reload = dialog.getByRole("button", {
      name: isMobile ? "刷新页面" : "Reload page",
    });
    await expect(reload).toBeFocused();
    await reload.press("Enter");
    await expect(dialog).toBeHidden();
    await rotate.click();
    await confirm.click();
    await expect(dialog).toBeHidden();
    expect((await subscriber.get(current)).status()).toBe(410);
    expect((await subscriber.get(original)).status()).toBe(200);
  } finally {
    await subscriber.dispose();
    await db.end();
  }
});

test("calendar feed includes a saved task and rotating its link revokes the old credential", async ({
  page,
  context,
  playwright,
}) => {
  test.setTimeout(180_000);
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
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/workspace/subscriptions?calendarLink=1");
  const dialog = page.getByRole("dialog");
  const field = dialog.getByRole("textbox");
  await expect(field).toHaveValue(/\/api\/calendar-feeds\/.*\.ics/);
  const url = await field.inputValue();
  const copy = dialog.getByRole("button", { name: "Copy", exact: true });
  await copy.click();
  const notices = page.getByRole("region", { name: "Notifications" });
  await expect(notices.getByText("Calendar link copied")).toBeVisible();
  await expect(notices).not.toContainText(url);
  await expect(dialog).not.toContainText(/copied/i);
  await expect(copy).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(url);
  const title = `Calendar ${crypto.randomUUID().slice(0, 8)}`;
  const dueAt = new Date(Date.now() + 86_400_000).toISOString();
  const subscriber = await playwright.request.newContext();
  try {
    // A returning subscriber already holds a feed and polls conditionally.
    const initial = await subscriber.get(url);
    await expect(initial).toBeOK();
    const initialEtag = initial.headers().etag;
    expect(initialEtag).toMatch(/^"[^"]+"$/);
    expect(await initial.text()).not.toContain(title);
    const created = await page.request.post("/api/workspace/todos", {
      data: { title, dueAt },
    });
    await expect(created).toBeOK();
    const { id } = await created.json();
    await expect
      .poll(
        async () => {
          const response = await subscriber.get(url, {
            headers: { "If-None-Match": initialEtag },
          });
          return response.status() === 200 ? await response.text() : "";
        },
        { timeout: 30_000 },
      )
      .toContain(title);

    const feed = await subscriber.get(url);
    expect(feed.status()).toBe(200);
    expect(feed.headers()["content-type"]).toBe("text/calendar; charset=utf-8");
    expect(feed.headers()["cache-control"]).toBe(
      "private, max-age=0, must-revalidate",
    );
    expect(feed.headers()["cloudflare-cdn-cache-control"]).toBe("no-store");
    const etag = feed.headers().etag;
    expect(etag).not.toBe(initialEtag);
    expect(etag).toMatch(/^"[^"]+"$/);
    for (const validator of [etag, `W/${etag}`, `"other", ${etag}`]) {
      const unchanged = await subscriber.get(url, {
        headers: { "If-None-Match": validator },
      });
      expect(unchanged.status()).toBe(304);
      expect(unchanged.headers()["cache-control"]).toBe(
        "private, max-age=0, must-revalidate",
      );
      expect(unchanged.headers()["cloudflare-cdn-cache-control"]).toBe(
        "no-store",
      );
      expect(await unchanged.body()).toHaveLength(0);
    }

    await page.goto("/account/settings/security");
    const rotate = page.getByRole("button", {
      name: /rotate.*(calendar|link)/i,
    });
    const dialog = page.getByRole("alertdialog");
    const confirm = dialog.getByRole("button", { name: /rotate/i });
    await rotate.click();
    let attempts = 0;
    page.on("request", (request) => {
      if (
        request.method() === "POST" &&
        request.url().includes("?/rotateCalendarToken")
      )
        attempts++;
    });
    await page.context().setOffline(true);
    try {
      await confirm.click();
      await expect(dialog.getByRole("alert")).toContainText("couldn’t confirm");
      await expect(confirm).toHaveCount(0);
    } finally {
      await page.context().setOffline(false);
    }
    const reload = dialog.getByRole("button", { name: "Reload page" });
    await expect(reload).toBeFocused();
    await reload.click();
    await expect(dialog).toBeHidden();
    await expect(rotate).toBeEnabled();
    expect(attempts).toBe(1);
    await expect(await subscriber.get(url)).toBeOK();

    await rotate.click();
    await confirm.click();
    await expect(
      page.getByRole("status").filter({ hasText: "Calendar link rotated" }),
    ).toBeVisible();
    expect((await subscriber.get(url)).status()).toBe(410);
    const conditional = { headers: { "If-None-Match": etag } };
    const revoked = await subscriber.get(url, conditional);
    expect(revoked.status()).toBe(410);
    expect(revoked.headers()["cache-control"]).toBe("private, no-store");
    await page.goto("/workspace/subscriptions?calendarLink=1");
    await expect(field).toHaveValue(/\/api\/calendar-feeds\/.*\.ics/);
    const rotatedURL = await field.inputValue();
    expect(rotatedURL).not.toBe(url);
    await expect(await subscriber.get(rotatedURL)).toBeOK();
    const replacement = await subscriber.get(rotatedURL, conditional);
    expect(replacement.status()).toBe(304);
    expect(await replacement.body()).toHaveLength(0);
    await expect(
      await page.request.delete(`/api/workspace/todos/${id}`),
    ).toBeOK();
    await expect
      .poll(
        async () => {
          const response = await subscriber.get(rotatedURL, conditional);
          const body = await response.text();
          const validator = response.headers().etag;
          return {
            status: response.status(),
            validCalendar: body.startsWith("BEGIN:VCALENDAR"),
            includesDeletedTask: body.includes(title),
            validatorChanged: Boolean(validator) && validator !== etag,
          };
        },
        { timeout: 30_000 },
      )
      .toEqual({
        status: 200,
        validCalendar: true,
        includesDeletedTask: false,
        validatorChanged: true,
      });
  } finally {
    await subscriber.dispose();
  }
});

test("Young month grid highlights the campus date", async ({ page }) => {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Shanghai",
    dateStyle: "short",
  }).format(new Date());
  await page.goto(
    `/catalog/young-events/calendar?date=${today.slice(0, 7)}-01`,
  );
  const dateLink = page
    .getByRole("link")
    .and(page.locator('[aria-current="date"]'));
  await expect(dateLink).toHaveAttribute("data-date", today);
});

test("Young lists and calendars keep the school organization scope", async ({
  page,
}) => {
  const root = "/catalog/young-events";
  const event = page.getByRole("link", { name: /第二课堂示例活动/ }).first();
  for (const params of [
    "organizationId=fixture-young-sponsor",
    "organizerId=school%3Afixture-young-sponsor",
    "organizerId=school%3Afixture-young-sponsor&organizerId=unrelated",
  ]) {
    await page.goto(`${root}?${params}`);
    await expect(event).toBeVisible();
    await expect(
      page.getByText("Fixture activity series", { exact: true }),
    ).toHaveCount(0);
    await page.goto(`${root}/calendar?date=2026-05-10&${params}`);
    await expect(event).toBeVisible();
    const day = page.locator('a[data-date="2026-05-11"]').first();
    await expect(day).toHaveAttribute(
      "href",
      /organizerId=school%3Afixture-young-sponsor/,
    );
    await day.click();
    await expect(page).toHaveURL(/organizerId=school%3Afixture-young-sponsor/);
  }

  for (const path of [root, `${root}/calendar`]) {
    await page.goto(`${path}?date=2026-05-10&organizationId=other-school-unit`);
    await expect(event).toHaveCount(0);
    await page.goto(
      `${path}?date=2026-05-10&organizationId=other-school-unit&organizerId=dev-scenario-young-organizer`,
    );
    await expect(event).toHaveCount(0);
  }
});

test("Young calendar combines legacy organizers and respects the selected dates", async ({
  page,
}) => {
  const path = "/catalog/young-events/calendar?view=day";
  const activity = page.getByRole("link", { name: /第二课堂示例活动/ });
  const id = "dev-scenario-young-organizer";
  const cases = [
    { organizerId: [id], date: "2026-05-10", count: 1 },
    { organizerId: ["unrelated", id], date: "2026-05-10", count: 1 },
    { organizerId: ["unrelated", "other"], date: "2026-05-10", count: 0 },
    { organizerId: [id], date: "2026-05-09", count: 0 },
    { organizerId: [id], date: "2026-05-09", count: 1, registration: true },
    { organizerId: [id], date: "2026-05-10", count: 0, registration: true },
  ];
  for (const { organizerId, date, registration, count } of cases) {
    const params = new URLSearchParams({ date });
    for (const choice of organizerId) params.append("organizerId", choice);
    if (registration) params.set("timeBasis", "registration");
    expect((await page.goto(`${path}&${params}`))?.ok()).toBe(true);
    await expect(
      page.getByRole("group", { name: /^(Calendar view|日历视图)$/ }),
    ).toBeVisible();
    await expect(activity).toHaveCount(count);
  }
});

test("Young calendar honors search and module filters in each time basis", async ({
  page,
}) => {
  const path = "/catalog/young-events/calendar";
  const activity = page.getByRole("link", { name: /第二课堂示例活动/ }).first();
  const filtered = new URLSearchParams({
    view: "day",
    date: "2026-05-09",
    search: "第二课堂示例活动",
    module: "z",
    timeBasis: "registration",
  });
  const openCalendar = async () => {
    expect((await page.goto(`${path}?${filtered}`))?.ok()).toBe(true);
    await expect(
      page.getByRole("group", { name: /^(Calendar view|日历视图)$/ }),
    ).toBeVisible();
  };
  await openCalendar();
  await expect(activity).toBeVisible();

  filtered.delete("timeBasis");
  await openCalendar();
  await expect(activity).toHaveCount(0);

  filtered.set("date", "2026-05-10");
  await openCalendar();
  await expect(activity).toBeVisible();

  filtered.set("module", "m");
  await openCalendar();
  await expect(activity).toHaveCount(0);

  filtered.set("module", "z");
  filtered.set("search", "校园园艺");
  await openCalendar();
  await expect(activity).toHaveCount(0);
});

test("calendar links keep course names below assignments and exams across semesters", async ({
  page,
  isMobile,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: isMobile ? "zh-cn" : "en-us" },
    }),
  ).toBeOK();
  const calendar = "/workspace/calendar?calendarDay=2026-05-02";
  const assignment = page.getByRole("link", { name: /实验报告与误差分析/ });
  const course = isMobile ? "环境微生物学" : "Environmental Microbiology";
  for (const semester of [1, 2]) {
    await page.goto(`${calendar}&calendarSemester=${semester}`);
    await expect(assignment.locator("svg.lucide-clipboard-list")).toBeVisible();
    const subtitle = assignment.locator("small");
    await expect(subtitle).toHaveText(course);
    await expect(subtitle).toBeVisible();
    await expect(assignment).toHaveAttribute("href", /\?homeworkId=/);
  }
  await page.goto(
    "/workspace/calendar?calendarSemester=1&calendarDay=2026-05-10",
  );
  const agenda = page.locator("#agenda-2026-05-10");
  const exam = agenda.getByRole("link", { name: /期中考试|Midterm/ });
  await expect(exam.locator("svg.lucide-clipboard-check")).toBeVisible();
  await expect(exam.locator("small")).toHaveText(
    isMobile ? "天体物理概观" : "Introduction to Astrophysics",
  );
  await expect(exam).toHaveAttribute("href", "/workspace/exams");
  const heading = agenda.getByRole("heading");
  await expect(heading).toHaveAccessibleName(/\S/);
  const height = await heading.evaluate(
    (node) => node.getBoundingClientRect().height,
  );
  if (isMobile) {
    expect(height).toBeLessThanOrEqual(1);
    const controls = page.locator(".calendar-controls button:visible");
    await expect(controls).toHaveCount(4);
    const sizes = await controls.evaluateAll((buttons) =>
      buttons.map((button) => {
        const { width, height } = button.getBoundingClientRect();
        return [width, height, getComputedStyle(button).borderTopWidth];
      }),
    );
    expect(sizes).toEqual(Array(4).fill(sizes[0]));
  } else {
    expect(height).toBeGreaterThan(1);
  }
});

test("select a calendar day by keyboard and return to its agenda", async ({
  page,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.goto(
    "/workspace/calendar?calendarSemester=1&calendarView=day&calendarDay=2026-04-30",
  );
  const april = page.getByRole("button", { name: /Apr 30 Thursday/ });
  const may = page.getByRole("button", { name: /May 1 Friday/ });
  await expect(april).toHaveAttribute("aria-pressed", "true");
  await april.press("ArrowRight");
  await expect(may).toBeFocused();
  await expect(may).toHaveAttribute("aria-pressed", "true");
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams.get("calendarDay") === "2026-05-01" &&
      url.searchParams.get("calendarSemester") === "1",
  );
  const course = page.getByRole("link", { name: /Environmental Microbiology/ });
  await expect(course.locator("svg.lucide-graduation-cap")).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(course).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(may).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(
    page.getByRole("button", { name: /May 8 Friday/ }),
  ).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(may).toBeFocused();
  await page.keyboard.press("Home");
  await expect(
    page.getByRole("button", { name: /Apr 26 Sunday/ }),
  ).toBeFocused();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("button", { name: /May 2 Saturday/ }),
  ).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(may).toBeFocused();
  await course.click();
  await expect(page).toHaveURL(/\/catalog\/sections\/9902003#schedule$/);
  await page.goBack();
  await expect(may).toHaveAttribute("aria-pressed", "true");
  await expect(course).toBeVisible();
  await page.reload();
  await expect(may).toHaveAttribute("aria-pressed", "true");
  await expect(course).toBeVisible();
});

test("retry an incomplete calendar before reporting that a day is empty", async ({
  page,
  context,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  await page.goto(
    "/workspace/calendar?calendarView=month&calendarMonth=2026-05&calendarDay=2026-04-30",
  );
  const may = page.getByRole("button", { name: /May 1 Friday/ });
  await expect(may).toHaveAttribute("aria-pressed", "true");
  await expect(may).toHaveAccessibleName(/\d+ events?/);
  const alert = page
    .getByRole("alert")
    .filter({ hasText: /events may be missing/i });
  const empty = page.getByText("No events", { exact: true });
  await context.setOffline(true);
  try {
    await page.getByRole("button", { name: "Next month" }).click();
    await expect(
      page.getByRole("button", { name: /Jun 1 Monday/ }),
    ).toHaveAttribute("aria-pressed", "true");
    await expect(alert).toBeVisible();
    await expect(empty).toHaveCount(0);
  } finally {
    await context.setOffline(false);
  }
  await alert.getByRole("button", { name: "Retry" }).click();
  await expect(alert).toHaveCount(0);
  await expect(empty).toBeVisible();
  await page.getByRole("button", { name: "Previous month" }).click();
  await expect(may).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("link", { name: /Environmental Microbiology/ }),
  ).toBeVisible();
});
