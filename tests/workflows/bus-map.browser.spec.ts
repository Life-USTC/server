import { expect, test } from "@playwright/test";

test("a journey and the full transit map preserve campus directions", async ({
  page,
}) => {
  // The live map uses today's service in Hefei, including holiday suspensions.
  const serviceDate = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const response = await page.request.get("/api/catalog/bus/calendar", {
    params: { serviceDate },
    headers: { "Accept-Language": "en-US" },
  });
  expect(response.ok()).toBe(true);
  const {
    campuses,
    trips,
  }: {
    campuses: {
      id: number;
      namePrimary: string;
      longitude: number;
      latitude: number;
    }[];
    trips: { stopTimes: { campusId: number }[] }[];
  } = await response.json();

  const map = page.getByRole("img", { name: "Life@USTC transit map" });
  if (!trips.length) {
    await page.goto("/catalog/bus/map");
    await expect(page.getByText("No schedule data available.")).toBeVisible();
    await expect(map).toHaveCount(0);
    return;
  }

  const itineraries = trips.map(({ stopTimes }) =>
    stopTimes.map((s) => s.campusId),
  );
  const longest = itineraries.reduce((a, b) => (a.length >= b.length ? a : b));
  const from = longest[0];
  const to = longest[longest.length - 1];
  const focused = itineraries.filter(
    (stops) =>
      stops.includes(from) && stops.indexOf(from) < stops.lastIndexOf(to),
  );
  await page.goto(`/catalog/bus/map?from=${from}&to=${to}`);
  await expect(map).toBeVisible();
  await expect(page.getByText(/North is up/)).toBeVisible();
  const showAll = page.getByRole("button", { name: "All routes" });
  await expect(showAll).toHaveAttribute("aria-pressed", "false");

  for (const routes of [focused, itineraries]) {
    if (routes === itineraries) {
      await showAll.click();
      await expect(showAll).toHaveAttribute("aria-pressed", "true");
    }
    const served = new Set(routes.flat());
    const expected = campuses.filter((c) => served.has(c.id));
    const labels = map.locator("text[data-campus-label]");
    await expect(labels).toHaveCount(expected.length);
    const rendered = await labels.evaluateAll((elements) =>
      elements.map((label) => {
        const circle = label.parentElement?.querySelector("circle");
        if (!circle) throw new Error("Missing station marker");
        const box = label.getBoundingClientRect();
        const frame = circle.ownerSVGElement?.getBoundingClientRect();
        return {
          name: label.textContent?.trim(),
          x: circle.cx.baseVal.value,
          y: circle.cy.baseVal.value,
          height: box.height,
          clear: elements.every((other) => {
            const marker = other.parentElement?.querySelector("circle");
            if (!marker) return false;
            const neighbors = other === label ? [marker] : [marker, other];
            return neighbors.every((element) => {
              const rect = element.getBoundingClientRect();
              return (
                box.right <= rect.left ||
                box.left >= rect.right ||
                box.bottom <= rect.top ||
                box.top >= rect.bottom
              );
            });
          }),
          inside:
            frame &&
            box.left >= frame.left &&
            box.top >= frame.top &&
            box.right <= frame.right &&
            box.bottom <= frame.bottom,
        };
      }),
    );
    const points = expected.map((campus) => {
      const point = rendered.find((p) => p.name === campus.namePrimary);
      if (!point) throw new Error(`No marker for ${campus.namePrimary}`);
      expect(point.inside, campus.namePrimary).toBe(true);
      expect(point.clear, campus.namePrimary).toBe(true);
      expect(point.height).toBeGreaterThanOrEqual(10);
      return { ...campus, ...point };
    });
    for (const [i, a] of points.entries()) {
      for (const b of points.slice(i + 1)) {
        const pair = `${a.name} and ${b.name}`;
        expect(Math.sign(a.x - b.x), pair).toBe(
          Math.sign(a.longitude - b.longitude),
        );
        expect(Math.sign(a.y - b.y), pair).toBe(
          Math.sign(b.latitude - a.latitude),
        );
      }
    }
    const east = points.find((p) => p.id === 1);
    const west = points.find((p) => p.id === 2);
    const north = points.find((p) => p.id === 3);
    if (east && west)
      expect(Math.abs(east.y - west.y)).toBeLessThan(
        Math.abs(east.x - west.x) * 0.15,
      );
    if (east && north)
      expect(Math.abs(east.x - north.x)).toBeLessThan(
        Math.abs(east.y - north.y) * 0.15,
      );
  }
});

test("the map pauses background requests and resumes with one scoped refresh", async ({
  page,
}) => {
  await page.clock.install();
  await page.goto("/catalog/bus/map");
  const refresh = page.getByRole("button", { name: "Refresh", exact: true });
  await expect(refresh).toBeVisible();

  const requests: URL[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/catalog/bus/map/__data.json") requests.push(url);
  });
  const setHidden = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, "hidden", {
        configurable: true,
        value,
      });
      document.dispatchEvent(new Event("visibilitychange"));
    }, hidden);

  await setHidden(true);
  await page.clock.fastForward(10 * 60_000);
  expect(requests).toHaveLength(0);
  const resumed = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === "/catalog/bus/map/__data.json",
  );
  await setHidden(false);
  expect((await resumed).ok()).toBe(true);
  expect(requests).toHaveLength(1);
  // SvelteKit uses a bit per route node. Only the leaf should rerun.
  expect(requests[0].searchParams.get("x-sveltekit-invalidated")).toMatch(
    /^0+1$/,
  );
  await refresh.click();
  await expect.poll(() => requests.length).toBe(2);
});
