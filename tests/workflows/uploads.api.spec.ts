import { expect, test } from "@playwright/test";
import { Client as PgClient } from "pg";

test.beforeEach(async ({ request }) => {
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-user@debug.local", password: "dev-debug-password" },
    }),
  ).toBeOK();
});

test("upload bytes to local R2, complete, download, rename and delete", async ({
  request,
  playwright,
  baseURL,
}) => {
  const filename = `workflow-${crypto.randomUUID()}.txt`;
  const contents = `File contents ${crypto.randomUUID()}`;
  const stale = { "x-life-expected-viewer": "previous-account" };
  const root = "/api/workspace/uploads";
  const input = {
    filename,
    contentType: "text/plain",
    size: Buffer.byteLength(contents),
  };
  expect(
    (await request.post(root, { headers: stale, data: input })).status(),
  ).toBe(409);
  const session = await request.post(root, { data: input });
  await expect(session).toBeOK();
  const { key, url } = await session.json();
  const headers = { "content-type": input.contentType };
  expect(
    (
      await request.put(url, {
        headers: { ...headers, ...stale },
        data: contents,
      })
    ).status(),
  ).toBe(409);
  await expect(await request.put(url, { data: contents, headers })).toBeOK();
  const data = { key, filename, contentType: input.contentType };
  expect(
    (await request.post(`${root}/complete`, { headers: stale, data })).status(),
  ).toBe(409);
  const completion = await request.post(`${root}/complete`, { data });
  await expect(completion).toBeOK();
  const { upload } = await completion.json();
  const path = `/api/workspace/uploads/${upload.id}`;
  const downloadPath = `${path}/download`;
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    await test.step("reject anonymous access to a private upload", async () => {
      expect((await other.get(downloadPath)).status()).toBe(401);
      expect(
        (
          await other.patch(path, { data: { filename: "denied.txt" } })
        ).status(),
      ).toBe(401);
      expect((await other.delete(path)).status()).toBe(401);
    });
    await test.step("reject access from a different signed-in account", async () => {
      await expect(
        await other.post("/api/auth/sign-in/email", {
          data: {
            email: "dev-admin@debug.local",
            password: "dev-admin-password",
          },
        }),
      ).toBeOK();
      const list = await other.get("/api/workspace/uploads");
      await expect(list).toBeOK();
      expect((await list.json()).data).not.toContainEqual(
        expect.objectContaining({ id: upload.id }),
      );
      expect((await other.get(downloadPath)).status()).toBe(404);
      expect(
        (
          await other.patch(path, { data: { filename: "denied.txt" } })
        ).status(),
      ).toBe(404);
      expect((await other.delete(path)).status()).toBe(404);
    });
  } finally {
    await other.dispose();
  }
  const download = await request.get(downloadPath);
  await expect(download).toBeOK();
  expect(download.headers()["content-disposition"]).toContain(filename);
  expect(await download.text()).toBe(contents);
  const renamed = `renamed-${filename}`;
  await expect(
    await request.patch(path, { data: { filename: renamed } }),
  ).toBeOK();
  expect(
    (await (await request.get("/api/workspace/uploads")).json()).data,
  ).toContainEqual(
    expect.objectContaining({ id: upload.id, filename: renamed }),
  );
  const renamedDownload = await request.get(downloadPath);
  await expect(renamedDownload).toBeOK();
  expect(renamedDownload.headers()["content-disposition"]).toContain(renamed);
  expect(await renamedDownload.text()).toBe(contents);
  await expect(await request.delete(path)).toBeOK();
  expect(
    (await (await request.get("/api/workspace/uploads")).json()).data,
  ).not.toContainEqual(expect.objectContaining({ id: upload.id }));
  expect((await request.get(downloadPath)).status()).toBe(404);
});

