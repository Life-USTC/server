import { expect, test } from "@playwright/test";
import { Client } from "pg";

test.beforeEach(async ({ request }) => {
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
});

test("publish homework, discuss it, mark it completed, edit and remove it", async ({
  baseURL,
  playwright,
  request,
}) => {
  const sectionResponse = await request.get("/api/catalog/sections/9902001");
  await expect(sectionResponse).toBeOK();
  const section = await sectionResponse.json();
  const title = `Homework workflow ${crypto.randomUUID()}`;
  const initialDescription = "Initial assignment\nBring a calculator";
  const created = await request.post("/api/community/section-homeworks", {
    data: {
      sectionId: section.id,
      title,
      description: initialDescription,
    },
  });
  await expect(created).toBeOK();
  const { id } = await created.json();
  const path = `/api/community/section-homeworks/${id}`;
  expect(await (await request.get(path)).json()).toMatchObject({
    homework: { id, title },
  });
  const descriptionPath = `/api/community/descriptions?targetType=homework&homeworkId=${id}`;
  const initial = await request.get(descriptionPath);
  await expect(initial).toBeOK();
  expect(await initial.json()).toMatchObject({
    description: {
      content: initialDescription,
      renderedHtml: "<p>Initial assignment<br>\nBring a calculator</p>",
    },
    history: [{ previousContent: null, nextContent: initialDescription }],
  });
  const comment = await request.post("/api/community/comments", {
    data: {
      targetType: "homework",
      homeworkId: id,
      body: `Question about ${title}`,
    },
  });
  await expect(comment).toBeOK();
  const { id: commentId } = await comment.json();
  await test.step("reject an older browser account before changing a discussion", async () => {
    const headers = { "x-life-expected-viewer": "previous-account" };
    const path = `/api/community/comments/${commentId}`;
    const reactions = `${path}/reactions`;
    expect(
      (
        await request.patch(path, {
          headers,
          data: { body: "From another tab" },
        })
      ).status(),
    ).toBe(409);
    expect(
      (
        await request.post(reactions, { headers, data: { type: "heart" } })
      ).status(),
    ).toBe(409);
    expect(
      (await request.delete(`${reactions}?type=heart`, { headers })).status(),
    ).toBe(409);
    expect((await request.delete(path, { headers })).status()).toBe(409);
  });
  const thread = `/api/community/comments?targetType=homework&homeworkId=${id}`;
  const threadResponse = await request.get(thread);
  await expect(threadResponse).toBeOK();
  const { data: comments } = await threadResponse.json();
  expect(comments).toContainEqual(
    expect.objectContaining({
      id: commentId,
      body: `Question about ${title}`,
      reactions: [],
    }),
  );
  await test.step("read a discussion as its author and a signed-out visitor", async () => {
    const visitor = await playwright.request.newContext({ baseURL });
    const createdComments: string[] = [];
    try {
      for (const fields of [
        {
          body: "Only signed-in classmates",
          visibility: "logged_in_only",
          isAnonymous: true,
        },
        { body: "First reply", parentId: commentId },
        { body: "Second reply", parentId: commentId },
      ]) {
        const response = await request.post("/api/community/comments", {
          data: { targetType: "homework", homeworkId: id, ...fields },
        });
        await expect(response).toBeOK();
        createdComments.push((await response.json()).id);
      }
      const [restricted, ...replies] = createdComments;
      const query = `query Discussion($id: ID!, $root: ID!, $cursor: String) {
        community {
          comments(target: {targetType: HOMEWORK, homeworkId: $id}) {
            items { id isAnonymous authorHidden author { id } canEdit canDelete canModerate }
            pageInfo { total }
            hiddenCount
            viewer { userId isAuthenticated isAdmin }
          }
          comment(id: $root) { focusId thread { id } }
          commentReplies(id: $root, limit: 1, cursor: $cursor) {
            rootId thread { replies { id } } nextCursor
          }
          description(target: {targetType: HOMEWORK, homeworkId: $id}) {
            description { content renderedHtml } history { id }
          }
        }
      }`;
      const variables = { id, root: commentId };
      for (const reader of [visitor, request]) {
        const page = await reader.get(thread);
        await expect(page).toBeOK();
        const { data, pagination, meta } = await page.json();
        const response = await reader.post("/api/graphql", {
          data: { query, variables },
        });
        await expect(response).toBeOK();
        const graph = await response.json();
        expect(graph.errors).toBeUndefined();
        const community = graph.data.community;
        expect(data).toMatchObject(community.comments.items);
        expect(community.comments).toMatchObject({
          pageInfo: { total: pagination.total },
          hiddenCount: meta.hiddenCount,
          viewer: {
            userId: meta.viewer.userId,
            isAuthenticated: reader === request,
            isAdmin: false,
          },
        });
        expect(
          community.comments.items.some(
            (item: { id: string }) => item.id === restricted,
          ),
        ).toBe(reader === request);
        expect(community.comment.focusId).toBe(commentId);
        expect(community.description).toEqual({
          description: {
            content: initialDescription,
            renderedHtml: "<p>Initial assignment<br>\nBring a calculator</p>",
          },
          history: [],
        });
        const firstPage = community.commentReplies;
        expect(firstPage.rootId).toBe(commentId);
        expect(firstPage.nextCursor).toBeTruthy();
        const next = await reader.post("/api/graphql", {
          data: {
            query,
            variables: { ...variables, cursor: firstPage.nextCursor },
          },
        });
        const secondPage = (await next.json()).data.community.commentReplies;
        expect(secondPage.nextCursor).toBeNull();
        expect(
          [firstPage, secondPage]
            .map((page) => page.thread[0].replies[0].id)
            .sort(),
        ).toEqual(replies.toSorted());
      }
      const denied = await visitor.post("/api/graphql", {
        data: {
          query:
            "query($id: ID!) { community { comment(id: $id) { thread { body } } } }",
          variables: { id: restricted },
        },
      });
      const deniedBody = await denied.json();
      expect(deniedBody.data).toBeNull();
      expect(["FORBIDDEN", "NOT_FOUND"]).toContain(
        deniedBody.errors[0].extensions.code,
      );
    } finally {
      await visitor.dispose();
      for (const createdId of createdComments.reverse()) {
        await expect(
          await request.delete(`/api/community/comments/${createdId}`),
        ).toBeOK();
      }
    }
  });
  await test.step("reject duplicate comment deletion targets before writing", async () => {
    const endpoint = "/api/community/comments/batch";
    for (const duplicate of [commentId, ` ${commentId} `]) {
      const rejected = await request.delete(endpoint, {
        data: { ids: [commentId, duplicate] },
      });
      expect(rejected.status()).toBe(400);
      expect(await rejected.json()).toEqual({ error: "Invalid batch payload" });
      const current = await request.get(thread);
      await expect(current).toBeOK();
      expect((await current.json()).data).toEqual(comments);
    }
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const distinct = await request.delete(endpoint, { data: { ids } });
    await expect(distinct).toBeOK();
    expect(await distinct.json()).toMatchObject({
      results: ids.map((id) => ({ id, success: false })),
    });
  });
  await expect(
    await request.patch(`/api/community/comments/${commentId}`, {
      data: { body: "Question resolved" },
    }),
  ).toBeOK();
  expect((await (await request.get(thread)).json()).data).toContainEqual(
    expect.objectContaining({ id: commentId, body: "Question resolved" }),
  );
  await test.step("reject duplicate homework completion targets before writing", async () => {
    const endpoint = "/api/workspace/homeworks/completions";
    const before = await request.get(path);
    await expect(before).toBeOK();
    const { homework } = await before.json();
    for (const duplicate of [id, ` ${id} `]) {
      const rejected = await request.put(endpoint, {
        data: {
          items: [
            { homeworkId: id, completed: true },
            { homeworkId: duplicate, completed: false },
          ],
        },
      });
      expect(rejected.status()).toBe(400);
      expect(await rejected.json()).toEqual({
        error: "Invalid completion batch payload",
      });
      const current = await request.get(path);
      await expect(current).toBeOK();
      expect((await current.json()).homework.completion).toEqual(
        homework.completion,
      );
    }
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    const distinct = await request.put(endpoint, {
      data: {
        items: ids.map((homeworkId) => ({ homeworkId, completed: true })),
      },
    });
    await expect(distinct).toBeOK();
    expect(await distinct.json()).toMatchObject({
      results: ids.map((homeworkId) => ({ homeworkId, success: false })),
    });
  });
  await expect(
    await request.put(`/api/workspace/homeworks/${id}/completion`, {
      data: { completed: true },
    }),
  ).toBeOK();
  const completed = await (await request.get(path)).json();
  expect(completed.homework.completion).toBeTruthy();
  await expect(
    await request.patch(path, {
      data: { title: `${title} edited`, description: "Updated assignment" },
    }),
  ).toBeOK();
  expect(await (await request.get(path)).json()).toMatchObject({
    homework: {
      id,
      title: `${title} edited`,
      description: { content: "Updated assignment" },
    },
  });
  const edited = await request.get(descriptionPath);
  await expect(edited).toBeOK();
  const { description, history } = await edited.json();
  expect(history).toMatchObject([
    { previousContent: initialDescription, nextContent: "Updated assignment" },
    { previousContent: null, nextContent: initialDescription },
  ]);

  const admin = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    await expect(
      await admin.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    const historyResponse = await admin.post("/api/graphql", {
      data: {
        query: `query History($id: ID!, $comment: ID!) {
          community {
            description(target: {targetType: HOMEWORK, homeworkId: $id}, includeHistory: true) {
              viewer { isAdmin }
              history { previousContent nextContent }
            }
            comment(id: $comment) { thread { canModerate } }
          }
        }`,
        variables: { id, comment: commentId },
      },
    });
    expect(await historyResponse.json()).toEqual({
      data: {
        community: {
          description: {
            viewer: { isAdmin: false },
            history: [
              {
                previousContent: initialDescription,
                nextContent: "Updated assignment",
              },
              { previousContent: null, nextContent: initialDescription },
            ],
          },
          comment: { thread: [{ canModerate: false }] },
        },
      },
    });
    await expect(
      await admin.patch(`/api/admin/descriptions/${description.id}`, {
        data: { content: "Moderated assignment" },
      }),
    ).toBeOK();
    const otherPage = await admin.get("/api/workspace/homeworks");
    await expect(otherPage).toBeOK();
    expect((await otherPage.json()).data).not.toContainEqual(
      expect.objectContaining({ id }),
    );
  } finally {
    await admin.dispose();
  }

  const moderated = await request.get(descriptionPath);
  await expect(moderated).toBeOK();
  expect(await moderated.json()).toMatchObject({
    description: {
      id: description.id,
      content: "Moderated assignment",
      lastEditedBy: { username: "dev-admin" },
    },
    history: [
      {
        previousContent: "Updated assignment",
        nextContent: "Moderated assignment",
      },
      {
        previousContent: initialDescription,
        nextContent: "Updated assignment",
      },
      { previousContent: null, nextContent: initialDescription },
    ],
  });
  const workspacePage = await request.get(
    "/api/workspace/homeworks?pageSize=50",
    {
      headers: { "accept-language": "en-US" },
    },
  );
  await expect(workspacePage).toBeOK();
  expect(workspacePage.headers()["cache-control"]).toMatch(/private, no-store/);
  expect((await workspacePage.json()).data).toContainEqual(
    expect.objectContaining({
      id,
      title: `${title} edited`,
      completion: completed.homework.completion,
      commentCount: 1,
      createdBy: expect.objectContaining({ username: "dev-user" }),
      section: expect.objectContaining({
        id: section.id,
        course: expect.objectContaining({
          namePrimary: section.course.nameEn || section.course.nameCn,
        }),
      }),
      description: expect.objectContaining({ content: "Moderated assignment" }),
    }),
  );
  await expect(
    await request.delete(`/api/community/comments/${commentId}`),
  ).toBeOK();
  expect((await (await request.get(thread)).json()).data).not.toContainEqual(
    expect.objectContaining({ id: commentId }),
  );
  await expect(await request.delete(path)).toBeOK();
  expect((await request.get(path)).status()).toBe(404);
  const stale = await request.patch(path, {
    data: { description: "Late edit" },
  });
  expect(stale.status()).toBe(403);
  expect(await stale.json()).toEqual({ error: "Homework deleted" });
});

