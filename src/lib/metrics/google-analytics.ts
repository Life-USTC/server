import { createContext } from "svelte";
import type {
  GlobalSearchResultGroup,
  GlobalSearchResultItem,
} from "@/features/search/server/global-search-types";
import { hasPersonalList } from "@/lib/navigation/directory";
import type { AfterNavigate } from "$app/navigation";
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
    group: group[0],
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
type Interaction = "scroll" | "click" | "file_download";

// A non-reactive, layout-local handle. Granting consent must never replay
// searches that were already on screen.
export const [getWebAnalytics, provideWebAnalytics] = createContext<{
  tracker?: ReturnType<typeof startGoogleAnalytics>;
}>();

// Match the whole query and send only a constant from this vocabulary.
// Search examples also include names and IDs, so don't derive this from UI copy.
const topics = new Map(
  [
    "VPN",
    "图书馆",
    "校车",
    "班车",
    "高新校区班车",
    "线性代数",
    "数学分析",
    "教务系统",
    "校历",
    "考试安排",
    "空闲教室",
    "奖学金",
    "选课",
    "志愿服务",
    "学生会",
    "第二课堂",
    "Library",
    "Campus shuttle",
    "Linear algebra",
    "Academic calendar",
  ].map((term) => [term.toLowerCase(), term]),
);
const publicGroups = new Set<GlobalSearchResultGroup["type"]>([
  "courses",
  "sections",
  "teachers",
  "links",
  "publications",
  "rooms",
  "youngEvents",
  "youngOrganizers",
]);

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
  let group: string | undefined;
  let editing = false;
  let fields = { page_location: "", page_title: "", page_referrer: "" };
  function report(name: string, params?: Record<string, string | number>) {
    tag("event", name, { ...fields, send_to: id, ...params });
  }
  const changePage = trackEngagement(events.signal, (ms) => {
    report("page_engagement", { engagement_time_msec: ms });
  });
  const counted = new Set<Interaction>();
  function count(name: Interaction) {
    if (counted.has(name)) return;
    counted.add(name);
    report(name);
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
    session: Symbol(),
    visit(page: Page) {
      if (page.pathname !== pathname) {
        changePage();
        counted.clear();
        editing = false;
        group = page.group;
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
        report("page_view");
      }
    },
    navigation(nav: AfterNavigate) {
      const { from, to, type, shallow } = nav;
      if (!from || !to || (shallow && type === "goto")) return;
      if (
        from.url.pathname === to.url.pathname &&
        from.url.search === to.url.search
      )
        return;
      const previous = analyticsPage(from.route.id, 200, from.url);
      if (!previous || to.url.pathname !== pathname) return;
      // Submission already reset the cycle. Keep newer edits made in flight.
      if (type !== "form") editing = false;
      report("site_navigation", {
        from_page: previous.group,
        navigation_type:
          nav.type === "popstate" ? (nav.delta < 0 ? "back" : "forward") : type,
      });
    },
    filter(name: "form_start" | "form_submit") {
      const form =
        group === "/catalog/courses"
          ? "course-filters"
          : group === "/catalog/sections"
            ? "section-filters"
            : null;
      if (!form || (editing && name === "form_start")) return;
      editing = name === "form_start";
      report(name, { form_id: form });
    },
    search(
      surface: "page" | "dialog",
      query: string,
      groups: GlobalSearchResultGroup[] | null,
      selected?: GlobalSearchResultItem,
    ) {
      if (!groups) {
        report("search_error", { search_surface: surface });
        return;
      }
      const term = topics.get(query.trim().toLowerCase());
      const params = {
        search_surface: surface,
        ...(term && { search_term: term }),
      };
      let count = 0;
      for (const { type, items } of groups) {
        if (!publicGroups.has(type)) continue;
        count += items.length;
        if (!selected) continue;
        const index = items.indexOf(selected);
        if (index >= 0) {
          report("select_content", {
            ...params,
            content_type: type,
            result_position: index + 1,
          });
          return;
        }
      }
      if (!selected) {
        report("view_search_results", {
          ...params,
          result_status: count ? "results" : "empty",
          result_count: count,
        });
      }
    },
    stop() {
      events.abort();
      if (target) target[`ga-disable-${id}`] = true;
      frame.onload = null;
      frame.remove();
    },
  };
}
