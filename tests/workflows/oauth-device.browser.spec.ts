import { setTimeout as delay } from "node:timers/promises";
import { expect, test } from "@playwright/test";
import { z } from "zod";
import { openDatabase, setLocale, signIn } from "./setup";

test("keep approved device permissions on refresh and deny the next request", async ({
  page,
  request,
  baseURL,
}, testInfo) => {
  if (!baseURL) throw new Error("Expected a configured test origin");
  const chinese = testInfo.project.name === "mobile";
  const profilePath = "/api/account/profile";
  await signIn(page.request);
  await setLocale(page.request, chinese ? "zh-cn" : "en-us");
  const owner = await page.request.get(profilePath);
  await expect(owner).toBeOK();
  const { id } = z.object({ id: z.string().min(1) }).parse(await owner.json());

  // The terminal has a separate cookie jar and uses the CLI's discovery path.
  expect((await request.get(profilePath)).status()).toBe(401);
  const discovery = await request.get(
    "/.well-known/oauth-authorization-server/api/auth",
  );
  await expect(discovery).toBeOK();
  const endpoint = z.url().refine((url) => new URL(url).origin === baseURL);
  const metadata = z
    .object({
      registration_endpoint: endpoint,
      device_authorization_endpoint: endpoint,
      token_endpoint: endpoint,
      issuer: z.literal(`${baseURL}/api/auth`),
    })
    .parse(await discovery.json());
  const name = `life-ustc-cli ${crypto.randomUUID()}`;
  const grant = "urn:ietf:params:oauth:grant-type:device_code";
  const scopes = [
    "account.profile:read",
    "offline_access",
    "account.client-activity:read",
    "workspace.calendar-feed:read",
    "workspace.saved-item:write",
    "workspace.young-notification:read",
    "workspace.young-notification:write",
    "workspace.young-subscription:read",
    "workspace.young-subscription:write",
  ];
  const scope = scopes.join(" ");
  const registration = await request.post(metadata.registration_endpoint, {
    data: {
      application_type: "native",
      client_name: name,
      token_endpoint_auth_method: "none",
      grant_types: [grant, "refresh_token"],
      scope,
    },
  });
  await expect(registration).toBeOK();
  const { client_id } = z
    .object({
      client_id: z.string().min(1),
      client_secret: z.never().optional(),
      redirect_uris: z.tuple([]),
    })
    .parse(await registration.json());

  for (const { approve, button, title } of [
    {
      approve: true,
      button: chinese ? "批准" : "Approve",
      title: chinese ? "设备已批准" : "Device Approved",
    },
    {
      approve: false,
      button: chinese ? "拒绝" : "Deny",
      title: chinese ? "设备已拒绝" : "Device Denied",
    },
  ]) {
    const resource = metadata.issuer;
    const code = await request.post(metadata.device_authorization_endpoint, {
      form: { client_id, scope, resource },
    });
    await expect(code).toBeOK();
    const device = z
      .object({
        device_code: z.string().min(1),
        user_code: z.string().min(1),
        verification_uri_complete: endpoint,
        interval: z.number().int().positive(),
      })
      .parse(await code.json());
    const link = new URL(device.verification_uri_complete);
    expect(link.searchParams.get("code")).toBe(device.user_code);
    const form = {
      client_id,
      device_code: device.device_code,
      grant_type: grant,
      scope,
      resource,
    };
    let nextPoll = 0;
    if (approve) {
      const pending = await request.post(metadata.token_endpoint, { form });
      expect(pending.status()).toBe(400);
      expect(await pending.json()).toEqual({ error: "authorization_pending" });
      nextPoll = Date.now() + device.interval * 1000;
    }

    await page.goto(link.href);
    const main = page.getByRole("main");
    await expect(
      main.getByRole("heading", {
        name: chinese ? "批准设备访问" : "Approve device access",
      }),
    ).toBeVisible();
    await expect(main.getByText(name, { exact: true })).toBeVisible();
    const permissions = main.getByRole("listitem");
    await expect(permissions).toHaveCount(scopes.length + 1);
    await expect(permissions).toContainText([
      chinese
        ? "读取你的账户资料（邮箱还需要 email 权限）"
        : "Read your account profile (email also requires the email scope)",
      resource,
    ]);
    await main.getByRole("button", { name: button, exact: true }).click();
    await expect(main.getByRole("heading", { name: title })).toBeVisible();

    // Respect the advertised polling interval even when approval is fast.
    if (nextPoll > Date.now()) await delay(nextPoll - Date.now());
    const result = await request.post(metadata.token_endpoint, { form });
    if (!approve) {
      expect(result.status()).toBe(400);
      expect(await result.json()).toEqual({ error: "access_denied" });
      continue;
    }
    await expect(result).toBeOK();
    const token = z.object({
      access_token: z.string().min(1),
      refresh_token: z.string().min(1),
      token_type: z.literal("Bearer"),
      scope: z.string().min(1),
    });
    const checkAccess = async (issued: z.infer<typeof token>) => {
      expect(issued.scope.split(" ").sort()).toEqual(scopes.toSorted());
      const headers = { authorization: `Bearer ${issued.access_token}` };
      const profile = await request.get(profilePath, { headers });
      await expect(profile).toBeOK();
      expect(await profile.json()).toMatchObject({
        id,
        email: null,
        isAdmin: null,
      });
      const favorites = await request.get(
        "/api/workspace/saved-items?pageSize=1",
        {
          headers: {
            ...headers,
            accept: "application/vnd.life-ustc.favorites+json",
          },
        },
      );
      await expect(favorites).toBeOK();
      for (const path of [
        "/api/account/client-activity?limit=1",
        "/api/workspace/young-event-subscriptions?pageSize=1",
        "/api/workspace/young-organizer-subscriptions?pageSize=1",
        "/api/workspace/young-notifications?pageSize=1",
      ]) {
        await expect(await request.get(path, { headers })).toBeOK();
      }
    };
    let issued = token.parse(await result.json());
    await checkAccess(issued);
    // A second exchange exercises the permissions on the rotated refresh token.
    for (let rotation = 0; rotation < 2; rotation++) {
      const refresh = await request.post(metadata.token_endpoint, {
        form: {
          grant_type: "refresh_token",
          client_id,
          refresh_token: issued.refresh_token,
          resource,
          scope: issued.scope,
        },
      });
      await expect(refresh).toBeOK();
      const renewed = token.parse(await refresh.json());
      expect(renewed.refresh_token !== issued.refresh_token).toBe(true);
      await checkAccess(renewed);
      issued = renewed;
    }
    const replay = await request.post(metadata.token_endpoint, { form });
    expect(replay.status()).toBe(400);
    expect(await replay.json()).toEqual({ error: "invalid_grant" });
  }

  await test.step("reject device grants with missing stored permissions", async () => {
    const resource = metadata.issuer;
    const code = await request.post(metadata.device_authorization_endpoint, {
      form: { client_id, scope, resource },
    });
    await expect(code).toBeOK();
    const device = z
      .object({
        device_code: z.string().min(1),
        user_code: z.string().min(1),
        verification_uri_complete: endpoint,
      })
      .parse(await code.json());

    const db = await openDatabase();
    try {
      for (const permissions of [
        [null, scopes],
        [[resource], null],
      ]) {
        await db.query(
          `UPDATE "DeviceCode" SET "resources" = $2, "scopes" = $3, "status" = 'pending', "userId" = NULL
           WHERE "deviceCode" = $1`,
          [device.device_code, ...permissions],
        );

        await page.goto(device.verification_uri_complete);
        await expect(
          page.getByRole("heading", {
            name: chinese
              ? "设备验证未完成"
              : "Device verification could not be completed",
          }),
        ).toBeVisible();

        for (const decision of ["approve", "deny"]) {
          const result = await page.request.post(`/oauth/device?/${decision}`, {
            form: { userCode: device.user_code },
            headers: { origin: baseURL, accept: "text/html" },
            maxRedirects: 0,
          });
          expect(result.status()).toBe(303);
          expect(result.headers().location).toBe(
            "/oauth/device?result=error&reason=invalid_or_expired",
          );
        }
        const pending = await db.query(
          `SELECT "status", "userId" FROM "DeviceCode" WHERE "deviceCode" = $1`,
          [device.device_code],
        );
        expect(pending.rows).toEqual([{ status: "pending", userId: null }]);

        await db.query(
          `UPDATE "DeviceCode" SET "status" = 'approved', "userId" = $2 WHERE "deviceCode" = $1`,
          [device.device_code, id],
        );
        const redemption = await request.post(metadata.token_endpoint, {
          form: {
            client_id,
            device_code: device.device_code,
            grant_type: grant,
            resource,
          },
        });
        expect(redemption.status()).toBe(400);
        expect(await redemption.json()).toEqual({ error: "invalid_grant" });
      }
    } finally {
      try {
        await db.query(`DELETE FROM "DeviceCode" WHERE "deviceCode" = $1`, [
          device.device_code,
        ]);
      } finally {
        await db.end();
      }
    }
  });
});
