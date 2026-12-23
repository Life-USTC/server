import { randomInt, randomUUID } from "node:crypto";
import {
  Client as McpClient,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

const listing = "/api/workspace/saved-items";
const login = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};

const emptyAccount = {
  data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
};

test("favorites are private, idempotent and share class membership and event reminders", async ({
  request,
  playwright,
  baseURL,
}) => {
  const section = `${listing}/section/9902002`,
    course = `${listing}/course/9901002`,
    event = `${listing}/event/dev-scenario-young-event`;
  const paths = [section, course, event];
  for (const response of [
    await request.get(listing),
    await request.put(section),
    await request.delete(section),
    await request.get(section),
  ])
    expect(response.status()).toBe(401);
  await expect(
    await request.post("/api/auth/sign-in/email", emptyAccount),
  ).toBeOK();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    await expect(await other.post("/api/auth/sign-in/email", login)).toBeOK();
    const classes = "/api/workspace/subscriptions/current";
    const activities = "/api/workspace/young-event-subscriptions";
    const previousClasses = await (await request.get(classes)).json();
    const previousActivities = await (await request.get(activities)).json();
    for (const query of [
      "?type=unknown",
      "?page=0",
      "?pageSize=101",
      "?type=section&type=course",
      "?userId=another",
      "?search=%00",
    ]) {
      expect((await request.get(listing + query)).status()).toBe(400);
    }
    for (const target of [
      "/section/0",
      "/teacher/2147483648",
      "/course/12x",
      "/section/01",
      "/other/10",
      "/room/not_valid",
    ]) {
      expect((await request.get(listing + target)).status()).toBe(400);
    }
    expect((await request.put(`${listing}/section/2147483647`)).status()).toBe(
      404,
    );
    expect(
      (
        await request.put(section, {
          headers: { "x-life-expected-viewer": "previous" },
        })
      ).status(),
    ).toBe(409);
    const state = { type: "section", id: "9902002", saved: true };
    const [first, retry] = await Promise.all([
      request.put(section),
      request.put(section),
    ]);
    for (const response of [first, retry, await request.get(section)]) {
      await expect(response).toBeOK();
      expect(response.headers()["cache-control"]).toContain("no-store");
      expect(await response.json()).toEqual(state);
    }
    const page = await request.get(listing);
    expect(page.headers()["cache-control"]).toContain("private");
    const before = await page.json();
    expect(before.pagination.total).toBe(1);
    expect(before.data[0]).toMatchObject({
      id: "9902002",
      type: "section",
      path: "/catalog/sections/9902002",
      subtitle: expect.stringContaining("ASTRON1501.01"),
    });
    await expect(await request.put(section)).toBeOK();
    expect(await (await request.get(listing)).json()).toEqual(before);
    await expect(await request.put(course)).toBeOK();
    await expect(await request.put(event)).toBeOK();
    expect(await (await other.get(event)).json()).toEqual({
      type: "event",
      id: "dev-scenario-young-event",
      saved: false,
    });
    expect(
      (await (await other.get(listing, { params: { type: "event" } })).json())
        .pagination.total,
    ).toBe(0);
    await expect(await other.delete(event)).toBeOK();
    expect((await (await request.get(event)).json()).saved).toBe(true);
    const filtered = await request.get(listing, {
      params: { search: "天体物理", pageSize: 1, page: 2 },
    });
    const results = await filtered.json();
    expect(results.pagination).toEqual({
      page: 2,
      pageSize: 1,
      total: 2,
      totalPages: 2,
    });
    expect(results.data).toEqual(before.data);
    expect(
      (await (await request.get(listing, { params: { search: "%" } })).json())
        .data,
    ).toEqual([]);
    const graph = await request.post("/api/graphql", {
      data: {
        query: `query {
 workspace {
  savedItems(type:"section",search:"ASTRON",page:{page:1,pageSize:20}) { items {type id title subtitle path savedAt} pageInfo{page pageSize total totalPages} }
  savedItem(type:"section",id:"9902002"){type id saved}
 }
 }`,
      },
    });
    const response = await graph.json();
    expect(response.errors).toBeUndefined();
    expect(response.data.workspace.savedItem).toEqual(state);
    expect(response.data.workspace.savedItems.items[0]).toMatchObject({
      type: "section",
      id: state.id,
      path: before.data[0].path,
    });
    expect(response.data.workspace.savedItems.pageInfo).toEqual(
      before.pagination,
    );
    const mutation = await request.post("/api/graphql", {
      data: {
        query:
          'mutation {savedItemSet(type:"course",id:"9901002",saved:false) {type id saved}}',
      },
    });
    expect((await mutation.json()).data.savedItemSet).toEqual({
      type: "course",
      id: "9901002",
      saved: false,
    });
    expect(await (await request.get(course)).json()).toMatchObject({
      saved: false,
    });
    expect(
      (await (await request.get(classes)).json()).subscription.sections,
    ).toMatchObject([{ jwId: 9902002, kind: "regular" }]);
    await expect(
      await request.patch("/api/workspace/subscriptions/9902002", {
        data: { kind: "teaching_assistant" },
      }),
    ).toBeOK();
    await expect(await request.put(section)).toBeOK();
    expect(
      (await (await request.get(classes)).json()).subscription.sections,
    ).toMatchObject([{ jwId: 9902002, kind: "teaching_assistant" }]);
    const subscription = `${activities}/dev-scenario-young-event`;
    expect(await (await request.get(subscription)).json()).toMatchObject({
      subscribed: true,
      remindSignup: true,
      remindDeadline: true,
      remindStart: true,
    });
    await expect(
      await request.put(subscription, {
        data: { subscribed: true, remindDeadline: false },
      }),
    ).toBeOK();
    await expect(await request.put(event)).toBeOK();
    expect(await (await request.get(subscription)).json()).toMatchObject({
      subscribed: true,
      remindDeadline: false,
    });
    await expect(
      await request.put(subscription, { data: { subscribed: false } }),
    ).toBeOK();
    expect((await (await request.get(event)).json()).saved).toBe(false);
    await expect(
      await request.put(subscription, { data: { subscribed: true } }),
    ).toBeOK();
    expect((await (await request.get(event)).json()).saved).toBe(true);
    await expect(await request.delete(event)).toBeOK();
    expect(await (await request.get(activities)).json()).toEqual(
      previousActivities,
    );
    for (let i = 0; i < 2; i++)
      expect(await (await request.delete(section)).json()).toEqual({
        ...state,
        saved: false,
      });
    expect(await (await request.get(classes)).json()).toEqual(previousClasses);
  } finally {
    for (const target of paths) await request.delete(target);
    await other.dispose();
  }
});