test("keep a valid submission window when contributors edit one boundary at a time", async ({
  request,
}) => {
  const section = await request.get("/api/catalog/sections/9902001");
  await expect(section).toBeOK();
  const title = `Submission window ${crypto.randomUUID()}`;
  const start = "2031-11-18T21:00:00+08:00";
  const due = "2031-11-23T21:00:00+08:00";
  const base = "/api/community/section-homeworks";
  const created = await request.post(base, {
    data: {
      sectionId: (await section.json()).id,
      title,
      submissionStartAt: start,
      submissionDueAt: due,
    },
  });
  await expect(created).toBeOK();
  const { id } = await created.json();
  const path = `${base}/${id}`;
  try {
    const original = await request.get(path);
    await expect(original).toBeOK();
    const before = await original.json();
    expect(before.auditLogs).toHaveLength(1);
    const message = "Submission start must be before due";
    const lateStart = await request.patch(path, {
      data: {
        submissionStartAt: "2031-11-23T13:00:01Z",
        title: "Invalid update",
        description: "Do not publish",
      },
    });
    expect(lateStart.status()).toBe(400);
    expect(await lateStart.json()).toEqual({ error: message });

    const earlyDue = await request.post("/api/graphql", {
      data: {
        query: `mutation ($id: ID!, $input: UpdateHomeworkInput!) {
          homeworkUpdate(id: $id, input: $input) { id }
        }`,
        variables: { id, input: { submissionDueAt: "2031-11-18T12:59:59Z" } },
      },
    });
    expect(earlyDue.status()).toBe(400);
    expect(await earlyDue.json()).toMatchObject({
      errors: [{ message, extensions: { code: "BAD_USER_INPUT" } }],
    });
    const unchanged = await request.get(path);
    await expect(unchanged).toBeOK();
    expect(await unchanged.json()).toEqual(before);

    const laterStart = "2031-11-22T21:00:00+08:00";
    const earlierDue = "2031-11-20T21:00:00+08:00";
    const edits = await Promise.all([
      request.patch(path, { data: { submissionStartAt: laterStart } }),
      request.patch(path, { data: { submissionDueAt: earlierDue } }),
    ]);
    expect(edits.map((r) => r.status()).sort()).toEqual([200, 400]);
    const after = await request.get(path);
    await expect(after).toBeOK();
    const { homework, auditLogs } = await after.json();
    expect(auditLogs).toHaveLength(2);
    expect([homework.submissionStartAt, homework.submissionDueAt]).toEqual(
      edits[0]?.ok() ? [laterStart, due] : [start, earlierDue],
    );

    const equal = await request.patch(path, {
      data: { submissionStartAt: homework.submissionDueAt },
    });
    await expect(equal).toBeOK();
    const cleared = await request.patch(path, {
      data: { submissionStartAt: null, submissionDueAt: start },
    });
    await expect(cleared).toBeOK();
    expect(await (await request.get(path)).json()).toMatchObject({
      homework: { title, submissionStartAt: null, submissionDueAt: start },
    });
  } finally {
    await expect(await request.delete(path)).toBeOK();
  }
});

