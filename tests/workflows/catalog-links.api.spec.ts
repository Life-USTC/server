import { expect, test } from "@playwright/test";
import { expectQueueLength } from "./database-locks";
import { openDatabase, signIn } from "./setup";

test("the link pin form requires only a slug and changes only the signed-in account", async ({
  request,
  playwright,
  baseURL,
}) => {
  const path = "/api/workspace/link-pins";
  const headers = { accept: "application/json" };
  const slug = "icourse";
  const unpin = { slug, action: "unpin" };

  expect((await request.post(path, { form: { slug }, headers })).status()).toBe(
    401,
  );
  await signIn(request, "admin");
  const initial = await request.get(path);
  await expect(initial).toBeOK();
  const empty = await initial.json();
  expect(empty.pinnedSlugs).toEqual([]);

  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    await signIn(other);
    const foreign = await other.get(path);
    await expect(foreign).toBeOK();
    const saved = await foreign.json();
    expect(saved.pinnedSlugs).not.toContain(slug);

    const pinned = await request.post(path, { form: { slug }, headers });
    await expect(pinned).toBeOK();
    const state = { pinnedSlugs: [slug], maxPinnedLinks: 4, error: null };
    expect(await pinned.json()).toEqual(state);
    expect(await (await request.get(path)).json()).toEqual(state);
    expect(await (await other.get(path)).json()).toEqual(saved);

    const repeated = await request.post(path, {
      form: { slug, action: "pin" },
      headers,
    });
    await expect(repeated).toBeOK();
    expect(await repeated.json()).toEqual(state);

    const invalid = await request.post(path, {
      form: { slug: "unknown-website", action: "pin" },
      headers,
    });
    expect(invalid.status()).toBe(400);
    expect(await invalid.json()).toEqual({ ...state, error: "invalid_slug" });
    for (const form of [
      { slug, action: "" },
      { slug, action: "remove" },
      { slug: " ", action: "pin" },
    ]) {
      expect((await request.post(path, { form, headers })).status()).toBe(400);
    }
    expect((await request.post(path, { data: unpin, headers })).status()).toBe(
      400,
    );
    expect(await (await request.get(path)).json()).toEqual(state);

    const removed = await request.post(path, { form: unpin, headers });
    await expect(removed).toBeOK();
    expect(await removed.json()).toEqual(empty);

    const returnTo = "/catalog/links?q=course#results";
    const redirect = await request.post(path, {
      multipart: { slug, returnTo },
      maxRedirects: 0,
    });
    expect(redirect.status()).toBe(303);
    expect(redirect.headers().location).toBe(new URL(returnTo, baseURL).href);
    expect(await (await request.get(path)).json()).toEqual(state);

    const home = await request.post(path, { form: unpin, maxRedirects: 0 });
    expect(home.status()).toBe(303);
    expect(home.headers().location).toBe(new URL("/", baseURL).href);
    expect(await (await request.get(path)).json()).toEqual(empty);
    expect(await (await other.get(path)).json()).toEqual(saved);
  } finally {
    await other.dispose();
    await expect(
      await request.post(path, { form: { ...unpin, returnTo: "/" }, headers }),
    ).toBeOK();
  }
});

