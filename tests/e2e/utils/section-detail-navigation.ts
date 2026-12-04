import { expect, type Page, type Request } from "@playwright/test";
import { waitForUiSettled } from "./page-ready";
import type { PreferenceFlow } from "./preference-flow";

/** Observe navigation before clicking. Anonymous public details must be ready
 * without a viewer read; signed-in scenarios still require that read to finish. */
export function observeSectionDetailNavigation(
  page: Page,
  owner: Pick<PreferenceFlow, "onClosing">,
  sectionJwId: number,
  viewer: "anonymous" | "authenticated" = "authenticated",
) {
  const viewerPath = `/_internal/catalog/sections/${sectionJwId}/viewer`;
  const viewerRequests: Request[] = [];
  const observeViewer = (request: Request) => {
    if (
      request.method() !== "GET" ||
      new URL(request.url()).pathname !== viewerPath
    )
      return;
    viewerRequests.push(request);
  };
  page.on("request", observeViewer);
  owner.onClosing(() => page.off("request", observeViewer));

  return async function expectSectionDetailReady() {
    try {
      if (viewer === "anonymous") {
        await expect(page.locator("[data-shell-sign-in]")).toBeVisible();
      } else {
        await expect.poll(() => viewerRequests.length).toBeGreaterThan(0);
        const viewerRequest = viewerRequests[viewerRequests.length - 1];
        const response = await viewerRequest.response();
        expect(response?.status()).toBe(200);
        await response?.body();
      }
      // URL and SSR shell precede the interactive detail panel.
      await expect(
        page.locator("[data-detail-scroll-container]"),
      ).toHaveAttribute("aria-busy", "false");
      await expect(
        page.locator('[data-detail-tab="introduction"]'),
      ).toHaveCount(1);
      await waitForUiSettled(page);
      if (viewer === "anonymous") expect(viewerRequests).toHaveLength(0);
    } finally {
      page.off("request", observeViewer);
    }
  };
}
