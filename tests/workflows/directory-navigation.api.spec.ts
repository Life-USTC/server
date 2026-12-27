import { expect, test } from "@playwright/test";

const signIn = "/api/auth/sign-in/email";
const login = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};
const bookmarks = "/api/workspace/saved-items";
const states = "/_internal/saved-items/states";

test("legacy navigation preserves filters for guests and signed-in readers", async ({
  request,
}) => {
  const entry = await request.get("/usage?from=footer", { maxRedirects: 0 });
  const alternate = await request.head("/usage/?from=footer", {
    maxRedirects: 0,
  });
  for (const response of [entry, alternate]) {
    expect(response.status()).toBe(308);
    expect(response.headers().location).toBe("/usage/mobile?from=footer");
  }

  for (const [source, target] of [
    ...["/", "/workspace"].flatMap((root) => [
      [`${root}?tab=bus&from=1&to=6`, "/catalog/bus?from=1&to=6"],
      [
        `${root}?tab=notifications&unread=true`,
        "/workspace/notifications?unread=true",
      ],
      [`${root}?tab=links`, "/catalog/links"],
    ]),
    [
      "/workspace/subscriptions?calendarLink=1",
      "/catalog/sections?list=saved&calendarLink=1",
    ],
    [
      "/workspace/subscriptions/sections?list=saved&search=IS3003",
      "/catalog/sections?list=saved&search=IS3003",
    ],
    [
      "/workspace/subscriptions/activities?view=events&page=2",
      "/activities?list=saved&page=2&include=organizers",
    ],
    [
      "/workspace/subscriptions/activities?manage=organizers&page=9&organizerPage=3",
      "/catalog/young-organizers?list=saved&page=3",
    ],
    [
      "/workspace/subscriptions/activities?view=notifications&unread=true",
      "/workspace/notifications?unread=true",
    ],
    [
      "/catalog/young-events/organizers?search=abc&page=2",
      "/catalog/young-organizers?search=abc&page=2",
    ],
    [
      "/catalog/young-events/organizers/school%3Aabc%2525?search=test",
      "/catalog/young-organizers/school%3Aabc%2525?search=test",
    ],
  ]) {
    const response = await request.get(source, { maxRedirects: 0 });
    expect(response.status(), source).toBe(308);
    expect(response.headers().location, source).toBe(target);
  }

  const guestInbox = await request.get("/workspace/notifications", {
    maxRedirects: 0,
  });
  expect(guestInbox.status()).toBe(303);
  expect(guestInbox.headers().location).toContain("/account/sign-in");
  await expect(await request.post(signIn, login)).toBeOK();
  const oldBookmark = await request.get(
    "/workspace/subscriptions/activities?view=notifications&unread=true&page=2",
    { maxRedirects: 0 },
  );
  expect(oldBookmark.status()).toBe(308);
  expect(oldBookmark.headers().location).toBe(
    "/workspace/notifications?unread=true&page=2",
  );

  for (const [view, path] of [
    ["recurring", "/workspace/reminders"],
    ["keywords", "/workspace/notice-keywords"],
  ]) {
    const response = await request.get(
      `/workspace/notifications?view=${view}&page=2`,
      { maxRedirects: 0 },
    );
    expect(response.status(), view).toBe(308);
    expect(response.headers().location, view).toBe(`${path}?page=2`);
  }
});

