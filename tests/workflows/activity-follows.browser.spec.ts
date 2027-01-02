import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.use({ locale: "zh-CN", actionTimeout: 5_000 });

test("saved official and notice activities share a list, with owner-only reminders", async ({
  page,
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const source = randomUUID();
  const publication = randomUUID();
  const occurrence = randomUUID();
  const official = randomUUID();
  const linked = `young:${official}`;
  const noticeActivity = `notice-${occurrence}`;
  const path = `/activities/${noticeActivity}`;
  const follow = `/_internal/activities/${noticeActivity}/follow`;
  const batch = "/_internal/activities/follows";
  const favorites = "/activities?list=saved";
  const unique = source.slice(0, 8);
  const title = `实验室开放日 ${unique}`;
  const officialTitle = `校园电影交流 ${unique}`;
  const start = new Date(Date.now() + 7 * 86400000);
  const end = new Date(+start + 3600000);
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId",name,"isActive","rawJson","startAt","endAt",location,hours,capacity,"appliedCount","requiresSignup","applyStartAt","applyEndAt")
       VALUES ($1,$2,true,'{}',$3,$4,'教学楼',2.5,30,7,true,$3::timestamp - interval '2 days',$3::timestamp - interval '1 hour')`,
      [official, officialTitle, start, end],
    );
    await db.query(
      `INSERT INTO "PublicationSource"(id,name,"updatedAt") VALUES ($1,'实验中心',now())`,
      [source],
    );
    await db.query(
      `INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,"publicationType","publishedAt","updatedAt")
       VALUES ($1,$2,$3,$4,'notice',now(),now())`,
      [publication, source, `https://test.invalid/${publication}`, title],
    );
    await db.query(
      `INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt",title,"publicationType","publishedAt","bodyText")
       VALUES ($1,$1,encode(sha256(convert_to($1,'UTF8')),'hex'),now(),$2,'notice',now(),$2)`,
      [publication, title],
    );
    await db.query(
      'UPDATE "Publication" SET "currentRevisionId"=id WHERE id=$1',
      [publication],
    );
    await db.query(
      `INSERT INTO "CampusBrief"("revisionId",version,intent,summary,tags,highlights,"imageIds")
       VALUES ($1,1,'announcement',$2,'{}','{}','{}')`,
      [publication, title],
    );
    await db.query(
      `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,"youngId","startsAt","endsAt",locations,audiences,tags)
       VALUES ($1,0,$2,'activity','announcement',$3,$3,NULL,$4,$5,ARRAY['实验楼'],'{}','{}'),
              ($1,1,$6,'activity','announcement',$7,$7,$8,$4,$5,ARRAY['教学楼'],'{}','{}')`,
      [
        publication,
        occurrence,
        title,
        start,
        end,
        linked,
        officialTitle,
        official,
      ],
    );

    await db.query(
      `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,"endsAt",locations,audiences,tags)
       VALUES ($1,2,$2,'deadline','announcement',$3,$3,$4,'{}','{}','{}')`,
      [
        publication,
        randomUUID(),
        `${officialTitle}报名截止`,
        new Date(+start - 3600000),
      ],
    );
    await page.goto(`/notices/${publication}`);
    const cards = page.getByRole("main").getByRole("article");
    await expect(cards).toHaveCount(2);
    await expect(cards.filter({ hasText: officialTitle })).toContainText(
      "报名截止",
    );
    await expect(cards.filter({ hasText: title })).not.toContainText(
      "报名截止",
    );
    expect((await request.get(follow)).status()).toBe(401);
    expect(
      (await request.post(batch, { data: [noticeActivity] })).status(),
    ).toBe(401);
    const login = await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    });
    await expect(login).toBeOK();
    const owner = (await login.json()).user.id;
    await expect(
      await page.request.put(
        `/api/workspace/young-event-subscriptions/${official}`,
        {
          data: { subscribed: true },
        },
      ),
    ).toBeOK();
    await db.query(
      'INSERT INTO "UserCampusWatch" ("userId",occurrence) VALUES ($1,$2)',
      [owner, linked],
    );

    const todos = async () =>
      (
        await (await page.request.get("/api/workspace/todos")).json()
      ).todos.filter(
        (t: { title: string }) => t.title === `报名${officialTitle}`,
      );
    const [signup] = await todos();
    expect(signup).toMatchObject({ completed: false });
    await page.goto("/workspace/todos");
    await expect(
      page.getByRole("link", {
        name: `来自活动 · ${officialTitle}`,
        exact: true,
      }),
    ).toHaveAttribute("href", `/activities/${official}`);
    await expect(
      await page.request.patch(`/api/workspace/todos/${signup.id}`, {
        data: { completed: true },
      }),
    ).toBeOK();
    await page.goto(path);
    const noticeFacts = page.getByRole("main").locator("[data-activity-facts]");
    await expect(noticeFacts.locator("dt")).toHaveText(["活动时间", "地点"]);
    await expect(noticeFacts).toContainText("实验楼");
    await expect(
      page
        .getByRole("region", { name: "相关通知" })
        .getByRole("link", { name: title, exact: true }),
    ).toHaveAttribute("href", `/notices/${publication}`);
    const save = page.locator(
      `[data-save-target="activity/${noticeActivity}"]`,
    );
    await expect(save).toHaveAttribute("aria-pressed", "false");
    await save.click();
    await expect(save).toHaveAttribute("aria-pressed", "true");
    const privateState = await page.request.get(follow);
    await expect(privateState).toBeOK();
    expect(privateState.headers()["cache-control"]).toContain("no-store");
    expect(await privateState.json()).toMatchObject({
      following: true,
      reminder: false,
    });
    const states = await page.request.post(batch, {
      data: [noticeActivity, `notice-${source}`, noticeActivity],
    });
    await expect(states).toBeOK();
    expect(await states.json()).toMatchObject([
      { activityId: noticeActivity, watch: { following: true } },
    ]);
    await page.getByRole("button", { name: "开启提醒", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "关闭提醒", exact: true }),
    ).toBeVisible();
    expect(
      (
        await page.request.put(follow, {
          data: { action: "follow", version: "stale" },
        })
      ).status(),
    ).toBe(409);

    const outsider = await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    });
    await expect(outsider).toBeOK();
    const otherState = await request.get(follow);
    expect(await otherState.json()).toMatchObject({
      following: false,
      reminder: false,
    });
    expect(
      (
        await request.put(follow, {
          data: { action: "unfollow" },
          headers: { "x-life-expected-viewer": encodeURIComponent(owner) },
        })
      ).status(),
    ).toBe(409);
    const exportFeed = await page.request.get(
      `/api/calendar-feeds/${owner}.ics`,
    );
    await expect(exportFeed).toBeOK();
    expect((await exportFeed.text()).replace(/\r?\n /g, "")).toContain(path);

    await page.goto(`/activities?search=${unique}`);
    const directoryStar = page
      .locator(`[data-save-target="activity/${noticeActivity}"]`)
      .filter({ visible: true });
    await expect(directoryStar).toHaveAttribute("aria-pressed", "true");
    await page
      .getByRole("main")
      .getByRole("link", { name: title })
      .and(page.locator(`a[href="${path}"]`))
      .click();
    const dialog = page.getByRole("dialog");
    const modalFacts = dialog.locator("[data-activity-facts]");
    await expect(modalFacts.locator("dt")).toHaveText(["活动时间", "地点"]);
    await expect(modalFacts).toContainText("实验楼");
    const modalStar = dialog.locator(
      `[data-save-target="activity/${noticeActivity}"]`,
    );
    await expect(modalStar).toHaveAttribute("aria-pressed", "true");
    await modalStar.click();
    await expect(modalStar).toHaveAttribute("aria-pressed", "false");
    await page.keyboard.press("Escape");
    await expect(modalStar).toHaveCount(0);
    await expect(directoryStar).toHaveAttribute("aria-pressed", "false");
    await directoryStar.click();
    await expect(directoryStar).toHaveAttribute("aria-pressed", "true");

    await page.goto(favorites);
    const officialRow = page.locator(`[data-record-id="${official}"]`);
    const noticeRow = page.locator(`[data-record-id="${noticeActivity}"]`);
    await expect(
      officialRow.getByRole("link", { name: officialTitle }),
    ).toHaveAttribute("href", `/activities/${official}`);
    await expect(noticeRow.getByRole("link", { name: title })).toHaveAttribute(
      "href",
      path,
    );
    await expect(
      page.getByRole("main").getByText(officialTitle, { exact: true }),
    ).toHaveCount(1);
    await officialRow.getByRole("link", { name: officialTitle }).click();
    await expect(modalFacts.locator("dt")).toHaveText([
      "活动时间",
      "地点",
      "报名时间",
      "名额",
      "学时",
    ]);
    await expect(modalFacts.locator("dd").last()).toHaveText("2.5");
    await expect(modalFacts).toContainText("7 / 30");
    await expect(
      dialog
        .getByRole("region", { name: "相关通知" })
        .getByRole("link", { name: title, exact: true }),
    ).toHaveAttribute("href", `/notices/${publication}`);
    await dialog.locator("a[data-activity-page]").click();
    await expect(page).toHaveURL(`/activities/${official}`);
    const officialFacts = page
      .getByRole("main")
      .locator("[data-activity-facts]");
    await expect(officialFacts.locator("dt")).toHaveText([
      "活动时间",
      "地点",
      "报名时间",
      "名额",
      "学时",
    ]);
    await expect(officialFacts.locator("dd").last()).toHaveText("2.5");
    await page.goBack();
    await expect(page).toHaveURL(favorites);
    const unsave = noticeRow.getByRole("button", {
      name: `取消收藏 ${title}`,
      exact: true,
    });
    await expect(unsave).toBeEnabled();
    await unsave.click();
    await expect(noticeRow).toHaveCount(0);
    expect(await (await page.request.get(follow)).json()).toMatchObject({
      following: false,
    });
    await expect(
      await page.request.put(
        `/api/workspace/young-event-subscriptions/${official}`,
        { data: { subscribed: false } },
      ),
    ).toBeOK();
    expect(await todos()).toMatchObject([{ completed: true }]);
  } finally {
    await db.query('DELETE FROM "Todo" WHERE title=$1', [
      `报名${officialTitle}`,
    ]);
    await db.query('DELETE FROM "UserCampusWatch" WHERE occurrence = ANY($1)', [
      [linked, occurrence],
    ]);
    await db.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "youngId"=$1',
      [official],
    );
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId"=$1', [official]);
    await db.query('DELETE FROM "Publication" WHERE id=$1', [publication]);
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [source]);
    await db.end();
  }
});
