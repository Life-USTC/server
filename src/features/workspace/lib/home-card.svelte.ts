import { latestRead } from "#lib/browser/latest-read.svelte.js";
import type {
  AnonymousHomeInformation,
  HomeCampusNow,
} from "@/features/workspace/server/anonymous-home-sections";
import type { AppLocale } from "@/i18n/config";
import {
  HOME_ACTIVITIES_PATH,
  HOME_CAMPUS_NOW_PATH,
  HOME_NOTICES_PATH,
} from "@/lib/navigation/internal-routes";

type Cards = AnonymousHomeInformation & HomeCampusNow;
const paths = {
  notices: HOME_NOTICES_PATH,
  activities: HOME_ACTIVITIES_PATH,
  weather: `${HOME_CAMPUS_NOW_PATH}?section=weather`,
  bus: `${HOME_CAMPUS_NOW_PATH}?section=bus`,
} satisfies Record<keyof Cards, string>;

// The page owns each read so that changing layout can remount cards without
// requesting them again. Only the two clock-sensitive boards skip public SSR.
export function homeCard<K extends keyof Cards>(
  section: K,
  locale: () => AppLocale,
  initial?: () => Cards[K],
  // Wait for the viewer before looking up their browser-local departure campuses.
  origins?: () => string | null,
) {
  const query = $derived(origins?.());
  const source = $derived({
    locale: locale(),
    items: initial?.(),
    path: paths[section] + (query ? `&origins=${query}` : ""),
  });
  let retry = $state.raw<{ source: typeof source }>();
  const request = $derived(
    retry?.source === source
      ? retry
      : source.items === undefined && query !== null
        ? { source }
        : null,
  );
  const result = latestRead(
    () => request,
    async ({ source }, signal) => {
      const res = await fetch(source.path, {
        cache: "no-store",
        headers: { accept: "application/json" },
        signal,
      });
      if (!res.ok) return null;
      const body: Partial<Cards> = await res.json();
      return body[section] ?? null;
    },
  );

  return {
    section,
    get items() {
      return result.value === undefined ? source.items : result.value;
    },
    get loading() {
      return query === null || (request !== null && result.value === undefined);
    },
    retry() {
      retry = { source };
    },
  };
}
