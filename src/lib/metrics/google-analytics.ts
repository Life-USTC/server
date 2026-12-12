import { afterNavigate, beforeNavigate } from "$app/navigation";
import { page } from "$app/state";

const publicPages = new Map<string, [path: string, title: string]>([
  ["/", ["/", "Life@USTC"]],
  ["/search", ["/search", "Search"]],
  ["/catalog/courses", ["/catalog/courses", "Courses"]],
  ["/catalog/courses/[jwId]", ["/catalog/course", "Course detail"]],
  ["/catalog/courses/[jwId]/overview", ["/catalog/course", "Course detail"]],
  ["/catalog/courses/[jwId]/sections", ["/catalog/course", "Course detail"]],
  [
    "/catalog/courses/[jwId]/introduction",
    ["/catalog/course", "Course detail"],
  ],
  ["/catalog/courses/[jwId]/comments", ["/catalog/course", "Course detail"]],
  ["/catalog/sections", ["/catalog/sections", "Sections"]],
  ["/catalog/sections/[jwId]", ["/catalog/section", "Section detail"]],
  [
    "/catalog/sections/[jwId]/introduction",
    ["/catalog/section", "Section detail"],
  ],
  ["/catalog/sections/[jwId]/schedule", ["/catalog/section", "Section detail"]],
  ["/catalog/sections/[jwId]/homework", ["/catalog/section", "Section detail"]],
]);

declare global {
  interface Window {
    dataLayer?: IArguments[];
    [key: `ga-disable-${string}`]: boolean | undefined;
  }
}

function referralOrigin(referrer: string): string {
  if (!referrer) return "";
  try {
    const url = new URL(referrer);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.origin
      : "";
  } catch {
    return "";
  }
}

function googleTag(..._args: unknown[]) {
  window.dataLayer ??= [];
  // biome-ignore lint/complexity/noArguments: The Google tag reads arguments objects from dataLayer.
  window.dataLayer.push(arguments);
}

export function trackGoogleAnalyticsNavigation(measurementId?: string) {
  // Enable only for a verified GA4 stream with Enhanced Measurement disabled.
  if (!measurementId || !/^G-[A-Z0-9]+$/u.test(measurementId)) return;

  let initialized = false;
  let previousPathname: string | undefined;
  let previousLocation = "";
  const disableKey = `ga-disable-${measurementId}` as const;

  beforeNavigate(() => {
    if (initialized) window[disableKey] = true;
  });

  afterNavigate(({ to }) => {
    if (!to) return;
    const view = publicPages.get(page.route.id ?? "");
    // OAuth callbacks can arrive on an otherwise public page.
    if (
      !view ||
      page.status !== 200 ||
      to.url.searchParams.has("code") ||
      to.url.searchParams.has("state")
    ) {
      if (initialized) window[disableKey] = true;
      previousPathname = undefined;
      previousLocation = "";
      return;
    }

    window[disableKey] = false;
    if (previousPathname === to.url.pathname) return;

    const [path, title] = view;
    const pageFields = {
      page_location: new URL(path, to.url.origin).href,
      page_title: title,
      page_referrer: initialized
        ? previousLocation
        : referralOrigin(document.referrer),
    };
    if (!initialized) googleTag("js", new Date());
    googleTag("config", measurementId, {
      ...pageFields,
      send_page_view: false,
      allow_google_signals: false,
      allow_ad_personalization_signals: false,
      ...(initialized && { update: true }),
    });
    googleTag("event", "page_view", { ...pageFields, send_to: measurementId });

    if (!initialized) {
      const script = document.createElement("script");
      script.async = true;
      script.referrerPolicy = "no-referrer";
      script.src = `https://www.googletagmanager.com/gtag/js?id=${measurementId}`;
      document.head.append(script);
      initialized = true;
    }
    previousPathname = to.url.pathname;
    previousLocation = pageFields.page_location;
  });
}