test("a posted comment grants attachment access until the comment is removed", async ({
  request,
  playwright,
  baseURL,
}) => {
  const uploads = "/api/workspace/uploads";
  const comments = "/api/community/comments";
  const target = { targetType: "section", sectionJwId: 9902001 };
  const marker = crypto.randomUUID();
  const filename = `discussion-${marker}.txt`;
  const contents = `Discussion notes ${marker}`;
  const contentType = "text/plain";
  const owner = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  let uploadId: string | undefined;
  let commentId: string | undefined;
  const cleanupErrors: unknown[] = [];
  try {
    await expect(
      await owner.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    const reservation = await owner.post(uploads, {
      data: { filename, contentType, size: Buffer.byteLength(contents) },
    });
    await expect(reservation).toBeOK();
    const { key, url } = await reservation.json();
    await expect(
      await owner.put(url, {
        headers: { "content-type": contentType },
        data: contents,
      }),
    ).toBeOK();
    const completed = await owner.post(`${uploads}/complete`, {
      data: { key, filename, contentType },
    });
    await expect(completed).toBeOK();
    const { upload } = await completed.json();
    uploadId = upload.id;
    const download = `${uploads}/${uploadId}/download`;
    expect((await request.get(download)).status()).toBe(404);

    const posted = await owner.post(comments, {
      data: {
        ...target,
        body: marker,
        visibility: "public",
        attachmentIds: [uploadId],
      },
    });
    expect(posted.status()).toBe(201);
    commentId = (await posted.json()).id;
    const discussion = await request.get(comments, { params: target });
    await expect(discussion).toBeOK();
    expect((await discussion.json()).data).toContainEqual(
      expect.objectContaining({
        id: commentId,
        body: marker,
        attachments: [
          expect.objectContaining({ uploadId, filename, url: download }),
        ],
      }),
    );
    const shared = await request.get(download);
    await expect(shared).toBeOK();
    expect(await shared.text()).toBe(contents);

    // Omission preserves the link. An explicit empty list detaches the file.
    for (const transport of ["REST", "GraphQL"]) {
      for (const attachmentIds of [undefined, [upload.id], [], [upload.id]]) {
        const input = { body: marker, attachmentIds };
        if (transport === "REST") {
          await expect(
            await owner.patch(`${comments}/${commentId}`, { data: input }),
          ).toBeOK();
        } else {
          const edit = await owner.post("/api/graphql", {
            data: {
              query:
                "mutation ($id: ID!, $input: UpdateCommentInput!) { commentUpdate(id: $id, input: $input) { id } }",
              variables: { id: commentId, input },
            },
          });
          await expect(edit).toBeOK();
          expect(await edit.json()).toEqual({
            data: { commentUpdate: { id: commentId } },
          });
        }
        expect((await request.get(download)).status()).toBe(
          attachmentIds?.length === 0 ? 404 : 200,
        );
      }
    }

    await expect(await owner.delete(`${comments}/${commentId}`)).toBeOK();
    commentId = undefined;
    const removed = await request.get(download);
    expect(removed.status()).toBe(404);
    expect(await removed.text()).not.toContain(contents);
    expect((await request.get(`${download}?preview=1`)).status()).toBe(404);
    const retained = await owner.get(download);
    await expect(retained).toBeOK();
    expect(await retained.text()).toBe(contents);
  } finally {
    for (const path of [
      commentId && `${comments}/${commentId}`,
      uploadId && `${uploads}/${uploadId}`,
    ]) {
      if (!path) continue;
      try {
        await expect(await owner.delete(path)).toBeOK();
      } catch (error) {
        cleanupErrors.push(error);
      }
    }
    await owner.dispose().catch((error: unknown) => cleanupErrors.push(error));
  }
  if (cleanupErrors.length) {
    throw new AggregateError(
      cleanupErrors,
      "Could not remove comment attachment fixtures",
    );
  }
});

test("recover an interrupted upload once without double-counting other reservations", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new PgClient({ connectionString });
  const root = "/api/workspace/uploads";
  const filename = `retry-${crypto.randomUUID()}.txt`;
  const contentType = "text/plain";
  const bytes = Buffer.from(`选课 ${crypto.randomUUID()}`);
  const reserved = bytes.length + 20;
  const otherSize = 73;
  const create = await request.post(root, {
    data: { filename, contentType, size: reserved },
  });
  await expect(create).toBeOK();
  const { key, url, usedBytes } = await create.json();
  const keys = [key];
  const finish = `${root}/complete`;
  const data = { key, filename, contentType };
  const headers = { "content-type": contentType };
  await db.connect();
  const attempt = crypto.randomUUID();
  try {
    const pending = await request.post(root, {
      data: { filename: "later.txt", contentType, size: otherSize },
    });
    await expect(pending).toBeOK();
    const heldSpace = await pending.json();
    keys.push(heldSpace.key);
    expect(heldSpace.usedBytes).toBe(usedBytes + reserved);
    expect((await request.post(finish, { data })).status()).toBe(400);
    const tooLarge = await request.put(url, {
      data: Buffer.alloc(reserved + 1),
      headers,
    });
    expect(tooLarge.status()).toBe(413);
    await expect(await request.put(url, { data: bytes, headers })).toBeOK();

    // Hold the claim after PUT, as if a worker stopped during the storage read.
    const held = await db.query(
      `UPDATE "UploadPending" SET phase = 'completing', "attemptId" = $2,
         "leaseExpiresAt" = now() + interval '1 minute'
       WHERE key = $1 AND phase = 'uploaded'`,
      [key, attempt],
    );
    expect(held.rowCount).toBe(1);
    expect((await request.post(finish, { data })).status()).toBe(400);
    const list = await request.get(root);
    await expect(list).toBeOK();
    expect((await list.json()).meta.usedBytes).toBe(
      usedBytes + reserved + otherSize,
    );

    const interrupted = await db.query(
      `UPDATE "UploadPending" SET "leaseExpiresAt" = now() - interval '1 second'
       WHERE key = $1 AND phase = 'completing' AND "attemptId" = $2`,
      [key, attempt],
    );
    expect(interrupted.rowCount).toBe(1);
    const attempts = await Promise.all(
      Array.from({ length: 5 }, () => request.post(finish, { data })),
    );
    const successes = attempts.filter((response) => response.ok());
    expect(successes.length).toBeGreaterThan(0);
    const receipt = await successes[0].json();
    for (const response of attempts) {
      if (response.ok()) expect(await response.json()).toEqual(receipt);
      else {
        expect(response.status()).toBe(400);
        expect(await response.json()).toMatchObject({
          error: "Upload session expired",
        });
      }
    }
    expect(receipt).toMatchObject({
      upload: { key, filename, size: bytes.length },
      usedBytes: usedBytes + bytes.length + otherSize,
    });
    const retry = await request.post(finish, {
      data: { ...data, filename: "ignored.txt" },
    });
    await expect(retry).toBeOK();
    expect(await retry.json()).toEqual(receipt);
    const download = await request.get(`${root}/${receipt.upload.id}/download`);
    await expect(download).toBeOK();
    expect(await download.body()).toEqual(bytes);
    expect(
      (await db.query('SELECT 1 FROM "UploadPending" WHERE key = $1', [key]))
        .rowCount,
    ).toBe(0);
  } finally {
    try {
      const completed = await db.query(
        'SELECT id FROM "Upload" WHERE key = $1',
        [key],
      );
      for (const row of completed.rows)
        await expect(await request.delete(`${root}/${row.id}`)).toBeOK();
      await db.query('DELETE FROM "UploadPending" WHERE key = ANY($1)', [keys]);
    } finally {
      await db.end();
    }
  }
  const after = await request.get(root);
  await expect(after).toBeOK();
  expect((await after.json()).meta.usedBytes).toBe(usedBytes);
});

