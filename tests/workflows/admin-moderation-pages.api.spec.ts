import { expect, test } from "@playwright/test";
import { Client } from "pg";

const login = {
  data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
};

async function workflowDb() {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  return db;
}

for (const queue of ["homeworks", "descriptions"] as const) {
  test(`${queue} keep the row, editor and total from the same snapshot`, async ({
    request,
  }) => {
    const db = await workflowDb();
    const first = crypto.randomUUID();
    const next = crypto.randomUUID();
    const user = crypto.randomUUID();
    const marker = crypto.randomUUID();
    const path = `/api/admin/${queue}?search=${marker}&pageSize=1`;
    const homework = queue === "homeworks";
    const table = homework ? '"Homework"' : '"Description"';
    const column = homework ? "title" : "content";
    const editor = homework ? "createdBy" : "lastEditedBy";
    async function add(id: string, date: string) {
      await db.query(
        `INSERT INTO "Homework"(id,title,"sectionId","createdById","createdAt","updatedAt")
         SELECT $1,$2,id,$3,$4::timestamp,$4::timestamp FROM "Section" LIMIT 1`,
        [id, homework ? `${marker} old` : "Other title", user, date],
      );
      if (!homework)
        await db.query(
          `INSERT INTO "Description"(id,content,"homeworkId","lastEditedById","createdAt","updatedAt")
           VALUES ($1,$2,$1,$3,$4::timestamp,$4::timestamp)`,
          [id, `${marker} old`, user, date],
        );
    }
    try {
      await expect(
        await request.post("/api/auth/sign-in/email", login),
      ).toBeOK();
      await db.query(
        `INSERT INTO "User"(id,name,email,"updatedAt") VALUES ($1,'First',$2,now())`,
        [user, `${user}@example.invalid`],
      );
      await add(first, "2031-01-02");
      const initial = await request.get(path);
      await expect(initial).toBeOK();
      const before = await initial.json();
      expect(before).toMatchObject({
        data: [
          { id: first, [column]: `${marker} old`, [editor]: { name: "First" } },
        ],
        pagination: { total: 1 },
      });

      // The policy stalls the restricted reader after it acquires a snapshot.
      // The isolated fixture writer can still commit all three changes.
      await db.query(`CREATE POLICY pause_moderation_list ON ${table} AS RESTRICTIVE
        FOR SELECT TO life_ustc_runtime
        USING ((SELECT true FROM pg_advisory_xact_lock(2416)));
        SELECT pg_advisory_lock(2416)`);
      const pending = request.get(path);
      try {
        await expect
          .poll(async () => {
            const { rows } = await db.query(`SELECT EXISTS(SELECT FROM pg_locks
            WHERE locktype='advisory' AND NOT granted
            AND pg_backend_pid()=ANY(pg_blocking_pids(pid))) AS waiting`);
            return rows[0].waiting;
          })
          .toBe(true);
        await db.query("BEGIN");
        try {
          await db.query(`UPDATE ${table} SET ${column}=$2 WHERE id=$1`, [
            first,
            `${marker} new`,
          ]);
          await db.query(`UPDATE "User" SET name='Second' WHERE id=$1`, [user]);
          await add(next, "2031-01-01");
          await db.query("COMMIT");
        } catch (error) {
          await db.query("ROLLBACK");
          throw error;
        }
      } finally {
        await db.query("SELECT pg_advisory_unlock(2416)");
      }
      const during = await pending;
      await expect(during).toBeOK();
      expect(await during.json()).toEqual(before);
      const after = await request.get(path);
      await expect(after).toBeOK();
      expect(await after.json()).toMatchObject({
        data: [
          {
            id: first,
            [column]: `${marker} new`,
            [editor]: { name: "Second" },
          },
        ],
        pagination: { total: 2 },
      });
      const beyond = await request.get(`${path}&page=3`);
      await expect(beyond).toBeOK();
      expect(await beyond.json()).toMatchObject({
        data: [],
        pagination: { page: 3, total: 2 },
      });
    } finally {
      await db.query(`DROP POLICY IF EXISTS pause_moderation_list ON ${table}`);
      await db.query('DELETE FROM "Homework" WHERE id=ANY($1::text[])', [
        [first, next],
      ]);
      await db.query('DELETE FROM "User" WHERE id=$1', [user]);
      await db.end();
    }
  });
}

