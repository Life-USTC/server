import { expect, type Page } from "@playwright/test";
import { gotoAndWaitForReady } from "../utils/page-ready";

export async function expectHealthyMobileRoute(page: Page, path: string) {
  const response = await gotoAndWaitForReady(page, path, {
    browserHealth: {},
    expectMeaningfulContent: true,
    expectNoHorizontalOverflow: true,
    uiQuality: {},
  });

  expect(response?.ok(), path).toBe(true);
  expect(new URL(page.url()).pathname).toBe(new URL(path, page.url()).pathname);
}
