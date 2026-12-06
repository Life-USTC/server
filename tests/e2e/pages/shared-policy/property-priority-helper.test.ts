import { expect, test } from "@playwright/test";
import {
  assertInternalPriorityFieldAbsent,
  assertNoStandaloneInternalText,
  assertPriorityView,
} from "../../utils/property-priority";

test("raw numeric absence distinguishes date substrings and nested visible enum values", {
  tag: "@Infrastructure/Web",
}, async ({ page }) => {
  await page.setContent(
    "<main><time>2026-09-27</time><span>星期日 Sunday</span><span hidden>7</span></main>",
  );
  const scope = page.locator("main");
  await assertNoStandaloneInternalText(scope, "7");
  await scope.evaluate((element) => {
    const wrapper = document.createElement("div");
    wrapper.innerHTML = "<strong><span>7</span></strong>";
    element.append(wrapper);
  });
  await expect(assertNoStandaloneInternalText(scope, "7")).rejects.toThrow();
});

test("a transparent ancestor hides an otherwise visible priority field", {
  tag: "@Infrastructure/Web",
}, async ({ page }) => {
  await page.setContent(
    "<main><h1>Public task</h1><div><span>Tomorrow</span></div></main>",
  );
  const view = {
    scope: page.locator("main"),
    identity: page.getByRole("heading"),
    primary: {
      "todo.dueAt": {
        locator: page.getByText("Tomorrow"),
        expected: "Tomorrow",
      },
    },
    secondary: {},
    tertiary: {},
  };
  await assertPriorityView(view);
  await page
    .locator("main > div")
    .evaluate((node) => node.setAttribute("style", "opacity: 0"));
  await expect(assertPriorityView(view, { timeout: 100 })).rejects.toThrow();
});

test("internal-field absence checks displayed form values without exposing hidden controls", {
  tag: "@Infrastructure/Web",
}, async ({ page }) => {
  for (const field of [
    { value: "internal-id-42" },
    { value: "7", exactText: true },
  ]) {
    await page.setContent(
      `<main><time>2026-09-27</time><input type="hidden" value="${field.value}"><input style="visibility:hidden" value="${field.value}"><div style="opacity:0"><textarea>${field.value}</textarea></div><select><option value="${field.value}">Public label</option></select></main>`,
    );
    await assertInternalPriorityFieldAbsent(page.locator("main"), field);
    for (const tag of ["input", "textarea"]) {
      const element = page.locator("main");
      await element.evaluate(
        (root, { tag, value }) => {
          const input = document.createElement(tag);
          input.setAttribute("readonly", "");
          if (
            input instanceof HTMLInputElement ||
            input instanceof HTMLTextAreaElement
          )
            input.value = value;
          input.id = "visible-internal";
          root.append(input);
        },
        { tag, value: field.value },
      );
      await expect(
        assertInternalPriorityFieldAbsent(element, field),
      ).rejects.toThrow();
      await page
        .locator("#visible-internal")
        .evaluate((input) => input.remove());
    }
  }
});
