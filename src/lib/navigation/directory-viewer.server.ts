import { error, redirect } from "@sveltejs/kit";
import { buildSignInPageUrl } from "#lib/auth/auth-routing.js";
import { type Directory, directoryLists, hasPersonalList } from "./directory";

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
  const paths: readonly string[] =
    directoryLists[url.pathname as Directory] ?? [];
  const lists = query.getAll("list");
  const sections = query.getAll("sections.list");
  if (
    lists.length > 1 ||
    (lists.length === 1 && !paths.includes(lists[0])) ||
    sections.length > 1 ||
    (sections.length === 1 &&
      (url.pathname !== "/catalog/teachers" ||
        !["joined", "saved"].includes(sections[0])))
  )
    error(400, "Invalid directory selection");
  const userId = locals.authUser?.id;
  if (!userId) redirect(303, buildSignInPageUrl(url.pathname + url.search));
  return userId;
}
