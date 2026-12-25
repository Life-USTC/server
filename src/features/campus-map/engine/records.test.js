import assert from "node:assert/strict";
import { test } from "node:test";
import { recordStore } from "./records.js";

test("record pages replace revised addresses and release old selections", () => {
  const bundled = { id: "static", places: ["a"] };
  const db = { news: [bundled] };
  const news = new Map();
  const related = new Map([
    ["a", []],
    ["b", []],
  ]);
  const store = recordStore(db, news, related);
  const page = (place) => ({
    reading: { post: { ids: [place] } },
    relations: { organizations: { club: {} }, events: { event: {} } },
  });
  store.accept(page("a"));
  store.accept(page("b"));
  assert.deepEqual(related.get("a"), [bundled]);
  assert.deepEqual(related.get("b"), [news.get("post")]);
  assert.equal(db.news.length, 2);
  store.clear();
  assert.deepEqual(db.news, [bundled]);
  assert.deepEqual(related.get("b"), []);
  assert.equal(news.has("post"), false);
  assert.equal(store.activities.event, undefined);
  assert.equal(store.orgs.club, undefined);
});
