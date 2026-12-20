import { randomUUID } from "node:crypto";
import {
  Client as McpClient,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { Client } from "pg";

const inbox = "/api/workspace/notifications";
const subscriptions = "/api/workspace/subscriptions";
const login = {
  data: { email: "dev-user@debug.local", password: "dev-debug-password" },
};

type Notice = {
  id: string;
  kind: string;
  title: string;
  body: string;
  href: string;
  sourceId: string;
  readAt: string | null;
  coveredAt: string | null;
  startsAt: string | null;
  endsAt: string | null;
  location: string | null;
  roomCode: string | null;
  expiresAt: string | null;
};

test("a saved section records committed differences once and keeps the inbox private", async ({
  request,
  playwright,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  expect((await request.get(inbox)).status()).toBe(401);
  const loginResponse = await request.post("/api/auth/sign-in/email", login);
  await expect(loginResponse).toBeOK();
  const { user } = await loginResponse.json();
  await expect(
    await other.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  await db.connect();
  const saved = { data: { sectionIds: [81231, 81232] } };
  const list = async () => {
    const response = await request.get(inbox, { params: { pageSize: 100 } });
    await expect(response).toBeOK();
    expect(response.headers()["cache-control"]).toContain("no-store");
    const { data }: { data: Notice[] } = await response.json();
    return data.filter((row) => row.title.includes("MATH-NOTICE"));
  };
  try {
    await db.query(`BEGIN; SET LOCAL ROLE life_ustc_importer;
      INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId") VALUES
        (81231,981231,'MATH-NOTICE.01',1,1),(81232,981232,'MATH-NOTICE.02',1,1),(81233,981233,'MATH-NOTICE.03',1,1);
      INSERT INTO "ScheduleGroup"(id,"jwId",no,"limitCount","stdCount","actualPeriods","isDefault","sectionId")
        VALUES(81231,981231,2,80,60,10,true,81231);
      INSERT INTO "Schedule"(periods,date,weekday,"startTime","endTime","weekIndex","startUnit","endUnit","roomId","sectionId","scheduleGroupId")
        VALUES(2,current_date+10,1,750,925,4,1,2,1,81231,81231);
      INSERT INTO "Exam"(id,"jwId","sectionId","examDate","startTime","endTime","examMode")
        VALUES (81231,123456789012345,81231,current_date+20,900,1100,'笔试');
      INSERT INTO "ExamRoom"("examId",room,count) VALUES(81231,'3101',25),(81231,'3102',35);
      COMMIT;`);
    await expect(await request.patch(subscriptions, saved)).toBeOK();
    expect(await list()).toEqual([]);
    await db.query(`BEGIN; SET LOCAL ROLE life_ustc_importer;
      UPDATE "Section" SET "selectedStdCount"=12 WHERE id=81231;
      DELETE FROM "ExamRoom" WHERE "examId"=81231;
      INSERT INTO "ExamRoom"("examId",room,count) VALUES(81231,' 3102 ',15),(81231,'3101',12),(81231,'3102',3);
      UPDATE "Exam" SET "startTime"=1400 WHERE id=81231;
      UPDATE "Exam" SET "startTime"=900 WHERE id=81231;
      COMMIT;
      BEGIN; UPDATE "Exam" SET "endTime"=1200 WHERE id=81231; ROLLBACK;`);
    expect(await list()).toEqual([]);
    await db.query(`BEGIN;SET LOCAL ROLE life_ustc_importer;
      DELETE FROM "Schedule" WHERE "sectionId"=81231;
      INSERT INTO "Schedule"(periods,date,weekday,"startTime","endTime","weekIndex","startUnit","endUnit","customPlace","sectionId","scheduleGroupId")
        VALUES(2,current_date+11,2,1400,1535,5,6,7,'西区 2402',81231,81231);
      UPDATE "Exam" SET "examDate"="examDate"+1,"startTime"=1400,"endTime"=1600 WHERE id=81231;
      UPDATE "ExamRoom" SET room='3201' WHERE "examId"=81231 AND room='3101';
      COMMIT;`);
    const [first, retry] = await Promise.all([list(), list()]);
    expect(retry).toEqual(first);
    expect(first).toHaveLength(2);
    const exam = first.find((row) => row.kind === "exam_changed");
    const schedule = first.find((row) => row.kind === "schedule_changed");
    if (!exam || !schedule) throw new Error("Missing section notices");
    expect(exam.sourceId).toBe("123456789012345");
    expect(exam.href).toBe("/catalog/sections/981231#exams");
    expect(exam.body).toContain("3101、3102");
    expect(exam.body).toContain("3102、3201");
    expect(exam.body).toContain("14:00–16:00");
    expect(exam).toMatchObject({
      location: "3102、3201",
      roomCode: null,
      startsAt: expect.stringContaining("T14:00:00+08:00"),
      endsAt: expect.stringContaining("T16:00:00+08:00"),
    });
    expect(schedule).toMatchObject({
      location: "西区 2402",
      roomCode: null,
      startsAt: expect.stringContaining("T14:00:00+08:00"),
      endsAt: expect.stringContaining("T15:35:00+08:00"),
    });
    expect(schedule.body).toContain("07:50–09:25");
    expect(schedule.body).toContain("第5周");
    expect(schedule.body).toContain("西区 2402");
    const read = `${inbox}/${encodeURIComponent(exam.id)}/read`;
    expect((await other.post(read)).status()).toBe(404);
    expect(JSON.stringify(await (await other.get(inbox)).json())).not.toContain(
      "MATH-NOTICE",
    );
    expect(
      JSON.stringify(
        await (await request.get("/api/workspace/young-notifications")).json(),
      ),
    ).not.toContain("MATH-NOTICE");
    await expect(await request.post(read)).toBeOK();
    const readTime = (await list()).find((row) => row.id === exam.id)?.readAt;
    expect(readTime).toBeTruthy();
    await expect(await request.post(read)).toBeOK();
    expect((await list()).find((row) => row.id === exam.id)?.readAt).toBe(
      readTime,
    );
    expect(
      (await (await request.get(inbox, { params: { unread: true } })).json())
        .data,
    ).not.toContainEqual(expect.objectContaining({ id: exam.id }));
    // Force a commit while a refresh is waiting. It must take a new
    // snapshot after the owner lock, without blocking another owner.
    await db.query("BEGIN");
    await db.query('SELECT id FROM "User" WHERE id=$1 FOR UPDATE', [user.id]);
    const waiting = list();
    try {
      await expect
        .poll(async () => {
          const blocked =
            await db.query(`SELECT 1 FROM pg_locks WHERE NOT granted
          AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`);
          return blocked.rowCount;
        })
        .toBeGreaterThan(0);
      await expect(await other.get(inbox)).toBeOK();
      await db.query(
        `UPDATE "ExamRoom" SET room='B204' WHERE "examId"=81231 AND room='3201'`,
      );
    } finally {
      await db.query("COMMIT");
    }
    expect(
      (await waiting).filter((row) => row.body.includes("B204")),
    ).toHaveLength(1);
    await db.query(
      `UPDATE "ExamRoom" SET room='3201' WHERE "examId"=81231 AND room='B204'`,
    );
    const reversed = await list();
    expect(reversed.filter((row) => row.body.includes("B204"))).toHaveLength(2);
    await db.query(`UPDATE "Exam" SET "sectionId"=81232 WHERE id=81231`);
    const moved = await list();
    expect(moved).toHaveLength(5);
    expect(moved[0].body).toContain("MATH-NOTICE.01");
    expect(moved[0].body).toContain("MATH-NOTICE.02");
    await db.query(`UPDATE "Exam" SET "endTime"=1610 WHERE id=81231`);
    await expect(await request.delete(subscriptions, saved)).toBeOK();
    await expect(await request.patch(subscriptions, saved)).toBeOK();
    expect(await list()).toEqual(moved);
    const delivery = await request.get(inbox, { params: { delivery: true } });
    await expect(delivery).toBeOK();
    expect(JSON.stringify(await delivery.json())).not.toContain("MATH-NOTICE");
    await db.query(`UPDATE "Exam" SET "endTime"=1620 WHERE id=81231`);
    // Reading the activity-only endpoint cannot consume the saved section's edit.
    await expect(
      await request.get("/api/workspace/young-notifications"),
    ).toBeOK();
    expect((await list())[0].body).toContain("16:20");
    await db.query(`DELETE FROM "Exam" WHERE id=81231`);
    const withdrawn = (await list())[0];
    expect(withdrawn.body).toContain("3201");
    expect(withdrawn.body).toContain("已撤下");
    expect(withdrawn).toMatchObject({
      location: null,
      roomCode: null,
      startsAt: null,
      endsAt: null,
    });
    expect(withdrawn.body).not.toContain("已取消");
    await db.query(`INSERT INTO "_SectionTeachers" ("A","B") VALUES(81231,1)`);
    expect((await list())[0]).toMatchObject({
      kind: "teachers_changed",
      href: "/catalog/sections/981231#teachers",
    });
    const permissions = await db.query(`SELECT
      has_table_privilege('life_ustc_importer','"CampusNotification"','SELECT') AS inbox,
      has_table_privilege('life_ustc_importer','"NotificationCursor"','SELECT') AS membership,
      has_table_privilege('life_ustc_runtime','"NotificationWatch"','SELECT') AS watches`);
    expect(permissions.rows).toEqual([
      { inbox: false, membership: false, watches: false },
    ]);
  } finally {
    await db.query("ROLLBACK");
    await db.query(
      `DELETE FROM "CampusNotification" WHERE "userId"=$1 AND title LIKE '%MATH-NOTICE%'`,
      [user.id],
    );
    await db.query(`DELETE FROM "UserSectionSubscription" WHERE "sectionId" BETWEEN 81231 AND 81233;
      DELETE FROM "Schedule" WHERE "sectionId"=81231;
      DELETE FROM "ScheduleGroup" WHERE id=81231;
      DELETE FROM "Section" WHERE id BETWEEN 81231 AND 81233;`);
    await db.end();
    await other.dispose();
  }
});

test("campus reminders use Shanghai time and withdraw obsolete deadlines without losing venue changes", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const loginResponse = await request.post("/api/auth/sign-in/email", login);
  await expect(loginResponse).toBeOK();
  const { user } = await loginResponse.json();
  const id = randomUUID();
  const saved = { data: { sectionIds: [81241] } };
  const list = async (delivery = false) => {
    const response = await request.get(inbox, {
      params: { pageSize: 100, delivery },
    });
    await expect(response).toBeOK();
    const body = await response.json();
    return (body.data as Notice[]).filter(
      (row) => row.title.includes("DUE-NOTICE") || row.sourceId === id,
    );
  };
  await db.connect();
  try {
    await db.query(`BEGIN;
      INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId") VALUES (81241,981241,'DUE-NOTICE',1,1);
      INSERT INTO "ScheduleGroup"(id,"jwId",no,"limitCount","stdCount","actualPeriods","isDefault","sectionId")
        VALUES(81241,981241,1,80,60,10,true,81241);
      INSERT INTO "Schedule"(periods,date,weekday,"startTime","endTime","weekIndex","startUnit","endUnit","roomId","sectionId","scheduleGroupId")
        SELECT 2,at::date,1,to_char(at,'HH24MI')::int,to_char(at+interval '45 minutes','HH24MI')::int,1,1,2,1,81241,81241
        FROM (SELECT (now() AT TIME ZONE 'Asia/Shanghai')+interval '20 minutes' AS at) times;
      INSERT INTO "Exam"(id,"jwId","sectionId","examDate","startTime","endTime")
        SELECT 81241,912345678901234,81241,at::date,to_char(at,'HH24MI')::int,NULL
        FROM (SELECT (now() AT TIME ZONE 'Asia/Shanghai')+interval '18 hours' AS at) times;
      INSERT INTO "Exam"("jwId","sectionId","examDate","startTime")
        VALUES(912345678901235,81241,current_date,NULL),(912345678901236,81241,current_date,2660);
      INSERT INTO "ExamRoom"("examId",room,count) VALUES(81241,'A101',10);
      COMMIT;`);
    await db.query(
      `INSERT INTO "Homework"(id,title,"updatedAt","sectionId","submissionDueAt")
      VALUES ($1,'DUE-NOTICE essay',now(),81241,now()+interval '2 hours')`,
      [id],
    );
    await db.query(
      `INSERT INTO "Todo"(id,title,"userId","updatedAt","dueAt")
      VALUES ($1,'DUE-NOTICE books',$2,now(),now()+interval '1 hour')`,
      [id, user.id],
    );
    await expect(await request.patch(subscriptions, saved)).toBeOK();
    const initial = await list();
    expect(initial.map((n) => n.kind).sort()).toEqual([
      "class_start",
      "exam_start",
      "homework_due",
      "todo_due",
    ]);
    const exam = initial.find((n) => n.kind === "exam_start");
    const course = initial.find((n) => n.kind === "class_start");
    if (!exam || !course) throw new Error("Missing countdown");
    expect(exam.sourceId).toBe("81241");
    expect(
      new Date(course.startsAt ?? "").getTime() - Date.now(),
    ).toBeGreaterThan(15 * 60 * 1000);
    expect(exam.body).toContain("A101");
    expect(await list()).toEqual(initial);
    await db.query(`UPDATE "ExamRoom" SET room='C303' WHERE "examId"=81241`);
    const changed = await list();
    expect(changed.filter((row) => row.kind === "exam_changed")).toEqual([
      expect.objectContaining({
        body: expect.stringContaining("A101"),
        location: "C303",
        roomCode: "C303",
        startsAt: exam.startsAt,
        endsAt: null,
      }),
    ]);
    expect(changed.find((row) => row.kind === "exam_start")).toMatchObject({
      id: exam.id,
      body: expect.stringContaining("C303"),
    });
    // A reschedule covers the new countdown. The change itself must be
    // enough to draw the updated timetable without parsing the comparison.
    await db.query(`BEGIN;
      UPDATE "Exam" SET "examDate"=t.at::date, "startTime"=to_char(t.at,'HH24MI')::int,
        "endTime"=to_char(t.at+interval '2 hours','HH24MI')::int
        FROM (SELECT (now() AT TIME ZONE 'Asia/Shanghai')+interval '3 hours' AS at) t
        WHERE id=81241;
      UPDATE "ExamRoom" SET room='5201' WHERE "examId"=81241;
      COMMIT;`);
    const afterMove = await list();
    expect(afterMove.some((n) => n.kind === "exam_start")).toBe(false);
    const covered = (await list(true)).find((n) => n.kind === "exam_start");
    expect(covered?.coveredAt).toBeTruthy();
    expect(afterMove.find((row) => row.kind === "exam_changed")).toMatchObject({
      startsAt: covered?.startsAt,
      endsAt: covered?.endsAt,
      location: "5201",
      roomCode: "5201",
    });
    const preferences = "/api/workspace/notification-preferences";
    const legacyChangesSince = new Date(
      Date.now() - 60 * 60 * 1000,
    ).toISOString();
    async function qqExamKinds(legacy = false) {
      const requestResult = await request.get(`${inbox}/qq`, {
        params: legacy ? { legacyChangesSince } : {},
      });
      await expect(requestResult).toBeOK();
      const { data } = await requestResult.json();
      return (data as Notice[])
        .filter(
          (row) =>
            row.title.includes("DUE-NOTICE") && row.kind.startsWith("exam_"),
        )
        .map((row) => row.kind);
    }
    // A replacement notice covers the countdown only on a channel where the
    // recipient actually opted in to that revision.
    expect(await qqExamKinds()).toEqual(["exam_start"]);
    const pendingExams = await request.get(`${inbox}/qq`);
    expect((await pendingExams.json()).data).toContainEqual(
      expect.objectContaining({
        id: covered?.id,
        sourceId: "81241",
        examJwId: "912345678901234",
        coveredAt: null,
      }),
    );
    expect(await qqExamKinds(true)).toEqual(["exam_changed", "exam_changed"]);
    const imported = await request.put(preferences, {
      data: {
        channel: "qq",
        categories: ["exam", "changes"],
        version: 0,
        legacyChangesSince,
      },
    });
    await expect(imported).toBeOK();
    expect((await imported.json()).changesSince).toBe(legacyChangesSince);
    expect(await qqExamKinds()).toEqual(["exam_changed", "exam_changed"]);
    await expect(
      await request.put(preferences, {
        data: { channel: "qq", categories: ["exam"], version: 1 },
      }),
    ).toBeOK();
    expect(await qqExamKinds(true)).toEqual(["exam_start"]);
    await expect(
      await request.put(preferences, {
        data: { channel: "inbox", categories: ["exam"], version: 0 },
      }),
    ).toBeOK();
    expect((await list()).map((n) => n.kind)).toEqual(["exam_start"]);
    expect((await list())[0].location).toBe("5201");
    await db.query('DELETE FROM "NotificationPreference" WHERE "userId"=$1', [
      user.id,
    ]);
    await db.query(`UPDATE "Todo" SET completed=true WHERE id=$1`, [id]);
    await db.query(
      `INSERT INTO "HomeworkCompletion"("userId","homeworkId") VALUES ($1,$2)`,
      [user.id, id],
    );
    // The write itself expires both messages even without an inbox read.
    expect(
      (
        await db.query(
          `SELECT id FROM "CampusNotification" WHERE "userId"=$1 AND "sourceId"=$2 AND "expiresAt">now()`,
          [user.id, id],
        )
      ).rowCount,
    ).toBe(0);
    await db.query(`UPDATE "Exam" SET "startTime"=NULL WHERE id=81241`);
    const undated = await list();
    expect(undated.filter((row) => row.expiresAt)).toEqual([course]);
    expect(undated.find((row) => row.kind === "exam_changed")).toMatchObject({
      startsAt: null,
      endsAt: null,
      location: "5201",
    });
    await db.query(
      `UPDATE "Schedule" SET "startTime"=2330,"endTime"=30,"date"=current_date+5 WHERE "sectionId"=81241`,
    );
    const revised = (await list()).find((n) => n.kind === "schedule_changed");
    expect(revised).toMatchObject({
      roomCode: "101",
      startsAt: expect.stringContaining("T23:30:00+08:00"),
      endsAt: expect.stringContaining("T00:30:00+08:00"),
    });
    expect(
      Date.parse(revised?.endsAt ?? "") - Date.parse(revised?.startsAt ?? ""),
    ).toBe(60 * 60 * 1000);
    await db.query(`INSERT INTO "Schedule"(periods,date,weekday,"startTime","endTime","weekIndex","startUnit","endUnit","roomId","sectionId","scheduleGroupId")
        VALUES(2,current_date+5,1,2330,30,1,1,2,2,81241,81241)`);
    expect(
      (await list()).find((n) => n.kind === "schedule_changed"),
    ).toMatchObject({
      roomCode: null,
      location: null,
      startsAt: null,
      endsAt: null,
    });
    expect((await list()).filter((row) => row.expiresAt)).toEqual([]);
    await db.query(`DELETE FROM "HomeworkCompletion" WHERE "homeworkId"=$1`, [
      id,
    ]);
    await expect(
      await request.patch(`${subscriptions}/981241`, {
        data: { kind: "teaching_assistant" },
      }),
    ).toBeOK();
    expect((await list()).map((row) => row.kind)).not.toContain("homework_due");
    await expect(
      await request.patch(`${subscriptions}/981241`, {
        data: { kind: "regular" },
      }),
    ).toBeOK();
    await db.query(
      `UPDATE "Homework" SET "submissionDueAt"=now()+interval '4 hours' WHERE id=$1`,
      [id],
    );
    const rescheduled = await list();
    expect(
      rescheduled.filter((row) => row.kind === "homework_changed"),
    ).toHaveLength(1);
    expect(rescheduled.map((row) => row.kind)).not.toContain("homework_due");
    // A channel without consent for changes can still deliver its countdown.
    expect(
      (await list(true)).find((row) => row.kind === "homework_due")?.coveredAt,
    ).toBeTruthy();
    await db.query(`UPDATE "Section" SET "retiredAt"=now() WHERE id=81241`);
    const retired = await list();
    expect(retired[0].kind).toBe("section_changed");
    expect(retired.filter((row) => row.expiresAt)).toHaveLength(0);
    await db.query(`UPDATE "Section" SET "retiredAt"=NULL WHERE id=81241`);
    expect((await list())[0].body).toContain("恢复");
    await expect(await request.delete(subscriptions, saved)).toBeOK();
    expect(await list(true)).toEqual([]);
  } finally {
    await db.query("ROLLBACK");
    await db.query('DELETE FROM "NotificationPreference" WHERE "userId"=$1', [
      user.id,
    ]);
    await db.query(
      `DELETE FROM "CampusNotification" WHERE "userId"=$1 AND title LIKE '%DUE-NOTICE%'`,
      [user.id],
    );
    await db.query(`DELETE FROM "Todo" WHERE id=$1`, [id]);
    await db.query(`DELETE FROM "UserSectionSubscription" WHERE "sectionId"=81241;
      DELETE FROM "Schedule" WHERE "sectionId"=81241;
      DELETE FROM "ScheduleGroup" WHERE id=81241;
      DELETE FROM "Section" WHERE id=81241;`);
    await db.end();
  }
});

test("an early organizer notice and two committed event edits survive polling without a second digest", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const loginResponse = await request.post("/api/auth/sign-in/email", login);
  await expect(loginResponse).toBeOK();
  const { user } = await loginResponse.json();
  const [org, early, closed, ordinary, legacy] = Array.from({ length: 5 }, () =>
    randomUUID(),
  );
  const ids: string[] = [early, closed, ordinary, legacy];
  const favorite = `/api/workspace/young-event-subscriptions/${early}`;
  const list = async () => {
    const page = await request.get(inbox, { params: { pageSize: 100 } });
    await expect(page).toBeOK();
    const {
      data,
    }: {
      data: (Notice & { youngId: string | null; organizerId: string | null })[];
    } = await page.json();
    return data.filter(
      (n) => (n.youngId && ids.includes(n.youngId)) || n.organizerId === org,
    );
  };
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "YoungOrganization"("sourceId",name,"nameObservedAt","nameSourceSha256")
      VALUES($1,'Concert society',now(),repeat('a',64))`,
      [org],
    );
    await db.query(
      `INSERT INTO "YoungOrganizer"(id,name,"normalizedName") VALUES($1,'Legacy music association',$1)`,
      [org],
    );
    await db.query(
      `INSERT INTO "UserYoungSchoolOrganizerFavorite"("userId","organizerId","sourceId",name,"createdAt")
      VALUES($1,'school:'||$2,$2,'Concert society',now()-interval '3 days')`,
      [user.id, org],
    );
    await db.query(
      `INSERT INTO "UserYoungOrganizerSubscription"("userId","organizerId","createdAt")
      VALUES($1,$2,now()-interval '3 days')`,
      [user.id, org],
    );
    await db.query(
      `INSERT INTO "YoungEvent"("youngId",name,"departmentId","organizerId","isActive","rawJson","startAt","applyEndAt","requiresSignup","signupStatusCode","isOnline")
      VALUES ($1,'Early close',$5,NULL,true,'{}',now()+interval '2 days',now()+interval '5 minutes',true,'26',false),
             ($2,'Closed',$5,NULL,true,'{}',now()+interval '2 days',now()+interval '5 minutes',true,'28',false),
             ($3,'Ordinary',$5,NULL,true,'{}',now()+interval '2 days',NULL,false,NULL,false),
             ($4,'Joint event',NULL,$5,true,'{}',now()+interval '2 days',now()+interval '5 minutes',true,'26',false)`,
      [...ids, org],
    );
    const first = await list();
    expect(first.map((row) => row.youngId).sort()).toEqual(
      [early, legacy].sort(),
    );
    expect(await list()).toEqual(first);
    for (const notice of first) {
      expect(Date.parse(notice.startsAt ?? "")).toBeGreaterThan(
        Date.now() + 86_400_000,
      );
    }
    await expect(
      await request.put(favorite, {
        data: { subscribed: true, remindDeadline: false },
      }),
    ).toBeOK();
    await db.query(
      `UPDATE "YoungEvent" SET "requiresSignup"=false,"isOnline"=true WHERE "youngId"=$1`,
      [early],
    );
    await db.query(
      `UPDATE "YoungEvent" SET "requiresSignup"=true,"isOnline"=false WHERE "youngId"=$1`,
      [early],
    );
    await db.query(
      `UPDATE "YoungEvent" SET "appliedCount"=5 WHERE "youngId"=$1`,
      [early],
    );
    // The feed checks channel preferences after processing pending changes.
    // A failed read must leave both changes available to the next request.
    const checkpoint = `
      SELECT s."observedRevision", c.revision,
        (SELECT count(*) FROM "YoungNotification" n WHERE n."userId"=s."userId"
          AND n."youngId"=s."youngId" AND n.kind='event_changed') AS notices
      FROM "UserYoungEventSubscription" s JOIN "NotificationCursor" c
        ON c."userId"=s."userId" AND c.topic='young' AND c.entity=s."youngId"
      WHERE s."userId"=$1 AND s."youngId"=$2
    `;
    const before = await db.query(checkpoint, [user.id, early]);
    expect(before.rows).toHaveLength(1);
    try {
      await db.query(
        'REVOKE SELECT ON "NotificationPreference" FROM life_ustc_runtime',
      );
      expect((await request.get(inbox)).status()).toBe(500);
    } finally {
      await db.query(
        'GRANT SELECT ON "NotificationPreference" TO life_ustc_runtime',
      );
    }
    expect((await db.query(checkpoint, [user.id, early])).rows).toEqual(
      before.rows,
    );
    const changes = (await list()).filter(
      (row) => row.kind === "event_changed",
    );
    expect(changes).toHaveLength(2);
    const refreshed = await db.query(checkpoint, [user.id, early]);
    expect(refreshed.rows[0].observedRevision).toBe(
      before.rows[0].observedRevision + 2,
    );
    expect(refreshed.rows[0].revision).toBeGreaterThan(before.rows[0].revision);
    for (const change of changes) {
      expect(change.body).toContain("报名要求");
      expect(change.body).toContain("活动形式");
    }
    await db.query(
      `INSERT INTO "YoungEventOrganizationMember"("eventId",role,"organizationSourceId")
      SELECT id,'sponsor',$2 FROM "YoungEvent" WHERE "youngId"=$1`,
      [early, org],
    );
    expect(
      (await list()).find((row) => row.kind === "event_changed")?.body,
    ).toContain("承办");
    await db.query(
      `UPDATE "YoungEvent" SET "createdAt"=now()-interval '1 day' WHERE "youngId"=ANY($1)`,
      [ids],
    );
    const next = await list();
    expect(next.filter((row) => row.kind === "organizer_digest")).toHaveLength(
      4,
    );
    expect(next).toEqual(expect.arrayContaining(first));
    expect(next.filter((row) => row.organizerId === org)).toHaveLength(1);
  } finally {
    await db.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "youngId"=$1',
      [early],
    );
    await db.query(
      'DELETE FROM "UserYoungSchoolOrganizerFavorite" WHERE "sourceId"=$1',
      [org],
    );
    await db.query(
      'DELETE FROM "UserYoungOrganizerSubscription" WHERE "organizerId"=$1',
      [org],
    );
    await db.query(
      'DELETE FROM "YoungNotification" WHERE "youngId"=ANY($1) OR "organizerId"=$2',
      [ids, org],
    );
    await db.query('DELETE FROM "YoungEvent" WHERE "youngId"=ANY($1)', [ids]);
    await db.query('DELETE FROM "YoungOrganizer" WHERE id=$1', [org]);
    await db.query('DELETE FROM "YoungOrganization" WHERE "sourceId"=$1', [
      org,
    ]);
    await db.end();
  }
});

test("a linked channel needs its own grant and all three transports share the same read state", async ({
  request,
  playwright,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  await db.connect();
  const id = randomUUID();
  const sourceId = `oauth-${randomUUID()}`;
  const redirectUri = `${baseURL}/`;
  try {
    await db.query(
      `INSERT INTO "Todo"(id,title,"userId","updatedAt","dueAt")
      VALUES ($1,'Shared private deadline',$2,now(),now()+interval '30 minutes')`,
      [id, user.id],
    );
    const inboxItem = async () => {
      const response = await request.get(inbox, { params: { pageSize: 100 } });
      await expect(response).toBeOK();
      const { data }: { data: Notice[] } = await response.json();
      const item = data.find((row) => row.sourceId === id);
      if (!item) throw new Error("Todo reminder not found");
      return item;
    };
    const notice = await inboxItem();
    const rules = "/api/workspace/reminders";
    const channels = "/api/workspace/notification-preferences";
    const note = `Private text ${id}`;
    const spec = {
      text: note,
      frequency: "daily",
      weekday: null,
      timeOfDay: "12:00",
      timezone: "Asia/Shanghai",
      endDate: null,
      paused: false,
    };
    const ruleResult = await request.post(rules, {
      data: { ...spec, requestId: id },
    });
    await expect(ruleResult).toBeOK();
    const rule = await ruleResult.json();
    await db.query(
      `UPDATE "WorkspaceReminder" SET "nextAt"=now()-interval '5 seconds' WHERE id=$1`,
      [rule.id],
    );
    await expect(
      await request.put(channels, {
        data: { channel: "qq", categories: ["recurring", "todo"], version: 0 },
      }),
    ).toBeOK();
    const keywords = "/api/workspace/notice-keywords";
    await expect(
      await request.put(keywords, { data: { keyword: id, subscribed: true } }),
    ).toBeOK();
    const title = `Notice for ${id}`;
    const observedAt = new Date().toISOString();
    await expect(
      await request.post("/api/ingestion/publications/batches", {
        headers: {
          "X-Publication-Ingestion-Secret": "local-publication-workflow",
        },
        data: {
          protocolVersion: "1",
          producerVersion: "playwright",
          clientRunId: sourceId,
          batchId: randomUUID(),
          observedAt,
          sources: [
            { id: sourceId, name: "Campus", allowedHosts: ["notice.example"] },
          ],
          items: [
            {
              sourceId,
              title,
              canonicalUrl: "https://notice.example/",
              publicationType: "notice",
              observedAt,
              publishedAt: observedAt,
              revisionHash: "a".repeat(64),
            },
          ],
        },
      }),
    ).toBeOK();
    const weatherPath = "/api/workspace/weather-reminders";
    const weather = {
      dailyEnabled: false,
      dailyTime: "07:00",
      dailyCampus: "both",
      dailyQQ: false,
      rainEnabled: true,
      rainCampus: "ustc-main",
      rainQQ: true,
      version: 0,
    };
    await expect(await request.put(weatherPath, { data: weather })).toBeOK();
    await db.query(
      `INSERT INTO "CampusNotification"
      (id,"userId",kind,title,body,"bodyEn",href,"dedupeKey","sourceId","expiresAt")
      VALUES ($1,$2,'weather_rain_start','降雨提醒','开始下雨','Rain started','/catalog/weather',$1,'ustc-main',now()+interval '1 hour')`,
      [id, user.id],
    );
    await db.query(
      `UPDATE "WeatherReminder" SET "rainNoticeId"=$1 WHERE "userId"=$2`,
      [id, user.id],
    );
    const allScopes =
      "workspace.notification:read workspace.reminder:write workspace.notification-preference:write workspace.notice-keyword:write";
    for (const [endpoint, scope] of [
      ["auth", "workspace.young-notification:read"],
      ["auth", "workspace.todo:read"],
      ["auth", allScopes],
      ["graphql", allScopes],
      ["mcp", allScopes],
      ["auth", "workspace.notification:read"],
      ["graphql", "workspace.notification:read"],
      ["mcp", "workspace.notification:write"],
    ] as const) {
      const resource = `${baseURL}/api/${endpoint}`;
      const registration = await request.post("/api/auth/oauth2/register", {
        data: {
          application_type: "native",
          client_name: "Campus inbox workflow",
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
        if (endpoint === "auth") {
          const subscriptions = await bearer.get(keywords);
          if (scope === allScopes)
            expect(await subscriptions.json()).toEqual({ keywords: [id] });
          else expect(subscriptions.status()).toBe(401);
          if (scope === allScopes || scope === "workspace.notification:read") {
            const list = await bearer.get(inbox);
            await expect(list).toBeOK();
            expect(JSON.stringify(await list.json()).includes(title)).toBe(
              scope === allScopes,
            );
          }
          const response = await bearer.get(inbox, {
            params: { delivery: true },
          });
          const pending = await bearer.get(`${inbox}/qq`, {
            headers: {
              Accept: "application/vnd.life-ustc.qq-notifications+json",
            },
          });
          await expect(pending).toBeOK();
          const delivered = await pending.json();
          expect(JSON.stringify(delivered)).not.toContain(title);
          if (scope !== allScopes) {
            expect(delivered.preference).toBeNull();
            expect(delivered.nextReminderAt).toBeNull();
            expect(JSON.stringify(delivered)).not.toContain(note);
            expect((await bearer.get(rules)).status()).toBe(401);
            expect((await bearer.get(channels)).status()).toBe(401);
            expect((await bearer.get(weatherPath)).status()).toBe(401);
            expect(
              (await bearer.put(weatherPath, { data: weather })).status(),
            ).toBe(401);
          } else {
            expect(delivered.nextReminderAt).toBeTruthy();
            expect(delivered.preference.categories).toContain("recurring");
            expect(delivered.data).toContainEqual(
              expect.objectContaining({ title: note, kind: "recurring" }),
            );
            await expect(await bearer.get(rules)).toBeOK();
            await expect(await bearer.get(channels)).toBeOK();
            await expect(await bearer.get(weatherPath)).toBeOK();
            expect(delivered.data).toContainEqual(
              expect.objectContaining({ kind: "weather_rain_start" }),
            );
          }
          if (scope === "workspace.todo:read") {
            expect(response.status()).toBe(401);
            expect(delivered.data).toEqual([
              expect.objectContaining({ id: notice.id, kind: "todo_due" }),
            ]);
            expect(delivered.pagination.total).toBe(1);
            continue;
          }
          if (scope === "workspace.young-notification:read") {
            expect(delivered.data).toEqual([]);
            expect(delivered.pagination.total).toBe(0);
            expect(response.status()).toBe(401);
            await expect(
              await bearer.get("/api/workspace/young-notifications"),
            ).toBeOK();
            continue;
          }
          await expect(response).toBeOK();
          expect((await response.json()).data).toContainEqual(
            expect.objectContaining({ id: notice.id, readAt: null }),
          );
          expect(
            (
              await bearer.post(
                `${inbox}/${encodeURIComponent(notice.id)}/read`,
              )
            ).status(),
          ).toBe(401);
        } else if (endpoint === "graphql") {
          if (scope === allScopes) {
            const graph = await bearer.post(resource, {
              data: {
                query: `query {
              workspace { noticeKeywords reminders { items { id text paused } } notificationPreferences { channel version }
                weatherReminders {rainCampus version}
                notifications { items { title } } }
            }`,
              },
            });
            await expect(graph).toBeOK();
            const result = await graph.json();
            expect(result.errors).toBeUndefined();
            expect(result.data.workspace.noticeKeywords).toEqual([id]);
            expect(result.data.workspace.weatherReminders).toEqual({
              rainCampus: "ustc-main",
              version: 1,
            });
            expect(result.data.workspace.notifications.items).toContainEqual({
              title,
            });
            expect(result.data.workspace.reminders.items).toContainEqual(
              expect.objectContaining({ text: note, id: rule.id }),
            );
            expect(
              result.data.workspace.notificationPreferences,
            ).toContainEqual({ channel: "qq", version: 1 });
            expect(result.data.workspace.notifications.items).toContainEqual({
              title: note,
            });
            const mutate = async (
              query: string,
              variables: Record<string, unknown>,
            ) => {
              const response = await bearer.post(resource, {
                data: { query, variables },
              });
              await expect(response).toBeOK();
              const answer = await response.json();
              expect(answer.errors).toBeUndefined();
              return answer.data;
            };
            const created = await mutate(
              `mutation($input:CreateWorkspaceReminderInput!, $weather:SetWeatherRemindersInput!){
               workspaceWeatherRemindersSet(input:$weather){version rainQQ}
               workspaceNoticeKeywordSet(keyword:"班车", subscribed:true){ keyword subscribed }
               workspaceReminderCreate(input:$input){ id version paused frequency cronExpression timeOfDay }
               workspaceNotificationPreferenceSet(input:{channel:"inbox",categories:["recurring","todo"],version:0}) { version }
            }`,
              {
                weather: { ...weather, version: 1, rainQQ: false },
                input: {
                  ...spec,
                  frequency: "cron",
                  timeOfDay: undefined,
                  cronExpression: "15 8,18 * * 1-5",
                  text: "A separate rule",
                  requestId: randomUUID(),
                },
              },
            );
            expect(created.workspaceWeatherRemindersSet).toEqual({
              version: 2,
              rainQQ: false,
            });
            expect(created.workspaceNoticeKeywordSet).toEqual({
              keyword: "校车",
              subscribed: true,
            });
            expect(created.workspaceNotificationPreferenceSet).toEqual({
              version: 1,
            });
            expect(created.workspaceReminderCreate).toMatchObject({
              frequency: "cron",
              cronExpression: "15 8,18 * * 1-5",
              timeOfDay: "08:15",
            });
            const { id: ruleId, version } = created.workspaceReminderCreate;
            const updated = await mutate(
              `mutation($id:Int!,$input:UpdateWorkspaceReminderInput!){
               workspaceReminderUpdate(id:$id,input:$input){ id version paused }
            }`,
              { id: ruleId, input: { ...spec, paused: true, version } },
            );
            expect(updated.workspaceReminderUpdate).toEqual({
              id: ruleId,
              version: 2,
              paused: true,
            });
            const deleted = await mutate(
              `mutation($id:Int!){
              workspaceReminderDelete(id:$id,version:2){ id success }
            }`,
              { id: ruleId },
            );
            expect(deleted.workspaceReminderDelete).toEqual({
              id: String(ruleId),
              success: true,
            });
            continue;
          }
          const response = await bearer.post(resource, {
            data: {
              query: `query {
            workspace { notifications(unread:true) {items {id kind title readAt} pageInfo {total} } }
          }`,
            },
          });
          await expect(response).toBeOK();
          const graph = await response.json();
          expect(graph.errors).toBeUndefined();
          expect(JSON.stringify(graph.data)).not.toContain(note);
          expect(JSON.stringify(graph.data)).not.toContain(title);
          expect(graph.data.workspace.notifications.items).toContainEqual(
            expect.objectContaining({ id: notice.id, readAt: null }),
          );
        } else {
          const client = new McpClient({
            name: "inbox-test",
            version: "1.0.0",
          });
          try {
            await client.connect(
              new StreamableHTTPClientTransport(new URL(resource), {
                requestInit: { headers },
              }),
            );
            if (scope === allScopes) {
              const current = await client.callTool({
                name: "workspace_weather_reminders_get",
                arguments: { mode: "full" },
              });
              expect(current.structuredContent).toMatchObject({
                rainEnabled: true,
                rainQQ: false,
                version: 2,
              });
              const disabled = await client.callTool({
                name: "workspace_weather_reminders_set",
                arguments: {
                  ...weather,
                  version: 2,
                  rainEnabled: false,
                  rainQQ: false,
                  mode: "full",
                },
              });
              expect(disabled.structuredContent).toMatchObject({
                rainEnabled: false,
                rainQQ: false,
                version: 3,
              });
              const terms = await client.callTool({
                name: "workspace_notice_keyword_list",
                arguments: { mode: "full" },
              });
              expect(terms.structuredContent).toEqual({
                success: true,
                keywords: [id, "校车"],
              });
              const removed = await client.callTool({
                name: "workspace_notice_keyword_set",
                arguments: { keyword: "校车", subscribed: false, mode: "full" },
              });
              expect(removed.structuredContent).toEqual({
                success: true,
                keyword: "校车",
                subscribed: false,
              });
              const listedNotices = await client.callTool({
                name: "workspace_notification_list",
                arguments: { mode: "full" },
              });
              expect(JSON.stringify(listedNotices.structuredContent)).toContain(
                title,
              );
              const listed = await client.callTool({
                name: "workspace_reminder_list",
                arguments: { mode: "full" },
              });
              expect(listed.structuredContent).toMatchObject({
                data: expect.arrayContaining([
                  expect.objectContaining({ text: note, id: rule.id }),
                ]),
              });
              const scheduled = await client.callTool({
                name: "workspace_reminder_create",
                arguments: {
                  ...spec,
                  requestId: randomUUID(),
                  frequency: "cron",
                  timeOfDay: undefined,
                  cronExpression: "*/20 9-11 * * 1-5",
                  mode: "full",
                },
              });
              expect(scheduled.structuredContent).toMatchObject({
                frequency: "cron",
                cronExpression: "*/20 9-11 * * 1-5",
                timeOfDay: "09:00",
                version: 1,
              });
              const savedRule = scheduled.structuredContent;
              if (
                !savedRule ||
                typeof savedRule !== "object" ||
                !("id" in savedRule) ||
                typeof savedRule.id !== "number"
              )
                throw new Error("Missing cron reminder ID");
              const removedSchedule = await client.callTool({
                name: "workspace_reminder_delete",
                arguments: {
                  id: savedRule.id,
                  version: 1,
                  mode: "full",
                },
              });
              expect(removedSchedule.structuredContent).toMatchObject({
                success: true,
              });
              const saved = await client.callTool({
                name: "workspace_notification_preference_set",
                arguments: { channel: "ios", categories: ["todo"], version: 0 },
              });
              expect(saved.structuredContent).toMatchObject({
                channel: "ios",
                categories: ["todo"],
                version: 1,
              });
              continue;
            }
            const result = await client.callTool({
              name: "workspace_notification_list",
              arguments: { unread: true, mode: "full" },
            });
            expect(result.isError).not.toBe(true);
            expect(JSON.stringify(result.structuredContent)).not.toContain(
              note,
            );
            expect(JSON.stringify(result.structuredContent)).not.toContain(
              title,
            );
            expect(result.structuredContent).toMatchObject({
              data: expect.arrayContaining([
                expect.objectContaining({ id: notice.id, readAt: null }),
              ]),
            });
            const read = await client.callTool({
              name: "workspace_notification_read",
              arguments: { id: notice.id, mode: "full" },
            });
            expect(read.structuredContent).toMatchObject({
              id: notice.id,
              success: true,
            });
          } finally {
            await client.close();
          }
        }
      } finally {
        await bearer.dispose();
      }
    }
    expect((await inboxItem()).readAt).toBeTruthy();
  } finally {
    await db.query(
      `DELETE FROM "PublicationEventOutbox" WHERE "aggregateId" IN (SELECT id FROM "Publication" WHERE "sourceId"=$1)`,
      [sourceId],
    );
    await db.query(`DELETE FROM "PublicationSource" WHERE id=$1`, [sourceId]);
    await db.query(`DELETE FROM "IngestionRun" WHERE "clientRunId"=$1`, [
      sourceId,
    ]);
    await db.query(
      `DELETE FROM "UserNoticeKeyword" WHERE "userId"=$1 AND keyword IN ($2,'校车')`,
      [user.id, id],
    );
    await db.query(
      'DELETE FROM "CampusNotification" WHERE "userId"=$1 AND id=$2',
      [user.id, id],
    );
    await db.query('DELETE FROM "WeatherReminder" WHERE "userId"=$1', [
      user.id,
    ]);
    await db.query(
      'DELETE FROM "WorkspaceReminder" WHERE "userId"=$1 AND "requestId"=$2',
      [user.id, id],
    );
    await db.query('DELETE FROM "NotificationPreference" WHERE "userId"=$1', [
      user.id,
    ]);
    await db.query('DELETE FROM "Todo" WHERE id=$1', [id]);
    await db.query(
      'DELETE FROM "CampusNotification" WHERE "userId"=$1 AND "sourceId"=$2',
      [user.id, id],
    );
    await db.end();
  }
});
test("an import does not notify a favorite that was still committing", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const writer = new Client({ connectionString });
  const saver = new Client({ connectionString });
  const auth = await request.post("/api/auth/sign-in/email", login);
  await expect(auth).toBeOK();
  const { user } = await auth.json();
  const youngId = randomUUID();
  const entries = async () => {
    const response = await request.get(inbox, { params: { pageSize: 100 } });
    await expect(response).toBeOK();
    return ((await response.json()).data as Notice[]).filter((n) =>
      n.title.includes("COMMIT-NOTICE"),
    );
  };
  await Promise.all([writer.connect(), saver.connect()]);
  try {
    await writer.query(`SET lock_timeout='2s';
      INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId") VALUES(81255,981255,'COMMIT-NOTICE.01',1,1);
      INSERT INTO "Exam"(id,"jwId","sectionId","examDate","startTime","endTime")
        VALUES(81255,123456789012355,81255,current_date+20,900,1100)`);
    await writer.query(
      `INSERT INTO "YoungEvent" ("youngId",name,location,"isActive","rawJson")
        VALUES($1,'COMMIT-NOTICE show','A',true,'{}')`,
      [youngId],
    );
    await saver.query("BEGIN; SET LOCAL ROLE life_ustc_runtime");
    await saver.query("SELECT set_config('app.user_id',$1,true)", [user.id]);
    await saver.query(
      `INSERT INTO "UserSectionSubscription"("userId","sectionId") VALUES($1,81255)`,
      [user.id],
    );
    await saver.query(
      `INSERT INTO "UserYoungEventSubscription"(id,"userId","youngId","observedState")
        VALUES($1,$2,$1,$3)`,
      [
        youngId,
        user.id,
        JSON.stringify([
          "COMMIT-NOTICE show",
          "A",
          null,
          null,
          false,
          null,
          null,
          null,
          null,
        ]),
      ],
    );
    await writer.query(`UPDATE "Exam" SET "startTime"=930 WHERE id=81255`);
    await writer.query(
      `UPDATE "YoungEvent" SET location='B' WHERE "youngId"=$1`,
      [youngId],
    );
    await saver.query("COMMIT");
    expect(await entries()).toEqual([]);
    await writer.query(`UPDATE "Exam" SET "startTime"=1000 WHERE id=81255`);
    await writer.query(
      `UPDATE "YoungEvent" SET location='C' WHERE "youngId"=$1`,
      [youngId],
    );
    const changes = await entries();
    expect(changes).toHaveLength(2);
    expect(changes.find((n) => n.kind === "exam_changed")?.body).toContain(
      "09:30",
    );
    expect(changes.find((n) => n.kind === "event_changed")?.body).toContain(
      "「B」",
    );
    expect(await entries()).toEqual(changes);
  } finally {
    await saver.query("ROLLBACK");
    await saver.end();
    await writer.query('DELETE FROM "YoungNotification" WHERE "youngId"=$1', [
      youngId,
    ]);
    await writer.query(
      'DELETE FROM "UserYoungEventSubscription" WHERE "youngId"=$1',
      [youngId],
    );
    await writer.query('DELETE FROM "YoungEvent" WHERE "youngId"=$1', [
      youngId,
    ]);
    await writer.query(`DELETE FROM "CampusNotification" WHERE title LIKE '%COMMIT-NOTICE%';
      DELETE FROM "UserSectionSubscription" WHERE "sectionId"=81255;
      DELETE FROM "Exam" WHERE id=81255;
      DELETE FROM "Section" WHERE id=81255;`);
    await writer.end();
  }
});

test("a personal calendar rebuild sees one snapshot while a saved section changes", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const owner = randomUUID(),
    token = randomUUID(),
    homework = randomUUID();
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "User"(id,email,"calendarFeedToken","updatedAt")
      VALUES($1,$1||'@debug.local',$2,now())`,
      [owner, token],
    );
    // Seed section 1 is watched by other workflow users. Mutating homework
    // there would leave unrelated, durable changes in their inboxes.
    await db.query(`INSERT INTO "Section"(id,"jwId",code,"courseId","semesterId")
      VALUES (81247,981247,'SNAPSHOT-NOTICE',1,1)`);
    await db.query(
      `INSERT INTO "Homework"(id,title,"updatedAt","sectionId","submissionDueAt")
      VALUES ($1,'BeforeSnapshot',now(),81247,now()+interval '6 hours')`,
      [homework],
    );
    await db.query(
      `INSERT INTO "UserSectionSubscription"("userId","sectionId") VALUES ($1,81247)`,
      [owner],
    );
    await db.query(
      `BEGIN; SET LOCAL lock_timeout='2s'; LOCK TABLE "Schedule" IN ACCESS EXCLUSIVE MODE`,
    );
    const feed = request.get(`/api/calendar-feeds/${owner}:${token}.ics`);
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(`SELECT 1 FROM pg_locks
        WHERE relation = '"Schedule"'::regclass AND mode = 'AccessShareLock'
          AND NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`)
            ).rowCount,
          { intervals: [20, 50, 100], timeout: 3500 },
        )
        .toBeGreaterThan(0);
      // Pause the relation reads, then remove the saved object and its work.
      // Mixing snapshots here produced a null section or omitted its homework.
      await db.query(
        'DELETE FROM "UserSectionSubscription" WHERE "userId"=$1',
        [owner],
      );
      await db.query('DELETE FROM "Homework" WHERE id=$1', [homework]);
      await db.query("COMMIT");
    } finally {
      await db.query("ROLLBACK");
    }
    const response = await feed;
    await expect(response).toBeOK();
    expect(await response.text()).toContain("BeforeSnapshot");
  } finally {
    await db.query("ROLLBACK");
    await db.query('DELETE FROM "User" WHERE id=$1', [owner]);
    await db.query('DELETE FROM "Homework" WHERE id=$1', [homework]);
    await db.query('DELETE FROM "Section" WHERE id=81247');
    await db.end();
  }
});

