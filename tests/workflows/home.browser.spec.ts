import { expect, type Page, test } from "@playwright/test";

async function expectLargeTextToFit(page: Page) {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.evaluate(async () => {
    document.documentElement.style.fontSize = "200%";
    await document.fonts.ready;
  });
  const cards = page.locator('[data-home-panel] [data-slot="card"]');
  await expect(cards).toHaveCount(6);
  // Hidden overflow on a card can cut off a link without widening the page.
  const clipped = await cards
    .or(page.locator("#home-layout-editor, #home-layout-editor button"))
    .evaluateAll((items) =>
      items
        .filter((item) => item.scrollWidth > item.clientWidth + 1)
        .map(
          (item) =>
            item
              .closest("[data-home-panel]")
              ?.getAttribute("data-home-panel") ??
            item.getAttribute("aria-label") ??
            item.textContent,
        ),
    );
  expect(clipped).toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
});

test("today and the next seven days share one schedule across layout changes", async ({
  baseURL,
  browser,
  isMobile,
  page,
}) => {
  const title = `Meet the adviser ${Date.now()}`;
  const created = await page.request.post("/api/workspace/todos", {
    data: { title, dueAt: new Date(Date.now() + 86_400_000).toISOString() },
  });
  await expect(created).toBeOK();
  const { id } = await created.json();

  try {
    const order =
      await test.step("read the public board before sign-in resolves", async () => {
        const context = await browser.newContext({
          baseURL,
          javaScriptEnabled: false,
          storageState: await page.context().storageState(),
          viewport: page.viewportSize(),
        });
        try {
          const landing = await context.newPage();
          await landing.goto("/");
          await expect(
            landing.locator(
              '[data-home-panel=schedule] a[href="/account/sign-in"]',
            ),
          ).toBeVisible();
          await expect(landing.getByText(title)).toHaveCount(0);
          if (isMobile) await expectLargeTextToFit(landing);
          expect(
            await landing
              .locator("[data-home-panel] nav a")
              .evaluateAll((links) =>
                links.map((link) => link.getAttribute("href")),
              ),
          ).toEqual([
            "/catalog/sections",
            "/catalog/courses",
            "/catalog/teachers",
            "/catalog/links",
            "/usage/mobile",
          ]);
          return await landing
            .locator("[data-home-panel]")
            .evaluateAll((cards) =>
              cards.map((card) => card.getAttribute("data-home-panel")),
            );
        } finally {
          await context.close();
        }
      });
    expect(order).toEqual([
      "bus",
      "schedule",
      "shortcuts",
      "news",
      "activities",
      "weather",
    ]);

    const reads: string[] = [];
    page.on("request", (request) => {
      const { pathname, searchParams } = new URL(request.url());
      if (pathname === "/_internal/home/campus-now") {
        reads.push(searchParams.get("section") ?? "all");
      } else if (pathname === "/api/workspace/calendar/events") {
        reads.push(
          searchParams.get("activitiesOnly") === "true"
            ? "activities"
            : "events",
        );
      } else if (pathname === "/_internal/home/viewer") {
        reads.push("viewer");
      }
    });
    await page.goto("/");
    const schedule = page.getByRole("region", { name: "My schedule" });
    const today = schedule.getByRole("tab", { name: "Today" });
    const week = schedule.getByRole("tab", { name: "Next 7 days" });
    const task = schedule.getByRole("link", { name: new RegExp(title) });

    await expect(schedule).toHaveAttribute("aria-busy", "false");
    await expect(today).toHaveAttribute("aria-selected", "true");
    expect(
      await page
        .locator("[data-home-panel]")
        .evaluateAll((cards) =>
          cards.map((card) => card.getAttribute("data-home-panel")),
        ),
    ).toEqual(["schedule", "bus", "shortcuts", ...order.slice(3)]);
    await expect(task).toHaveCount(0);
    await today.press("ArrowRight");
    await expect(week).toBeFocused();
    await expect(week).toHaveAttribute("aria-selected", "true");
    await expect(task).toHaveCount(1);
    await expect(task).toBeVisible();
    await expect(task.locator("svg.lucide-list-todo")).toBeVisible();
    await expect(task).not.toContainText("Overdue");

    await page.getByRole("button", { name: "Edit layout" }).click();
    await page.getByRole("button", { name: "My day", exact: true }).click();
    if (isMobile) await expectLargeTextToFit(page);
    const down = page.getByRole("button", { name: "Move down · My schedule" });
    await down.press("Enter");
    await expect(down).toBeFocused();
    await expect(page.locator("[data-layout-row]").nth(1)).toHaveAttribute(
      "data-layout-row",
      "schedule",
    );
    await page
      .getByRole("button", { name: "Move up · My schedule" })
      .press("Enter");
    await expect(down).toBeFocused();
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(week).toHaveAttribute("aria-selected", "true");
    await expect(task).toBeVisible();
    await expect(page.locator("[data-home-panel]")).toHaveCount(6);
    await expect(page.locator("[data-home-panel=schedule]")).toHaveAttribute(
      "data-full",
      "true",
    );
    await expect
      .poll(() => [...reads].sort())
      .toEqual(["activities", "bus", "viewer", "weather"]);

    await page.reload();
    await expect(schedule).toHaveAttribute("aria-busy", "false");
    await expect(today).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("[data-home-panel=schedule]")).toHaveAttribute(
      "data-full",
      "true",
    );
    await week.click();
    await expect(task).toHaveCount(1);
    expect(reads.sort()).toEqual([
      "activities",
      "activities",
      "bus",
      "bus",
      "viewer",
      "viewer",
      "weather",
      "weather",
    ]);
    if (isMobile) {
      await expectLargeTextToFit(page);
      await expect(week).toHaveAttribute("aria-selected", "true");
      expect(
        await schedule
          .getByRole("tab")
          .evaluateAll((tabs) =>
            tabs.map((tab) => tab.scrollWidth <= tab.clientWidth + 1),
          ),
      ).toEqual([true, true]);
    }
    await task.click();
    await expect(page).toHaveURL(`/workspace/todos#todo=${id}`);
    await expect(page.getByRole("dialog", { name: title })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL("/workspace/todos");
    await expect(
      page.getByRole("button", { name: title, exact: true }),
    ).toBeFocused();
  } finally {
    await expect(
      await page.request.delete(`/api/workspace/todos/${id}`),
    ).toBeOK();
  }
});

