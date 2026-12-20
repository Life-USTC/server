import { createContext } from "svelte";
import { type Readable, readable } from "svelte/store";
import { sessionChanged, viewerHeaders } from "@/lib/api/expected-viewer";
import { SAVED_STATES_PATH } from "@/lib/navigation/internal-routes";
import { browser } from "$app/env";
import {
  type EventReminders,
  type SavedTarget,
  savedItemEndpoint,
} from "./saved-target";

type Status = "loading" | "error" | "ready" | "pending";
type Value = { saved: boolean; reminders?: EventReminders; status: Status };
type Result = SavedTarget & Pick<Value, "saved" | "reminders">;
type Entry = {
  target: SavedTarget;
  publish: (value: Value) => void;
  value: Value;
};
type Bookmark = Readable<Value> & {
  toggle: () => Promise<boolean>;
  retry: () => void;
  refresh: () => void;
  updateReminders: (settings: EventReminders) => Promise<boolean>;
};
const initial: Value = { saved: false, status: "loading" };
const keyOf = ({ type, id }: SavedTarget) => JSON.stringify([type, id]);

export const [getSavedControls, provideSavedControls] =
  createContext<ReturnType<typeof createSavedControls>>();

/** One layout owns the registry. Only mounted controls keep entries. A batch
 * response cannot populate a different viewer or a remounted page. */
export function createSavedControls(refreshViewer: () => Promise<void>) {
  const entries = new Map<string, Entry>();
  const queue = new Map<string, Set<Entry>>();
  const key = (owner: string, target: SavedTarget) =>
    JSON.stringify([owner, keyOf(target)]);
  const current = (owner: string, entry: Entry) =>
    entries.get(key(owner, entry.target)) === entry;
  const update = (owner: string, entry: Entry, patch: Partial<Value>) => {
    if (!current(owner, entry)) return;
    entry.value = { ...entry.value, ...patch };
    entry.publish(entry.value);
  };
  async function load(owner: string, batch: Entry[]) {
    try {
      const response = await fetch(SAVED_STATES_PATH, {
        method: "POST",
        cache: "no-store",
        headers: {
          ...viewerHeaders(owner),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(batch.map((entry) => entry.target)),
      });
      if (sessionChanged(response)) await refreshViewer();
      if (!response.ok) throw new Error();
      const results: Result[] = await response.json();
      const byKey = new Map(results.map((result) => [keyOf(result), result]));
      for (const entry of batch) {
        const result = byKey.get(keyOf(entry.target));
        update(
          owner,
          entry,
          result
            ? {
                saved: result.saved,
                reminders: result.reminders,
                status: "ready",
              }
            : { status: "error" },
        );
      }
    } catch {
      for (const entry of batch) update(owner, entry, { status: "error" });
    }
  }
  function enqueue(owner: string, entry: Entry) {
    const scheduled = queue.get(owner);
    if (scheduled) {
      scheduled.add(entry);
      return;
    }
    queue.set(owner, new Set([entry]));
    queueMicrotask(() => {
      const batch = [...(queue.get(owner) ?? [])].filter((entry) =>
        current(owner, entry),
      );
      queue.delete(owner);
      for (let i = 0; i < batch.length; i += 100)
        void load(owner, batch.slice(i, i + 100));
    });
  }

  const controls = new Map<string, Bookmark>();
  return function control(
    owner: string | undefined,
    target: SavedTarget,
  ): Bookmark {
    if (!browser || !owner)
      return {
        ...readable(initial),
        toggle: async () => false,
        retry: () => {},
        refresh: () => {},
        updateReminders: async () => false,
      };
    const id = key(owner, target);
    const existing = controls.get(id);
    if (existing) return existing;
    const state = readable(initial, (publish) => {
      const entry = { target, publish, value: initial };
      entries.set(id, entry);
      enqueue(owner, entry);
      return () => {
        entries.delete(id);
        controls.delete(id);
      };
    });
    const control: Bookmark = {
      subscribe: state.subscribe,
      retry() {
        const entry = entries.get(id);
        if (entry?.value.status === "error") control.refresh();
      },
      refresh() {
        const entry = entries.get(id);
        if (!entry || entry.value.status === "pending") return;
        update(owner, entry, { status: "loading" });
        enqueue(owner, entry);
      },
      async updateReminders(reminders) {
        const entry = entries.get(id);
        if (
          target.type !== "event" ||
          entry?.value.status !== "ready" ||
          !entry.value.saved
        )
          return false;
        update(owner, entry, { status: "pending" });
        try {
          const response = await fetch(
            `/api/workspace/young-event-subscriptions/${encodeURIComponent(target.id)}`,
            {
              method: "PUT",
              headers: {
                ...viewerHeaders(owner),
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ subscribed: true, ...reminders }),
              cache: "no-store",
            },
          );
          if (sessionChanged(response)) await refreshViewer();
          if (!response.ok) throw new Error();
          const result = await response.json();
          if (
            result.youngId !== target.id ||
            result.subscribed !== true ||
            Object.entries(reminders).some(
              ([key, value]) => result[key] !== value,
            )
          )
            throw new Error();
          update(owner, entry, { reminders, status: "ready" });
          return current(owner, entry);
        } catch {
          update(owner, entry, { status: "ready" });
          return false;
        }
      },
      async toggle() {
        const entry = entries.get(id);
        if (entry?.value.status !== "ready") return false;
        const saved = !entry.value.saved;
        update(owner, entry, { status: "pending" });
        try {
          const response = await fetch(savedItemEndpoint(target), {
            method: saved ? "PUT" : "DELETE",
            headers: viewerHeaders(owner),
            cache: "no-store",
          });
          if (sessionChanged(response)) await refreshViewer();
          if (!response.ok) throw new Error();
          const result = await response.json();
          if (
            result.type !== target.type ||
            result.id !== target.id ||
            result.saved !== saved
          )
            throw new Error();
          update(owner, entry, {
            saved,
            reminders: undefined,
            status: "ready",
          });
          if (saved && target.type === "event" && current(owner, entry))
            control.refresh();
          return current(owner, entry);
        } catch {
          update(owner, entry, { status: "ready" });
          return false;
        }
      },
    };
    controls.set(id, control);
    return control;
  };
}
