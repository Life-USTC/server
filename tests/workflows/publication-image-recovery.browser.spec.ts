import { createHash, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  publicationIngestionBatchResponseSchema,
  publicationObjectPlanResponseSchema,
} from "../../src/lib/api/schemas/response-publication-ingestion-schemas";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNY5KIAAAKSAQdM4segAAAAAElFTkSuQmCC",
  "base64",
);
const sha256 = (input: string | Buffer) =>
  createHash("sha256").update(input).digest("hex");

test("read an article during image failure and retry only its visible failed images", async ({
  page,
  request,
  baseURL,
  isMobile,
}) => {
  const id = randomUUID();
  const host = "publication-image-recovery.example";
  const [cover, unavailable, missing, healthy, hidden, placeholder, plan] = [
    "封面.png",
    "layout.png",
    "route.png",
    "东门.png?view=photo&lang=zh",
    "隐图.png",
    "placeholder.png",
    "campus-plan.png",
  ].map((file) => {
    const origin = `https://${host}/${id}/${file}`;
    const hash = sha256(origin);
    return { origin, hash, path: `/api/publications/images/${hash}` };
  });
  const encodedDirectory = encodeURI(cover.origin).replace(
    `/${id}/`,
    `/${id}%2F`,
  );
  const title = `Campus walk ${id}`;
  const markdown = Buffer.from(
    [
      `![Cover illustration](${cover.path})`,
      "Begin at the east entrance.",
      `![Hall layout](${unavailable.path})`,
      `[![Library route](${missing.path})](/news)`,
      `[![East entrance](${healthy.path})](${healthy.origin})`,
      `[Full-size ![Hidden illustration](${hidden.path})](${hidden.origin})`,
      `[![Placeholder](${placeholder.path})](${placeholder.origin})`,
      `[![Wider view](${cover.path})](${cover.origin}?size=large)`,
      `[![Encoded directory](${cover.path})](${encodedDirectory})`,
      "[More campus news](/news)",
      [
        "| | |",
        "| --- | --- |",
        `| ![](${plan.path}) Hall plan | [![West gate](${cover.path})](${cover.origin}?size=large) West gate |`,
        `| ![North gate](${cover.path}) | ![](${cover.path}) |`,
      ].join("\n"),
      [
        "| Route | Map |",
        "| --- | --- |",
        `| [![Directions](${cover.path})](/news) | ![Not registered](${placeholder.path}) |`,
      ].join("\n"),
    ].join("\n\n"),
  );
  const object = {
    kind: "body_markdown",
    sha256: sha256(markdown),
    size: markdown.length,
    contentType: "text/markdown",
  };
  const headers = {
    "X-Publication-Ingestion-Secret": "local-publication-workflow",
  };
  const observedAt = "2026-12-14T12:00:00Z";
  const batch = await request.post("/api/ingestion/publications/batches", {
    headers,
    data: {
      protocolVersion: "1",
      producerVersion: "playwright",
      clientRunId: id,
      batchId: id,
      observedAt,
      sources: [{ id, name: "Campus Life Office", allowedHosts: [host] }],
      items: [
        {
          sourceId: id,
          canonicalUrl: `https://${host}/${id}`,
          publicationType: "news",
          title,
          revisionHash: sha256(id),
          observedAt,
          objects: [object],
          imageSources: Object.fromEntries(
            [cover, unavailable, missing, healthy, hidden, plan].map(
              ({ hash, origin }) => [hash, origin],
            ),
          ),
          imageMetadata: {
            [unavailable.hash]: {
              caption: "Lecture hall layout and east entrance",
            },
          },
        },
        // Same Markdown and no captions. The placeholder is registered
        // only on this revision and must stay external on the original one.
        {
          sourceId: id,
          canonicalUrl: `https://${host}/${id}/alternate`,
          publicationType: "news",
          title: `Alternate ${title}`,
          revisionHash: sha256(`${id}alternate`),
          observedAt,
          objects: [object],
          imageSources: {
            [cover.hash]: cover.origin,
            [healthy.hash]: healthy.origin,
            [hidden.hash]: hidden.origin,
            [placeholder.hash]: placeholder.origin,
          },
        },
      ],
    },
  });
  await expect(batch).toBeOK();
  const [created, alternate] = publicationIngestionBatchResponseSchema.parse(
    await batch.json(),
  ).results;
  expect(created.status).toBe("created");
  const uploadPlan = await request.post(
    "/api/ingestion/publications/objects/plan",
    {
      headers,
      data: {
        batchId: id,
        objects: [{ kind: object.kind, sha256: object.sha256 }],
      },
    },
  );
  await expect(uploadPlan).toBeOK();
  const [upload] = publicationObjectPlanResponseSchema.parse(
    await uploadPlan.json(),
  ).objects;
  if (!upload.uploadUrl) throw new Error("Missing fixture Markdown upload URL");
  const uploaded = await request.put(upload.uploadUrl, {
    headers: { ...headers, ...upload.requiredHeaders },
    data: markdown,
  });
  await expect(uploaded).toBeOK();

  const detail = await request.get(
    `/api/publications/${alternate.publicationId}`,
  );
  await expect(detail).toBeOK();
  const { renderedBodyHtml: html } = await detail.json();
  expect(html).toContain(`href="${healthy.path}"`);
  expect(html).toContain(`href="${placeholder.path}"`);
  expect(html).toContain(`href="${encodeURI(hidden.origin)}"`);
  expect(html).toContain(`href="${encodeURI(cover.origin)}?size=large"`);
  expect(html).toContain(`href="${encodedDirectory}"`);

  const labels = isMobile
    ? {
        locale: "zh-cn",
        open: "查看原图",
        failed: "部分正文图片加载失败。",
        retry: "重试图片",
        retrying: "正在重新加载正文图片…",
      }
    : {
        locale: "en-us",
        open: "Open image",
        failed: "Some article images didn’t load.",
        retry: "Retry images",
        retrying: "Retrying article images…",
      };
  if (!baseURL) throw new Error("Missing workflow origin");
  await page
    .context()
    .addCookies([{ name: "NEXT_LOCALE", value: labels.locale, url: baseURL }]);
  await page.addInitScript((path) => {
    const observer = new MutationObserver(() => {
      const image = document.querySelector<HTMLImageElement>(
        `img[src="${path}"]`,
      );
      if (!image) return;
      image.style.display = "none";
      image.loading = "eager";
      observer.disconnect();
    });
    observer.observe(document, { childList: true, subtree: true });
  }, hidden.path);

  const boot = Promise.withResolvers<void>();
  const retryResponse = Promise.withResolvers<void>();
  await page.route("**/_app/immutable/**", async (route) => {
    if (route.request().resourceType() === "script") await boot.promise;
    await route.continue();
  });
  const explicitRetries: string[] = [];
  const attempts = {
    layout: 0,
    route: 0,
    healthy: 0,
    hidden: 0,
    placeholder: 0,
    plan: 0,
  };
  const imageResponse = { contentType: "image/png", body: png };
  await page.route(`**${cover.path}`, (route) => route.fulfill(imageResponse));
  for (const [name, image, initialStatus] of [
    ["layout", unavailable, 502],
    ["route", missing, 404],
    ["healthy", healthy, 200],
    ["hidden", hidden, 403],
    ["placeholder", placeholder, 404],
    ["plan", plan, 502],
  ] as const) {
    await page.route(
      (url) => url.pathname === image.path,
      async (route) => {
        attempts[name]++;
        if (new URL(route.request().url()).search === "?retry=1") {
          explicitRetries.push(name);
        }
        if (
          ((name === "layout" || name === "route") && attempts[name] > 1) ||
          (name === "plan" && attempts[name] > 2)
        ) {
          await retryResponse.promise;
          await route.fulfill(imageResponse);
        } else {
          await route.fulfill(
            initialStatus === 200
              ? imageResponse
              : {
                  status: initialStatus,
                  headers: { "Cache-Control": "no-store" },
                },
          );
        }
      },
    );
  }

  const retry = page.getByRole("button", { name: labels.retry });
  const failed = page.getByText(labels.failed, { exact: true });
  const progress = page.getByText(labels.retrying, { exact: true });
  const layout = page.getByRole("img", { name: "Hall layout" });
  const route = page.getByRole("img", { name: "Library route" });
  const entrance = page.getByRole("img", { name: "East entrance" });
  const body = page.getByText("Begin at the east entrance.", { exact: true });
  const expectedAttempts = {
    layout: 1,
    route: 1,
    healthy: 1,
    hidden: 1,
    placeholder: 1,
    plan: 1,
  };
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    const response = await page.goto(`/news/${created.publicationId}`, {
      waitUntil: "commit",
    });
    expect(response?.ok()).toBe(true);
    expect(response?.headers()["content-language"]).toBe(labels.locale);
    await expect(body).toBeVisible();
    await expect(page.getByRole("img", { name: title })).toBeVisible();
    await expect(
      page.getByRole("img", { name: "Cover illustration" }),
    ).toHaveCount(0);
    await expect.poll(() => attempts).toEqual(expectedAttempts);
    await expect
      .poll(() => layout.evaluate((image: HTMLImageElement) => image.complete))
      .toBe(true);
    await expect
      .poll(() => route.evaluate((image: HTMLImageElement) => image.complete))
      .toBe(true);
    await expect(retry).toHaveCount(0);
    boot.resolve();
    await expect(failed).toBeVisible();
    await expect(retry).toBeEnabled();
    await expect(
      page.getByText("Lecture hall layout and east entrance"),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Library route" }),
    ).toHaveAttribute("href", "/news");
    await expect(
      page.getByRole("link", { name: "East entrance", exact: true }),
    ).toHaveAttribute("href", healthy.path);
    await expect(
      page.getByRole("link", { name: "Wider view", exact: true }),
    ).toHaveAttribute("href", `${encodeURI(cover.origin)}?size=large`);
    await expect(
      page.getByRole("link", { name: "Encoded directory", exact: true }),
    ).toHaveAttribute("href", encodedDirectory);
    await expect(
      page.getByRole("link", { name: "Placeholder", exact: true }),
    ).toHaveAttribute("href", placeholder.origin);
    const gallery = page.getByRole("table").filter({ hasText: "Hall plan" });
    const zoom = gallery.locator("a.publication-zoom").filter({
      has: page.locator(`img[src^="${plan.path}"]`),
    });
    await expect(zoom).toHaveAttribute(
      "aria-label",
      `${labels.open} · Hall plan`,
    );
    await expect(zoom).not.toHaveAttribute("href", /.+/);
    await expect(zoom).toHaveAttribute("target", "_blank");
    await expect(gallery.locator("a a")).toHaveCount(0);
    await expect(
      gallery.getByRole("link", { name: "West gate", exact: true }),
    ).toHaveAttribute("href", `${encodeURI(cover.origin)}?size=large`);
    await expect(
      gallery.getByRole("link", { name: new RegExp(labels.open) }),
    ).toHaveCount(3);
    await expect(gallery).toHaveCSS("table-layout", "fixed");
    const routes = page.getByRole("table").filter({ hasText: "Route" });
    await expect(routes).toHaveCSS("table-layout", "auto");
    await expect(routes.getByRole("link")).toHaveCount(1);
    await expect(
      routes.getByRole("link", { name: "Directions" }),
    ).toHaveAttribute("href", "/news");
    const intact = await entrance.elementHandle();
    await retry.focus();
    await retry.press("Enter");
    await expect(progress).toBeVisible();
    await expect(retry).toBeDisabled();
    await expect(retry).toBeFocused();
    await retry.press("Enter");
    expectedAttempts.layout = 2;
    expectedAttempts.route = 2;
    expectedAttempts.plan = 2;
    await expect.poll(() => attempts).toEqual(expectedAttempts);
    expect(explicitRetries.sort()).toEqual(["layout", "plan", "route"]);
    retryResponse.resolve();
    await expect(failed).toBeVisible();
    await expect(retry).toBeEnabled();
    await expect(zoom).not.toHaveAttribute("href", /.+/);
    await retry.press("Enter");
    expectedAttempts.plan = 3;
    await expect.poll(() => attempts).toEqual(expectedAttempts);
    expect(explicitRetries).toEqual(["layout", "plan", "route", "plan"]);
    await expect(retry).toHaveCount(0);
    await expect(failed).toHaveCount(0);
    for (const image of [layout, route, entrance]) {
      await expect
        .poll(() =>
          image.evaluate((element: HTMLImageElement) => element.naturalWidth),
        )
        .toBe(1);
    }
    expect(await intact?.evaluate((element) => element.isConnected)).toBe(true);
    await expect(
      page.getByText("Lecture hall layout and east entrance"),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: "Library route" }),
    ).toHaveAttribute("href", "/news");
    await expect(
      body.locator("xpath=ancestor::div[@tabindex='-1'][1]"),
    ).toBeFocused();
    await page.keyboard.press("Tab");
    const articleLink = page.getByRole("link", { name: "Library route" });
    await expect(articleLink).toBeFocused();
    await expect(zoom.locator("img")).toHaveJSProperty("naturalWidth", 1);
    await expect(zoom).toHaveAttribute("href", plan.path);
    await expect(zoom).toHaveRole("link");
    await expect(zoom).toHaveAccessibleName(`${labels.open} · Hall plan`);
    await expect(
      gallery.getByRole("link", { name: new RegExp(labels.open) }),
    ).toHaveCount(4);
    await zoom.focus();
    await page
      .context()
      .route(`**${plan.path}`, (request) => request.fulfill(imageResponse));
    const popup = page.waitForEvent("popup");
    await zoom.press("Enter");
    const fullSize = await popup;
    await expect(fullSize).toHaveURL(plan.path);
    await expect(fullSize.locator("img")).toHaveJSProperty("naturalWidth", 1);
    await fullSize.close();
    await articleLink.press("Enter");
    await expect(page).toHaveURL(/\/news$/);
    await expect(retry).toHaveCount(0);
    expect(attempts).toEqual(expectedAttempts);
    expect(errors).toEqual([]);
  } finally {
    boot.resolve();
    retryResponse.resolve();
  }
});
