import { expect, test } from "@playwright/test";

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
  await expect(
    await request.post("/api/auth/sign-in/email", {
      data: { email: "dev-admin@debug.local", password: "dev-admin-password" },
    }),
  ).toBeOK();
  const initial = await request.get(path);
  await expect(initial).toBeOK();
  const empty = await initial.json();
  expect(empty.pinnedSlugs).toEqual([]);

  const other = await playwright.request.newContext({
    baseURL,
    extraHTTPHeaders: { origin: baseURL ?? "" },
  });
  try {
    await expect(
      await other.post("/api/auth/sign-in/email", {
        data: { email: "dev-user@debug.local", password: "dev-debug-password" },
      }),
    ).toBeOK();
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
