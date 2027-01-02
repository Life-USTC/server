import { readable } from "svelte/store";
import { sessionChanged, viewerHeaders } from "@/lib/api/expected-viewer";
import type { ShellViewer } from "@/lib/shell/shell-viewer";

export type FollowState = {
  following: boolean;
  reminder: boolean;
  closed: boolean;
  version: string;
  reminderAt: string | null;
};

type Snapshot = FollowState | null | undefined;
type Listener = (snapshot: Snapshot) => void;
type Entry = {
  activityId: string;
  revision: number;
  value: Snapshot;
  listeners: Set<Listener>;
};

const owners = new WeakMap<ShellViewer, ReturnType<typeof createControls>>();
const entryKey = (owner: string, id: string) => JSON.stringify([owner, id]);
export function noticeFollowControls(viewer: ShellViewer) {
  const existing = owners.get(viewer);
  if (existing) return existing;
  const controls = createControls(viewer);
  owners.set(viewer, controls);
  return controls;
}

function createControls(viewer: ShellViewer) {
  const mounted = new Map<string, Entry>();
  const pending = new Map<string, Set<Entry>>();
  const publish = (entry: Entry, value: Snapshot) => {
    entry.value = value;
    for (const listener of entry.listeners) listener(value);
  };

  async function load(owner: string, entries: Entry[]) {
    const requested = entries.map((entry) => ({
      entry,
      revision: entry.revision,
    }));
    let found: Map<string, FollowState> | undefined;
    try {
      const response = await fetch("/_internal/activities/follows", {
        method: "POST",
        cache: "no-store",
        headers: {
          ...viewerHeaders(owner),
          "Content-Type": "application/json",
        },
        body: JSON.stringify(entries.map(({ activityId }) => activityId)),
      });
      if (sessionChanged(response)) await viewer.retry();
      if (!response.ok) throw new Error();
      const rows: { activityId: string; watch: FollowState }[] =
        await response.json();
      found = new Map(rows.map(({ activityId, watch }) => [activityId, watch]));
    } catch {
      found = undefined;
    }
    for (const { entry, revision } of requested) {
      if (
        mounted.get(entryKey(owner, entry.activityId)) !== entry ||
        entry.revision !== revision
      )
        continue;
      publish(entry, found?.get(entry.activityId) ?? null);
    }
  }

  function enqueue(owner: string, entry: Entry) {
    const batch = pending.get(owner);
    if (batch) {
      batch.add(entry);
      return;
    }
    pending.set(owner, new Set([entry]));
    queueMicrotask(() => {
      const entries = [...(pending.get(owner) ?? [])].filter(
        (target) => mounted.get(entryKey(owner, target.activityId)) === target,
      );
      pending.delete(owner);
      for (let start = 0; start < entries.length; start += 100)
        void load(owner, entries.slice(start, start + 100));
    });
  }

  return {
    watch(owner: string | undefined, activityId: string) {
      return readable<Snapshot>(undefined, (listener) => {
        if (!owner) return;
        const key = entryKey(owner, activityId);
        const existing = mounted.get(key);
        const entry = existing ?? {
          activityId,
          revision: 0,
          value: undefined,
          listeners: new Set<Listener>(),
        };
        mounted.set(key, entry);
        entry.listeners.add(listener);
        listener(entry.value);
        if (!existing) enqueue(owner, entry);
        return () => {
          entry.listeners.delete(listener);
          if (!entry.listeners.size) mounted.delete(key);
        };
      });
    },
    refresh(owner: string, activityId: string) {
      const entry = mounted.get(entryKey(owner, activityId));
      if (entry) {
        entry.revision++;
        publish(entry, undefined);
        enqueue(owner, entry);
      }
    },
    update(owner: string, activityId: string, value: FollowState) {
      const entry = mounted.get(entryKey(owner, activityId));
      if (entry) {
        entry.revision++;
        publish(entry, value);
      }
    },
  };
}