test("upload pagination and quota see the same files during a concurrent completion", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new PgClient({ connectionString });
  await db.connect();
  const path = "/api/workspace/uploads?pageSize=1";
  const first = crypto.randomUUID();
  const next = crypto.randomUUID();
  const add = `INSERT INTO "Upload"(id,key,filename,size,"userId","createdAt","updatedAt")
   SELECT $1,'uploads/'||id||'/'||$1,'Sample.txt',$2,id,$3,now()
   FROM "User" WHERE email='dev-user@debug.local'`;
  try {
    // A completed zero-byte upload is still a file and anchors the policy.
    await db.query(add, [first, 0, "2031-01-01"]);
    const baseline = await request.get(path);
    await expect(baseline).toBeOK();
    const before = await baseline.json();
    expect(before.data).toMatchObject([{ id: first, size: 0 }]);

    // Pause the reader after PostgreSQL has taken its snapshot.
    await db.query(`CREATE POLICY pause_upload_page ON "Upload"
     AS RESTRICTIVE FOR SELECT TO life_ustc_runtime
     USING ((SELECT true FROM pg_advisory_xact_lock(2400)));
     SELECT pg_advisory_lock(2400)`);
    const reading = request.get(path);
    try {
      await expect
        .poll(async () => {
          const { rows } = await db.query(`SELECT EXISTS(
         SELECT FROM pg_locks WHERE locktype='advisory' AND NOT granted
           AND pg_backend_pid()=ANY(pg_blocking_pids(pid))
       ) AS waiting`);
          return rows[0].waiting;
        })
        .toBe(true);
      await db.query(add, [next, 123, "2031-01-02"]);
    } finally {
      await db.query("SELECT pg_advisory_unlock(2400)");
    }
    const current = await reading;
    await expect(current).toBeOK();
    expect(await current.json()).toEqual(before);
    const after = await request.get(path);
    await expect(after).toBeOK();
    const expected = {
      pagination: { total: before.pagination.total + 1 },
      meta: { usedBytes: before.meta.usedBytes + 123 },
    };
    expect(await after.json()).toMatchObject({
      ...expected,
      data: [{ id: next, size: 123 }],
    });
    for (const page of [
      expected.pagination.total + 1,
      Number.MAX_SAFE_INTEGER,
    ]) {
      const empty = await request.get(`${path}&page=${page}`);
      await expect(empty).toBeOK();
      expect(await empty.json()).toMatchObject({
        data: [],
        pagination: { ...expected.pagination, page },
        meta: expected.meta,
      });
    }
  } finally {
    await db.query('DROP POLICY IF EXISTS pause_upload_page ON "Upload"');
    await db.query('DELETE FROM "Upload" WHERE id=ANY($1::text[])', [
      [first, next],
    ]);
    await db.end();
  }
});

