import type { ModerationTab } from "@/features/admin/lib/moderation-display-types";
import { withUserDbReadSnapshot } from "@/lib/db/prisma";
import {
  listWebModerationComments,
  listWebModerationDescriptions,
  listWebModerationHomeworks,
} from "./admin-moderation-lists";
import { listModerationSuspensions } from "./admin-moderation-suspension-read-data";
import { moderationSuspensionWhere } from "./admin-moderation-table-query";

const PAGE_SIZE = 50;

export function getAdminModerationReadData(
  adminUserId: string,
  tab: ModerationTab,
  filters: Record<string, string>,
) {
  // The page renders one queue. Reading hidden comments would also disclose
  // anonymous authors and create reveal audits for a queue nobody opened.
  return withUserDbReadSnapshot(adminUserId, async (tx) => ({
    tab,
    filters,
    comments:
      tab === "comments"
        ? await listWebModerationComments(tx, adminUserId, filters)
        : [],
    descriptions:
      tab === "descriptions"
        ? await listWebModerationDescriptions(tx, filters)
        : [],
    homeworks:
      tab === "homeworks" ? await listWebModerationHomeworks(tx, filters) : [],
    suspensions:
      tab === "suspensions"
        ? await listModerationSuspensions(
            tx,
            moderationSuspensionWhere(filters),
            PAGE_SIZE,
          )
        : [],
  }));
}