test("pinning a shortcut keeps the open week and never follows the website", async ({
  page,
  context,
}) => {
  await page.goto("/");
  const week = page.getByRole("tab", { name: "Next 7 days" });
  await week.click();
  const shortcuts = page.locator("[data-home-panel=shortcuts]");
  const first = shortcuts.getByRole("group").first();
  const title = await first.getAttribute("aria-label");
  const button = first.getByRole("button");
  await expect(button).toHaveAccessibleName(`Pin ${title}`);
  await context.setOffline(true);
  try {
    await button.click();
    await expect(shortcuts.getByRole("alert")).toHaveText(
      "Couldn’t save this shortcut. Try again.",
    );
    await expect(button).toHaveAccessibleName(`Pin ${title}`);
  } finally {
    await context.setOffline(false);
  }

  const saving = Promise.withResolvers<void>();
  await page.route(
    "**/api/workspace/link-pins",
    async (route) => {
      await saving.promise;
      await route.continue();
    },
    { times: 1 },
  );
  try {
    await button.click();
    await expect(button).toHaveAttribute("aria-busy", "true");
    await expect(shortcuts.getByRole("button").nth(1)).toBeDisabled();
  } finally {
    saving.resolve();
  }
  await expect(button).toHaveAccessibleName(`Unpin ${title}`);
  await expect(shortcuts.getByRole("alert")).toHaveCount(0);
  await button.press("Enter");
  await expect(button).toHaveAccessibleName(`Pin ${title}`);
  await expect(week).toHaveAttribute("aria-selected", "true");
  expect(context.pages()).toHaveLength(1);
});

test("a past deadline keeps its date until completion and a later week stays out of view", async ({
  page,
}) => {
  const now = Date.now();
  const day = 86_400_000;
  const past = `Check last report ${now}`;
  const later = `Plan next review ${now}`;
  const dueAt = new Date(now - day);
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dueAt);
  const ids: string[] = [];
  const path = "/api/workspace/todos";
  try {
    for (const task of [
      { title: past, dueAt: dueAt.toISOString() },
      { title: later, dueAt: new Date(now + 8 * day).toISOString() },
    ]) {
      const res = await page.request.post(path, { data: task });
      await expect(res).toBeOK();
      ids.push((await res.json()).id);
    }
    await page.goto("/");
    const schedule = page.getByRole("region", { name: "My schedule" });
    const week = schedule.getByRole("tab", { name: "Next 7 days" });
    const overdue = schedule.getByRole("link", { name: new RegExp(past) });
    await expect(schedule).toHaveAttribute("aria-busy", "false");
    await expect(overdue).toHaveCount(0);
    await week.click();
    await expect(overdue).toContainText("Overdue");
    await expect(overdue.locator("time")).toHaveAttribute("datetime", date);
    await expect(schedule).not.toContainText(later);

    await expect(
      await page.request.patch(`${path}/${ids[0]}`, {
        data: { completed: true },
      }),
    ).toBeOK();
    await page.reload();
    await expect(schedule).toHaveAttribute("aria-busy", "false");
    await week.click();
    await expect(week).toHaveAttribute("aria-selected", "true");
    await expect(overdue).toHaveCount(0);
    await expect(schedule).not.toContainText(later);
  } finally {
    for (const id of ids)
      await expect(await page.request.delete(`${path}/${id}`)).toBeOK();
  }
});

test("drag any card from the default layout, cancel and restore", async ({
  page,
  isMobile,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("region", { name: "My schedule" }),
  ).toHaveAttribute("aria-busy", "false");
  const edit = page.getByRole("button", { name: "Edit layout" });
  await edit.click();
  const rows = page.locator("[data-layout-row]");
  await expect(rows.locator("[data-drag-handle]")).toHaveCount(6);
  const handle = rows.first().locator("[data-drag-handle]");
  const target = rows.nth(1).locator("[data-drag-handle]");
  await handle.scrollIntoViewIfNeeded();
  await handle.hover();
  await page.mouse.down();
  await target.hover();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(rows.first()).toHaveAttribute("data-layout-row", "schedule");
  if (isMobile) {
    const session = await page.context().newCDPSession(page);
    for (const [type, locator] of [
      ["touchStart", handle],
      ["touchMove", target],
    ] as const) {
      const box = await locator.boundingBox();
      if (!box) throw new Error("Missing drag handle");
      await session.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: [{ x: box.x + 12, y: box.y + 20 }],
      });
    }
    await session.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await session.detach();
  } else {
    await handle.dragTo(target);
  }
  await expect(rows.first()).toHaveAttribute("data-layout-row", "bus");
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await page.reload();
  await expect(
    page.getByRole("region", { name: "My schedule" }),
  ).toHaveAttribute("aria-busy", "false");
  await expect(page.locator("[data-home-panel]").first()).toHaveAttribute(
    "data-home-panel",
    "bus",
  );
  await edit.click();
  await page.getByRole("button", { name: "Default layout" }).click();
  await page.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.locator("[data-home-panel]").first()).toHaveAttribute(
    "data-home-panel",
    "schedule",
  );
});
