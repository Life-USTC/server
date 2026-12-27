import { deleteHomeworkForModeration } from "@/features/homeworks/server/homework-mutations";
import {
  forbidden,
  jsonResponse,
  notFound,
  parseResourceIdParam,
} from "@/lib/api/helpers";
import { withAdminApiRoute } from "@/lib/api/routes/admin-route-auth";

type IdParams = { id: string };

export async function deleteAdminHomeworkRoute(
  request: Request,
  params: IdParams,
) {
  return withAdminApiRoute(
    request,
    "Failed to delete homework (admin)",
    async (admin) => {
      const id = parseResourceIdParam(params, "homework");
      if (id instanceof Response) return id;

      const result = await deleteHomeworkForModeration({
        audit: { channel: "rest" },
        homeworkId: id,
        userId: admin.userId,
      });
      if (!result.ok) {
        return result.error === "not_found" ? notFound() : forbidden();
      }

      return jsonResponse({ success: true });
    },
  );
}
