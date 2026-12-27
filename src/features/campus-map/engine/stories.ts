import type { MapFeature, MapState } from "./atlas-types";
import { publishedBy } from "./places";
import type { MapStory } from "./records";
import { publicationTerms } from "./room-code";
import { btn, clean, esc } from "./ui";

export function stories(
  st: Pick<MapState, "date">,
  db: { news: MapStory[] },
  related: ReadonlyMap<string, MapStory[]>,
  facets: ReadonlyMap<string, Pick<MapFeature, "id" | "parent">>,
) {
  const within = new Map<string, string[]>();
  for (const f of facets.values()) {
    if (!f.parent) continue;
    const children = within.get(f.parent);
    if (children) children.push(f.id);
    else within.set(f.parent, [f.id]);
  }
  return {
    tagged(f: Pick<MapFeature, "id">) {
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
    matches(q: string) {
      const terms = publicationTerms(q);
      return db.news.filter(
        (a) =>
          publishedBy(a, st.date) &&
          [a.title, a.kind, ...a.rooms].some((v) =>
            terms.some((term) => clean(v).includes(term)),
          ),
      );
    },
    storySummary(a: MapStory) {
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

export type StoryFeed = ReturnType<typeof stories>;
