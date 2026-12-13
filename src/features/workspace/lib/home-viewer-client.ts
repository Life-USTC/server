import type { AppLocale } from "@/i18n/config";
import { HOME_VIEWER_PATH } from "@/lib/navigation/internal-routes";
import type { HomeViewerData } from "./workspace-controller-types";

type Viewer = {
  ownerId: string;
  locale: AppLocale;
  overviewWeek: string | null;
};

export async function fetchHomeViewer(
  { ownerId, locale, overviewWeek }: Viewer,
  signal: AbortSignal,
) {
  const query = overviewWeek ? `?${new URLSearchParams({ overviewWeek })}` : "";
  const res = await fetch(`${HOME_VIEWER_PATH}${query}`, {
    cache: "no-store",
    headers: { accept: "application/json" },
    signal,
  });
  if (!res.ok) return null;
  const body: HomeViewerData = await res.json();
  return body?.signedIn &&
    body.locale === locale &&
    body.copy &&
    body.navStats?.user?.id === ownerId &&
    body.overview?.calendar
    ? body
    : null;
}
