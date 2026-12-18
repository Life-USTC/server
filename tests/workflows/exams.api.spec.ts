import { expect, test } from "@playwright/test";
import { Client } from "pg";

type ExamFact = {
  id: number;
  jwId: number;
  examDate: string | null;
  section: { semester: { id: number; nameCn: string } };
};

test("opening signed exams leaves personal calendar links to the pages that offer them", async ({
  request,
}) => {
  const email = "dev-user@debug.local";
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email, password: "dev-debug-password" },
    }),
  ).toBeOK();
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const read =
    'SELECT "calendarFeedToken" AS token FROM "User" WHERE email = $1';
  const restore = 'UPDATE "User" SET "calendarFeedToken" = $2 WHERE email = $1';
  await db.connect();
  try {
    const initial = (await db.query(read, [email])).rows[0].token;
    try {
      await db.query(restore, [email, null]);
      const exams = await request.get("/workspace/exams");
      await expect(exams).toBeOK();
      expect((await exams.text()).includes("IS3003.01")).toBe(true);
      expect((await db.query(read, [email])).rows[0].token === null).toBe(true);

      const subscriptions = await request.get("/workspace/subscriptions");
      await expect(subscriptions).toBeOK();
      const { token } = (await db.query(read, [email])).rows[0];
      expect(Boolean(token)).toBe(true);
      expect((await subscriptions.text()).includes(token)).toBe(true);
      const revisit = await request.get("/workspace/exams");
      await expect(revisit).toBeOK();
      expect((await revisit.text()).includes(token)).toBe(false);
      expect((await db.query(read, [email])).rows[0].token === token).toBe(
        true,
      );
    } finally {
      await db.query(restore, [email, initial]);
    }
  } finally {
    await db.end();
  }
});

