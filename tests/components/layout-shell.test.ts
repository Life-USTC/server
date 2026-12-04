import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { render } from "vitest-browser-svelte";
import AppFooter from "#lib/components/shell/AppFooter.svelte";
import { buildLayoutCopy } from "#lib/shell/layout-server-data.js";
import Notifications from "./fixtures/Notifications.svelte";
import Topbar from "./fixtures/Topbar.svelte";

vi.mock("$app/state", () => ({
  page: { url: new URL("https://example.com/courses") },
}));

const copy = buildLayoutCopy("en-us");

describe("topbar account controls", () => {
  it("offers guest sign-in with the current page as its return destination", async () => {
    await render(Topbar);
    await expect
      .element(page.getByRole("link", { name: copy.menu.signIn }))
      .toHaveAttribute("href", "/account/sign-in?callbackUrl=%2Fcourses");
  });

  it("omits sign-in on the sign-in route", async () => {
    await render(Topbar, { hideSignIn: true });
    await expect
      .element(page.getByRole("link", { name: copy.menu.signIn }))
      .not.toBeInTheDocument();
  });

  it("shows loading feedback before account controls", async () => {
    await render(Topbar, {
      viewerLoading: true,
      user: {
        id: "viewer",
        name: "Viewer",
        image: null,
        isAdmin: false,
        username: null,
      },
    });
    await expect
      .element(page.getByTestId("viewer-loading"))
      .toBeInTheDocument();
    await expect
      .element(page.getByRole("button", { name: copy.shell.profileMenu }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole("link", { name: copy.menu.signIn }))
      .not.toBeInTheDocument();
  });

  it("shows the signed-in profile instead of sign-in", async () => {
    await render(Topbar, {
      user: {
        id: "viewer",
        name: "Viewer",
        image: null,
        isAdmin: false,
        username: null,
      },
    });
    await expect
      .element(page.getByRole("button", { name: copy.shell.profileMenu }))
      .toBeVisible();
    await expect
      .element(page.getByRole("link", { name: copy.menu.signIn }))
      .not.toBeInTheDocument();
  });

  it.each([280, 320, 390, 900])(
    "keeps the brand and toolbar within a %ipx viewport",
    async (width) => {
      await page.viewport(width, 800);
      await render(Topbar);
      const brand = page.getByRole("link", {
        name: `Life@USTC: ${copy.shell.discovery.home}`,
        includeHidden: true,
      });
      if (width < 320) await expect.element(brand).not.toBeVisible();
      else {
        await expect.element(brand).toBeVisible();
        expect(
          brand.element().getBoundingClientRect().height,
        ).toBeGreaterThanOrEqual(44);
      }
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(width);
    },
  );
});

// Canvas resolves CSS color-mix and alpha against the actual ancestor surfaces.
function contrast(element: Element) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas context unavailable");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, 1, 1);
  const ancestors: Element[] = [];
  for (let node: Element | null = element; node; node = node.parentElement)
    ancestors.unshift(node);
  for (const node of ancestors) {
    ctx.fillStyle = getComputedStyle(node).backgroundColor;
    ctx.fillRect(0, 0, 1, 1);
  }
  const luminance = () => {
    const rgb = [...ctx.getImageData(0, 0, 1, 1).data]
      .slice(0, 3)
      .map((channel) => {
        const value = channel / 255;
        return value <= 0.04045
          ? value / 12.92
          : ((value + 0.055) / 1.055) ** 2.4;
      });
    return (
      (rgb[0] ?? 0) * 0.2126 + (rgb[1] ?? 0) * 0.7152 + (rgb[2] ?? 0) * 0.0722
    );
  };
  const background = luminance();
  ctx.fillStyle = getComputedStyle(element).color;
  ctx.fillRect(0, 0, 1, 1);
  const foreground = luminance();
  return (
    (Math.max(background, foreground) + 0.05) /
    (Math.min(background, foreground) + 0.05)
  );
}

describe("public footer", () => {
  it.each(["light", "dark"])(
    "has readable legal links without overflow in %s mode",
    async (theme) => {
      await page.viewport(280, 800);
      document.documentElement.setAttribute("data-theme", theme);
      await render(AppFooter, {
        copy,
        footerLinks: [
          { href: "/privacy", label: "Privacy policy" },
          { href: "/terms", label: "Terms of service" },
        ],
      });
      const nav = page.getByRole("navigation", {
        name: copy.shell.footerNavigation,
      });
      await expect.element(nav).toBeVisible();
      for (const name of ["Privacy policy", "Terms of service"]) {
        const link = nav.getByRole("link", { name });
        await expect.element(link).toBeVisible();
        expect(contrast(link.element())).toBeGreaterThanOrEqual(4.5);
        const bounds = link.element().getBoundingClientRect();
        expect(bounds.left).toBeGreaterThanOrEqual(0);
        expect(bounds.right).toBeLessThanOrEqual(280);
      }
      await expect
        .element(nav.getByRole("link", { name: "Privacy policy" }))
        .toHaveAttribute("href", "/privacy");
      await expect
        .element(nav.getByRole("link", { name: "Terms of service" }))
        .toHaveAttribute("href", "/terms");
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(280);
    },
  );
});

describe("mobile notifications", () => {
  it.each([false, true])(
    "leaves room for mobile navigation=%s",
    async (mobileNavigation) => {
      await page.viewport(390, 800);
      await render(Notifications, { mobileNavigation });
      await page.getByRole("button", { name: "Save", exact: true }).click();
      await expect
        .element(page.getByText("Saved changes", { exact: true }))
        .toBeVisible();
      const region = document.querySelector(".shell-toaster");
      if (!region) throw new Error("Notification region missing");
      const bottomGap = 800 - region.getBoundingClientRect().bottom;
      expect(bottomGap).toBeCloseTo(mobileNavigation ? 80 : 16, 0);
      expect(getComputedStyle(region).pointerEvents).toBe("none");
      if (mobileNavigation) {
        expect(region.getBoundingClientRect().bottom).toBeLessThan(
          page
            .getByRole("navigation", { name: "Primary" })
            .element()
            .getBoundingClientRect().top,
        );
      }
    },
  );
});
