import { wechatSubscriptionFeed } from "@/features/publications/server/wechat-subscriptions";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ request, params }) =>
  wechatSubscriptionFeed(request, params.sourceId);
