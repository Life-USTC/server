import { getOptionalTrimmedEnv } from "@/app-env";
import { loadPersonalDirectory } from "@/features/saved-items/server/directory-page";
import { directoryViewer } from "@/lib/navigation/directory-viewer.server";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async (event) => {
  const directoryOwner = directoryViewer(event);
  if (directoryOwner)
    return {
      directoryOwner,
      selection: await loadPersonalDirectory(
        event.url,
        directoryOwner,
        event.locals.locale,
      ),
    };
  const layoutData = await event.parent();
  return {
    selection: null,
    assistant:
      getOptionalTrimmedEnv("WEB_AGENT_ENABLED") === "true" &&
      Boolean(getOptionalTrimmedEnv("DEEPSEEK_API_KEY")),
    copy: layoutData.copy.globalSearch,
  };
};