test("the private calendar drops a removed event even when its organizer stays saved", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const loginResult = await request.post(
    "/api/auth/sign-in/email",
    emptyAccount,
  );
  await expect(loginResult).toBeOK();
  const { user } = await loginResult.json();
  const db = new Client({ connectionString });
  const id = "dev-scenario-young-event";
  const star = `${listing}/event/${id}`;
  const host = `${listing}/organizer/dev-scenario-young-organizer`;
  await db.connect();
  try {
    // Use the feed created by the same page that offers the private link.
    await expect(await request.get("/catalog/sections?list=saved")).toBeOK();
    const { rows } = await db.query(
      'SELECT "calendarFeedToken" AS token FROM "User" WHERE id = $1',
      [user.id],
    );
    expect(Boolean(rows[0].token)).toBe(true);
    const feed = async () => {
      const response = await request.get(
        `/api/calendar-feeds/${user.id}:${rows[0].token}.ics`,
      );
      expect(response.status()).toBe(200);
      return (await response.text()).replace(/\r?\n[ \t]/g, "");
    };
    const uid = `UID:young-${id}@life-ustc`;
    // A personal feed serves the last good export while its queue rebuilds it.
    const entries = () =>
      expect.poll(async () => (await feed()).split(uid).length - 1, {
        timeout: 20_000,
      });
    await expect(await request.put(host)).toBeOK();
    await expect(await request.put(star)).toBeOK();
    await expect(await request.put(star)).toBeOK();
    await entries().toBe(1);
    expect(await feed()).toContain("收藏活动不会代为报名");
    await expect(await request.delete(star)).toBeOK();
    await entries().toBe(0);
    expect((await (await request.get(host)).json()).saved).toBe(true);
  } finally {
    await request.delete(star);
    await request.delete(host);
    await db.end();
  }
});

