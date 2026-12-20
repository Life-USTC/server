import { expect, test } from "@playwright/test";
import { Client } from "pg";

test("published service is live without importing, enabling or replacing any archived rows", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const versions =
      'SELECT id, key, "isEnabled", checksum FROM "BusScheduleVersion" ORDER BY id';
    const before = (await db.query(versions)).rows;
    expect(before).toEqual([
      expect.objectContaining({
        key: "static-bus-structured",
        isEnabled: true,
      }),
    ]);
    const root = "/api/catalog/bus/calendar";
    for (const [serviceDate, season, kind, count] of [
      ["2026-08-05", "summer", "regular", null],
      ["2026-10-01", "term", "holiday", null],
      ["2026-12-21", "term", "regular", 129],
      ["2027-01-16", null, null, 0],
    ] as const) {
      const response = await request.get(root, { params: { serviceDate } });
      await expect(response).toBeOK();
      const result = await response.json();
      expect(result).toMatchObject({
        version: { key: "hefei-2026-12-21" },
        availableVersions: [{ key: "hefei-2026-12-21" }],
        service: {
          date: serviceDate,
          season,
          kind,
          status: count === 0 ? "unpublished" : "scheduled",
        },
      });
      if (count !== null) expect(result.trips).toHaveLength(count);
      if (!season) expect(result.routes).toEqual([]);
      if (kind === "holiday")
        expect(result.service.tables).toContainEqual(
          expect.objectContaining({ pattern: "off", routeIds: [16, 17] }),
        );
    }
    const unknown = await request.get(root, {
      params: { serviceDate: "2026-12-21", versionKey: "not-published" },
    });
    expect(unknown.status()).toBe(404);

    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    expect((await request.get("/admin/bus")).status()).toBe(404);
    for (const action of ["importStatic", "activateVersion", "deleteVersion"]) {
      const response = await request.post(`/admin/bus?/${action}`, {
        headers: { accept: "application/json", "x-sveltekit-action": "true" },
        form: { id: before[0].id, checksum: before[0].checksum },
      });
      expect([404, 405]).toContain(response.status());
    }
    expect((await db.query(versions)).rows).toEqual(before);
    const grants = await db.query(`
      SELECT has_table_privilege('life_ustc_runtime', '"BusScheduleVersion"', 'INSERT, UPDATE, DELETE') AS versions,
             has_table_privilege('life_ustc_runtime', '"BusTrip"', 'INSERT, UPDATE, DELETE') AS trips`);
    expect(grants.rows).toEqual([{ versions: false, trips: false }]);
  } finally {
    await db.end();
  }
});

test("a rider can save newly published stops, but cannot register arbitrary IDs", async ({
  request,
}) => {
  const url = "/api/workspace/bus-preferences";
  const preference = {
    preferredOriginCampusId: 9,
    preferredDestinationCampusId: 8,
    showDepartedTrips: false,
  };
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const previous = (await (await request.get(url)).json()).preference;
  try {
    const saved = await request.post(url, { data: preference });
    await expect(saved).toBeOK();
    expect(await saved.json()).toEqual({ preference });
    for (const field of [
      "preferredOriginCampusId",
      "preferredDestinationCampusId",
    ]) {
      const invalid = await request.post(url, {
        data: { ...preference, [field]: 99999 },
      });
      expect(invalid.status()).toBe(400);
    }
    expect(await (await request.get(url)).json()).toEqual({ preference });
  } finally {
    await expect(await request.post(url, { data: previous })).toBeOK();
  }
});

test("the public catalog is read-only while personal journey permissions remain available", async ({
  request,
  baseURL,
}) => {
  for (const path of [
    "/.well-known/oauth-authorization-server/api/auth",
    "/api/auth/.well-known/openid-configuration",
    "/.well-known/openid-configuration/api/auth",
    "/.well-known/oauth-protected-resource/api/mcp",
    "/.well-known/oauth-protected-resource/api/graphql",
  ]) {
    const response = await request.get(path);
    await expect(response).toBeOK();
    const { scopes_supported: scopes } = await response.json();
    expect(scopes).toContain("catalog.bus:read");
    expect(scopes).not.toContain("catalog.bus:write");
    expect(scopes).toContain("workspace.bus-preferences:write");
  }
  const response = await request.post("/api/auth/oauth2/register", {
    data: {
      application_type: "native",
      client_name: "Shuttle permission check",
      redirect_uris: [`${baseURL}/`],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: "catalog.bus:write",
    },
  });
  expect(response.status()).toBe(400);
  expect(await response.json()).not.toHaveProperty("client_id");
});
