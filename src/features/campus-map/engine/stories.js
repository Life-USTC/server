import { publishedBy } from "./places.js";
import { publicationTerms } from "./room-code.js";
import { btn, clean, esc } from "./ui.js";

export function stories(st, db, related, facets) {
  const within = new Map();
  for (const f of facets.values()) {
    if (!f.parent) continue;
    if (!within.has(f.parent)) within.set(f.parent, []);
    within.get(f.parent).push(f.id);
  }
  return {
    tagged(f) {
      return [
        ...new Set(
          [f.id, ...(within.get(f.id) ?? [])].flatMap(
            (id) => related.get(id) ?? [],
          ),
        ),
      ]
        .filter((a) => publishedBy(a, st.date))
        .sort((a, b) => b.published.localeCompare(a.published));
    },
    matches(q) {
      const terms = publicationTerms(q);
      return db.news.filter(
        (a) =>
          publishedBy(a, st.date) &&
          [a.title, a.kind, ...a.rooms].some((v) =>
            terms.some((term) => clean(v).includes(term)),
          ),
      );
    },
    storySummary(a) {
      return btn(
        "story-all",
        a.id,
        "<span><b>" +
          esc(a.title) +
          "</b><small>" +
          esc(a.source) +
          " · " +
          esc(a.published) +
          "</small></span>",
        "slim-row",
      );
    },
  };
}