test("moderation that commits first prevents queued reactions and their audits", async ({
  request,
  playwright,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  await db.connect();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  const path = "/api/community/comments";
  const ids: string[] = [];
  const heart = { data: { type: "heart" } };
  try {
    await expect(
      await other.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    for (const author of [request, other]) {
      const created = await author.post(path, {
        data: {
          targetType: "section",
          sectionJwId: 9902001,
          body: "Reaction target",
        },
      });
      await expect(created).toBeOK();
      ids.push((await created.json()).id);
    }
    const own = `${path}/${ids[0]}/reactions`;
    const foreign = `${path}/${ids[1]}/reactions`;
    await expect(await request.post(foreign, heart)).toBeOK();
    await db.query("BEGIN");
    await db.query(
      `UPDATE "Comment" SET status='softbanned' WHERE id=ANY($1)`,
      [ids],
    );
    await db.query('LOCK TABLE "CommentReaction" IN SHARE MODE');
    const add = request.post(own, heart);
    const remove = request.delete(`${foreign}?type=heart`);
    await expect
      .poll(
        async () =>
          (
            await db.query(`SELECT count(DISTINCT pid)::int AS n FROM pg_locks
      WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))`)
          ).rows[0].n,
      )
      .toBe(2);
    await db.query("COMMIT");
    expect((await add).status()).toBe(403);
    // A hidden foreign comment is absent to the caller. Removal is a no-op.
    await expect(await remove).toBeOK();
    expect(
      (
        await db.query(
          `SELECT "commentId" FROM "CommentReaction" WHERE "commentId"=ANY($1)`,
          [ids],
        )
      ).rows,
    ).toEqual([{ commentId: ids[1] }]);
    expect(
      (
        await db.query(
          `SELECT "targetId" FROM "AuditLog" WHERE action='comment_react' AND "targetId"=ANY($1)`,
          [ids],
        )
      ).rows,
    ).toEqual([{ targetId: ids[1] }]);
  } finally {
    await db.query("ROLLBACK");
    await db.query(
      `DELETE FROM "AuditLog" WHERE "targetId"=ANY($1) AND "targetType"='comment'`,
      [ids],
    );
    await db.query(`DELETE FROM "Comment" WHERE id=ANY($1)`, [ids]);
    await db.end();
    await other.dispose();
  }
});

test("comment deletion distinguishes missing, foreign and locked targets and audits only the winner", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const ids = Array.from({ length: 4 }, () => crypto.randomUUID());
  const [missing, foreign, locked, own] = ids;
  const path = "/api/community/comments";
  await db.connect();
  try {
    await db.query(
      `INSERT INTO "Comment"(id,"rootId",body,"sectionId","userId",status,"updatedAt")
      SELECT c.id,c.id,c.id,1,u.id,c.status::"CommentStatus",now()
      FROM (VALUES ($1::text,'dev-admin@debug.local','active'),
                   ($2::text,'dev-user@debug.local','softbanned'),
                   ($3::text,'dev-user@debug.local','active')) c(id,email,status)
      JOIN "User" u ON u.email=c.email`,
      [foreign, locked, own],
    );
    const batch = await request.delete(`${path}/batch`, { data: { ids } });
    await expect(batch).toBeOK();
    expect((await batch.json()).results).toMatchObject([
      { id: missing, success: false, error: { code: "not_found" } },
      { id: foreign, success: false, error: { code: "forbidden" } },
      { id: locked, success: false, error: { code: "locked" } },
      { id: own, success: true },
    ]);
    const retry = await request.delete(`${path}/${own}`);
    expect(retry.status()).toBe(403);
    expect(await retry.json()).toEqual({ error: "Comment locked" });
    expect(
      (
        await db.query(
          `SELECT "targetId" FROM "AuditLog" WHERE action='comment_delete' AND "targetId"=ANY($1)`,
          [ids],
        )
      ).rows,
    ).toEqual([{ targetId: own }]);
    expect(
      (
        await db.query(
          `SELECT id FROM "Comment" WHERE id=ANY($1) AND "deletedAt" IS NOT NULL`,
          [ids],
        )
      ).rows,
    ).toEqual([{ id: own }]);
  } finally {
    await db.query(`DELETE FROM "AuditLog" WHERE "targetId"=ANY($1)`, [ids]);
    await db.query(`DELETE FROM "Comment" WHERE id=ANY($1)`, [ids]);
    await db.end();
  }
});

test("overlapping comment batches commit one set of attributed audits or roll back together", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const ids = Array.from({ length: 50 }, () => crypto.randomUUID());
  const path = "/api/community/comments/batch";
  await db.connect();
  try {
    const {
      rows: [owner],
    } = await db.query(
      `SELECT id FROM "User" WHERE email='dev-user@debug.local'`,
    );
    await db.query(
      `INSERT INTO "Comment"(id,"rootId",body,"sectionId","userId","updatedAt")
        SELECT id,id,id,1,$1,now() FROM unnest($2::text[]) ids(id)`,
      [owner.id, ids],
    );
    const stored = `SELECT count(*)::int AS deleted, count(a.id)::int AS audited,
        count(DISTINCT c.xmin::text)::int AS transactions,
        count(*) FILTER (WHERE a."userId"=c."userId" AND a."subjectUserId"=c."userId"
          AND a."targetType"='comment' AND a.xmin=c.xmin)::int AS attributed
      FROM "Comment" c LEFT JOIN "AuditLog" a ON a."targetId"=c.id AND a.action='comment_delete'
      WHERE c.id=ANY($1) AND c.status='deleted' AND c."deletedAt" IS NOT NULL`;
    try {
      await db.query(`
        CREATE FUNCTION reject_comment_audit() RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN RAISE EXCEPTION 'audit rejected'; END $$;
        CREATE CONSTRAINT TRIGGER reject_comment_audit AFTER INSERT ON "AuditLog"
          DEFERRABLE INITIALLY DEFERRED FOR EACH ROW
          WHEN (NEW.action='comment_delete' AND NEW."targetId"='${ids[0]}')
          EXECUTE FUNCTION reject_comment_audit();
      `);
      expect((await request.delete(path, { data: { ids } })).status()).toBe(
        500,
      );
      expect((await db.query(stored, [ids])).rows).toEqual([
        { deleted: 0, audited: 0, transactions: 0, attributed: 0 },
      ]);
    } finally {
      await db.query(`DROP TRIGGER IF EXISTS reject_comment_audit ON "AuditLog";
        DROP FUNCTION IF EXISTS reject_comment_audit()`);
    }

    const reversed = [...ids].reverse();
    const [rest, graph] = await Promise.all([
      request.delete(path, { data: { ids } }),
      request.post("/api/graphql", {
        data: {
          query:
            "mutation($ids:[ID!]!){commentsDelete(ids:$ids){results{id success error{code}}}}",
          variables: { ids: reversed },
        },
      }),
    ]);
    await expect(rest).toBeOK();
    await expect(graph).toBeOK();
    const results = (await rest.json()).results;
    const gql = await graph.json();
    expect(gql.errors).toBeUndefined();
    const restWon = results[0].success;
    expect(results).toMatchObject(
      ids.map((id) =>
        restWon
          ? { id, success: true }
          : { id, success: false, error: { code: "locked" } },
      ),
    );
    expect(gql.data.commentsDelete.results).toMatchObject(
      reversed.map((id) =>
        restWon
          ? { id, success: false, error: { code: "LOCKED" } }
          : { id, success: true },
      ),
    );
    expect((await db.query(stored, [ids])).rows).toEqual([
      { deleted: 50, audited: 50, transactions: 1, attributed: 50 },
    ]);
  } finally {
    await db.query('DELETE FROM "AuditLog" WHERE "targetId"=ANY($1)', [ids]);
    await db.query('DELETE FROM "Comment" WHERE id=ANY($1)', [ids]);
    await db.end();
  }
});

