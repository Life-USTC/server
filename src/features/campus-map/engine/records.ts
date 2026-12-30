import type { mapRecords } from "../server/records";

export type MapRecords = Awaited<ReturnType<typeof mapRecords>>;
export type MapReading = MapRecords["reading"][string];
export type MapEvent = MapRecords["relations"]["events"][string] & {
  hours?: string;
  online?: boolean;
};
export type MapOrganization =
  MapRecords["relations"]["organizations"][string] & {
    glyph?: string;
    roomSummary?: string;
  };
export interface MapStory
  extends Pick<MapReading, "title" | "source" | "rooms"> {
  id: string;
  kind: string;
  places: string[];
  published: string;
  external?: string;
}

export interface RecordStore {
  reading: MapRecords["reading"];
  orgs: Record<string, MapOrganization>;
  activities: Record<string, MapEvent>;
  clear(): boolean;
  accept(data: MapRecords): void;
}

// Keep only one active request. A search can be superseded by a different
// query or by selecting a place while the first response is still in flight.
export function recordLoader(
  signal: AbortSignal,
  accept: (data: MapRecords) => void,
  refresh: () => void,
  clear: () => boolean,
) {
  let key = "";
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: AbortController | null = null;
  let next: MapRecords["next"] = null;
  let failed = false;
  let pending = false;
  function cancel() {
    clearTimeout(timer);
    active?.abort();
    active = null;
    pending = false;
  }
  signal.addEventListener("abort", cancel, { once: true });
  async function request() {
    const controller = new AbortController();
    active = controller;
    pending = true;
    const params = new URLSearchParams(key);
    if (next) params.set("offset", String(next));
    try {
      const response = await fetch("/campus/map/records?" + params, {
        signal: controller.signal,
      });
      if (!response.ok) throw Error("Public map records unavailable");
      const data: MapRecords = await response.json();
      if (active !== controller) return;
      accept(data);
      next = data.next;
      failed = false;
    } catch (error) {
      if (active !== controller) return;
      failed = true;
      console.warn(error);
    } finally {
      if (active === controller) {
        pending = false;
        active = null;
        refresh();
      }
    }
  }
  return {
    select(query: string | null | undefined, places: readonly string[]) {
      const params = new URLSearchParams();
      if (query?.trim()) params.set("q", query.trim().slice(0, 90));
      for (const id of places) params.append("place", id);
      if (key === params.toString()) return;
      cancel();
      key = params.toString();
      failed = false;
      next = null;
      if (key) timer = setTimeout(request, query ? 180 : 0);
      return clear();
    },
    get action() {
      return failed ? "retry" : next ? "more" : "";
    },
    more() {
      if (!pending && (failed || next)) void request();
    },
  };
}

// Results belong to a single search or selection. Keep bundled stories, but
// never carry a previous response's addresses across selection changes.
export function recordStore(
  db: { news: MapStory[] },
  news: Map<string, MapStory>,
  related: Map<string, MapStory[]>,
): RecordStore {
  const bundled = db.news.slice();
  const store: RecordStore = {
    reading: Object.create(null),
    orgs: Object.create(null),
    activities: Object.create(null),
    clear() {
      if (
        !Object.keys(store.reading).length &&
        !Object.keys(store.orgs).length &&
        !Object.keys(store.activities).length
      )
        return false;
      store.reading = Object.create(null);
      store.orgs = Object.create(null);
      store.activities = Object.create(null);
      rebuild();
      return true;
    },
    accept({ reading, relations }) {
      Object.assign(store.orgs, relations.organizations);
      Object.assign(store.activities, relations.events);
      Object.assign(store.reading, reading);
      rebuild();
    },
  };
  function rebuild() {
    news.clear();
    for (const item of bundled) news.set(item.id, item);
    for (const [id, item] of Object.entries(store.reading))
      news.set(id, { ...item, id, places: item.ids, published: item.date });
    db.news = [...news.values()];
    for (const entries of related.values()) entries.length = 0;
    for (const item of db.news)
      for (const id of item.places) related.get(id)?.push(item);
  }
  return store;
}
