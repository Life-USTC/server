import { campusData } from "@/features/agent/server/data";
import { qqTask } from "@/features/agent/server/qq-agent";
import { qqChannel } from "@/features/agent/server/qq-channel";
import { qqConfig } from "@/features/agent/server/qq-config";
import type { RequestHandler } from "./$types";
export const POST: RequestHandler = ({ request }) =>
  qqChannel(request, qqConfig(), (channel) =>
    qqTask(request, channel, campusData),
  );
