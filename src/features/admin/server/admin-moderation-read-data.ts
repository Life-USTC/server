import type { ModerationTab } from "@/features/admin/lib/moderation-display-types";
import { withUserDbReadSnapshot } from "@/lib/db/prisma";
import { listModerationComments } from "./admin-moderation-comment-read-data";
import { listModerationDescriptions } from "./admin-moderation-description-read-data";
import { listModerationHomeworks } from "./admin-moderation-homework-read-data";
import { listModerationSuspensions } from "./admin-moderation-suspension-read-data";
import {
  moderationCommentWhere,
  moderationDescriptionWhere,
  moderationHomeworkWhere,
  moderationSuspensionWhere,
} from "./admin-moderation-table-query";

const PAGE_SIZE = 50;
const DESCRIPTION_PAGE_SIZE = 200;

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
        ? await listModerationComments(
            tx,
            adminUserId,
            moderationCommentWhere(filters),
            PAGE_SIZE,
          )
        : [],
    descriptions:
      tab === "descriptions"
        ? await listModerationDescriptions(
            tx,
            moderationDescriptionWhere(filters),
            DESCRIPTION_PAGE_SIZE,
          )
        : [],
    homeworks:
      tab === "homeworks"
        ? await listModerationHomeworks(
            tx,
            moderationHomeworkWhere(filters),
            PAGE_SIZE,
          )
        : [],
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
