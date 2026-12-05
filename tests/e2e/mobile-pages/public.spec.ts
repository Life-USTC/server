import { test } from "../utils/personal-preferences-fixture";
import { expectHealthyMobileRoute } from "./route-health";

for (const [path, domain] of [
  ["/search", "Search"],
  ["/terms", "Site"],
  ["/account/sign-in", "Account"],
]) {
  test(path, { tag: `@${domain}/Web` }, async ({ page, preferenceFlow }) => {
    await preferenceFlow.run(() => expectHealthyMobileRoute(page, path));
  });
}