test("keep quota reads pure and clean at most 25 expired reservations on a write", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new PgClient({ connectionString });
  const root = "/api/workspace/uploads";
  const first = await request.get(root);
  await expect(first).toBeOK();
  const { meta } = await first.json();
  const filename = `quota-${crypto.randomUUID()}.txt`;
  const contentType = "text/plain";
  const input = { filename, contentType };
  const keys: string[] = [];
  await db.connect();
  try {
    // Reserve through the public endpoint without creating large objects.
    let remaining = meta.quotaBytes - meta.usedBytes - 2;
    expect(meta.maxFileSizeBytes).toBeGreaterThan(0);
    expect(remaining).toBeGreaterThan(0);
    while (remaining > 0) {
      const size = Math.min(meta.maxFileSizeBytes, remaining);
      const pending = await request.post(root, { data: { ...input, size } });
      await expect(pending).toBeOK();
      keys.push((await pending.json()).key);
      remaining -= size;
    }
    const prefix = `${keys[0]}/expired/`;
    await db.query(
      `INSERT INTO "UploadPending" (id, key, filename, "userId", size, phase,
         "attemptId", "updatedAt", "expiresAt", "leaseExpiresAt")
       SELECT gen_random_uuid(), $2 || n, n::text, "userId", 1,
         (CASE WHEN n = 0 THEN 'cleaning' WHEN n % 2 = 0 THEN 'uploaded'
           ELSE 'reserved' END)::"UploadPendingPhase",
         gen_random_uuid(), now(), timestamp '2000-01-01' + n * interval '1 second',
         CASE WHEN n = -1 THEN now() + interval '1 hour' END
       FROM "UploadPending", generate_series(-1, 60) AS n WHERE key = $1`,
      [keys[0], prefix],
    );
    // -1 has a live lease and 0 belongs to cleanup. Neither can be reclaimed.
    const expired = async () => {
      const { rows } = await db.query(
        'SELECT filename::int AS n FROM "UploadPending" WHERE starts_with(key, $1) ORDER BY "expiresAt"',
        [prefix],
      );
      return rows.map((row) => row.n);
    };
    const list = await request.get(root);
    await expect(list).toBeOK();
    expect((await list.json()).meta.usedBytes).toBe(meta.quotaBytes - 2);
    const eligible = Array.from({ length: 60 }, (_, i) => i + 1);
    expect(await expired()).toEqual([-1, 0, ...eligible]);

    const denied = await request.post(root, { data: { ...input, size: 3 } });
    expect(denied.status()).toBe(400);
    expect(await denied.json()).toMatchObject({ error: "Quota exceeded" });
    expect(await expired()).toEqual([-1, 0, ...eligible.slice(25)]);

    const exact = await request.post(root, { data: { ...input, size: 2 } });
    await expect(exact).toBeOK();
    const { key, url } = await exact.json();
    keys.push(key);
    expect(await expired()).toEqual([-1, 0, ...eligible.slice(50)]);
    await expect(
      await request.put(url, {
        data: "OK",
        headers: { "content-type": contentType },
      }),
    ).toBeOK();
    const completion = await request.post(`${root}/complete`, {
      data: { ...input, key },
    });
    await expect(completion).toBeOK();
    const { upload, usedBytes } = await completion.json();
    expect(usedBytes).toBe(meta.quotaBytes);
    expect(await expired()).toEqual([-1, 0]);
    const file = `${root}/${upload.id}`;
    const download = await request.get(`${file}/download`);
    await expect(download).toBeOK();
    expect(await download.text()).toBe("OK");
    await expect(await request.delete(file)).toBeOK();
  } finally {
    try {
      await db.query(
        'DELETE FROM "UploadPending" WHERE key = ANY($1) OR starts_with(key, $2)',
        [keys, `${keys[0]}/expired/`],
      );
    } finally {
      await db.end();
    }
  }
  const after = await request.get(root);
  await expect(after).toBeOK();
  expect((await after.json()).meta.usedBytes).toBe(meta.usedBytes);
});

