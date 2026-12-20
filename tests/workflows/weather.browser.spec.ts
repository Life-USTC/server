import { expect, test } from "@playwright/test";

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });

test("campus weather recovers from a cold cache without substituting another day's forecast", async ({
  page,
  isMobile,
}) => {
  // Use the preview's isolated local KV, including when the visitor retries on Home.
  const { getPlatformProxy } = await import("wrangler");
  const worker = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
  const weather = worker.env.PUBLIC_CACHE;
  const main = "weather:ustc-main:v2";
  const gaoxin = "weather:ustc-gaoxin:v2";
  const clearWeather = () =>
    Promise.all([weather.delete(main), weather.delete(gaoxin)]);
  try {
    // A navigation workflow can have opened /catalog/weather in this preview.
    await clearWeather();
    await page.goto("/");
    const home = page.locator("[data-home-panel=weather]");
    const retry = home.getByRole("button", { name: "Retry weather" });
    await expect(retry).toBeVisible();

    const now = Date.now();
    const hour = 3_600_000;
    const next = new Date(now + 48 * hour).toISOString().slice(0, 10);
    const cached = {
      location: { key: "ustc-main", name: "本部", adcode: "340100" },
      providers: ["open-meteo"],
      fetchedAt: new Date(now).toISOString(),
      current: {
        temperature: null,
        condition: { text: "未知", icon: "unknown" },
      },
      hourly: [-1, 1, 4, 25].map((offset, i) => ({
        at: new Date(now + offset * hour).toISOString(),
        temperature: i - 1,
        precipitationProbability: i * 10,
      })),
      daily: [{ date: next, temperatureLow: -1, temperatureHigh: 8 }],
      alerts: [
        {
          title: "Campus notice",
          level: "Blue",
          content: "Example forecast notice.",
        },
      ],
      extensions: { openMeteo: { providerField: "preserved-only-in-api" } },
    };
    await weather.put(main, JSON.stringify(cached));
    await weather.put(
      gaoxin,
      JSON.stringify({
        ...cached,
        alerts: [],
        location: { key: "ustc-gaoxin", name: "高新校区", adcode: "340104" },
        current: {
          source: "open-meteo",
          temperature: 0,
          condition: { text: "晴", icon: "wmo-0" },
        },
      }),
    );
    await retry.click();
    await expect(home).toContainText("Main campus");
    await expect(home).toContainText("Gaoxin campus");
    await expect(home).toContainText("Clear");
    await expect(home).not.toContainText("Today");
    await expect(retry).toHaveCount(0);

    await home.getByRole("link", { name: "Weather details" }).click();
    await expect(
      page.getByRole("heading", { name: "Campus Weather" }),
    ).toBeVisible();
    const content = page.getByRole("main");
    await expect(content.getByText("No current reading")).toBeVisible();
    await expect(
      content.getByRole("alert", { name: "Weather alerts" }),
    ).toContainText("Example forecast notice.");
    const document = await page.request.get("/catalog/weather");
    await expect(document).toBeOK();
    expect(await document.text()).not.toContain("preserved-only-in-api");
    await expect(content.getByText("Today", { exact: true })).toHaveCount(0);
    const forecast = content.getByRole("slider", {
      name: "Main campus Next 24 hours",
    });
    await expect(forecast).toHaveAttribute("aria-valuemax", "1");
    await forecast.press("Home");
    await expect(forecast).toHaveAttribute("aria-valuetext", /0°C.*10%/);
    await forecast.press("End");
    await expect(forecast).toHaveAttribute("aria-valuetext", /1°C.*20%/);
    await forecast.press("Escape");
    await expect(content.getByRole("tooltip")).toHaveCount(0);
    if (isMobile) await content.getByRole("tab", { name: "Gaoxin" }).click();
    await expect(
      content
        .getByRole("region", { name: "Current conditions" })
        .getByText("0°", { exact: true }),
    ).toBeVisible();
    await expect(content.getByText("Modeled estimate")).toBeVisible();

    const api = await page.request.get("/api/catalog/weather");
    await expect(api).toBeOK();
    expect(await api.json()).toMatchObject({
      ...cached,
      hourly: cached.hourly.slice(1, 3),
    });
    expect(await weather.get(main, "json")).toEqual(cached);
    // Campus snapshots must never share the private calendar namespace.
    expect(await worker.env.CALENDAR_EXPORTS.get(main)).toBeNull();
    expect(await worker.env.CALENDAR_EXPORTS.get(gaoxin)).toBeNull();
  } finally {
    await clearWeather();
    await worker.dispose();
  }
});