test("moderation pages keep target-specific fields and tied rows across the 200-row boundary", async ({
  request,
}) => {
  const db = await workflowDb();
  const id = crypto.randomUUID();
  try {
    const signIn = await request.post("/api/auth/sign-in/email", login);
    await expect(signIn).toBeOK();
    const { user } = await signIn.json();
    const {
      rows: [target],
    } = await db.query(`
      SELECT st.id AS assignment, s.id AS section, s.code, s."jwId",
        c.id AS course, c.code AS "courseCode", c."jwId" AS "courseJwId", c."nameCn",
        t.id AS teacher, t."nameCn" AS "teacherName", e.id AS event, e.name, e."youngId"
      FROM "SectionTeacher" st
      JOIN "Section" s ON s.id = st."sectionId"
      JOIN "Course" c ON c.id = s."courseId"
      JOIN "Teacher" t ON t.id = st."teacherId"
      CROSS JOIN "YoungEvent" e
      LIMIT 1`);
    await db.query(
      `INSERT INTO "Homework"(id,title,"sectionId","createdById","updatedAt")
       VALUES ($1,$1,$2,$3,now())`,
      [id, target.section, user.id],
    );
    await db.query(
      `INSERT INTO "Description"(id,content,"homeworkId","lastEditedById","updatedAt")
       VALUES ($1,'Review',$1,$2,now())`,
      [id, user.id],
    );
    await db.query(
      `INSERT INTO "Comment"(id,body,"createdAt","updatedAt","userId","sectionId",
         "courseId","teacherId","homeworkId","sectionTeacherId","youngEventId")
       SELECT $1 || '-' || lpad(i::text,3,'0'), $1, '2035-01-01', '2035-01-01',
         CASE WHEN i>0 THEN $2 END, CASE WHEN i%6=0 THEN $3::int END,
         CASE WHEN i%6=1 THEN $4::int END, CASE WHEN i%6=2 THEN $5::int END,
         CASE WHEN i%6=3 THEN $1 END, CASE WHEN i%6=4 THEN $6::int END,
         CASE WHEN i%6=5 THEN $7::int END
       FROM generate_series(0,200) i`,
      [
        id,
        user.id,
        target.section,
        target.course,
        target.teacher,
        target.assignment,
        target.event,
      ],
    );

    const course = {
      jwId: target.courseJwId,
      code: target.courseCode,
      nameCn: target.nameCn,
    };
    const section = { jwId: target.jwId, code: target.code };
    const homework = { id, title: id, section };
    const targets = [
      { section: { ...section, course } },
      { course },
      { teacher: { id: target.teacher, nameCn: target.teacherName } },
      { homework },
      {
        sectionTeacher: {
          section: { ...section, course },
          teacher: { nameCn: target.teacherName },
        },
      },
      {
        youngEvent: {
          id: target.event,
          name: target.name,
          youngId: target.youngId,
        },
      },
    ];
    const url = "/api/admin/comments?status=all&pageSize=200";
    const first = await request.get(url);
    const next = await request.get(`${url}&page=2`);
    await expect(first).toBeOK();
    await expect(next).toBeOK();
    const page = await first.json();
    const later = await next.json();
    expect(page.data).toHaveLength(200);
    expect(later.pagination.total).toBe(page.pagination.total);
    const comments = [...page.data, later.data[0]];
    expect(comments.map((row) => row.id)).toEqual(
      Array.from(
        { length: 201 },
        (_, i) => `${id}-${String(200 - i).padStart(3, "0")}`,
      ),
    );
    expect(comments[200].user).toBeNull();
    for (const [i, expected] of targets.entries()) {
      const row = comments[200 - i];
      const { section, course, teacher, homework, sectionTeacher, youngEvent } =
        row;
      expect({
        section,
        course,
        teacher,
        homework,
        sectionTeacher,
        youngEvent,
      }).toEqual({
        section: null,
        course: null,
        teacher: null,
        homework: null,
        sectionTeacher: null,
        youngEvent: null,
        ...expected,
      });
      if (i) expect(row.user).toEqual({ name: user.name });
    }

    async function description(search: string) {
      const params = new URLSearchParams({
        targetType: "homework",
        search,
        pageSize: "200",
      });
      const response = await request.get(`/api/admin/descriptions?${params}`);
      await expect(response).toBeOK();
      return (await response.json()).data.find(
        (row: { id: string }) => row.id === id,
      );
    }
    // Only a direct section target is searchable by its section code.
    expect(await description(target.code)).toBeUndefined();
    const byTitle = await description(id);
    expect(await description(target.courseCode)).toEqual(byTitle);
    expect(byTitle.homework).toEqual({
      ...homework,
      section: { ...section, course },
    });
    expect(Object.keys(byTitle.lastEditedBy).sort()).toEqual([
      "id",
      "image",
      "name",
      "username",
    ]);
    const assignments = await request.get(`/api/admin/homeworks?search=${id}`);
    await expect(assignments).toBeOK();
    const {
      data: [assignment],
    } = await assignments.json();
    expect(assignment.section).toEqual({
      id: target.section,
      ...section,
      course,
    });
    expect(assignment.createdBy).toEqual(byTitle.lastEditedBy);
    expect(assignment.updatedBy).toBeNull();
    expect(assignment.deletedBy).toBeNull();
    for (const queue of ["comments", "homeworks", "descriptions"]) {
      expect(
        (await request.get(`/api/admin/${queue}?pageSize=201`)).status(),
      ).toBe(400);
    }
  } finally {
    await db.query('DELETE FROM "Comment" WHERE body=$1', [id]);
    await db.query('DELETE FROM "Homework" WHERE id=$1', [id]);
    await db.end();
  }
});
