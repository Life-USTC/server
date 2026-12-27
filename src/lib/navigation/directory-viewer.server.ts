import { error, redirect } from "@sveltejs/kit";
import { buildSignInPageUrl } from "#lib/auth/auth-routing.js";
import {
  activityNavigationPath,
  type Directory,
  directoryLists,
  hasPersonalList,
} from "./directory";

/** Only private selections receive an owner, even on signed-in public pages. */
export function directoryViewer({
  url,
  locals,
}: {
  url: URL;
  locals: App.Locals;
}) {
  const query = url.searchParams;
  if (!hasPersonalList(query)) return undefined;
  const activities = activityNavigationPath(url.pathname) === "/activities";
  const paths: readonly string[] =
    directoryLists[url.pathname as Directory] ?? [];
  const lists = query.getAll("list");
  const sections = query.getAll("sections.list");
  const legacy =
    (url.pathname === "/catalog/sections" && lists[0] === "joined") ||
    (activities && lists[0] === "tracked") ||
    (url.pathname === "/catalog/young-organizers" && lists[0] === "following");
  if (
    (query.has("include") &&
      (!activities ||
        !["saved", "tracked"].includes(lists[0]) ||
        query.getAll("include").length !== 1 ||
        query.get("include") !== "organizers")) ||
    lists.length > 1 ||
    (lists.length === 1 && !legacy && !paths.includes(lists[0])) ||
    sections.length > 1 ||
    (sections.length === 1 &&
      (url.pathname !== "/catalog/teachers" ||
        !["joined", "saved"].includes(sections[0])))
  )
    error(400, "Invalid directory selection");
  if (legacy || sections[0] === "joined") {
    const canonical = new URLSearchParams(query);
    if (legacy) canonical.set("list", "saved");
    if (lists[0] === "tracked") canonical.set("include", "organizers");
    if (sections[0] === "joined") canonical.set("sections.list", "saved");
    redirect(303, `${url.pathname}?${canonical}`);
  }
  const userId = locals.authUser?.id;
  if (!userId) redirect(303, buildSignInPageUrl(url.pathname + url.search));
  return userId;
}
