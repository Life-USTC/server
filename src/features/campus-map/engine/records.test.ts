import assert from "node:assert/strict";
import { test } from "node:test";
import { type MapRecords, type MapStory, recordStore } from "./records";

test("record pages replace revised addresses and release old selections", () => {
  const bundled: MapStory = {
    id: "static",
    kind: "新闻",
    title: "Campus announcement",
    source: "Campus news",
    published: "2026-12-23",
    places: ["a"],
    rooms: [],
  };
  const db = { news: [bundled] };
  const news = new Map<string, MapStory>();
  const related = new Map<string, MapStory[]>([
    ["a", []],
    ["b", []],
  ]);
  const store = recordStore(db, news, related);
  const page = (place: string): MapRecords => ({
    next: null,
    reading: {
      post: {
        ids: [place],
        date: "2026-12-23",
        kind: "新闻",
        title: "Relocated campus event",
        source: "Campus news",
        sourceId: "campus-news",
        rooms: [],
      },
    },
    relations: {
      organizations: {
        club: { name: "Club", also: [], page: "/catalog/young-events" },
      },
      events: {
        event: {
          title: "Campus event",
          knownFrom: "",
          date: "2026-12-23",
          label: "",
          ids: [place],
          rooms: [],
          venue: place,
          room: "",
          hosts: ["club"],
          runners: [],
          units: [],
        },
      },
    },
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
