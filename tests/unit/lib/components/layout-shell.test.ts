import { describe, expect, it } from "vitest";
import {
  isOnboardingPath,
  isSignInPath,
  resolveMobileToastBottomOffset,
  resolveShellTheme,
} from "@/lib/components/shell/layout-shell";
import { shellPresentation } from "@/lib/components/shell/shell-templates";

describe("application shell template footer policy", () => {
  it.each([
    ["standard", false, "public"],
    ["standard", true, "public"],
    ["home", false, "public"],
    ["home", true, "sidebar"],
    ["workspace", true, "sidebar"],
    ["settings", true, "sidebar"],
    ["academic-detail", false, "sidebar"],
    ["academic-detail", true, "sidebar"],
    ["poster-detail", false, "public"],
    ["poster-detail", true, "public"],
    ["focused", false, "none"],
    ["focused", true, "none"],
  ])(
    "template %s with signedIn=%s places legal links in %s",
    (template, signedIn, footer) => {
      expect(shellPresentation(template, Boolean(signedIn)).footer).toBe(
        footer,
      );
    },
  );
  it.each([
    "workspace",
    "settings",
    "academic-detail",
    "poster-detail",
    "standard",
    "home",
  ])("keeps %s in the full shell", (template) => {
    expect(shellPresentation(template, true).focused).toBe(false);
  });
  it("declares nested scroll only for academic details", () => {
    for (const template of [
      "workspace",
      "settings",
      "academic-detail",
      "poster-detail",
      "standard",
      "home",
      "focused",
    ])
      expect(shellPresentation(template, false).detailScroll).toBe(
        template === "academic-detail",
      );
  });
});

describe("application shell focused chrome", () => {
  it.each([
    ["/account/welcome", true],
    ["/account/welcome/", true],
    ["/account/settings", false],
    ["/workspace/overview", false],
  ])("pathname %s is onboarding=%s", (pathname, expected) => {
    expect(isOnboardingPath(pathname)).toBe(expected);
  });

  it("uses focused chrome only when declared by its owning route", () => {
    expect(shellPresentation("focused", false).focused).toBe(true);
    expect(shellPresentation("/account/sign-in", false).focused).toBe(false);
  });

  it.each([
    ["/account/sign-in", true],
    ["/account/sign-in/", true],
    ["/account/sign-in/nested", true],
    ["/account/sign-in-other", false],
    ["/account/settings", false],
  ])("pathname %s is sign-in=%s", (pathname, expected) => {
    expect(isSignInPath(pathname)).toBe(expected);
  });
});

describe("application shell theme", () => {
  it.each([
    ["light", false, "light"],
    ["light", true, "light"],
    ["dark", false, "dark"],
    ["dark", true, "dark"],
    ["system", false, "light"],
    ["system", true, "dark"],
  ] as const)(
    "resolves %s with prefersDark=%s to %s",
    (mode, prefersDark, expected) => {
      expect(resolveShellTheme(mode, prefersDark)).toBe(expected);
    },
  );
});

describe("mobile toast placement", () => {
  it.each([
    [false, "calc(env(safe-area-inset-bottom) + 1rem)"],
    [true, "calc(4rem + env(safe-area-inset-bottom) + 1rem)"],
  ])(
    "resolveMobileToastBottomOffset(showMobileTabBar=%s)",
    (showMobileTabBar, expected) => {
      expect(resolveMobileToastBottomOffset(showMobileTabBar)).toBe(expected);
    },
  );
});
