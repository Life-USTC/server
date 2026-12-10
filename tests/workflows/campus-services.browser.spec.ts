import { expect, test } from "@playwright/test";

test.use({ locale: "en-US" });

test("school services are searchable and resolve to their official destinations", async ({
  page,
  request,
}) => {
  const serviceSlugs = [
    "classroom-availability",
    "campus-payments",
    "teaching-evaluation",
    "union-ticketing",
    "learning-resources",
    "meeting-services",
    "electronic-signature",
    "library-catalog",
    "gaoxin-study-room-booking",
    "campus-map",
    "visitor-entry",
  ];
  const visitorEntryUrl =
    "https://id.ustc.edu.cn/cas/login?service=https%3A%2F%2Fbwcqyrx.ustc.edu.cn%2Fweixin%2Fvalidate";
  for (const [locale, title] of [
    ["zh-cn", "亲友入校"],
    ["en-us", "Visitor Entry"],
  ]) {
    const response = await request.get(`/api/catalog/links?locale=${locale}`);
    await expect(response).toBeOK();
    const { links } = await response.json();
    expect(links).toEqual(
      expect.arrayContaining(
        serviceSlugs.map((slug) => expect.objectContaining({ slug })),
      ),
    );
    expect(links).toContainEqual(
      expect.objectContaining({
        slug: "visitor-entry",
        title,
        url: visitorEntryUrl,
      }),
    );
  }

  const resolve = "/api/catalog/links/resolve?slug=visitor-entry";
  const redirect = await request.get(resolve, { maxRedirects: 0 });
  expect(redirect.status()).toBe(307);
  expect(redirect.headers().location).toBe(visitorEntryUrl);

  await page.goto("/catalog/links");
  const main = page.getByRole("main");
  await main.getByRole("searchbox").fill("Visitor Entry");
  await main
    .getByRole("button", { name: "Apply filters", exact: true })
    .click();
  await expect(
    main.getByRole("link", { name: /^Visitor Entry/ }),
  ).toHaveAttribute("href", resolve);
  await expect(
    main.getByRole("link", { name: /^Academic Affairs System/ }),
  ).toHaveCount(0);
});

test("room and shuttle directories link to school services", async ({
  page,
}) => {
  await page.goto("/catalog/rooms");
  const main = page.getByRole("main");
  await expect(
    main.getByRole("link", { name: "Free Classrooms", exact: true }),
  ).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=classroom-availability",
  );
  const campusMap = main.getByRole("link", { name: "Campus Map", exact: true });
  await expect(campusMap).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=campus-map",
  );

  await page.goto("/catalog/bus");
  await expect(campusMap).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=campus-map",
  );
});

test("activities with an official ticket URL show the ticketing action", async ({
  page,
}) => {
  await page.goto("/catalog/young-events/dev-scenario-young-event");
  const main = page.getByRole("main");
  const ticketing = main.getByRole("link", {
    name: "Union Ticketing",
    exact: true,
  });
  await expect(ticketing).toHaveAttribute(
    "href",
    "/api/catalog/links/resolve?slug=union-ticketing",
  );
  await expect(
    main.getByRole("link", { name: "Register", exact: true }),
  ).toHaveAttribute("href", "https://young.ustc.edu.cn");

  await page.goto("/catalog/young-events/dev-scenario-young-event-ended");
  await expect(ticketing).toHaveCount(0);
});
