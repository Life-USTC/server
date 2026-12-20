import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("find a school organizer, follow it and unfollow it", async ({
  page,
}, testInfo) => {
  const organizerId = "school:fixture-young-organizer-a";
  const detail = `/catalog/young-organizers/${encodeURIComponent(organizerId)}`;
  const endpoint = `/api/workspace/young-organizer-subscriptions/${encodeURIComponent(organizerId)}`;
  await page.setViewportSize({
    width: testInfo.project.name === "mobile" ? 320 : 1280,
    height: 900,
  });
  await page.goto("/catalog/young-events/organizers?search=Organizer%20A");
  const main = page.getByRole("main");
  const favorite = main.getByRole("button", {
    name: "Save Organizer A",
    exact: true,
  });
  const remove = main.getByRole("button", {
    name: "Unsave Organizer A",
  });
  await main.getByRole("link", { name: "Organizer A", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === detail);
  await main.getByRole("link", { name: "Sign in to save Organizer A" }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/account/sign-in" &&
      url.searchParams.get("callbackUrl") === detail,
  );

  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  const initial = await page.request.get(endpoint);
  await expect(initial).toBeOK();
  const original = await initial.json();
  try {
    await page.goto(detail);
    await expect(
      main.getByRole("heading", { name: "Organizer A" }),
    ).toBeVisible();
    await expect(favorite).toBeEnabled();
    await favorite.click();
    await expect(remove).toBeEnabled();
    expect((await (await page.request.get(endpoint)).json()).subscribed).toBe(
      true,
    );
    await page.goto("/search?list=saved&type=organizer");
    await expect(main.locator(`a[href="${detail}"]`)).toContainText(
      "Organizer A",
    );
    await page.goto(detail);
    await page.reload();
    await expect(remove).toBeEnabled();

    await page.goto("/workspace/subscriptions/activities?view=organizers");
    const saved = main.getByRole("link", { name: "Organizer A", exact: true });
    await expect(saved).toHaveAttribute("href", detail);
    const row = main.getByRole("listitem").filter({
      has: page.getByRole("link", { name: "Organizer A", exact: true }),
    });
    await row.getByRole("button", { name: "Unsave Organizer A" }).click();
    await expect(saved).toHaveCount(0);
    await page.goto(detail);
    await expect(favorite).toBeEnabled();
  } finally {
    await expect(
      await page.request.put(endpoint, {
        data: { subscribed: original.subscribed },
      }),
    ).toBeOK();
  }
});
