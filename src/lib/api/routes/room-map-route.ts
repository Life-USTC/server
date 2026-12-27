import { getRoomMapForValidatedCode } from "@/features/rooms/server/room-map-service";
import {
  handleRouteError,
  parseRouteInput,
  schemaJsonResponse,
} from "@/lib/api/helpers";
import {
  roomMapCodePathParamsSchema,
  roomMapResponseSchema,
} from "@/lib/api/schemas/room-map-schemas";
export async function getRoomMapRoute(
  _request: Request,
  params: { code: string },
) {
  const parsed = parseRouteInput(
    params,
    roomMapCodePathParamsSchema,
    "Invalid room code",
  );
  if (parsed instanceof Response) return parsed;
  try {
    return schemaJsonResponse(
      roomMapResponseSchema,
      await getRoomMapForValidatedCode(parsed.code),
      {
        headers: {
          "Cache-Control": "public, max-age=300",
          "Cloudflare-CDN-Cache-Control": "public, max-age=300",
        },
      },
    );
  } catch (error) {
    return handleRouteError("Failed to fetch room map", error);
  }
}
