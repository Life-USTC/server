import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "en-US" });

test("search teachers and read the matching history, introduction and comments", async ({
  page,
}, testInfo) => {
  const compact = testInfo.project.name === "mobile";
  await page.setViewportSize({ width: compact ? 320 : 1440, height: 900 });
  await page.goto("/catalog/teachers");
  const main = page.getByRole("main");
  const results = main.getByRole(compact ? "list" : "table", {
    name: "Teachers",
  });
  await expect(results).toBeVisible();
  const search = main.getByRole("searchbox");
  const apply = main.getByRole("button", { name: "Apply filters" });
  await expect(apply).toHaveText(compact ? "Apply" : "Apply filters", {
    useInnerText: true,
  });
  await search.fill("nonexistent-teacher-code");
  await apply.click();
  await expect(
    main
      .getByText("No teachers found", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await expect(
    main.getByRole("button", { name: /Filter teachers/ }),
  ).toBeVisible();
  await main.getByRole("link", { name: /Clear: Search: nonexistent/ }).click();
  await expect(search).toHaveValue("");
  await expect(results).toBeVisible();

  await page.keyboard.press("Control+Shift+k");
  await expect(search).toBeFocused();
  await search.fill("T2401001");
  await search.press("Enter");
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("search") === "T2401001",
  );
  expect(
    await search.evaluate((input) => input.scrollWidth <= input.clientWidth),
  ).toBe(true);
  await expect(results.getByRole("link", { name: /Wang Wei/ })).toHaveCount(0);
  const history = results.getByRole("link", {
    name: /Lin Jingqiang.*Sections 2/,
  });
  await expect(history).toHaveAttribute("href", "/catalog/teachers/1/sections");
  await history.click();
  await expect(page).toHaveURL(/\/catalog\/teachers\/1\/sections$/);
  const teacher = main.getByRole("heading", {
    level: 1,
    name: /Lin Jingqiang/,
  });
  await expect(teacher).toBeVisible();
  const cryptography = main.getByRole("link", {
    name: /^Cryptographic Engineering/,
  });
  await expect(cryptography).toHaveAttribute(
    "href",
    "/catalog/sections/9902001",
  );
  if (compact) {
    await expect(
      cryptography.getByText("2.5 credits", { exact: true }),
    ).toBeVisible();
  }
  await expect(
    main.getByRole("link", { name: /^Advanced Linear Algebra/ }),
  ).toHaveAttribute("href", "/catalog/sections/9902004");
  await page.goBack();
  await expect(search).toHaveValue("T2401001");
  await results
    .getByRole("link", { name: "Lin Jingqiang", exact: true })
    .click();
  await expect(page).toHaveURL(/\/catalog\/teachers\/1$/);
  await expect(teacher).toBeVisible();
  await expect(
    main.getByRole("link", { name: "Sign in to edit" }),
  ).toHaveAttribute(
    "href",
    "/account/sign-in?callbackUrl=%2Fcatalog%2Fteachers%2F1",
  );

  await test.step(
    "A fresh comments page resolves both the guest shell and the discussion",
    async () => {
      const [shell, comments] = await Promise.all([
        page.waitForResponse("**/_internal/shell-bootstrap"),
        page.waitForResponse((response) => {
          const url = new URL(response.url());
          return (
            url.pathname === "/api/community/comments" &&
            url.searchParams.get("targetType") === "teacher" &&
            url.searchParams.get("targetId") === "1"
          );
        }),
        page.goto("/catalog/teachers/1/comments", {
          waitUntil: "domcontentloaded",
        }),
      ]);
      expect(shell.status()).toBe(200);
      expect(await shell.json()).toEqual({ viewer: null, navigation: null });
      expect(comments.status()).toBe(200);
      expect(await comments.json()).toMatchObject({
        data: [],
        meta: { viewer: { userId: null } },
      });
      await expect(teacher).toBeVisible();
      await expect(
        main.getByRole("link", { name: "Sign In", exact: true }),
      ).toBeVisible();
      await expect(
        main.getByText("No comments yet", { exact: true }),
      ).toBeVisible();
      await expect(
        main.getByRole("link", { name: "Log in to comment" }),
      ).toHaveAttribute(
        "href",
        "/account/sign-in?callbackUrl=%2Fcatalog%2Fteachers%2F1%2Fcomments",
      );
    },
    { timeout: 10_000 },
  );

  await page.goto("/catalog/teachers/1?sectionsPage=1#sections");
  await expect(page).toHaveURL("/catalog/teachers/1/sections?sectionsPage=1");
  await expect(cryptography).toBeVisible();
});

test("Young search keeps independent organization scopes and repeated categories", async ({
  page,
}) => {
  const path = "/catalog/young-events";
  const filters = new URLSearchParams({
    organizerId: "dev-scenario-young-organizer",
    organizationId: "other-school-unit",
    capacity: "10",
    capacityOp: "between",
    capacityMax: "17",
  });
  filters.append("category", "A,B");
  filters.append("category", "30%");
  await page.goto(`${path}?${filters}`);
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox");
  await search.fill("第二课堂示例活动");
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("search") === "第二课堂示例活动",
  );
  const applied = new URL(page.url()).searchParams;
  expect(applied.getAll("category")).toEqual(["A,B", "30%"]);
  expect(applied.get("organizationId")).toBe("other-school-unit");
  expect(applied.get("organizerId")).toBe("dev-scenario-young-organizer");
  await main.getByRole("link", { name: /Clear: Capacity: Between/ }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has("capacity"));
  const remaining = new URL(page.url()).searchParams;
  expect(remaining.has("capacityOp")).toBe(false);
  expect(remaining.has("capacityMax")).toBe(false);
  expect(remaining.getAll("category")).toEqual(["A,B", "30%"]);
  await main.getByRole("link", { name: /Clear: Category:/ }).click();
  await expect(page).toHaveURL((url) => !url.searchParams.has("category"));
  await expect(
    main
      .getByText("No events found", { exact: true })
      .filter({ visible: true }),
  ).toBeVisible();
  await main.getByRole("link", { name: /Clear: Organizing unit:/ }).click();
  await expect(page).toHaveURL(
    (url) => !url.searchParams.has("organizationId"),
  );
  await expect(
    main.getByRole("link", { name: /^第二课堂示例活动/ }),
  ).toBeVisible();
  await main.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(page).toHaveURL(path);
  await expect(search).toHaveValue("");
  await expect(
    main.getByRole("link", { name: /^Fixture activity series/ }),
  ).toBeVisible();
});