test("only one concurrent upload can reserve the owner's last two bytes", async ({
  request,
  playwright,
  baseURL,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new PgClient({ connectionString });
  const root = "/api/workspace/uploads";
  const filename = `last-two-${crypto.randomUUID()}.txt`;
  const info = await request.get(root);
  await expect(info).toBeOK();
  const { meta } = await info.json();
  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  await db.connect();
  try {
    const remaining = meta.quotaBytes - meta.usedBytes - 2;
    const input = { data: { filename, contentType: "text/plain", size: 2 } };
    await db.query(
      `
      INSERT INTO "Upload"(id,key,filename,size,"userId","updatedAt")
      SELECT gen_random_uuid(), 'uploads/'||u.id||'/'||$3::text||'-'||n, $3,
        least($2::bigint,$1::bigint-n)::integer, u.id, now()
      FROM "User" u, generate_series(0::bigint,$1::bigint-1,$2::bigint) n
      WHERE u.email='dev-user@debug.local'`,
      [remaining, meta.maxFileSizeBytes, filename],
    );
    await db.query('BEGIN; LOCK TABLE "UploadPending" IN SHARE MODE');
    const pending = Promise.allSettled([
      request.post(root, input),
      request.post(root, input),
    ]);
    try {
      await expect
        .poll(
          async () =>
            (
              await db.query(`WITH RECURSIVE queue(pid) AS (
      SELECT pg_backend_pid()
      UNION
      SELECT l.pid FROM queue q JOIN pg_locks l ON q.pid = ANY(pg_blocking_pids(l.pid))
      WHERE NOT l.granted
    ) SELECT count(*)::int - 1 AS waiting FROM queue`)
            ).rows[0].waiting,
        )
        .toBe(2);
    } finally {
      await db.query("COMMIT");
      // Both requests must settle before cleanup even if the lock assertion fails.
      await pending;
    }
    const results = (await pending).map((result) => {
      if (result.status === "rejected") throw result.reason;
      return result.value;
    });
    const winner = results.find((r) => r.ok());
    const denied = results.find((r) => r.status() === 400);
    expect(results.map((r) => r.status()).sort()).toEqual([200, 400]);
    const session = await winner?.json();
    expect(session.usedBytes).toBe(meta.quotaBytes - 2);
    expect(await denied?.json()).toMatchObject({ error: "Quota exceeded" });
    expect(
      (
        await db.query(
          `
      SELECT key,size,phase, "expiresAt" - "createdAt" BETWEEN interval '299 seconds' AND interval '301 seconds' AS valid
      FROM "UploadPending" WHERE filename=$1`,
          [filename],
        )
      ).rows,
    ).toEqual([{ key: session.key, size: 2, phase: "reserved", valid: true }]);
    expect((await (await request.get(root)).json()).meta.usedBytes).toBe(
      meta.quotaBytes,
    );

    await expect(
      await other.post("/api/auth/sign-in/email", {
        data: {
          email: "dev-admin@debug.local",
          password: "dev-admin-password",
        },
      }),
    ).toBeOK();
    const otherBefore = (await (await other.get(root)).json()).meta.usedBytes;
    const foreign = await other.post(root, input);
    await expect(foreign).toBeOK();
    expect((await foreign.json()).usedBytes).toBe(otherBefore);
    expect((await (await request.get(root)).json()).meta.usedBytes).toBe(
      meta.quotaBytes,
    );
  } finally {
    try {
      await db.query('DELETE FROM "UploadPending" WHERE filename = $1', [
        filename,
      ]);
      await db.query('DELETE FROM "Upload" WHERE filename = $1', [filename]);
    } finally {
      await db.end();
      await other.dispose();
    }
  }
  const after = await request.get(root);
  await expect(after).toBeOK();
  expect((await after.json()).meta.usedBytes).toBe(meta.usedBytes);
});

test("an upload deleted during comment creation or editing leaves no partial comment", async ({
  request,
}) => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new PgClient({ connectionString });
  await db.connect();
  const path = "/api/community/comments";
  const target = { targetType: "section", sectionJwId: 9902001 };
  const ids = [crypto.randomUUID(), crypto.randomUUID()];
  const before = `original-${ids[0]}`;
  const body = `attempt-${ids[1]}`;
  try {
    const original = await request.post(path, {
      data: { ...target, body: before },
    });
    await expect(original).toBeOK();
    const { id } = await original.json();
    await db.query(
      `INSERT INTO "Upload"(id,key,filename,size,"userId","updatedAt")
      SELECT f.id,f.id,'sample.txt',1,u.id,now() FROM "User" u CROSS JOIN unnest($1::text[]) AS f(id)
      WHERE u.email='dev-user@debug.local'`,
      [ids],
    );
    await db.query("BEGIN");
    await db.query(`DELETE FROM "Upload" WHERE id=ANY($1)`, [ids]);
    const create = request.post(path, {
      data: { ...target, body, attachmentIds: [ids[0]] },
    });
    const edit = request.patch(`${path}/${id}`, {
      data: { body, attachmentIds: [ids[1]] },
    });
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

    for (const response of await Promise.all([create, edit])) {
      expect(response.status()).toBe(400);
      expect(await response.json()).toMatchObject({
        error: "Invalid attachments",
      });
    }
    expect(
      (
        await db.query(`SELECT id,body FROM "Comment" WHERE id=$1 OR body=$2`, [
          id,
          body,
        ])
      ).rows,
    ).toEqual([{ id, body: before }]);
    expect(
      (
        await db.query(`SELECT action FROM "AuditLog" WHERE "targetId"=$1`, [
          id,
        ])
      ).rows,
    ).toEqual([{ action: "comment_create" }]);
    expect(
      (
        await db.query(
          `SELECT id FROM "CommentAttachment" WHERE "uploadId"=ANY($1)`,
          [ids],
        )
      ).rows,
    ).toEqual([]);
  } finally {
    await db.query("ROLLBACK");
    await db.query(
      `DELETE FROM "AuditLog" WHERE "targetId" IN (SELECT id FROM "Comment" WHERE body=ANY($1))`,
      [[before, body]],
    );
    await db.query(`DELETE FROM "Comment" WHERE body=ANY($1)`, [
      [before, body],
    ]);
    await db.query(`DELETE FROM "Upload" WHERE id=ANY($1)`, [ids]);
    await db.end();
  }
});

