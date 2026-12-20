import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

const favoritesPage = "/workspace/subscriptions/activities";
const eventFavorites = "/api/workspace/young-event-subscriptions";
const organizerFavorites = "/api/workspace/young-organizer-subscriptions";

test.use({ locale: "en-US" });

test("saved events combine direct and organizer reasons and keep empty organizers removable", async ({
  page,
  playwright,
  baseURL,
  isMobile,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const run = randomUUID();
  const ids = {
    direct: `${run}-00-direct`,
    both: `${run}-01-both`,
    organizer: `${run}-02-organizer`,
    protectedDepartment: `${run}-03-protected-department`,
    legacy: `${run}-legacy`,
    first: `${run}-first`,
    second: `${run}-second%社`,
    empty: `${run}-empty`,
    unrelated: `${run}-unrelated`,
  };
  const historical = Array.from(
    { length: 20 },
    (_, index) => `${run}-history-${String(index).padStart(2, "0")}`,
  );
  const activityIds = [
    ids.direct,
    ids.both,
    ids.organizer,
    ids.protectedDepartment,
    ...historical,
  ];
  const sourceIds = [ids.first, ids.second, ids.empty, ids.unrelated];
  const organizerPath = (sourceId: string) =>
    `${organizerFavorites}/${encodeURIComponent(`school:${encodeURIComponent(sourceId)}`)}`;
  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });

  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungOrganization" ("sourceId", name, "nameObservedAt", "nameSourceSha256")
       VALUES ($1, 'Campus Choir', now(), repeat('b', 64)),
              ($2, 'Campus Orchestra', now(), repeat('c', 64)),
              ($3, 'Zero-event organizer', now(), repeat('d', 64)),
              ($4, 'Unrelated organizer', now(), repeat('e', 64))`,
      sourceIds,
    );
    await db.query(
      `INSERT INTO "YoungOrganizer" (id, name, "normalizedName") VALUES ($1, 'Legacy student club', $1)`,
      [ids.legacy],
    );
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "isActive", "rawJson", "startAt", "departmentId", "organizerId")
       VALUES ($1, 'Direct-only activity', true, '{}'::jsonb, '2035-05-01 10:00', NULL, NULL),
              ($2, 'Co-hosted activity', true, '{}'::jsonb, '2035-05-01 10:00', NULL, $6),
              ($3, 'Organizer-only activity', true, '{}'::jsonb, '2035-05-01 10:00', NULL, NULL),
              ($4, 'Superseded department activity', true, '{}'::jsonb, '2035-05-01 10:00', $5, NULL)`,
      [
        ids.direct,
        ids.both,
        ids.organizer,
        ids.protectedDepartment,
        ids.first,
        ids.legacy,
      ],
    );
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId", name, "isActive", "rawJson", "startAt", "departmentId")
       SELECT id, 'Historic event ' || ord, false, '{}'::jsonb,
              CASE WHEN ord < 20 THEN '2020-01-01 10:00'::timestamp END, $2
       FROM unnest($1::text[]) WITH ORDINALITY AS ids(id, ord)`,
      [historical, ids.first],
    );
    await db.query(
      `INSERT INTO "YoungEventOrganizationMember" ("eventId", role, "organizationSourceId")
       SELECT e.id, m.role, m.source FROM (VALUES
         ($1::text, 'organizing_unit', $4::text), ($1, 'sponsor', $4), ($1, 'sponsor', $5),
         ($2, 'organizing_unit', $5), ($3, 'organizing_unit', $6)
       ) m(id, role, source) JOIN "YoungEvent" e ON e."youngId" = m.id`,
      [
        ids.both,
        ids.organizer,
        ids.protectedDepartment,
        ids.first,
        ids.second,
        ids.unrelated,
      ],
    );
    for (const id of [ids.first, ids.second])
      await expect(
        await page.request.put(organizerPath(id), {
          data: { subscribed: true },
        }),
      ).toBeOK();
    await expect(
      await page.request.put(`${organizerFavorites}/${ids.legacy}`, {
        data: { subscribed: true },
      }),
    ).toBeOK();
    for (const id of [ids.direct, ids.both]) {
      await expect(
        await page.request.put(`${eventFavorites}/${id}`, {
          data: { subscribed: true },
        }),
      ).toBeOK();
    }
    // A saved organizer may fall out of the catalog when its last activity is gone.
    await db.query(
      `INSERT INTO "UserYoungSchoolOrganizerFavorite" ("userId", "organizerId", "sourceId", name)
       VALUES ($1, $2, $3, 'Zero-event organizer')`,
      [user.id, `school:${ids.empty}`, ids.empty],
    );

    const otherLogin = await other.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    });
    await expect(otherLogin).toBeOK();
    const otherPage = await other.get(favoritesPage);
    await expect(otherPage).toBeOK();
    expect(await otherPage.text()).not.toContain("Co-hosted activity");
    expect(await otherPage.text()).not.toContain("Zero-event organizer");

    if (isMobile) await page.setViewportSize({ width: 320, height: 850 });
    await page.goto(favoritesPage);
    const main = page.getByRole("main");
    const tracked = "/catalog/young-events?list=saved&include=organizers";
    const following = "/catalog/young-organizers?list=saved";
    await expect(page).toHaveURL(tracked);
    await expect(
      main.getByRole("heading", { name: "Events", exact: true }),
    ).toBeVisible();
    const manage = main.getByRole("link", {
      name: "Manage saved organizers",
    });
    await manage.press("Enter");
    await expect(page).toHaveURL(following);
    await page.goBack();
    await expect(page).toHaveURL(tracked);
    const record = (id: string) => main.locator(`[data-record-id="${id}"]`);
    await expect(record(ids.both)).toHaveCount(1);
    await expect(record(ids.both)).toContainText("You also saved this event");
    const reason = record(ids.both).getByText(/^From saved organizers/);
    await expect(reason).toContainText("Campus Choir");
    await expect(reason).toContainText("Campus Orchestra");
    await expect(reason).toContainText("Legacy student club");
    expect((await reason.textContent())?.match(/Campus Choir/g)).toHaveLength(
      1,
    );
    await expect(record(ids.organizer)).toContainText(
      "From saved organizers · Campus Orchestra",
    );
    await expect(
      record(ids.organizer).getByRole("button", {
        name: /Reminder settings|^Unsave /,
      }),
    ).toHaveCount(0);
    await expect(
      record(ids.direct).getByRole("button", { name: "Reminder settings" }),
    ).toBeVisible();
    await expect(record(ids.protectedDepartment)).toHaveCount(0);

    await main.getByRole("link", { name: "Show only events I saved" }).click();
    await expect(page).toHaveURL("/catalog/young-events?list=saved");
    await expect(record(ids.organizer)).toHaveCount(0);
    await expect(record(ids.both)).toHaveCount(1);
    await expect(record(ids.direct)).toHaveCount(1);
    await main
      .getByRole("link", { name: "Include events from saved organizers" })
      .click();
    await expect(page).toHaveURL(tracked);
    await expect(
      record(ids.organizer).locator("[data-save-target]"),
    ).toHaveAttribute("aria-pressed", "false");

    if (isMobile) {
      await page.evaluate(() => {
        document.documentElement.style.fontSize = "200%";
      });
      const settings = record(ids.direct).getByRole("button", {
        name: "Reminder settings",
      });
      await settings.click();
      await expect(
        record(ids.direct).getByRole("checkbox", {
          name: "Remind when registration opens",
        }),
      ).toBeVisible();
      expect(await main.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
        await main.evaluate((el) => el.clientWidth),
      );
      await page.evaluate(() => {
        document.documentElement.style.removeProperty("font-size");
      });
    }

    await page.goto(`${favoritesPage}?page=2`);
    await expect(record(ids.both)).toHaveCount(0);
    await expect(record(historical[19])).toContainText(
      "From saved organizers · Campus Choir",
    );
    await expect(record(historical[19])).toHaveCount(1);
    await expect(record(historical[19])).toContainText("Time to be confirmed");
    await page.goto(`${favoritesPage}?page=9999`);
    await expect(page).toHaveURL((url) => url.searchParams.get("page") === "2");

    await page.goto(`${favoritesPage}?view=organizers&page=1`);
    await expect(page).toHaveURL(`${following}&page=1`);
    const manager = main.locator('[data-personal-results="saved"]');
    await expect(manager).toBeVisible();
    await expect(main.getByRole("heading", { level: 1 })).toBeInViewport();
    await expect(
      manager.getByRole("link", { name: "Campus Orchestra" }),
    ).toHaveAttribute(
      "href",
      `/catalog/young-organizers/${encodeURIComponent(`school:${encodeURIComponent(ids.second)}`)}`,
    );
    const zero = manager
      .getByRole("listitem")
      .filter({ hasText: "Zero-event organizer" });
    await expect(zero).toBeVisible();
    await expect(zero.getByRole("link")).toHaveCount(0);
    const staleStar = `/api/workspace/saved-items/organizer/school%3A${ids.empty}`;
    await expect(await page.request.put(staleStar)).toBeOK();
    expect((await other.put(staleStar)).status()).toBe(404);
    // Even after the last event disappears, the saved result should lead
    // to the correct organizer, where the owner can still remove it.
    await page.goto("/search?list=saved&type=organizer");
    const fallback = manager.getByRole("link", {
      name: /Zero-event organizer/,
    });
    await expect(fallback).toHaveAttribute(
      "href",
      `${following}&search=school%3A${ids.empty}`,
    );
    await fallback.click();
    await expect(manager.getByRole("listitem")).toHaveCount(1);
    await zero.getByRole("button", { name: /^Unsave / }).click();
    await expect(zero).toHaveCount(0);
    await page.goto(tracked);
    await expect(record(ids.both)).toHaveCount(1);

    await record(ids.both)
      .getByRole("button", { name: /^Unsave / })
      .click();
    await expect(record(ids.both)).toHaveCount(1);
    await expect(record(ids.both)).not.toContainText(
      "You also saved this event",
    );
    await expect(record(ids.both)).toContainText("Campus Orchestra");

    await manage.click();
    const orchestra = manager
      .getByRole("listitem")
      .filter({ hasText: "Campus Orchestra" });
    await orchestra.getByRole("button", { name: /^Unsave / }).click();
    await expect(orchestra).toHaveCount(0);
    await page.goto(tracked);
    await expect(record(ids.organizer)).toHaveCount(0);
    await expect(record(ids.both)).toContainText("Campus Choir");
    await expect(record(ids.both)).toContainText("Legacy student club");
    await expect(record(ids.both)).not.toContainText("Campus Orchestra");
    const state = await page.request.get(`${eventFavorites}/${ids.both}`);
    await expect(state).toBeOK();
    expect(await state.json()).toMatchObject({ subscribed: false });

    await record(ids.direct)
      .getByRole("button", { name: /^Unsave / })
      .click();
    await expect(record(ids.direct)).toHaveCount(0);
    await page.reload();
    await expect(record(ids.both)).toContainText("Campus Choir");
    await expect(record(ids.direct)).toHaveCount(0);
    await manage.click();
    await expect(manager).toBeVisible();
    await expect(zero).toHaveCount(0);
    expect(await main.evaluate((el) => el.scrollWidth)).toBeLessThanOrEqual(
      await main.evaluate((el) => el.clientWidth),
    );
  } finally {
    await db.query(
      'DELETE FROM "YoungNotification" WHERE "youngId" = ANY($1) OR "organizerId" = $2',
      [activityIds, ids.legacy],
    );
    await db.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "youngId" = ANY($1)',
      [activityIds],
    );
    await db.query(
      'DELETE FROM "UserYoungOrganizerSubscription" WHERE "organizerId" = $1',
      [ids.legacy],
    );
    await db.query(
      'DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "sourceId" = ANY($1)',
      [sourceIds],
    );
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId" = ANY($1)', [
      activityIds,
    ]);
    await db.query('DELETE FROM "YoungOrganizer" WHERE id = $1', [ids.legacy]);
    await db.query(
      'DELETE FROM "YoungOrganization" WHERE "sourceId" = ANY($1)',
      [sourceIds],
    );
    await db.end();
    await other.dispose();
  }
});

test("each activity and organizer page keeps a consistent snapshot across a withdrawal", async ({
  page,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const login = await page.request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(login).toBeOK();
  const { user } = await login.json();
  const prefix = randomUUID();
  const ids = Array.from(
    { length: 22 },
    (_, i) => `${prefix}-${String(i).padStart(2, "0")}`,
  );
  const other = `${prefix}-other`;
  const label = 'Shared, "school"';
  const events = "/catalog/young-events?list=saved&include=organizers";
  const followed = "/catalog/young-organizers?list=saved";
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungOrganization" ("sourceId", name, "nameObservedAt", "nameSourceYoungId")
        VALUES ($1,$2,now(),$1), ($3,'Another unit',now(),$3)`,
      [ids[0], label, other],
    );
    await db.query(
      `INSERT INTO "UserYoungSchoolOrganizerFavorite" ("userId","sourceId","organizerId",name,"createdAt")
        SELECT $1, id, 'school:' || id,
          CASE id WHEN $3 THEN $4 WHEN $5 THEN 'Superseded' ELSE id END, '2030-01-01'
        FROM unnest($2::text[]) id`,
      [user.id, ids, ids[20], label, ids[21]],
    );
    await db.query(
      `INSERT INTO "YoungEvent" ("youngId",name,"isActive","rawJson","sourceMissing","departmentId")
        SELECT id,id,false,'{}',true,CASE WHEN ord <= 20 THEN $2 ELSE id END
        FROM unnest($1::text[]) WITH ORDINALITY AS items(id,ord)`,
      [ids, ids[0]],
    );
    // Two roles and a historical department share a label. Only an explicit
    // unit on the last event supersedes its department.
    await db.query(
      `INSERT INTO "YoungEventOrganizationMember" ("eventId",role,"organizationSourceId")
        SELECT e.id,m.role,m.source FROM (VALUES
          ($1,'sponsor',$2),($1,'organizer',$2),($3,'organizing_unit',$4)
        ) m(young,role,source) JOIN "YoungEvent" e ON e."youngId"=m.young`,
      [ids[20], ids[0], ids[21], other],
    );
    await expect(
      await page.request.put(`${eventFavorites}/${ids[20]}`, {
        data: {
          subscribed: true,
          remindSignup: false,
          remindDeadline: true,
          remindStart: false,
        },
      }),
    ).toBeOK();

    await page.goto(`${favoritesPage}?page=99`);
    await expect(page).toHaveURL(`${events}&page=2`);
    const last = page.locator("main [data-record-id]");
    await expect(last).toHaveCount(1);
    await expect(last).toHaveAttribute("data-record-id", ids[20]);
    const reasons = last.getByText(/^From saved organizers/);
    await expect(reasons).toContainText(label);
    expect((await reasons.textContent())?.split(label)).toHaveLength(2);
    await expect(reasons).toContainText("You also saved this event");
    await expect(
      last.getByText("Reminders: 24h before closing", { exact: true }),
    ).toBeVisible();
    await page.goto(
      `${favoritesPage}?manage=organizers&page=99&organizerPage=99`,
    );
    await expect(page).toHaveURL(`${followed}&page=2`);
    const manager = page.locator('[data-personal-results="saved"]');
    await expect(manager.getByRole("listitem")).toHaveCount(2);
    const links = manager.getByRole("listitem").getByRole("link");
    await expect(links).toHaveText([label]);
    await expect(
      manager.getByText("Superseded", { exact: true }),
    ).toBeVisible();

    // Wait for both directory snapshots. Calendar refreshes can also be
    // blocked on YoungEvent, but do not read organizer favorites.
    await page.goto("about:blank");
    await db.query('BEGIN; LOCK TABLE "YoungEvent" IN ACCESS EXCLUSIVE MODE');
    const pending = Promise.all([
      page.request.get(
        "/catalog/young-events/__data.json?list=saved&include=organizers&page=2",
      ),
      page.request.get(
        "/catalog/young-organizers/__data.json?list=saved&page=2",
      ),
    ]);
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(
                `SELECT count(DISTINCT blocked.pid) >= 2 AS waiting
                 FROM pg_locks blocked
                 JOIN pg_locks favorites ON favorites.pid = blocked.pid
                 WHERE blocked.relation = '"YoungEvent"'::regclass
                   AND blocked.mode = 'AccessShareLock' AND NOT blocked.granted
                   AND pg_backend_pid() = ANY(pg_blocking_pids(blocked.pid))
                   AND favorites.relation = '"UserYoungSchoolOrganizerFavorite"'::regclass
                   AND favorites.mode = 'AccessShareLock' AND favorites.granted`,
              )
            ).rows[0].waiting,
        )
        .toBe(true);
      await db.query(
        'DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "userId"=$1 AND "sourceId"=ANY($2)',
        [user.id, [ids[0], ids[20]]],
      );
    } finally {
      await db.query("COMMIT");
    }
    const snapshots = await pending;
    for (const [index, before] of snapshots.entries()) {
      await expect(before).toBeOK();
      const payload = await before.json();
      expect(payload.type).toBe("data");
      const node = payload.nodes.at(-1);
      expect(node.type).toBe("data");
      expect(node.data).toContain(index === 0 ? ids[20] : `school:${ids[20]}`);
    }
    await page.goto(`${events}&page=2`);
    await expect(page).toHaveURL(`${events}&page=1`);
    await expect(last).toHaveAttribute("data-record-id", ids[20]);
    await expect(last).not.toContainText(label);
    await page.goto(`${followed}&page=2`);
    await expect(page).toHaveURL(`${followed}&page=1`);
    await expect(manager.getByRole("listitem")).toHaveCount(20);
    await expect(links).toHaveCount(0);
  } finally {
    await db.query("ROLLBACK");
    await db.query('DELETE FROM "YoungNotification" WHERE "youngId"=ANY($1)', [
      ids,
    ]);
    await db.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "youngId"=ANY($1)',
      [ids],
    );
    await db.query(
      'DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "sourceId"=ANY($1)',
      [ids],
    );
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId"=ANY($1)', [ids]);
    await db.query('DELETE FROM "YoungOrganization" WHERE "sourceId"=ANY($1)', [
      [ids[0], other],
    ]);
    await db.end();
  }
});
