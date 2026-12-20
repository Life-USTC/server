import { hasPersonalList } from "@/lib/navigation/directory";
import { ANALYTICS_DOCUMENT_PATH } from "./analytics-document";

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

export function analyticsPage(route: string | null, status: number, url: URL) {
  const group = publicPages.get(route ?? "");
  if (
    !group ||
    status !== 200 ||
    hasPersonalList(url.searchParams) ||
    ["code", "state", "access_token", "id_token", "token"].some(
      (key) => url.searchParams.has(key) || url.hash.includes(`${key}=`),
    )
  ) {
    return null;
  }

  return {
    pathname: url.pathname,
    location: new URL(group[0], url.origin).href,
    title: group[1],
    search: route === "/search" && !!url.searchParams.get("q")?.trim(),
  };
}

export function clearAnalyticsCookies(id: string) {
  try {
    for (const name of ["_ga", `_ga_${id.slice(2)}`]) {
      // biome-ignore lint/suspicious/noDocumentCookie: Expire both host cookies synchronously even without Cookie Store support.
      document.cookie = `${name}=; Path=/; Max-Age=0; SameSite=Lax`;
    }
  } catch {
    // Browser storage policies can also forbid expiring cookies.
  }
}

type Page = NonNullable<ReturnType<typeof analyticsPage>>;
type Interaction =
  | "view_search_results"
  | "scroll"
  | "form_start"
  | "form_submit"
  | "click"
  | "file_download";

// The tag's own frame never receives focus. Measure the visible, focused
// page, including visits that don't generate a second page_view.
function trackEngagement(signal: AbortSignal, report: (ms: number) => void) {
  let started: number | undefined;
  let timer: number | undefined;
  function finish() {
    window.clearTimeout(timer);
    if (started === undefined) return;
    const elapsed = Math.round(performance.now() - started);
    started = undefined;
    if (elapsed >= 1000) report(elapsed);
  }
  function tick() {
    finish();
    start(60_000);
  }
  function start(delay = 10_000) {
    if (started !== undefined || !document.hasFocus() || document.hidden)
      return;
    started = performance.now();
    timer = window.setTimeout(tick, delay);
  }
  function update() {
    if (document.hidden || !document.hasFocus()) finish();
    else start();
  }
  document.addEventListener("visibilitychange", update, { signal });
  window.addEventListener("focus", update, { signal });
  window.addEventListener("blur", finish, { signal });
  window.addEventListener("pagehide", finish, { signal });
  window.addEventListener("pageshow", update, { signal });
  signal.addEventListener("abort", () => window.clearTimeout(timer));
  return () => {
    finish();
    start();
  };
}

export function startGoogleAnalytics(id: string) {
  const frame = document.createElement("iframe");
  frame.width = frame.height = "64";
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText =
    "position:fixed;bottom:0;left:0;visibility:hidden;border:0;pointer-events:none";
  frame.referrerPolicy = "no-referrer";
  frame.src = ANALYTICS_DOCUMENT_PATH;

  const events = new AbortController();
  const options = { capture: true, signal: events.signal };
  const queue: IArguments[] = [];
  let target: Window | undefined;
  function tag(..._args: unknown[]) {
    if (!target && queue.length >= 64) return;
    // biome-ignore lint/complexity/noArguments: gtag reads arguments objects from dataLayer.
    (target?.dataLayer ?? queue).push(arguments);
  }

  frame.onload = () => {
    const child = frame.contentWindow;
    if (!child || child.location.href !== frame.src || target) return;
    target = child;
    child.dataLayer = queue;
    // A tiny or fully visible document triggers a synthetic 90% scroll.
    // Leave room for classic scrollbars and keep the blank page taller.
    child.document.body.style.minHeight = "300vh";
    const script = child.document.createElement("script");
    script.async = true;
    script.referrerPolicy = "no-referrer";
    script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
    child.document.head.append(script);
  };
  tag("consent", "default", {
    analytics_storage: "granted",
    ad_storage: "denied",
    ad_user_data: "denied",
    ad_personalization: "denied",
  });
  tag("js", new Date());
  document.body.append(frame);

  let pathname: string | undefined;
  let fields = { page_location: "", page_title: "", page_referrer: "" };
  const changePage = trackEngagement(events.signal, (ms) => {
    tag("event", "page_engagement", {
      ...fields,
      send_to: id,
      engagement_time_msec: ms,
    });
  });
  const counted = new Set<Interaction>();
  function count(name: Interaction) {
    if (counted.has(name)) return;
    counted.add(name);
    tag("event", name, { ...fields, send_to: id });
  }

  // Keep out menus, sign-in dialogs and the analytics controls themselves.
  const content = document.querySelector("[data-shell-scroll-container]");
  document.addEventListener(
    "scroll",
    (event) => {
      const el =
        event.target === document ? document.scrollingElement : event.target;
      if (
        el instanceof HTMLElement &&
        (el === document.scrollingElement ||
          el.matches(
            "[data-shell-scroll-container], [data-detail-scroll-container]",
          )) &&
        el.scrollTop > 0 &&
        el.scrollTop + el.clientHeight >= el.scrollHeight * 0.9
      )
        count("scroll");
    },
    options,
  );
  content?.addEventListener(
    "input",
    (event) => {
      if (event.target instanceof Element && event.target.closest("form"))
        count("form_start");
    },
    options,
  );
  content?.addEventListener("submit", () => count("form_submit"), options);
  content?.addEventListener(
    "click",
    (event) => {
      const link =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      if (link.hasAttribute("download")) count("file_download");
      else if (
        ["http:", "https:"].includes(link.protocol) &&
        link.origin !== location.origin
      )
        count("click");
    },
    options,
  );

  return {
    visit(page: Page) {
      if (page.pathname !== pathname) {
        changePage();
        counted.clear();
        fields = {
          page_location: page.location,
          page_title: page.title,
          page_referrer: fields.page_location,
        };
        tag("config", id, {
          ...fields,
          send_page_view: false,
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
          cookie_domain: "none",
          cookie_expires: 90 * 24 * 60 * 60,
          cookie_update: false,
          ...(pathname && { update: true }),
        });
        pathname = page.pathname;
        tag("event", "page_view", { ...fields, send_to: id });
      }
      if (page.search) count("view_search_results");
    },
    stop() {
      events.abort();
      if (target) target[`ga-disable-${id}`] = true;
      frame.onload = null;
      frame.remove();
    },
  };
}