test("the first reminder refresh cannot revive a completed, removed or rescheduled todo", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const signed = await request.post("/api/auth/sign-in/email", login);
  await expect(signed).toBeOK();
  const { user } = await signed.json();
  const todos = "/api/workspace/todos";
  const ids: string[] = [];
  try {
    await expect(await request.get(inbox)).toBeOK();
    const before = await request.get("/_internal/shell-bootstrap");
    const unread = (await before.json()).navigation
      .unreadActivityNotificationsCount;
    // Stop the refresh after candidate selection, then let the edit reach
    // its withdrawal trigger. Both writers now need the notification table.
    const waiting = async () =>
      (
        await db.query(`SELECT count(*)::int AS n FROM pg_locks
          WHERE relation = '"CampusNotification"'::regclass AND mode = 'RowExclusiveLock'
            AND NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))`)
      ).rows[0].n;
    for (const operation of ["complete", "remove", "clear deadline"]) {
      const created = await request.post(todos, {
        data: {
          title: `Overlap ${operation}`,
          dueAt: new Date(Date.now() + 3600000).toISOString(),
        },
      });
      await expect(created).toBeOK();
      const { id } = await created.json();
      ids.push(id);
      const path = `${todos}/${id}`;
      await db.query('BEGIN; LOCK TABLE "CampusNotification" IN SHARE MODE');
      const refresh = request.get(inbox);
      await expect.poll(waiting).toBe(1);
      const change =
        operation === "remove"
          ? request.delete(path)
          : request.patch(path, {
              data:
                operation === "complete"
                  ? { completed: true }
                  : { dueAt: null },
            });
      await expect.poll(waiting).toBe(2);
      await db.query("COMMIT");
      await expect(await refresh).toBeOK();
      await expect(await change).toBeOK();

      // A second list read would reconcile the stale row and hide this race.
      const shell = await request.get("/_internal/shell-bootstrap");
      await expect(shell).toBeOK();
      expect(
        (await shell.json()).navigation.unreadActivityNotificationsCount,
      ).toBe(unread);
      expect(
        (
          await db.query(
            `SELECT id FROM "CampusNotification"
        WHERE "userId"=$1 AND kind='todo_due' AND "sourceId"=$2 AND "expiresAt">clock_timestamp()`,
            [user.id, id],
          )
        ).rows,
      ).toEqual([]);
    }
  } finally {
    await db.query("ROLLBACK");
    await db.query(`DELETE FROM "Todo" WHERE id=ANY($1)`, [ids]);
    await db.query(
      `DELETE FROM "CampusNotification" WHERE "userId"=$1 AND "sourceId"=ANY($2)`,
      [user.id, ids],
    );
    await db.end();
  }
});