test("private directories require sign-in, skip shared caches and reject ambiguous relationships", async ({
  request,
  baseURL,
}) => {
  for (const [source, target] of [
    [
      "/catalog/sections?list=joined&kind=auditor&groupBy=teacher",
      "/catalog/sections?list=saved&kind=auditor&groupBy=teacher",
    ],
    [
      "/catalog/teachers?sections.list=joined&list=saved",
      "/catalog/teachers?sections.list=saved&list=saved",
    ],
    [
      "/catalog/young-events?list=tracked&search=music",
      "/catalog/young-events?list=saved&search=music&include=organizers",
    ],
    [
      "/catalog/young-organizers?list=following&page=2",
      "/catalog/young-organizers?list=saved&page=2",
    ],
  ]) {
    const legacy = await request.get(source, { maxRedirects: 0 });
    expect(legacy.status(), source).toBe(303);
    expect(legacy.headers().location).toBe(target);
    expect(legacy.headers()["cache-control"]).toContain("no-store");
  }
  const directories = [
    "/catalog/sections?list=saved&groupBy=teacher&search=IS3003",
    "/catalog/teachers?sections.list=saved&sections.semesterJwId=9900001&search=Lin",
    "/catalog/teachers?list=saved",
    "/catalog/courses?list=saved",
    "/catalog/young-events?list=saved&include=organizers",
    "/activities?list=saved",
    "/activities?list=saved&include=organizers",
    "/catalog/young-organizers?list=saved",
    "/search?list=saved&type=room",
    "/catalog/links?list=pinned",
    "/news?list=saved",
    "/notices?list=saved",
    "/search?list=saved&q=IS3003&type=section",
  ];
  for (const path of directories) {
    const guest = await request.get(path, { maxRedirects: 0 });
    expect(guest.status(), path).toBe(303);
    const signInPage = new URL(guest.headers().location, baseURL);
    expect(signInPage.pathname).toBe("/account/sign-in");
    expect(signInPage.searchParams.get("callbackUrl")).toBe(path);
    expect(guest.headers()["cache-control"]).not.toContain("public");
  }
  await expect(await request.post(signIn, login)).toBeOK();
  for (const path of directories) {
    for (const address of [path, path.replace("?", "/__data.json?")]) {
      const response = await request.get(address, { maxRedirects: 0 });
      await expect(response, address).toBeOK();
      expect(response.headers()["cache-control"], address).toContain(
        "no-store",
      );
      expect(response.headers()["cache-control"], address).toContain("private");
      if (address.includes("__data.json"))
        expect((await response.json()).type).toBe("data");
    }
  }
  const overflow = await request.get(
    "/catalog/sections?list=saved&groupBy=teacher&page=999",
    { maxRedirects: 0 },
  );
  expect(overflow.status()).toBe(303);
  expect(overflow.headers().location).toBe(
    "/catalog/sections?list=saved&groupBy=teacher&page=1",
  );
  for (const path of [
    "/catalog/sections?list=saved&list=joined",
    "/catalog/young-events?list=tracked&include=other",
    "/catalog/young-events?list=saved&include=organizers&include=organizers",
    "/catalog/young-organizers?list=saved&include=organizers",
    "/catalog/teachers?sections.list=tracked",
    "/catalog/teachers?sections.list=saved&sections.list=joined",
    "/catalog/courses?sections.list=saved",
    "/news?list=joined",
    "/catalog/_data/sections?list=joined",
    "/catalog/links?list=saved",
    "/search?list=saved&type=wrong",
  ]) {
    const result = await request.get(path);
    expect(result.status(), path).toBe(400);
    expect(result.headers()["cache-control"], path).toContain("no-store");
  }
});

test("related teachers match a single saved section, with independent teacher and viewer filters", async ({
  request,
  playwright,
  baseURL,
}) => {
  const data = [
    { type: "section", id: "9902001" },
    { type: "teacher", id: "1" },
  ];
  expect((await request.post(states, { data })).status()).toBe(401);
  const auth = await request.post(signIn, login);
  await expect(auth).toBeOK();
  const owner = (await auth.json()).user.id;
  const second = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  const section = `${bookmarks}/section/9902001`;
  const teacher = `${bookmarks}/teacher/1`;
  const related =
    "/catalog/teachers?sections.list=saved&sections.sectionCode=IS3003.01&search=Lin";
  const current = `${related}&sections.semesterJwId=9900001`;
  try {
    await expect(
      await second.post(signIn, {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    await expect(await request.put(section)).toBeOK();
    const personal = await request.post(states, {
      data,
      headers: { "x-life-expected-viewer": owner },
    });
    await expect(personal).toBeOK();
    expect(personal.headers()["cache-control"]).toContain("no-store");
    expect(await personal.json()).toEqual([
      { ...data[0], saved: true, joined: true },
      { ...data[1], saved: false, joined: false },
    ]);
    expect(
      (
        await second.post(states, {
          data,
          headers: { "x-life-expected-viewer": owner },
        })
      ).status(),
    ).toBe(409);
    expect(
      (await request.post(states, { data: Array(101).fill(data[0]) })).status(),
    ).toBe(400);
    for (const [client, path, found] of [
      [request, current, true],
      [request, `${related}&sections.semesterJwId=9900000`, false],
      [request, `${related}&sections.search=MATH2001`, false],
      [request, `${current}&list=saved`, false],
      [second, current, false],
      [request, "/catalog/teachers?list=saved", false],
    ] as const) {
      const html = await client.get(path);
      await expect(html).toBeOK();
      expect(
        (await html.text()).includes('href="/catalog/teachers/1"'),
        path,
      ).toBe(found);
    }
    await expect(await request.put(teacher)).toBeOK();
    expect(await (await request.get(`${current}&list=saved`)).text()).toContain(
      'href="/catalog/teachers/1"',
    );
    await expect(await request.delete(section)).toBeOK();
    expect(await (await request.get(current)).text()).not.toContain(
      'href="/catalog/teachers/1"',
    );
    expect(
      await (await request.get("/catalog/teachers?list=saved")).text(),
    ).toContain('href="/catalog/teachers/1"');
  } finally {
    await request.delete(teacher);
    await request.put(section);
    await second.dispose();
  }
});
