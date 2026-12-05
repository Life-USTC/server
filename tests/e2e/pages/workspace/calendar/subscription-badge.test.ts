import { expect } from "@playwright/test";
import { gotoAndWaitForReady } from "../../../utils/page-ready";
import {
  prepareSemesterObservation,
  test,
} from "../../account-policy/semester-presentation-fixture";

for (const locale of ["zh-CN", "en-US"]) {
  test(`calendar.subscription-badges: ${locale}`, {
    tag: "@Calendar/Web",
  }, async ({ page, calendar: fixture, isolatedWorker, protocolRun }) => {
    // Each locale owns three subscription kinds × four viewport/view combinations.
    // Each case loads and hydrates the calendar; keep individual waits unchanged.
    test.setTimeout(60_000);
    await protocolRun(async (io) => {
      await page.context().clearCookies();
      const observation = await prepareSemesterObservation(
        page,
        isolatedWorker,
        io,
        fixture.users[0].id,
        Array.from({ length: 3 }, () => ({
          type: "user",
          userId: fixture.users[0].id,
        })),
      );
      await page.context().addCookies([
        {
          name: "NEXT_LOCALE",
          value: locale.toLowerCase(),
          url: isolatedWorker.origin,
        },
      ]);
      const endpoint = `/api/workspace/subscriptions/${fixture.section.jwId}`;
      const originalTitles = new Map<string, string>();
      for (const [kind, label] of [
        ["regular", undefined],
        ["teaching_assistant", locale === "zh-CN" ? "助教" : "TA"],
        ["auditor", locale === "zh-CN" ? "旁听" : "Auditor"],
      ] as const) {
        const response = await page.request.patch(endpoint, {
          data: { kind },
        });
        expect(response.status()).toBe(200);
        expect(await response.json()).toEqual({
          sectionJwId: fixture.section.jwId,
          kind,
        });
        expect(
          await isolatedWorker.database.owner.userSectionSubscription.findUnique(
            {
              where: {
                userId_sectionId: {
                  userId: fixture.users[0].id,
                  sectionId: fixture.section.id,
                },
              },
              select: { kind: true },
            },
          ),
        ).toEqual({ kind });
        for (const [mobile, view] of [
          [false, "week"],
          [true, "week"],
          [false, "day"],
          [true, "day"],
        ] as const) {
          const key = `${mobile}-${view}`;
          await page.setViewportSize(
            mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 },
          );
          await gotoAndWaitForReady(page, fixture.academicUrl(view));
          await page.locator(`[data-date="${fixture.date}"]`).click();
          const calendar = page.getByTestId("calendar-agenda");
          const course = calendar
            .locator(
              `a[href="/catalog/sections/${fixture.section.jwId}/schedule"]`,
            )
            .first();
          await expect(course).toBeVisible();
          const title = await course
            .locator(".record-title")
            // biome-ignore lint/performance/useDomNodeTextContent: This assertion checks rendered text, including visibility and line breaks.
            .innerText();
          expect(title.trim()).not.toBe("");
          if (kind === "regular") originalTitles.set(key, title);
          else expect(title).toBe(originalTitles.get(key));
          if (label) await expect(course).toHaveAttribute("title", label);
          else await expect(course).not.toHaveAttribute("title", /./);
          expect(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= window.innerWidth,
            ),
          ).toBe(true);
        }
      }
      return observation.checks({
        feedTokenCreated: true,
        requests: [
          [
            "PATCH",
            `/api/workspace/subscriptions/${fixture.section.jwId}`,
            [200, 200, 200],
          ],
        ],
        subscriptionKind: { sectionId: fixture.section.id, kind: "auditor" },
      });
    });
  });
}