test("REST and GraphQL pins evict distinct oldest choices under contention", async ({
  request,
}) => {
  const db = await openDatabase();
  const path = "/api/workspace/link-pins";
  const headers = { accept: "application/json" };
  const slugs = [
    "icourse",
    "student-services",
    "ot-club",
    "study-space-booking",
    "cmet-room-booking",
    "dawu-tools",
  ];
  let owner: string | undefined;
  try {
    const login = await signIn(request, "admin");
    owner = (await login.json()).user.id;
    await db.query(
      `INSERT INTO "WorkspaceLinkPin"(id, "userId",slug,"createdAt","updatedAt")
      SELECT 'choice-'||n,$1,slug,now()-(10-n)*interval '1 day',now()
      FROM unnest($2::text[]) WITH ORDINALITY AS choices(slug,n)`,
      [owner, slugs.slice(0, 4)],
    );
    const list = `SELECT slug, "createdAt" FROM "WorkspaceLinkPin" WHERE "userId"=$1 ORDER BY "createdAt", slug`;
    const before = (await db.query(list, [owner])).rows;
    const replay = await request.post(path, {
      headers,
      form: { slug: slugs[0], action: "pin" },
    });
    await expect(replay).toBeOK();
    expect((await db.query(list, [owner])).rows).toEqual(before);

    await db.query("BEGIN");
    await db.query(
      'SELECT id FROM "WorkspaceLinkPin" WHERE "userId"=$1 AND slug=$2 FOR UPDATE',
      [owner, slugs[0]],
    );
    const first = request.post(path, {
      headers,
      form: { slug: slugs[4], action: "pin" },
    });
    await expectQueueLength(db, 1);
    const second = request.post("/api/graphql", {
      data: {
        query:
          "mutation ($slug:String!) { linkPinSet(pinned:true,slug:$slug) { pinnedSlugs maxPinnedLinks } }",
        variables: { slug: slugs[5] },
      },
    });
    try {
      await expectQueueLength(db, 2);
    } finally {
      await db.query("COMMIT");
    }
    expect(await (await first).json()).toEqual({
      pinnedSlugs: slugs.slice(1, 5),
      maxPinnedLinks: 4,
      error: null,
    });
    const body = await (await second).json();
    expect(body.errors).toBeUndefined();
    expect(body.data.linkPinSet).toEqual({
      pinnedSlugs: slugs.slice(2),
      maxPinnedLinks: 4,
    });
    expect((await db.query(list, [owner])).rows.map((row) => row.slug)).toEqual(
      slugs.slice(2),
    );
    expect((await (await request.get(path)).json()).pinnedSlugs).toEqual(
      slugs.slice(2),
    );
  } finally {
    if (owner)
      await db.query(
        'DELETE FROM "WorkspaceLinkPin" WHERE "userId"=$1 AND slug=ANY($2::text[])',
        [owner, slugs],
      );
    await db.end();
  }
});

test("pin batches validate first and preserve earlier commits across a failing item and retry", async ({
  request,
}) => {
  const db = await openDatabase();
  const query =
    "mutation ($items:[WorkspaceLinkPinBatchItemInput!]!) { linkPinsSet(items:$items) { pinnedSlugs maxPinnedLinks } }";
  const first = { slug: "icourse", pinned: true };
  const second = { slug: "ot-club", pinned: true };
  const items = [first, second, { ...first, pinned: false }, first];
  let owner: string | undefined;
  try {
    const login = await signIn(request, "admin");
    owner = (await login.json()).user.id;
    const invalid = await request.post("/api/graphql", {
      data: {
        query,
        variables: { items: [first, { ...second, slug: "unknown-website" }] },
      },
    });
    expect((await invalid.json()).errors).toHaveLength(1);
    const saved =
      'SELECT slug FROM "WorkspaceLinkPin" WHERE "userId"=$1 ORDER BY "createdAt",slug';
    expect((await db.query(saved, [owner])).rows).toEqual([]);
    await db.query(
      `ALTER TABLE "WorkspaceLinkPin" ADD CONSTRAINT reject_second CHECK (slug <> 'ot-club') NOT VALID`,
    );
    const failed = await request.post("/api/graphql", {
      data: { query, variables: { items } },
    });
    expect((await failed.json()).errors).toHaveLength(1);
    expect((await db.query(saved, [owner])).rows).toEqual([
      { slug: first.slug },
    ]);
    await db.query(
      'ALTER TABLE "WorkspaceLinkPin" DROP CONSTRAINT reject_second',
    );
    const retry = await request.post("/api/graphql", {
      data: { query, variables: { items } },
    });
    const body = await retry.json();
    expect(body.errors).toBeUndefined();
    expect(body.data.linkPinsSet).toEqual({
      pinnedSlugs: [second.slug, first.slug],
      maxPinnedLinks: 4,
    });
    expect((await db.query(saved, [owner])).rows).toEqual([
      { slug: second.slug },
      { slug: first.slug },
    ]);
  } finally {
    await db.query(
      'ALTER TABLE "WorkspaceLinkPin" DROP CONSTRAINT IF EXISTS reject_second',
    );
    if (owner)
      await db.query(
        'DELETE FROM "WorkspaceLinkPin" WHERE "userId"=$1 AND slug=ANY($2::text[])',
        [owner, [first.slug, second.slug]],
      );
    await db.end();
  }
});
