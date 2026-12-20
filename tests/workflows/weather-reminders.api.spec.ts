import { expect, test } from "@playwright/test";
import { Client } from "pg";

const settings = "/api/workspace/weather-reminders";
const inbox = "/api/workspace/notifications";
const rich = {
  headers: { Accept: "application/vnd.life-ustc.qq-notifications+json" },
};
const delivery = `${inbox}/qq`;

test("one platform forecast and observed transitions feed the inbox and only the current opt-in QQ delivery", async ({
  request,
  baseURL,
  playwright,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  expect((await request.get(settings)).status()).toBe(401);
  const signed = await request.post("/api/auth/sign-in/email", {
    data: { email: "dev-user@debug.local", password: "dev-debug-password" },
  });
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  await expect(
    await other.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const { getPlatformProxy } = await import("wrangler");
  const worker = await getPlatformProxy<Cloudflare.Env>({
    configPath: "wrangler.dev.jsonc",
    remoteBindings: false,
    persist: { path: ".agent-work/playwright/v3" },
  });
  const cache = worker.env.PUBLIC_CACHE;
  const main = "weather:ustc-main:v2";
  const gaoxin = "weather:ustc-gaoxin:v2";
  const now = Date.now();
  const snapshot = (minutes: number, text: string, source = "amap") => ({
    location: { key: "ustc-main", name: "本部", adcode: "340100" },
    providers: [source],
    fetchedAt: new Date(now).toISOString(),
    current: {
      source,
      observedAt: new Date(now - minutes * 60_000).toISOString(),
      temperature: 15,
      condition: { text, icon: "cloud" },
    },
    hourly: [],
    daily: [],
    alerts: [],
    extensions: { amap: { privateBlob: true } },
  });
  const sweep = () =>
    request.get("/__scheduled", { params: { cron: "* * * * *" } });
  const weather = async (path: string) => {
    const response = await request.get(path, path === delivery ? rich : {});
    if (path === delivery) {
      expect(response.headers()["content-type"]).toBe(rich.headers.Accept);
      expect(response.headers().vary).toContain("Accept");
    }
    await expect(response).toBeOK();
    return (await response.json()).data.filter((item: { kind: string }) =>
      item.kind.startsWith("weather_"),
    );
  };
  await db.connect();
  try {
    const response = await request.get(settings);
    await expect(response).toBeOK();
    expect(response.headers()["cache-control"]).toContain("no-store");
    const initial = await response.json();
    expect(initial).toEqual({
      version: 0,
      dailyEnabled: false,
      dailyQQ: false,
      dailyCampus: "both",
      dailyTime: "07:00",
      rainEnabled: false,
      rainQQ: false,
      rainCampus: "ustc-main",
    });
    for (const patch of [
      { dailyQQ: true },
      { rainQQ: true },
      { dailyTime: "24:00" },
      { rainCampus: "both" },
      { userId: user.id },
    ])
      expect(
        (
          await request.put(settings, { data: { ...initial, ...patch } })
        ).status(),
      ).toBe(400);
    const rule = {
      ...initial,
      dailyEnabled: true,
      dailyQQ: true,
      rainEnabled: true,
      rainQQ: true,
    };
    const saved = await request.put(settings, { data: rule });
    await expect(saved).toBeOK();
    expect(await saved.json()).toEqual({ ...rule, version: 1 });
    expect((await request.put(settings, { data: rule })).status()).toBe(409);
    expect(await (await other.get(settings)).json()).toEqual(initial);
    expect(
      (await (await request.get(delivery, rich)).json()).nextReminderAt,
    ).toBeTruthy();
    await cache.put(main, JSON.stringify(snapshot(40, "晴")));
    await cache.put(
      gaoxin,
      JSON.stringify({
        ...snapshot(40, "阴"),
        location: { key: "ustc-gaoxin", name: "高新校区", adcode: "340104" },
      }),
    );
    const dueDaily = async () =>
      db.query(
        'UPDATE "WeatherReminder" SET "dailyNextAt"=now() AT TIME ZONE \'UTC\' WHERE "userId"=$1',
        [user.id],
      );
    await dueDaily();
    for (const result of await Promise.all([sweep(), sweep()]))
      await expect(result).toBeOK();
    const [daily] = await weather(inbox);
    expect(daily).toMatchObject({
      kind: "weather_daily",
      href: "/catalog/weather",
      readAt: null,
    });
    expect(daily.body).toContain("本部");
    expect(daily.body).toContain("高新校区");
    expect(daily).not.toHaveProperty("weather");
    for (const Accept of [
      "application/json",
      "*/*",
      `${rich.headers.Accept};q=0`,
      `${rich.headers.Accept};q=0.5, application/json`,
    ]) {
      const legacy = await request.get(delivery, { headers: { Accept } });
      await expect(legacy).toBeOK();
      expect(legacy.headers()["content-type"]).toBe("application/json");
      const page = await legacy.json();
      expect(page.nextReminderAt).toBeNull();
      expect(JSON.stringify(page)).not.toContain(daily.id);
    }
    const deliveries = await weather(delivery);
    expect(deliveries).toHaveLength(1);
    expect(deliveries[0].id).toBe(daily.id);
    expect(deliveries[0].weather).toHaveLength(2);
    expect(deliveries[0].weather[0].extensions).toEqual({});
    expect(JSON.stringify(deliveries)).not.toContain("privateBlob");
    expect(
      (await (await other.get(delivery, rich)).json()).data,
    ).not.toContainEqual(expect.objectContaining({ id: daily.id }));
    const observe = async (minutes: number, text: string, source = "amap") => {
      await cache.put(main, JSON.stringify(snapshot(minutes, text, source)));
      await db.query(
        'UPDATE "WeatherReminder" SET "rainNextAt"=now() AT TIME ZONE \'UTC\' WHERE "userId"=$1',
        [user.id],
      );
      await expect(await sweep()).toBeOK();
    };
    await observe(34, "雨", "open-meteo");
    await observe(30, "小雨");
    await observe(90, "晴");
    await observe(20, "晴");
    await observe(21, "小雨");
    expect(await weather(inbox)).toHaveLength(1);
    await observe(15, "小雨");
    const first = (await weather(inbox)).find(
      (item: { kind: string }) => item.kind === "weather_rain_start",
    );
    expect(first.body).toContain("开始下雨");
    expect(await weather(delivery)).toHaveLength(2);
    await expect(
      await request.put(settings, {
        data: { ...rule, version: 1, dailyQQ: false },
      }),
    ).toBeOK();
    expect(await weather(delivery)).toMatchObject([{ id: first.id }]);
    await observe(10, "多云");
    const [stop] = await weather(delivery);
    expect(stop.kind).toBe("weather_rain_stop");
    expect(await weather(delivery)).toHaveLength(1);
    await expect(
      await request.post(`${inbox}/${encodeURIComponent(stop.id)}/read`),
    ).toBeOK();
    expect(await weather(delivery)).toHaveLength(0);
    await expect(
      await request.put(settings, {
        data: { ...rule, version: 2, dailyTime: "16:30" },
      }),
    ).toBeOK();
    await dueDaily();
    await expect(await sweep()).toBeOK();
    expect(await weather(delivery)).toHaveLength(0);
    expect(
      (await weather(inbox)).filter(
        (item: { kind: string }) => item.kind === "weather_daily",
      ),
    ).toMatchObject([{ id: daily.id }]);
    await expect(
      await request.put(settings, { data: { ...initial, version: 3 } }),
    ).toBeOK();
    expect(
      (await (await request.get(delivery, rich)).json()).nextReminderAt,
    ).toBeNull();
    const roles = await db.query(`SELECT
      has_table_privilege('life_ustc_maintenance_runtime','"WeatherReminder"','SELECT') AS maintenance,
      has_function_privilege('life_ustc_runtime','public.list_due_weather_recipients(text,integer,timestamp)','EXECUTE') AS discovery`);
    expect(roles.rows).toEqual([{ maintenance: false, discovery: false }]);
  } finally {
    await db.query('DELETE FROM "WeatherReminder" WHERE "userId"=$1', [
      user.id,
    ]);
    await db.query(
      'DELETE FROM "CampusNotification" WHERE "userId"=$1 AND kind LIKE \'weather_%\'',
      [user.id],
    );
    await db.end();
    await cache.delete(main);
    await cache.delete(gaoxin);
    await worker.dispose();
    await other.dispose();
  }
});
