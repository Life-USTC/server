import { getModerationFilters } from "./admin-moderation-page-filters";
import { serializeAdminModerationPageData } from "./admin-moderation-page-serialization";
import { getAdminModerationReadData } from "./admin-moderation-read-data";
import { moderationTableFilters } from "./admin-moderation-table-query";
import { requireAdminPage } from "./admin-page-auth";

export async function getAdminModerationPage(request: Request, url: URL) {
  const admin = await requireAdminPage(request);
  const { tab, ...query } = getModerationFilters(url);
  const filters = { ...moderationTableFilters(url), ...query };
  const data = await getAdminModerationReadData(admin.id, tab, filters);
  return serializeAdminModerationPageData(data);
}