test("organizer favorites share both existing follow routes without subscribing to their events", async ({
  request,
}) => {
  await expect(
    await request.post("/api/auth/sign-in/email", emptyAccount),
  ).toBeOK();
  const organizers = "/api/workspace/young-organizer-subscriptions";
  const events = "/api/workspace/young-event-subscriptions";
  const before = await (await request.get(events)).json();
  for (const id of [
    "dev-scenario-young-organizer",
    "school:fixture-young-organizer-a",
  ]) {
    const encoded = encodeURIComponent(id);
    const url = `${listing}/organizer/${encoded}`;
    const follow = `${organizers}/${encoded}`;
    const item = { type: "organizer", id, saved: true };
    try {
      await expect(
        await request.put(follow, { data: { subscribed: true } }),
      ).toBeOK();
      const record = await request.get(url);
      const media = "application/vnd.life-ustc.favorites+json";
      expect(record.headers()["content-type"]).toBe(media);
      expect(await record.json()).toEqual(item);
      for (const accept of [
        "*/*",
        "application/json",
        `${media};q=0`,
        `${media};q=0.5, application/json`,
      ]) {
        const legacy = await request.get(listing, {
          headers: { Accept: accept },
        });
        await expect(legacy).toBeOK();
        expect(legacy.headers()["content-type"]).toBe("application/json");
        expect(await legacy.json()).toMatchObject({
          data: [],
          pagination: { total: 0 },
        });
      }
      const mixed = await request.get(listing, { headers: { Accept: media } });
      await expect(mixed).toBeOK();
      expect(mixed.headers()["content-type"]).toBe(media);
      expect(mixed.headers().vary).toContain("Accept");
      const result = await (
        await request.get(listing, { params: { type: "organizer" } })
      ).json();
      expect(await mixed.json()).toEqual(result);
      expect(result).toMatchObject({
        data: [
          {
            type: "organizer",
            id,
            path: `/catalog/young-organizers/${encoded}`,
          },
        ],
        pagination: { total: 1 },
      });
      await expect(await request.put(url)).toBeOK();
      expect(
        await (
          await request.get(listing, {
            params: { type: "organizer", search: result.data[0].title },
          })
        ).json(),
      ).toEqual(result);
      await expect(await request.delete(url)).toBeOK();
      expect((await (await request.get(follow)).json()).subscribed).toBe(false);
      expect(await (await request.put(url)).json()).toEqual(item);
      expect((await (await request.get(follow)).json()).subscribed).toBe(true);
      const removed = await request.put(follow, {
        data: { subscribed: false },
      });
      await expect(removed).toBeOK();
      expect((await (await request.get(url)).json()).saved).toBe(false);
      expect(await (await request.get(events)).json()).toEqual(before);
    } finally {
      await request.delete(url);
    }
  }
  expect((await request.put(`${listing}/organizer/school%3A`)).status()).toBe(
    400,
  );
  expect(
    (await request.put(`${listing}/organizer/missing-organizer`)).status(),
  ).toBe(404);
});

