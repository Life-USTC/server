import { isOAuthErrorCode } from "@/features/oauth/lib/oauth-errors";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = ({ url }) => {
  const code = url.searchParams.get("error");
  return new Response(null, {
    status: 303,
    headers: {
      "cache-control": "no-store",
      location: isOAuthErrorCode(code) ? `/error?error=${code}` : "/error",
    },
  });
};
