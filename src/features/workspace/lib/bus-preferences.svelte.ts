import { toast } from "@ui-sdk/svelte/toast";
import { onDestroy } from "svelte";
import type { BusUserPreferenceSummary } from "@/features/bus/lib/bus-types";
import { apiClient } from "@/lib/api/client";
import { sessionChanged, viewerHeaders } from "@/lib/api/expected-viewer";
import { ACTIVITY_HEADER } from "@/lib/metrics/activity-header";

const preferenceToast = "bus-preferences-saved";
const preferencePath = "/api/workspace/bus-preferences";
const timeoutMs = 15_000;

export async function readBusPreference(viewer: string, signal: AbortSignal) {
  const response = await fetch(preferencePath, {
    cache: "no-store",
    headers: { ...viewerHeaders(viewer), [ACTIVITY_HEADER]: "background" },
    credentials: "same-origin",
    signal: AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)]),
  });
  if (sessionChanged(response)) return "session-changed" as const;
  if (!response.ok) throw new Error("Could not read shuttle preferences");
  const { preference } = (await response.json()) as {
    preference: BusUserPreferenceSummary;
  };
  if (
    typeof preference?.showDepartedTrips !== "boolean" ||
    ![
      preference.preferredOriginCampusId,
      preference.preferredDestinationCampusId,
    ].every((id) => id === null || Number.isInteger(id))
  )
    throw new Error("Invalid shuttle preferences");
  return preference;
}

function matches(
  selection: BusUserPreferenceSummary,
  other: BusUserPreferenceSummary | undefined,
) {
  return (
    other?.preferredOriginCampusId === selection.preferredOriginCampusId &&
    other.preferredDestinationCampusId ===
      selection.preferredDestinationCampusId &&
    other.showDepartedTrips === selection.showDepartedTrips
  );
}

// A planner belongs to one viewer. Keep only the newest Apply while a write
// is in flight, so a slow earlier POST cannot overwrite a later preference.
export function createBusPreferenceSave(
  getOwner: () => string | undefined,
  savedMessage: () => string,
) {
  const lifetime = new AbortController();
  let status = $state<"idle" | "saving" | "failed" | "session-changed">("idle");
  let saved = $state.raw<BusUserPreferenceSummary>();
  let pending: BusUserPreferenceSummary | undefined;
  onDestroy(() => lifetime.abort());

  async function flush() {
    const owner = getOwner();
    if (
      !owner ||
      !pending ||
      status === "saving" ||
      status === "session-changed"
    )
      return;
    status = "saving";
    while (pending) {
      const sent = pending;
      let confirmed = false;
      try {
        const result = await apiClient.POST<{
          preference: BusUserPreferenceSummary;
        }>(preferencePath, {
          headers: viewerHeaders(owner),
          body: sent,
          signal: AbortSignal.any([
            lifetime.signal,
            AbortSignal.timeout(timeoutMs),
          ]),
        });
        if (sessionChanged(result.response)) {
          pending = undefined;
          status = "session-changed";
          return;
        }
        confirmed =
          result.response.ok && matches(sent, result.data?.preference);
      } catch {
        // An interrupted response cannot confirm a save. Retry only on request.
      }
      if (lifetime.signal.aborted || owner !== getOwner()) return;
      if (!matches(sent, pending)) continue;
      if (!confirmed) {
        status = "failed";
        return;
      }
      saved = sent;
      pending = undefined;
      status = "idle";
      toast.success(savedMessage(), { id: preferenceToast });
    }
  }

  return {
    get pending() {
      return pending;
    },
    get saved() {
      return saved;
    },
    get status() {
      return status;
    },
    save(selection: BusUserPreferenceSummary) {
      if (!getOwner() || status === "session-changed") return;
      toast.dismiss(preferenceToast);
      pending = selection;
      void flush();
    },
    retry: flush,
  };
}