test("tied bookmarks count a section once and search only the selected directory", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing disposable database");
  const signed = await request.post("/api/auth/sign-in/email", emptyAccount);
  await expect(signed).toBeOK();
  const owner = (await signed.json()).user.id;
  const db = new Client({ connectionString });
  const prefix = randomUUID();
  const code = "LAB_50%\\A";
  const section = randomInt(100_000_000, 200_000_000);
  const jwId = section + 1;
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "Section" (id, "jwId", code, "courseId")
       SELECT $1, $2, $3, id FROM "Course" WHERE "jwId"=9901002`,
      [section, jwId, code],
    );
    await db.query(
      'INSERT INTO "_SectionTeachers" ("A","B") VALUES ($1,2),($1,1)',
      [section],
    );
    await db.query(
      `WITH saved AS (
        INSERT INTO "SavedItem" (id, "userId", "courseJwId")
        VALUES ($1,$2,9901002) RETURNING "savedAt"
      )
      INSERT INTO "UserSectionSubscription" ("userId","sectionId","createdAt")
      SELECT $2,$3,"savedAt" FROM saved`,
      [prefix, owner, section],
    );

    const first = await request.get(listing, {
      params: { pageSize: 1, page: 2 },
      headers: { "accept-language": "en-US" },
    });
    expect(await first.json()).toMatchObject({
      data: [
        {
          type: "section",
          id: String(jwId),
          title: "Introduction to Astrophysics",
          subtitle: `${code} · Lin Jingqiang, Wang Wei`,
          path: `/catalog/sections/${jwId}`,
        },
      ],
      pagination: { page: 2, pageSize: 1, total: 2, totalPages: 2 },
    });
    const second = await request.get(listing, {
      params: { pageSize: 1, page: 1 },
    });
    expect(await second.json()).toMatchObject({
      data: [{ type: "course", id: "9901002", title: "天体物理概观" }],
      pagination: { page: 1, total: 2 },
    });
    for (const search of ["%", "_", "\\", "nG"]) {
      const page = await request.get(listing, {
        params: { search, pageSize: 1 },
      });
      expect(await page.json()).toMatchObject({
        data: [{ type: "section", id: String(jwId) }],
        pagination: { total: 1, totalPages: 1 },
      });
    }
    // A section lookup can finish while the other directories are locked.
    await db.query("BEGIN");
    try {
      await db.query(
        'LOCK TABLE "Publication", "YoungEvent" IN ACCESS EXCLUSIVE MODE',
      );
      const past = await request.get(listing, {
        params: { type: "section", search: "nG", page: 2, pageSize: 1 },
        timeout: 10_000,
      });
      expect(await past.json()).toEqual({
        data: [],
        pagination: { page: 2, pageSize: 1, total: 1, totalPages: 1 },
      });
    } finally {
      await db.query("ROLLBACK");
    }
  } finally {
    await db.query('DELETE FROM "SavedItem" WHERE id=$1', [prefix]);
    await db.query(
      'DELETE FROM "UserSectionSubscription" WHERE "sectionId"=$1 AND "userId"=$2',
      [section, owner],
    );
    await db.query('DELETE FROM "Section" WHERE id=$1 AND "jwId"=$2', [
      section,
      jwId,
    ]);
    await db.end();
  }
});

test("a retracted article immediately leaves bookmark results and can still be removed", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing disposable database");
  const db = new Client({ connectionString });
  await db.connect();
  const sourceId = `saved-${randomUUID()}`,
    host = "bookmarks.example",
    observedAt = new Date().toISOString();
  try {
    await expect(await request.post("/api/auth/sign-in/email", login)).toBeOK();
    const ingested = await request.post("/api/ingestion/publications/batches", {
      headers: {
        "X-Publication-Ingestion-Secret": "local-publication-workflow",
      },
      data: {
        protocolVersion: "1",
        producerVersion: "playwright",
        clientRunId: randomUUID(),
        batchId: randomUUID(),
        observedAt,
        sources: [
          {
            id: sourceId,
            name: "Public office",
            organizationLevel: "university",
            allowedHosts: [host],
          },
        ],
        items: [
          {
            sourceId,
            title: "Academic year opens",
            publicationType: "news",
            canonicalUrl: "https://bookmarks.example/article",
            observedAt,
            publishedAt: observedAt,
            bodyText: "Opening day",
            revisionHash: "a".repeat(64),
          },
        ],
      },
    });
    await expect(ingested).toBeOK();
    const [{ publicationId }] = (await ingested.json()).results;
    const target = `${listing}/publication/${publicationId}`;
    await expect(await request.put(target)).toBeOK();
    const publicationCount = async () =>
      (
        await db.query(
          "SELECT items, owners, targets FROM public.favorite_object_usage() WHERE kind='publication'",
        )
      ).rows[0];
    expect(await publicationCount()).toEqual({
      items: "1",
      owners: "1",
      targets: "1",
    });
    const directoryState = async () => {
      const response = await request.post("/_internal/saved-items/states", {
        data: [{ type: "publication", id: publicationId }],
      });
      await expect(response).toBeOK();
      return response.json();
    };
    const article = { type: "publication", id: publicationId, joined: false };
    expect(await directoryState()).toEqual([{ ...article, saved: true }]);
    expect(
      (
        await (
          await request.get(`${listing}?type=publication&search=Academic`)
        ).json()
      ).data,
    ).toMatchObject([
      {
        id: publicationId,
        title: "Academic year opens",
        path: `/news/${publicationId}`,
      },
    ]);
    // Search can match the original title, but the label and visibility
    // must come from the current public revision.
    const revision = `UPDATE "PublicationRevision"
      SET title='New semester', "isTombstone"=$2 WHERE "publicationId"=$1`;
    await db.query(revision, [publicationId, false]);
    const original = await request.get(listing, {
      params: { search: "Academic" },
    });
    expect(await original.json()).toMatchObject({
      data: [
        { id: publicationId, title: "New semester", subtitle: "Public office" },
      ],
      pagination: { total: 1 },
    });
    await db.query(revision, [publicationId, true]);
    const withdrawn = await request.get(listing, {
      params: { search: "New semester", pageSize: 1 },
    });
    expect(await withdrawn.json()).toMatchObject({
      data: [],
      pagination: { total: 0 },
    });
    expect((await (await request.get(target)).json()).saved).toBe(false);
    expect(await directoryState()).toEqual([{ ...article, saved: false }]);
    await db.query(revision, [publicationId, false]);
    await db.query('UPDATE "Publication" SET "deletedAt"=now() WHERE id=$1', [
      publicationId,
    ]);
    expect(
      (await (await request.get(`${listing}?type=publication`)).json()).data,
    ).toEqual([]);
    expect((await (await request.get(target)).json()).saved).toBe(false);
    expect(await directoryState()).toEqual([{ ...article, saved: false }]);
    expect((await request.put(target)).status()).toBe(404);
    // Visibility changes do not remove the stored relationship.
    expect(await publicationCount()).toEqual({
      items: "1",
      owners: "1",
      targets: "1",
    });
    await expect(await request.delete(target)).toBeOK();
    expect(await publicationCount()).toEqual({
      items: "0",
      owners: "0",
      targets: "0",
    });
  } finally {
    await db.query(
      'DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=$1)',
      [sourceId],
    );
    await db.query('DELETE FROM "PublicationSource" WHERE id=$1', [sourceId]);
    await db.end();
  }
});

test("delegated bookmark access follows the resource and saved-item grant across transports", async ({
  request,
  playwright,
  baseURL,
}) => {
  await expect(await request.post("/api/auth/sign-in/email", login)).toBeOK();
  const redirectUri = `${baseURL}/`;
  const path = `${listing}/teacher/1`;
  const item = { type: "teacher", id: "1" };
  const event = { type: "event", id: "dev-scenario-young-event" };
  const target = `${listing}/event/${event.id}`;
  try {
    for (const [endpoint, scope] of [
      ["mcp", "workspace.saved-item:write"],
      ["mcp", "workspace.saved-item:write workspace.young-subscription:write"],
      ["auth", "workspace.saved-item:read"],
      ["auth", "workspace.subscription:write"],
      ["auth", "workspace.saved-item:write"],
      ["auth", "workspace.saved-item:write workspace.subscription:read"],
      ["auth", "workspace.saved-item:write workspace.young-subscription:write"],
      ["graphql", "workspace.saved-item:write"],
      [
        "graphql",
        "workspace.saved-item:write workspace.young-subscription:write",
      ],
    ] as const) {
      const resource = `${baseURL}/api/${endpoint}`;
      const young = scope.includes("workspace.young-subscription:write");
      const registration = await request.post("/api/auth/oauth2/register", {
        data: {
          application_type: "native",
          client_name: "Private bookmark workflow",
          redirect_uris: [redirectUri],
          token_endpoint_auth_method: "none",
          grant_types: ["authorization_code"],
          response_types: ["code"],
          scope,
        },
      });
      await expect(registration).toBeOK();
      const { client_id: clientId } = await registration.json();
      const verifier = `${crypto.randomUUID()}${crypto.randomUUID()}`;
      const challenge = Buffer.from(
        await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(verifier),
        ),
      ).toString("base64url");
      const state = crypto.randomUUID();
      const authorization = await request.get("/api/auth/oauth2/authorize", {
        params: {
          response_type: "code",
          client_id: clientId,
          redirect_uri: redirectUri,
          scope,
          state,
          prompt: "consent",
          code_challenge: challenge,
          code_challenge_method: "S256",
          resource,
        },
        maxRedirects: 0,
      });
      expect(authorization.status()).toBe(302);
      const consentUrl = new URL(authorization.headers().location, baseURL);
      expect(consentUrl.pathname).toBe("/oauth/authorize");
      await expect(await request.get(consentUrl.href)).toBeOK();
      const consent = await request.post(
        new URL("?/consent", consentUrl).href,
        {
          headers: {
            accept: "application/json",
            "content-type": "application/x-www-form-urlencoded",
          },
          data: new URLSearchParams([
            ["accept", "true"],
            ["scope", scope],
            ["scopeSelectionEnabled", "true"],
            ...scope
              .split(" ")
              .map((value) => ["scopes", value] as [string, string]),
            ["oauthQuery", consentUrl.searchParams.toString()],
          ]).toString(),
          maxRedirects: 0,
        },
      );
      await expect(consent).toBeOK();
      const action = await consent.json();
      expect(action).toMatchObject({
        type: "redirect",
        status: 303,
        location: expect.any(String),
      });
      const callback = new URL(action.location, baseURL);
      expect(`${callback.origin}${callback.pathname}`).toBe(redirectUri);
      expect(callback.searchParams.get("state")).toBe(state);
      const code = callback.searchParams.get("code");
      expect(code).toBeTruthy();
      const tokenResponse = await request.post("/api/auth/oauth2/token", {
        form: {
          grant_type: "authorization_code",
          client_id: clientId,
          code: code ?? "",
          code_verifier: verifier,
          redirect_uri: redirectUri,
          resource,
        },
      });
      await expect(tokenResponse).toBeOK();
      const { access_token: token } = await tokenResponse.json();
      expect(token).toBeTruthy();

      const headers = { authorization: `Bearer ${token}` };

      const bearer = await playwright.request.newContext({
        baseURL,
        extraHTTPHeaders: headers,
      });
      try {
        if (endpoint === "mcp") {
          const client = new McpClient({
            name: "bookmark-test",
            version: "1.0.0",
          });
          try {
            await client.connect(
              new StreamableHTTPClientTransport(new URL(resource), {
                requestInit: { headers },
              }),
            );
            const saved = await client.callTool({
              name: "workspace_saved_item_set",
              arguments: { ...item, saved: true },
            });
            expect(saved.structuredContent).toEqual({
              success: true,
              ...item,
              saved: true,
            });
            const check = await client.callTool({
              name: "workspace_saved_item_get",
              arguments: item,
            });
            expect(check.structuredContent).toEqual(saved.structuredContent);
            for (const mode of ["default", "full"]) {
              const list = await client.callTool({
                name: "workspace_saved_item_list",
                arguments: { mode, type: "teacher", pageSize: 1 },
              });
              expect(list.structuredContent).toMatchObject({
                success: true,
                data: [{ ...item, path: "/catalog/teachers/1" }],
                pagination: { total: 1 },
              });
            }
            const change = await client.callTool({
              name: "workspace_saved_item_set",
              arguments: { ...event, saved: true },
            });
            if (young) {
              expect(change.structuredContent).toEqual({
                success: true,
                ...event,
                saved: true,
              });
              await request.delete(target);
            } else {
              expect(change.structuredContent).not.toMatchObject({
                success: true,
              });
              expect((await (await request.get(target)).json()).saved).toBe(
                false,
              );
            }
            expect((await bearer.get(listing)).status()).toBe(401);
          } finally {
            await client.close();
          }
        } else if (endpoint === "auth") {
          const page = await bearer.get(listing);
          if (scope === "workspace.subscription:write") {
            expect(page.status()).toBe(401);
          } else {
            await expect(page).toBeOK();
            const list = await page.json();
            const canReadClasses = scope.includes(
              "workspace.subscription:read",
            );
            if (canReadClasses)
              expect(list.data).toEqual(
                expect.arrayContaining([
                  expect.objectContaining({ type: "section", id: "9902001" }),
                ]),
              );
            else
              expect(list).toMatchObject({
                data: [item],
                pagination: { total: 1 },
              });
            const sectionUrl = `${listing}/section/9902001`;
            expect((await bearer.get(sectionUrl)).status()).toBe(
              canReadClasses ? 200 : 401,
            );
            expect((await bearer.get(`${listing}?type=section`)).status()).toBe(
              canReadClasses ? 200 : 401,
            );
            expect((await bearer.delete(sectionUrl)).status()).toBe(401);
            expect((await bearer.put(target)).status()).toBe(young ? 200 : 401);
            expect((await (await request.get(target)).json()).saved).toBe(
              young,
            );
            if (young) await request.delete(target);
          }
          if (!scope.includes("workspace.saved-item:write"))
            expect((await bearer.delete(path)).status()).toBe(401);
        } else {
          const result = await (
            await bearer.post("/api/graphql", {
              data: {
                query:
                  'mutation {savedItemSet(type:"event",id:"dev-scenario-young-event",saved:true) {type id saved}}',
              },
            })
          ).json();
          if (young) {
            expect(result.data.savedItemSet).toEqual({ ...event, saved: true });
            await request.delete(target);
          } else {
            expect(result.errors[0].extensions.code).toBe("FORBIDDEN");
            expect((await (await request.get(target)).json()).saved).toBe(
              false,
            );
          }
          const graph = await bearer.post("/api/graphql", {
            data: {
              query:
                'mutation {savedItemSet(type:"teacher",id:"1",saved:false) {type id saved}}',
            },
          });
          expect((await graph.json()).data.savedItemSet).toEqual({
            ...item,
            saved: false,
          });
          expect((await (await request.get(path)).json()).saved).toBe(false);
        }
      } finally {
        await bearer.dispose();
      }
    }
  } finally {
    await request.delete(path);
    await request.delete(target);
  }
});

test("room bookmarks use the same normalized code and availability as classroom maps", async ({
  request,
}) => {
  await expect(await request.post("/api/auth/sign-in/email", login)).toBeOK();
  const lookup = await request.get("/api/catalog/rooms/3A204/map");
  await expect(lookup).toBeOK();
  const map = await lookup.json();
  const path = `${listing}/room/3a204`;
  try {
    const saved = await request.put(path);
    if (map.status === "unavailable") {
      expect(saved.status()).toBe(404);
      expect((await (await request.get(path)).json()).saved).toBe(false);
    } else {
      await expect(saved).toBeOK();
      expect(await saved.json()).toEqual({
        type: "room",
        id: "3A204",
        saved: true,
      });
      expect(
        await (await request.get(`${listing}/room/3A204`)).json(),
      ).toMatchObject({ saved: true });
      const matches = await request.get(listing, {
        params: { type: "room", search: "3a2" },
      });
      expect((await matches.json()).data).toMatchObject([
        { id: "3A204", path: "/catalog/rooms/3A204" },
      ]);
    }
  } finally {
    await request.delete(path);
  }
});

test("the runtime role cannot select, remove or insert a bookmark as a different owner", async ({
  request,
}) => {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("Missing restricted runtime database");
  const db = new Client({ connectionString });
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const owner = (await signed.json()).user.id;
  const path = `${listing}/teacher/2`;
  await db.connect();
  try {
    await expect(await request.put(path)).toBeOK();
    await db.query("BEGIN");
    const sql = 'FROM "SavedItem" WHERE "userId"=$1 AND "teacherId"=2';
    expect((await db.query(`SELECT id ${sql}`, [owner])).rowCount).toBe(0);
    await db.query("SELECT set_config('app.user_id',$1,true)", [owner]);
    expect((await db.query(`SELECT id ${sql}`, [owner])).rowCount).toBe(1);
    await db.query("SELECT set_config('app.user_id','other-viewer',true)");
    expect((await db.query(`SELECT id ${sql}`, [owner])).rowCount).toBe(0);
    expect((await db.query(`DELETE ${sql}`, [owner])).rowCount).toBe(0);
    await expect(
      db.query(
        'INSERT INTO "SavedItem" (id,"userId","teacherId") VALUES ($1,$2,3)',
        [randomUUID(), owner],
      ),
    ).rejects.toMatchObject({ code: "42501" });
  } finally {
    await db.query("ROLLBACK");
    await db.end();
    await request.delete(path);
  }
});