test("read the complete owned exam collection through signed REST and GraphQL", async ({
  baseURL,
  playwright,
  request,
}) => {
  const exams = "/api/workspace/exams";
  const subscriptions = "/api/workspace/subscriptions";
  const owned = [772120261206561, 9904004, 9904001, 9904003];

  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  const offering = await request.get("/api/catalog/sections/9902002");
  await expect(offering).toBeOK();
  const { id } = await offering.json();
  const subscription = { sectionIds: [id] };
  const administrator = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });

  try {
    await expect(
      await administrator.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    await expect(
      await request.delete(subscriptions, { data: subscription }),
    ).toBeOK();

    try {
      await expect(
        await administrator.patch(subscriptions, { data: subscription }),
      ).toBeOK();
      const secondOwner = await administrator.get(exams);
      await expect(secondOwner).toBeOK();
      expect(secondOwner.headers()["cache-control"]).toMatch(/private/);
      expect(secondOwner.headers()["cache-control"]).toMatch(/no-store/);
      expect(await secondOwner.json()).toMatchObject({
        data: [{ jwId: 9904002 }],
        pagination: { total: 1 },
      });

      const facts =
        await test.step("read every owner page and keep its semester", async () => {
          const collected: ExamFact[] = [];
          for (const [index, ids] of [
            owned.slice(0, 2),
            owned.slice(2),
            [],
          ].entries()) {
            const page = index + 1;
            const response = await request.get(exams, {
              params: { page, pageSize: 2 },
            });
            await expect(response).toBeOK();
            expect(response.headers()["cache-control"]).toMatch(/private/);
            expect(response.headers()["cache-control"]).toMatch(/no-store/);
            const { data, pagination } = await response.json();
            expect(pagination).toEqual({
              page,
              pageSize: 2,
              total: 4,
              totalPages: 2,
            });
            expect(data).toMatchObject(ids.map((jwId) => ({ jwId })));
            collected.push(...data);
          }
          expect(
            collected.map(({ examDate }) => examDate?.slice(0, 10) ?? null),
          ).toEqual(["2026-02-14", "2026-03-20", "2026-05-09", null]);
          const semesters = collected.map(({ section }) => section.semester);
          expect(semesters).toEqual([
            expect.objectContaining({ id: 2, nameCn: expect.any(String) }),
            expect.objectContaining({ id: 2, nameCn: expect.any(String) }),
            expect.objectContaining({ id: 1, nameCn: expect.any(String) }),
            expect.objectContaining({ id: 1, nameCn: expect.any(String) }),
          ]);
          return collected;
        });

      await test.step("filter by inclusive Shanghai dates and semester before paging", async () => {
        const bounds = {
          dateFrom: "2026-05-08T20:00:00Z",
          dateTo: "2026-05-09",
        };
        const inclusive = await request.get(exams, { params: bounds });
        await expect(inclusive).toBeOK();
        expect(await inclusive.json()).toMatchObject({
          data: [{ jwId: 9904001 }, { jwId: 9904003, examDate: null }],
          pagination: { total: 2 },
        });
        const dated = await request.get(exams, {
          params: { ...bounds, includeDateUnknown: false },
        });
        await expect(dated).toBeOK();
        expect(await dated.json()).toMatchObject({
          data: [{ jwId: 9904001 }],
          pagination: { total: 1 },
        });
        const semester = await request.get(exams, {
          params: { semesterId: 2, pageSize: 1, page: 2 },
        });
        await expect(semester).toBeOK();
        expect(await semester.json()).toMatchObject({
          data: [{ jwId: 9904004 }],
          pagination: { page: 2, pageSize: 1, total: 2, totalPages: 2 },
        });
        for (const params of [
          "dateFrom=invalid",
          "dateFrom=2026-05-10&dateTo=2026-05-09",
          "includeDateUnknown=invalid",
          "pageSize=101",
        ]) {
          expect((await request.get(exams, { params })).status()).toBe(400);
        }
      });

      await test.step("exhaust the same collection using a GraphQL resource token", async () => {
        const resource = `${baseURL}/api/graphql`;
        const redirectUri = `${baseURL}/`;
        const scope = "workspace.exam:read";
        const registration = await request.post("/api/auth/oauth2/register", {
          data: {
            application_type: "native",
            client_name: "Exam workflow",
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
            headers: { accept: "application/json" },
            form: {
              accept: "true",
              scope,
              scopeSelectionEnabled: "true",
              scopes: scope,
              oauthQuery: consentUrl.searchParams.toString(),
            },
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

        const bearer = await playwright.request.newContext({
          extraHTTPHeaders: { authorization: `Bearer ${token}` },
        });
        try {
          for (let page = 1; page <= 5; page++) {
            const response = await bearer.post(resource, {
              data: {
                query: `query Exams($page: PageInput!) {
                  workspace { exams(page: $page) {
                    items { jwId sourceJwId examDate section { semester { id nameCn } } }
                    pageInfo { page pageSize total totalPages }
                  } }
                }`,
                variables: { page: { page, pageSize: 1 } },
              },
            });
            await expect(response).toBeOK();
            const body = await response.json();
            expect(body.errors).toBeUndefined();
            const items = facts
              .slice(page - 1, page)
              .map(({ id, jwId, examDate, section }) => ({
                jwId: jwId === 772120261206561 ? -id : jwId,
                sourceJwId: String(jwId),
                examDate: examDate?.slice(0, 10) ?? null,
                section: {
                  semester: {
                    id: section.semester.id,
                    nameCn: section.semester.nameCn,
                  },
                },
              }));
            expect(body.data.workspace.exams).toEqual({
              items,
              pageInfo: { page, pageSize: 1, total: 4, totalPages: 4 },
            });
          }
        } finally {
          await bearer.dispose();
        }
      });
    } finally {
      await expect(
        await administrator.delete(subscriptions, { data: subscription }),
      ).toBeOK();
      await expect(
        await request.patch(subscriptions, { data: subscription }),
      ).toBeOK();
    }
  } finally {
    await administrator.dispose();
  }
});

test("exam overviews, calendar overlaps and feeds respect published Shanghai times", async ({
  request,
}) => {
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString)
    throw new Error("A private workflow database is required");
  const db = new Client({ connectionString });
  await db.connect();
  try {
    const { rows } = await db.query<{ id: number }>(`
      INSERT INTO "Exam" ("jwId", "sectionId", "examDate", "startTime", "endTime")
      VALUES (9904981, 1, '2032-01-31', 1400, 1600),
             (9904982, 1, '2032-01-31', 2300, 100),
             (9904983, 1, '2032-01-31', 1500, NULL),
             (9904984, 1, '2032-01-31', NULL, NULL),
             (9904985, 1, '2032-01-31', NULL, 1630),
             (9904986, 1, '2032-01-31', 1600, 1600),
             (9904987, 1, '2032-01-31', 0, 0),
             (9904988, 1, '2032-01-31', NULL, 0)
      RETURNING id
    `);
    try {
      for (const [instant, total] of [
        ["2032-01-31T15:59:59.999+08:00", 6],
        ["2032-01-31T16:00:00+08:00", 4],
        ["2032-01-31T16:30:00+08:00", 3],
        ["2032-01-31T23:59:59.998+08:00", 3],
        ["2032-01-31T23:59:59.999+08:00", 1],
        ["2032-01-31T16:30:00Z", 1],
        ["2032-02-01T01:00:00+08:00", 0],
      ] as const) {
        const overview = await request.get("/api/workspace/overview", {
          params: { atTime: instant, limit: 10 },
        });
        await expect(overview).toBeOK();
        const data = await overview.json();
        expect(data.counts.upcomingExams, instant).toBe(total);
        expect(data.exams.total, instant).toBe(total);
        expect(data.exams.items, instant).toHaveLength(total);
        if (total === 1) expect(data.exams.items[0].jwId).toBe(9904982);
      }
      const calendar = "/api/workspace/calendar/events";
      const dateTo = "2032-02-01T02:00:00+08:00";
      const overlap = await request.get(calendar, {
        params: { dateFrom: "2032-02-01T00:30:00+08:00", dateTo },
      });
      await expect(overlap).toBeOK();
      const startAt = "2032-01-31T23:00:00+08:00";
      const endAt = "2032-02-01T01:00:00+08:00";
      expect(await overlap.json()).toMatchObject({
        data: [
          {
            type: "exam",
            at: startAt,
            endsAt: endAt,
            conflictIntervals: [{ startAt, endAt }],
          },
        ],
      });
      const ended = await request.get(calendar, {
        params: { dateFrom: endAt, dateTo },
      });
      await expect(ended).toBeOK();
      expect(await ended.json()).toMatchObject({ data: [] });
      // A point at the inclusive lower bound is visible without occupying time.
      const at = "2032-01-31T16:00:00+08:00";
      const point = await request.get(calendar, {
        params: { dateFrom: at, dateTo: at },
      });
      await expect(point).toBeOK();
      expect((await point.json()).data).toContainEqual(
        expect.objectContaining({
          type: "exam",
          at,
          endsAt: at,
          conflictIntervals: [],
        }),
      );
      const later = await request.get(calendar, {
        params: { dateFrom: "2032-01-31T16:00:00.001+08:00", dateTo },
      });
      await expect(later).toBeOK();
      expect((await later.json()).data).not.toContainEqual(
        expect.objectContaining({ at }),
      );
      const partial = await request.get(calendar, {
        params: { dateFrom: "2032-01-31", dateTo: "2032-01-31" },
      });
      await expect(partial).toBeOK();
      expect((await partial.json()).data).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            at: "2032-01-31T00:00:00+08:00",
            endsAt: "2032-01-31T00:00:00+08:00",
            hasTime: true,
            conflictIntervals: [],
          }),
          expect.objectContaining({
            at: "2032-01-31T00:00:00+08:00",
            endsAt: "2032-01-31T00:00:00+08:00",
            hasTime: false,
            conflictIntervals: [],
          }),
          expect.objectContaining({
            at: "2032-01-31T15:00:00+08:00",
            endsAt: null,
            conflictIntervals: [],
          }),
          expect.objectContaining({
            hasTime: false,
            endsAt: null,
            conflictIntervals: [],
          }),
        ]),
      );
      const afterMidnight = await request.get(calendar, {
        params: { dateFrom: "2032-01-31T00:00:00.001+08:00", dateTo },
      });
      await expect(afterMidnight).toBeOK();
      expect((await afterMidnight.json()).data).not.toContainEqual(
        expect.objectContaining({ endsAt: "2032-01-31T00:00:00+08:00" }),
      );
      const feed = await request.get(
        "/api/catalog/sections/9902002/calendar.ics",
      );
      await expect(feed).toBeOK();
      const events = (await feed.text()).split("BEGIN:VEVENT");
      const overnight = events.find((event) =>
        event.includes("DTSTART;TZID=Asia/Shanghai:20320131T230000"),
      );
      expect(overnight).toContain("DTEND;TZID=Asia/Shanghai:20320201T010000");
      const startOnly = events.find((event) =>
        event.includes("DTSTART;TZID=Asia/Shanghai:20320131T150000"),
      );
      const equalClocks = events.find((event) =>
        event.includes("DTSTART;TZID=Asia/Shanghai:20320131T160000"),
      );
      for (const instant of [startOnly, equalClocks]) {
        expect(instant).toBeDefined();
        expect(instant).not.toContain("DTEND");
        expect(instant).not.toContain("DURATION");
      }
    } finally {
      await db.query('DELETE FROM "Exam" WHERE id = ANY($1::int[])', [
        rows.map(({ id }) => id),
      ]);
    }
  } finally {
    await db.end();
  }
});