test("a suspension that wins the account lock stops a pending comment deletion", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new Client({ connectionString });
  const comment = crypto.randomUUID();
  const suspension = crypto.randomUUID();
  await db.connect();
  try {
    const {
      rows: [owner],
    } = await db.query(
      `INSERT INTO "Comment"(id,"rootId",body,"sectionId","userId","updatedAt")
        SELECT $1,$1,$1,1,id,now() FROM "User" WHERE email='dev-user@debug.local'
        RETURNING "userId"`,
      [comment],
    );
    await db.query("BEGIN");
    await db.query('SELECT id FROM "User" WHERE id=$1 FOR NO KEY UPDATE', [
      owner.userId,
    ]);
    await db.query(
      'INSERT INTO "UserSuspension"(id,"userId",reason) VALUES ($1,$2,$3)',
      [suspension, owner.userId, "Paused"],
    );
    const pending = request.delete("/api/community/comments/batch", {
      data: { ids: [comment] },
    });
    await expect
      .poll(
        async () =>
          (
            await db.query(`SELECT EXISTS (
        SELECT FROM pg_locks WHERE NOT granted AND pg_backend_pid()=ANY(pg_blocking_pids(pid))
      ) AS waiting`)
          ).rows[0].waiting,
      )
      .toBe(true);
    await db.query("COMMIT");
    const response = await pending;
    await expect(response).toBeOK();
    expect((await response.json()).results).toMatchObject([
      { id: comment, success: false, error: { code: "suspended" } },
    ]);
    const result = await db.query(
      `SELECT c.status, a.id AS audit
      FROM "Comment" c LEFT JOIN "AuditLog" a ON a."targetId"=c.id AND a.action='comment_delete'
      WHERE c.id=$1`,
      [comment],
    );
    expect(result.rows).toEqual([{ status: "active", audit: null }]);
  } finally {
    await db.query("ROLLBACK");
    await db.query('DELETE FROM "UserSuspension" WHERE id=$1', [suspension]);
    await db.query('DELETE FROM "AuditLog" WHERE "targetId"=$1', [comment]);
    await db.query('DELETE FROM "Comment" WHERE id=$1', [comment]);
    await db.end();
  }
});
