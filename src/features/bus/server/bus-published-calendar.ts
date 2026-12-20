import { cacheKey } from "@/lib/cache/cache-key";
import { CACHE_POLICIES } from "@/lib/cache/cache-policy";
import { readKvJson, writeKvJson } from "@/lib/cache/kv-cache";
import { logAppEvent } from "@/lib/log/app-logger";
import {
  getCloudflarePublicCacheNamespace,
  getCloudflareRuntimeTaskScheduler,
} from "@/lib/ports/runtime";
import { getLifeUstcStaticUrl } from "@/lib/static-assets";
import fallback from "./bus-calendar-fallback.json";
import { parseBusCalendar } from "./bus-calendar-validation";

const source = getLifeUstcStaticUrl("bus_calendar_v1.json");
const retained = cacheKey("bus", "published", "v1");
const policy = CACHE_POLICIES.busCalendar;

// The cold-start copy is an exact Static release, with the same finite windows.
function bundledCalendar() {
  return {
    payload: parseBusCalendar(fallback),
    importedAt: "2026-12-20T06:41:47.000Z",
  };
}

async function downloadCalendar() {
  const response = await fetch(source, {
    redirect: "manual",
    signal: AbortSignal.timeout(4000),
  });
  if (!response.ok) throw new Error(`Shuttle calendar HTTP ${response.status}`);
  const payload = parseBusCalendar(await response.json());
  const modified = Date.parse(response.headers.get("Last-Modified") ?? "");
  return {
    payload,
    importedAt: new Date(
      Number.isFinite(modified) ? modified : Date.now(),
    ).toISOString(),
  };
}

export async function loadPublishedBusCalendar(bundled: boolean) {
  if (bundled) return bundledCalendar();

  const namespace = getCloudflarePublicCacheNamespace();
  let snapshot: Awaited<ReturnType<typeof downloadCalendar>>;
  try {
    snapshot = await downloadCalendar();
  } catch (error) {
    logAppEvent(
      "warn",
      "Failed to load published shuttle calendar",
      { source },
      error,
    );
    if (namespace) {
      try {
        const saved = await readKvJson<typeof snapshot>(
          namespace,
          retained,
          policy,
        );
        if (saved)
          return {
            payload: parseBusCalendar(saved.payload),
            importedAt: new Date(saved.importedAt).toISOString(),
          };
      } catch (readError) {
        logAppEvent(
          "warn",
          "Failed to read retained shuttle calendar",
          { source },
          readError,
        );
      }
    }
    return bundledCalendar();
  }

  // Retain validated data separately from the short-lived public result cache.
  // A KV failure must never replace a valid response with an older timetable.
  if (namespace) {
    try {
      const save = writeKvJson(namespace, retained, snapshot, policy).catch(
        (error) =>
          logAppEvent(
            "warn",
            "Failed to retain shuttle calendar",
            { source },
            error,
          ),
      );
      const schedule = getCloudflareRuntimeTaskScheduler();
      if (schedule) schedule(save);
      else await save;
    } catch (error) {
      logAppEvent(
        "warn",
        "Failed to schedule shuttle calendar retention",
        { source },
        error,
      );
    }
  }
  return snapshot;
}
