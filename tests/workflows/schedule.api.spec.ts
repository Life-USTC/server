import { randomInt } from "node:crypto";
import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { Client as PgClient } from "pg";
import { z } from "zod";

const sectionId = randomInt(50_000_000, 60_000_000);
const sectionJwId = sectionId + 1;
const groupId = sectionId + 2;
const meetingId = sectionId + 3;
const teacherCode = `FAC-${sectionId}`;
const teachers = [
  { id: sectionId + 4, jwId: 9103, code: "FAC-A", nameCn: "同名教师" },
  { id: sectionId + 5, jwId: 9102, code: teacherCode, nameCn: "同名教师" },
  { id: sectionId + 6, jwId: 9101, code: "FAC-C", nameCn: "同名教师" },
];
const teacherParticipations = [
  { teacher: teachers[0], periods: 2.5, exerciseClass: false },
  { teacher: teachers[1], periods: 4, exerciseClass: true },
  { teacher: teachers[2], periods: null, exerciseClass: null },
];
const meeting = { id: meetingId, periods: 4, teachers, teacherParticipations };
const day = "2026-04-27";

let db: PgClient | undefined;
test.beforeAll(async () => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const client = new PgClient({ connectionString });
  await client.connect();
  try {
    // Keep teacher ID order distinct from JW ID and insertion order.
    await client.query(`
      INSERT INTO "Section" (id, "jwId", code, "courseId", "semesterId")
        VALUES (${sectionId}, ${sectionJwId}, 'FAC.01', 1, 1);
      INSERT INTO "ScheduleGroup" (id, "jwId", no, "limitCount", "stdCount", "actualPeriods", "isDefault", "sectionId")
        VALUES (${groupId}, ${groupId}, 1, 30, 1, 4, true, ${sectionId});
      INSERT INTO "Schedule" (id, periods, date, weekday, "startTime", "endTime", "weekIndex", "startUnit", "endUnit", "sectionId", "scheduleGroupId")
        VALUES (${meetingId}, 4, '${day}', 1, 1400, 1735, 8, 6, 9, ${sectionId}, ${groupId});
      INSERT INTO "Teacher" (id, "jwId", code, "nameCn") VALUES
        (${teachers[2].id}, 9101, 'FAC-C', '同名教师'),
        (${teachers[1].id}, 9102, '${teacherCode}', '同名教师'),
        (${teachers[0].id}, 9103, 'FAC-A', '同名教师');
      INSERT INTO "_ScheduleTeachers" ("A", "B", periods, "exerciseClass") VALUES
        (${meetingId}, ${teachers[2].id}, NULL, NULL),
        (${meetingId}, ${teachers[1].id}, 4, true),
        (${meetingId}, ${teachers[0].id}, 2.5, false);
      INSERT INTO "UserSectionSubscription" ("userId", "sectionId")
        SELECT id, ${sectionId} FROM "User" WHERE email = 'dev-user@debug.local';
    `);
    db = client;
  } catch (error) {
    await client.end();
    throw error;
  }
});

test.afterAll(async () => {
  if (!db) return;
  try {
    await db.query(`
      DELETE FROM "Schedule" WHERE id = ${meetingId};
      DELETE FROM "ScheduleGroup" WHERE id = ${groupId};
      DELETE FROM "Teacher" WHERE id IN (${teachers.map(({ id }) => id).join(",")});
      DELETE FROM "Section" WHERE id = ${sectionId};
    `);
  } finally {
    await db.end();
  }
});

test("filter a shared meeting by teacher and retain individual hours and exercise flags", async ({
  request,
  baseURL,
}) => {
  const section = await request.get(
    `/api/catalog/sections/${sectionJwId}/schedules`,
  );
  await expect(section).toBeOK();
  const sectionRows = await section.json();
  expect(sectionRows).toMatchObject([{ exerciseClass: null }]);
  const pages: [string, unknown][] = [["REST section", sectionRows]];
  const list = z.object({
    pagination: z.object({ total: z.literal(1) }),
    data: z.array(z.unknown()),
  });
  const bySection = z.object({
    found: z.literal(true),
    schedules: z.array(z.unknown()),
  });

  const endpoint = new URL("/api/mcp", baseURL);
  const client = new Client({ name: "schedule-workflow", version: "1.0.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(endpoint, {
        requestInit: { headers: { origin: endpoint.origin } },
      }),
    );
    const filters = [
      ...teachers.map(({ id }) => ({ teacherId: id })),
      { teacherCode },
    ];
    for (const params of filters) {
      const rest = await request.get("/api/catalog/schedules", { params });
      await expect(rest).toBeOK();
      const { data } = list.parse(await rest.json());
      pages.push([`REST ${JSON.stringify(params)}`, data]);

      const result = await client.callTool({
        name: "catalog_schedule_list",
        arguments: params,
      });
      expect(result.isError).not.toBe(true);
      pages.push([
        `MCP ${JSON.stringify(params)}`,
        list.parse(result.structuredContent).data,
      ]);
    }
    const full = await client.callTool({
      name: "catalog_schedule_list",
      arguments: { sectionJwId, mode: "full" },
    });
    expect(full.isError).not.toBe(true);
    pages.push(["MCP list full", list.parse(full.structuredContent).data]);
    for (const mode of ["default", "full"]) {
      const scoped = await client.callTool({
        name: "catalog_section_schedule_list",
        arguments: { sectionJwId, mode },
      });
      expect(scoped.isError).not.toBe(true);
      pages.push([
        `MCP section ${mode}`,
        bySection.parse(scoped.structuredContent).schedules,
      ]);
    }
    for (const [source, rows] of pages) {
      expect(rows, source).toMatchObject([meeting]);
      const [row] = rows as [typeof meeting];
      expect(row.teachers, source).toEqual(
        row.teacherParticipations.map(({ teacher }) => teacher),
      );
    }
  } finally {
    await client.close();
  }
});