test("a visible legacy organizer counts all its activities, including school assignments", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const youngId = randomUUID();
  const organizer = "dev-scenario-young-organizer";
  const path = "/catalog/young-events";
  const directory = "/catalog/young-organizers";
  const main = page.getByRole("main");

  // The seeded activity lists Organizer A as both a host and a sponsor.
  await page.goto(`${path}/organizers?search=Organizer%20A`);
  await expect(page).toHaveURL(`${directory}?search=Organizer%20A`);
  await expect(
    main.getByRole("link", { name: /^Organizer A .*Signup list 1$/ }),
  ).toBeVisible();
  await page.goto(`${directory}?search=学生会`);
  await expect(
    main.getByText("No organizers found").filter({ visible: true }),
  ).toBeVisible();

  await db.connect();
  try {
    // One unassigned activity makes the original label eligible for the directory.
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "organizerId", "isActive", "rawJson")
       VALUES ($1, 'Undated rehearsal', $2, false, '{}')`,
      [youngId, organizer],
    );
    const detail = await page.request.get(
      `/api/catalog/young-organizers/${organizer}`,
    );
    await expect(detail).toBeOK();
    const counts = await detail.json();
    expect(counts).toMatchObject({ totalCount: 2, activeCount: 1 });
    await page.goto(
      `${directory}?search=学生会&activeCount=1&upcomingCount=${counts.upcomingCount}&historyCount=${counts.historyCount}`,
    );
    const signups = main.getByRole("link", {
      name: /^学生会 .*Signup list 1$/,
    });
    await expect(signups).toBeVisible();
    await expect(
      main.getByRole("link", { name: "学生会", exact: true }),
    ).toHaveAttribute("href", `${directory}/${organizer}`);
    await signups.click();
    await expect(page).toHaveURL(
      `/activities?active=true&organizerId=${organizer}`,
    );
    await expect(
      main.getByRole("link", { name: /^第二课堂示例活动/ }),
    ).toBeVisible();
    await expect(
      main.getByRole("link", { name: /^Undated rehearsal/ }),
    ).toHaveCount(0);
  } finally {
    try {
      await db.query('DELETE FROM "YoungEvent" WHERE "youngId" = $1', [
        youngId,
      ]);
    } finally {
      await db.end();
    }
  }
});

test("an administrator can inspect a filtered account and return to the same results", async ({
  page,
}, testInfo) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await page.goto("/admin/users");
  const main = page.getByRole("main");
  const search = main.getByRole("searchbox");
  await search.fill("dev-user");
  await main.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("search") === "dev-user",
  );
  const results = main.getByRole(
    testInfo.project.name === "mobile" ? "list" : "table",
    { name: "User Management" },
  );
  await expect(results).toContainText("dev-user@debug.local");
  await expect(results).not.toContainText("dev-admin@debug.local");
  const manage = results.getByRole("button", { name: "Manage User" });
  await manage.focus();
  await manage.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Manage User" });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(search).toHaveValue("dev-user");
  await main.getByRole("link", { name: "Clear", exact: true }).click();
  await expect(search).toHaveValue("");
  await expect(results).toContainText("dev-admin@debug.local");
});

test("Young module filters preserve old links and show full names on lists and calendars", async ({
  page,
}) => {
  const path = "/catalog/young-events";
  const params = new URLSearchParams({ search: "五育活动", module: "美" });
  await page.goto(`${path}?${params}`);
  const main = page.getByRole("main");
  await expect(
    main.getByRole("link", { name: "Clear: Module: 美育" }),
  ).toBeVisible();
  await main.getByRole("button", { name: /More filters/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox", { name: "美育" })).toBeChecked();
  await dialog.getByRole("checkbox", { name: "体育" }).click();
  await dialog.getByRole("button", { name: "Apply filters" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.searchParams
        .getAll("module")
        .join(",")
        .split(",")
        .sort()
        .join(",") === "m,t",
  );
  await expect(
    main.getByRole("link", { name: /^五育活动 · 吉他排练/ }),
  ).toBeVisible();
  await expect(
    main.getByRole("link", { name: /^五育活动 · 冬季长跑/ }),
  ).toBeVisible();
  await expect(
    main.getByText("五育活动 · 志愿服务", { exact: true }),
  ).toHaveCount(0);

  params.set("date", "2026-12-16");
  const guitar = main.getByRole("link", { name: /^五育活动 · 吉他排练/ });
  for (const value of ["m", "美", "美育"]) {
    params.set("module", value);
    await page.goto(`${path}/calendar?${params}`);
    await expect(guitar).toBeVisible();
    await expect(guitar).toContainText("美育");
    await expect(
      main.getByRole("link", { name: /五育活动 · 冬季长跑/ }),
    ).toHaveCount(0);
  }
  await guitar.click();
  const detail = page.getByRole("dialog").locator("a[data-activity-page]");
  await expect(detail).toHaveAttribute(
    "href",
    "/activities/dev-young-module-m",
  );
  await detail.click();
  await expect(page).toHaveURL("/activities/dev-young-module-m");
  await expect(main.getByText("美育", { exact: true })).toBeVisible();
});

test("the activity directory and calendar share sessions and notice activities", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const [youngId, sourceId, publicationId, occurrence] = Array.from(
    { length: 4 },
    () => randomUUID(),
  );
  const keyword = `Museum${youngId.slice(0, 8)}`;
  const noticeTitle = `${keyword} archive exhibition`;
  const officialTitle = `${keyword} guided tour`;
  const calendar = "/activities/calendar?view=month&date=2027-02-19";
  const query = `search=${keyword}`;
  const noticeId = `notice-${occurrence}`;
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "isActive", "startAt", "endAt", location, "rawJson")
       VALUES ($1, $2, true, '2027-02-19 07:00', '2027-02-19 08:00', 'University museum', '{}')`,
      [youngId, officialTitle],
    );
    await db.query(
      `INSERT INTO "PublicationSource"(id,name,"updatedAt")
       VALUES ($1,'University museum',now())`,
      [sourceId],
    );
    await db.query(
      `INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,"publicationType","publishedAt","updatedAt")
       VALUES ($1,$2,$3,$4,'notice',now(),now())`,
      [
        publicationId,
        sourceId,
        `https://test.invalid/${publicationId}`,
        keyword,
      ],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt",title,"publicationType","publishedAt","bodyText")
       VALUES ($1,$1,encode(sha256(convert_to($1,'UTF8')),'hex'),now(),$2,'notice',now(),$2)`,
      [publicationId, keyword],
    );
    await db.query(
      `UPDATE "Publication" SET "currentRevisionId"=id WHERE id=$1`,
      [publicationId],
    );
    await db.query(
      `INSERT INTO "CampusBrief"("revisionId",version,intent,summary,tags,highlights,"imageIds")
       VALUES ($1,1,'announcement',$2,ARRAY[$2],'{}','{}')`,
      [publicationId, keyword],
    );
    await db.query(
      `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,"youngId","startsAt","endsAt","startDay","endDay",locations,audiences,tags)
       VALUES ($1,0,$2,'activity','announcement',$3,$3,NULL,'2027-02-18 16:00','2027-02-19 16:00',true,true,ARRAY['University museum'],'{}',ARRAY[$4]),
              ($1,1,'young:' || $5::text,'activity','announcement',$6,$6,$5,'2027-02-19 07:00','2027-02-19 08:00',false,false,ARRAY['University museum'],'{}',ARRAY[$4])`,
      [publicationId, occurrence, noticeTitle, keyword, youngId, officialTitle],
    );

    await page.goto(`/activities?${query}`);
    const main = page.getByRole("main");
    const notices = main
      .locator(`a[href="/activities/${noticeId}"]`)
      .filter({ visible: true });
    const sessions = main
      .locator(`a[href="/activities/${youngId}"]`)
      .filter({ visible: true });
    await expect(notices).toHaveCount(1);
    await expect(sessions).toHaveCount(1);
    await expect(notices).toContainText("Campus announcements");
    await expect(sessions).toContainText("Second Classroom");

    const sources = main.getByRole("navigation", { name: "Activity source" });
    await sources.getByRole("link", { name: "Campus announcements" }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(`/activities?${query}&source=notice`);
    await expect(notices).toBeVisible();
    await expect(sessions).toHaveCount(0);

    await page.goto(`${calendar}&${query}`);
    await expect(sessions).toBeVisible();
    await expect(notices).toBeVisible();
    await expect(notices).toContainText("Time unspecified");
    await expect(notices).not.toContainText("00:00");
    await expect(notices).toContainText("University museum");
    await expect(sessions).toContainText("University museum");
    await expect(sessions).toContainText("15:00–16:00");
    await expect(sessions).toContainText("Second Classroom");
    await expect(sessions).not.toContainText("Other");
    await notices.focus();
    await page.keyboard.press("Enter");
    const detail = page.getByRole("dialog");
    await expect(
      detail.getByRole("heading", { name: noticeTitle }),
    ).toBeVisible();
    await expect(detail.locator("a[data-activity-page]")).toHaveAttribute(
      "href",
      `/activities/${noticeId}`,
    );
    const article = detail.locator(`a[href="/notices/${publicationId}"]`);
    await expect(article).toHaveAccessibleName(new RegExp(keyword));
    await page.keyboard.press("Escape");
    await expect(detail).toBeHidden();
    await expect(notices).toBeFocused();
  } finally {
    await db.query('DELETE FROM "Publication" WHERE id=$1', [publicationId]);
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [sourceId]);
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId"=$1', [youngId]);
    await db.end();
  }
});

test("search the correct directory from a missing catalog bookmark", async ({
  page,
}) => {
  const main = page.getByRole("main");
  for (const { path, suffix, term, result, href } of [
    {
      path: "/catalog/sections",
      suffix: "/schedule?week=2",
      term: "ASTRON1501.01",
      result: /Introduction to Astrophysics/,
      href: "/catalog/sections/9902002",
    },
    {
      path: "/catalog/courses",
      suffix: "?search=obsolete#sections",
      term: "ASTRON1501",
      result: /Introduction to Astrophysics/,
      href: "/catalog/courses/9901002",
    },
    {
      path: "/catalog/teachers",
      suffix: "#comments",
      term: "王伟",
      result: /Wang Wei/,
      href: "/catalog/teachers/2",
    },
  ]) {
    const bookmark = `${path}/99999999${suffix}`;
    const [, response] = await Promise.all([
      page.waitForResponse("**/_internal/shell-bootstrap"),
      page.goto(bookmark),
    ]);
    expect(response?.status()).toBe(404);
    const recovery = main.getByRole("search");
    const input = recovery.getByRole("searchbox");
    await expect(recovery.getByRole("link")).toHaveAttribute("href", path);
    await expect(input).toHaveValue("");
    await page.keyboard.press("Control+Shift+k");
    await expect(input).toBeFocused();
    await input.fill(" x ");
    await input.press("Enter");
    expect(await input.evaluate((field) => field.matches(":invalid"))).toBe(
      true,
    );
    await expect(page).toHaveURL(bookmark);
    await input.fill("𠮷");
    await expect(input).toHaveJSProperty("validationMessage", "");
    await input.fill(term);
    await input.press("Enter");
    await expect(page).toHaveURL(
      `${path}?${new URLSearchParams({ search: term })}`,
    );
    await expect(
      main
        .getByRole("link", { name: result })
        .filter({ visible: true })
        .first(),
    ).toHaveAttribute("href", href);
  }
});

test("a teacher search typed while scripts load replaces the previous filter", async ({
  page,
}) => {
  const modules = Promise.withResolvers<void>();
  await page.route("**/_app/immutable/**/*.js", async (route) => {
    await modules.promise;
    await route.continue();
  });
  const main = page.getByRole("main");
  const input = main.getByRole("searchbox");
  const ready = page.waitForResponse("**/_internal/shell-bootstrap");
  try {
    await page.goto("/catalog/teachers?search=T2401001", {
      waitUntil: "commit",
    });
    await expect(input).toHaveValue("T2401001");
    await input.fill("王伟");
  } finally {
    modules.resolve();
  }
  await ready;
  await expect(input).toHaveValue("王伟");
  await input.press("Enter");
  await expect(page).toHaveURL(
    (url) => url.searchParams.get("search") === "王伟",
  );
  await expect(
    main.getByRole("link", { name: "Wang Wei", exact: true }),
  ).toHaveAttribute("href", "/catalog/teachers/2");
});

test("course and teacher introductions include facts without a separate overview tab", async ({
  page,
}) => {
  for (const root of ["/catalog/courses/9901002", "/catalog/teachers/1"]) {
    for (const path of [root, `${root}/overview`]) {
      await page.goto(path);
      const tabs = page.locator("[data-local-navigation] [data-detail-page]");
      await expect(tabs).toHaveCount(3);
      await expect(tabs.first()).toHaveAttribute("aria-current", "page");
      await expect(tabs.first()).toHaveAttribute(
        "data-detail-page",
        "introduction",
      );
      await expect(
        page.locator("#introduction [data-detail-identity] dd").first(),
      ).toBeVisible();
      await expect(page.locator("#introduction dd:empty")).toHaveCount(0);
    }
  }
});
