import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";

test.use({ locale: "zh-CN" });
const inbox = "/api/workspace/notifications";
const dashboard = "/workspace/campus";
const signIn = "/api/auth/sign-in/email";

test("only the owner follows the current statement, opts in and sees a corrected calendar and inbox", async ({
  page,
  request,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const source = randomUUID();
  const id = randomUUID();
  const change = randomUUID();
  const occurrence = randomUUID();
  const title = `创新实验报名${source.slice(0, 6)}`;
  const word = `助研${source.slice(0, 7)}`;
  const user = page.request;
  const other = request;
  const path = `${dashboard}?occurrence=${occurrence}`;
  const keyword = "/api/workspace/notice-keywords";
  const feed = async (params = {}) => {
    const res = await user.get(inbox, { params });
    await expect(res).toBeOK();
    return (await res.json()).data.filter(
      (r: { title: string }) => r.title === title,
    );
  };
  const preview = async () => {
    const res = await user.get("/_internal/shell-bootstrap");
    await expect(res).toBeOK();
    return (await res.json()).navigation.unreadActivityNotificationsCount;
  };
  const owner = randomUUID();
  const ics = `/api/calendar-feeds/${owner}.ics`;
  const post = (
    action: string,
    version: string,
    expectedUserId: string = owner,
  ) =>
    user.post(dashboard, {
      headers: { origin: baseURL ?? "", Accept: "text/html" },
      form: { expectedUserId, action, version, occurrence },
      maxRedirects: 0,
    });
  const date = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const end = new Date(`${date}T16:00:00Z`);
  try {
    // Feed entries and queued rebuilds for the shared viewer outlive a test database reset.
    const password = randomUUID();
    await db.query(
      `INSERT INTO "User"(id,email,"emailVerified",username,name,"updatedAt","calendarFeedToken")
       VALUES ($1,$1||'@debug.local',true,'watch'||left(replace($1,'-',''),18),'Watch owner',now(),$2)`,
      [owner, randomUUID()],
    );
    await db.query(
      `INSERT INTO "Account"(id,"userId",type,provider,issuer,"providerAccountId","updatedAt",password)
       VALUES ($1,$1,'credential','credential','local:credential',$1,now(),$2)`,
      [owner, await hashPassword(password)],
    );
    const signed = await user.post(signIn, {
      data: { email: `${owner}@debug.local`, password },
    });
    await expect(signed).toBeOK();
    expect((await signed.json()).user.id).toBe(owner);
    await expect(
      await other.post(signIn, {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    const initial = await preview();
    await expect(
      await user.put(keyword, { data: { keyword: word, subscribed: true } }),
    ).toBeOK();
    await db.query(
      `INSERT INTO "PublicationSource"(id,name,"updatedAt") VALUES ($1,'实验中心',now())`,
      [source],
    );
    for (const [index, key] of [id, change].entries()) {
      const pub = new Date(Date.now() - (index ? 0 : 1000));
      await db.query(
        `INSERT INTO "Publication"(id,"sourceId","canonicalUrl",title,"publicationType","publishedAt","updatedAt") VALUES ($1,$2,$3,$4,'notice',$5,now())`,
        [key, source, `https://test.invalid/${key}`, title, pub.toISOString()],
      );
      await db.query(
        `INSERT INTO "PublicationRevision"(id,"publicationId","revisionHash","observedAt",title,"publicationType","publishedAt","bodyText") VALUES ($1,$1,encode(sha256(convert_to($1,'UTF8')),'hex'),now(),$2,'notice',$3,'提交实验报名表')`,
        [key, title, pub.toISOString()],
      );
      await db.query(
        'UPDATE "Publication" SET "currentRevisionId"=id WHERE id=$1',
        [key],
      );
    }
    await db.query(
      `INSERT INTO "PublicationAgentJob"("revisionId",version,status,live,"updatedAt") VALUES ($1,1,'published',false,now())`,
      [id],
    );
    await db.query(
      `INSERT INTO "CampusBrief"("revisionId",version,intent,summary,tags,highlights,"imageIds") VALUES ($1,1,'opportunity','报名',ARRAY[$2],'{}','{}')`,
      [id, word.toUpperCase()],
    );
    await db.query(
      `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,"startsAt","endsAt","endDay",locations,audiences,tags)
      VALUES ($1,0,$2,'deadline','announcement',$3,'提交实验报名表',now(),$4,true,ARRAY['实验楼'],'{}','{}')`,
      [id, occurrence, title, end.toISOString()],
    );
    // Archive labels are discoverable but cannot send a new keyword alert.
    expect(await feed()).toHaveLength(0);
    // A historical replay must preserve an earlier live item's match.
    await db.query(
      'UPDATE "CampusItem" SET live=true, tags=ARRAY[$2] WHERE "revisionId"=$1',
      [id, word],
    );
    expect(await feed()).toMatchObject([{ kind: "keyword_notice" }]);
    await db.query('UPDATE "CampusItem" SET live=false WHERE "revisionId"=$1', [
      id,
    ]);
    expect(await feed()).toHaveLength(0);
    await db.query(
      'UPDATE "PublicationAgentJob" SET live=true WHERE "revisionId"=$1',
      [id],
    );
    expect(await feed()).toMatchObject([
      { kind: "keyword_notice", readAt: null },
    ]);
    await expect(
      await user.put(keyword, { data: { keyword: word, subscribed: false } }),
    ).toBeOK();
    await page.goto(`/news/${id}`);
    await page
      .getByRole("article")
      .getByRole("button", { name: `收藏 待办 · ${title}`, exact: true })
      .click();
    await expect(
      page
        .getByRole("article")
        .getByRole("button", { name: `取消收藏 待办 · ${title}` }),
    ).toBeVisible();
    const tasks = async () =>
      (await (await user.get("/api/workspace/todos")).json()).todos.filter(
        (t: { title: string }) => t.title === title,
      );
    expect(await tasks()).toHaveLength(1);
    await page.goto("/workspace/todos");
    const origin = { name: `来自公告 · ${title}`, exact: true };
    await expect(page.getByRole("link", origin)).toHaveAttribute(
      "href",
      `/notices/${id}`,
    );
    await page.getByRole("button", { name: title, exact: true }).click();
    await expect(
      page.getByRole("dialog").getByRole("link", origin),
    ).toHaveAttribute("href", `/notices/${id}`);
    await page.goto(path);
    const main = page.getByRole("main");
    const watch = main.getByRole("listitem").filter({
      has: page.locator(`input[name="occurrence"][value="${occurrence}"]`),
    });
    await expect(watch.getByText(title, { exact: true })).toBeVisible();
    const schedule = main.getByText(/到点提醒仅发送到消息中心/);
    await expect(schedule).toBeHidden();
    await main.getByText("收藏和提醒设置", { exact: true }).click();
    await expect(schedule).toBeVisible();
    const version = await watch.locator('input[name="version"]').inputValue();
    expect((await post("follow", version, "stale-owner")).status()).toBe(409);
    expect((await post("follow", "older")).status()).toBe(409);

    await expect(watch.getByRole("button", { name: "开启提醒" })).toBeVisible();
    expect(await feed()).toHaveLength(0);
    const repeat = await Promise.all([
      post("follow", version),
      post("follow", version),
    ]);
    expect(repeat.map((r) => r.status())).toEqual([303, 303]);
    await expect(watch.getByText(`可选提醒 · ${date} 09:00`)).toBeVisible();
    await watch.getByRole("button", { name: "开启提醒" }).click();
    await expect(watch.getByRole("button", { name: "关闭提醒" })).toBeVisible();
    const hidden = await other.get(dashboard);
    expect(await hidden.text()).not.toContain(title);
    expect((await other.get(ics)).status()).toBe(403);
    const exported = await user.get(ics);
    await expect(exported).toBeOK();
    const tag = exported.headers().etag;
    const text = (await exported.text()).replace(/\r?\n /g, "");
    expect(await tasks()).toHaveLength(1);
    expect(text).toContain(`${date.replaceAll("-", "")}T235959`);
    expect(text).not.toContain(`UID:campus-${occurrence}@life-ustc`);
    expect(text).toContain(title);
    expect(
      (await user.get(ics, { headers: { "If-None-Match": tag } })).status(),
    ).toBe(304);
    await watch.getByRole("link", { name: "在日历查看" }).click();
    await expect(page).toHaveURL(new RegExp(`calendarDay=${date}`));
    await expect(
      main.locator('[data-agenda-view="timeline"]').getByText(title).first(),
    ).toBeVisible();
    await db.query(
      `UPDATE "CampusItem" SET "endDay"=false, "endsAt"=now()+interval '30 minutes' WHERE "revisionId"=$1`,
      [id],
    );
    // A lead time before opting in must never replay a reminder.
    expect(await feed()).toHaveLength(0);
    await db.query(
      `UPDATE "UserCampusWatch" SET "createdAt"=now()-interval '2 hours',"remindFrom"=now()-interval '2 hours' WHERE occurrence=$1`,
      [occurrence],
    );
    // Late review does not replay a missed lead time either.
    expect(await feed()).toHaveLength(0);
    await db.query(
      `UPDATE "CampusBrief" SET "approvedAt"=now()-interval '3 hours' WHERE "revisionId"=$1`,
      [id],
    );
    const [alert] = await feed({ unread: true });
    expect(alert).toMatchObject({ kind: "watch_reminder", readAt: null });
    expect(await preview()).toBe(initial + 1);
    expect(await feed({ delivery: true })).toHaveLength(0);
    const read = `${inbox}/${encodeURIComponent(alert.id)}/read`;
    expect((await other.post(read)).status()).toBe(404);
    await expect(await user.post(read)).toBeOK();
    expect(await feed({ unread: true })).toHaveLength(0);
    expect(await preview()).toBe(initial);
    await db.query(
      `INSERT INTO "CampusBrief"("revisionId",version,intent,summary,tags,highlights,"imageIds") VALUES ($1,1,'change','取消','{}','{}','{}')`,
      [change],
    );
    await db.query(
      `INSERT INTO "CampusItem"("revisionId",position,occurrence,kind,change,title,evidence,locations,audiences,tags,live)
      VALUES ($1,0,$2,'deadline','cancelled',$3,'取消','{}','{}','{}',false)`,
      [change, occurrence, title],
    );
    expect(await feed()).toHaveLength(0);
    await db.query('UPDATE "CampusItem" SET live=true WHERE "revisionId"=$1', [
      change,
    ]);
    expect(await feed()).toMatchObject([
      { kind: "watch_change", href: `/notices/${change}`, readAt: null },
    ]);
    await expect(await user.post(read)).not.toBeOK();
    const removed = await user.get(ics, { headers: { "If-None-Match": tag } });
    // Updating a public announcement does not erase a user's saved to-do.
    expect(removed.status()).toBe(304);
    expect(await tasks()).toHaveLength(1);
    await page.goto("/workspace/notifications");
    await expect(main.getByText(title, { exact: true })).toBeVisible();
    await db.query(
      'UPDATE "Publication" SET "deletedAt"=now() WHERE "sourceId"=$1',
      [source],
    );
    expect(await feed()).toHaveLength(0);
    await page.goto(dashboard);
    await expect(main.getByText(title)).toHaveCount(0);
    await watch.getByRole("button", { name: "取消收藏" }).click();
    await expect(watch).toHaveCount(0);
    expect(await tasks()).toHaveLength(0);
  } finally {
    await db.query('DELETE FROM "User" WHERE id=$1', [owner]);
    await db.query('DELETE FROM "Publication" WHERE "sourceId"=$1', [source]);
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [source]);
    await db.end();
  }
});