test("stored upload usage cannot go negative and active transfers require a lease", async () => {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const db = new PgClient({ connectionString });
  await db.connect();
  const id = crypto.randomUUID();
  try {
    await db.query(
      `SELECT set_config('app.user_id',id,false) FROM "User" WHERE email='dev-user@debug.local'`,
    );
    await db.query("SET ROLE life_ustc_runtime");
    const file = `INSERT INTO "Upload"(id,key,filename,size,"updatedAt","userId")
      VALUES($1,$1,'file',$2,now(),current_setting('app.user_id'))`;
    await expect(db.query(file, [id, -1])).rejects.toMatchObject({
      code: "23514",
    });
    await db.query(file, [id, 0]);
    const reservation = `INSERT INTO "UploadPending"
      (id,key,filename,size,"updatedAt","userId","attemptId","expiresAt",phase,"leaseExpiresAt")
      VALUES($1,$1,'file',$2,now(),current_setting('app.user_id'),$1,now()+interval '1 hour',$3,$4)`;
    const pending = `pending-${id}`;
    for (const size of [-1, 0]) {
      await expect(
        db.query(reservation, [pending, size, "reserved", null]),
      ).rejects.toMatchObject({ code: "23514" });
    }
    for (const phase of ["uploading", "completing"]) {
      await expect(
        db.query(reservation, [pending, 1, phase, null]),
      ).rejects.toMatchObject({ code: "23514" });
      await db.query(reservation, [pending, 1, phase, new Date()]);
      await db.query(`DELETE FROM "UploadPending" WHERE id=$1`, [pending]);
    }
    await db.query(reservation, [pending, 1, "cleaning", null]);
  } finally {
    await db.query("RESET ROLE");
    await db.query(`DELETE FROM "UploadPending" WHERE id=$1`, [
      `pending-${id}`,
    ]);
    await db.query(`DELETE FROM "Upload" WHERE id=$1`, [id]);
    await db.end();
  }
});