const query = `query Teaching($range: ScheduleFilter!, $page: PageInput!) {
  workspace {
    schedules(filter: $range) {
      pageInfo { total }
      items {
        id
        teachers(page: $page) {
          pageInfo { total page totalPages }
          items { id jwId code nameCn }
        }
        teacherParticipations(page: $page) {
          pageInfo { total page totalPages }
          items { periods exerciseClass teacher { id jwId code nameCn } }
        }
      }
    }
  }
}`;

for (const [actor, email, password, subscribed] of [
  ["subscriber", "dev-user@debug.local", "dev-debug-password", true],
  ["unrelated user", "dev-admin@debug.local", "dev-admin-password", false],
] as const) {
  test(`workspace schedule and teacher pages for the ${actor}`, async ({
    request,
  }) => {
    await expect(
      await request.post("/api/auth/sign-in/email", {
        data: { email, password },
      }),
    ).toBeOK();
    const date = `${day}T00:00:00+08:00`;
    const range = { dateFrom: date, dateTo: date };
    const own = await request.get("/api/workspace/schedules", {
      params: range,
    });
    await expect(own).toBeOK();
    expect(await own.json()).toMatchObject({
      schedules: subscribed ? [meeting] : [],
    });

    for (const page of [1, 2]) {
      const response = await request.post("/api/graphql", {
        data: { query, variables: { range, page: { page, pageSize: 2 } } },
      });
      await expect(response).toBeOK();
      const body = await response.json();
      expect(body.errors).toBeUndefined();

      const pageInfo = { page, total: 3, totalPages: 2 };
      const start = (page - 1) * 2;
      const expected = {
        id: meetingId,
        teachers: { pageInfo, items: teachers.slice(start, start + 2) },
        teacherParticipations: {
          pageInfo,
          items: teacherParticipations.slice(start, start + 2),
        },
      };
      expect(body.data.workspace.schedules).toEqual({
        pageInfo: { total: subscribed ? 1 : 0 },
        items: subscribed ? [expected] : [],
      });
    }
  });
}

test("an importer can move a meeting and its group together but cannot commit different sections", async ({
  request,
}) => {
  if (!db) throw new Error("Missing schedule database");
  const second = sectionId + 10;
  try {
    await db.query("SET ROLE life_ustc_importer");
    await db.query(
      `INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId")
      VALUES($1,$1,'MOVE',1,1)`,
      [second],
    );
    const moveGroup = `UPDATE "ScheduleGroup" SET "sectionId"=$1 WHERE id=$2`;
    await expect(db.query(moveGroup, [second, groupId])).rejects.toMatchObject({
      code: "23503",
    });
    // The bridge upserts groups before replaying the corresponding schedules.
    await db.query("BEGIN");
    await db.query(moveGroup, [second, groupId]);
    await db.query(`UPDATE "Schedule" SET "sectionId"=$1 WHERE id=$2`, [
      second,
      meetingId,
    ]);
    await db.query("COMMIT");
    const path = `/api/catalog/sections/${second}`;
    const meetings = await request.get(`${path}/schedules`);
    const groups = await request.get(`${path}/schedule-groups`);
    await expect(meetings).toBeOK();
    await expect(groups).toBeOK();
    const entry = {
      id: meetingId,
      sectionId: second,
      scheduleGroupId: groupId,
    };
    expect(await meetings.json()).toMatchObject([entry]);
    expect(await groups.json()).toMatchObject([
      { id: groupId, schedules: [entry] },
    ]);
  } finally {
    await db.query("ROLLBACK");
    await db.query("RESET ROLE");
    await db.query(`BEGIN;
      UPDATE "ScheduleGroup" SET "sectionId"=${sectionId} WHERE id=${groupId};
      UPDATE "Schedule" SET "sectionId"=${sectionId} WHERE id=${meetingId};
      DELETE FROM "Section" WHERE id=${second};
      COMMIT`);
  }
});
