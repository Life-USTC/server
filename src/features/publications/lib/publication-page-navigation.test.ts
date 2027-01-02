import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canonicalPublicationListPath,
  noticeHistoryHref,
  publicationDetailHref,
  publicationKeywords,
  publicationListHref,
  publicationReturnHref,
  publicationScene,
} from "./publication-page-navigation";

const url = (path: string) => new URL(path, "https://life.example");

test("publication scenes use typed paths through pagination and keyword history", () => {
  assert.equal(publicationListHref({ type: "news" }), "/news");
  const notices = publicationListHref(
    {
      type: "notice",
      query: "夏令营",
      source: ["college", "library"],
      fold: true,
    },
    2,
  );
  assert.equal(url(notices).pathname, "/notices");
  assert.deepEqual(Object.fromEntries(url(notices).searchParams), {
    query: "夏令营",
    source: "college,library",
    fold: "1",
    page: "2",
  });
  assert.equal(url(noticeHistoryHref("校车")).pathname, "/notices");
});

test("legacy list and source URLs preserve every filter while migrating scene", () => {
  assert.equal(
    canonicalPublicationListPath(url("/news?kind=通知&source=office&page=2")),
    "/notices?source=office&page=2",
  );
  assert.equal(canonicalPublicationListPath(url("/news?type=news")), "/news");
  assert.equal(
    canonicalPublicationListPath(
      url("/news?type=notice&list=saved&source=office&source=library&page=3"),
    ),
    "/notices?list=saved&source=office&source=library&page=3",
  );
  assert.equal(
    canonicalPublicationListPath(
      url("/news/sources?type=notice&source=library"),
    ),
    "/notices/sources?source=library",
  );
  assert.equal(
    canonicalPublicationListPath(url("/notices?query=summer%20school")),
    "/notices?query=summer%20school",
  );
  assert.equal(publicationScene("/notices-external"), undefined);
});

test("detail URLs route by record type and remember the originating public list", () => {
  assert.equal(
    publicationDetailHref("story", undefined, "news"),
    "/news/story",
  );
  const href = url(
    publicationDetailHref(
      "id space",
      "/news?type=notice&query=report",
      "notice",
    ),
  );
  assert.equal(href.pathname, "/notices/id%20space");
  assert.equal(href.searchParams.get("from"), "/notices?query=report");
  assert.equal(
    publicationReturnHref("/news/campus?view=archive", "notice"),
    "/notices/updates?view=archive",
  );
  assert.equal(
    url(publicationDetailHref("session", "/notices/updates")).pathname,
    "/notices/session",
  );
  for (const from of [
    "https://evil.example/news",
    "//evil.example/notices",
    "/notices/article",
    "/news/sources",
    "/news#external",
    "/news\\far",
  ]) {
    assert.equal(publicationReturnHref(from, "notice"), "/notices");
  }
});

test("keep up to five distinct article keywords in priority order", () => {
  const tags = [
    "合唱团",
    "音乐会",
    "合唱团",
    "场务",
    "节目单",
    "新年",
    "志愿者",
  ];
  assert.deepEqual(
    publicationKeywords(tags).map((t) => t.label),
    ["合唱团", "音乐会", "场务", "节目单", "新年"],
  );
});
