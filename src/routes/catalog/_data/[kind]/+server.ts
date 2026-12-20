import { error, json, type RequestHandler } from "@sveltejs/kit";
import {
  getCourseListPage,
  getSectionListPage,
  getTeacherListPage,
} from "@/features/catalog/server/public-page-list-data";
import { hasPersonalList } from "@/lib/navigation/directory";

export const GET: RequestHandler = async ({ locals, params, url }) => {
  // This compatibility endpoint only supplies public catalog pages.
  if (hasPersonalList(url.searchParams))
    error(400, "Use the signed directory page");
  if (params.kind === "courses") {
    return json(await getCourseListPage(url, locals.locale));
  }
  if (params.kind === "sections") {
    return json(await getSectionListPage(url, locals.locale));
  }
  if (params.kind === "teachers") {
    return json(await getTeacherListPage(url, locals.locale));
  }
  error(404, "Catalog page data not found");
};
