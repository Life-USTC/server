import { qqChannel } from "@/features/agent/server/qq-channel";
import { qqConfig } from "@/features/agent/server/qq-config";
import { mediaTask } from "@/features/agent/server/qq-media";
import type { RequestHandler } from "./$types";

export const POST: RequestHandler = ({ request }) =>
  qqChannel(request, qqConfig(), async () => mediaTask(request));
