import { expect, test } from "@playwright/test";

test("calendar feed includes a saved task and rotating its link revokes the old credential", async ({
  page,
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
  await page.goto("/workspace/subscriptions?calendarLink=1");
  const field = page.getByRole("dialog").getByRole("textbox");
  await expect(field).toHaveValue(/\/api\/calendar-feeds\/.*\.ics/);
  const url = await field.inputValue();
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
    await page
      .getByRole("button", { name: /rotate.*(calendar|link)/i })
      .click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: /rotate/i })
      .click();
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
