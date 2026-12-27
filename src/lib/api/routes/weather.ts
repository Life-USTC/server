import { getWeatherSnapshot } from "@/features/weather/server/weather-service";
import { errorResponse, jsonResponse } from "@/lib/api/helpers";
import { weatherQuerySchema } from "@/lib/api/schemas/weather-schemas";
import { PRIVATE_LOCALE_CATALOG_HEADERS } from "@/lib/public-cache-control";
import { readQuery } from "./read-route";

export async function getWeatherRoute(request: Request) {
  return readQuery(
    request,
    weatherQuerySchema,
    { invalid: "Invalid weather query", failed: "Failed to fetch weather" },
    async ({ locationKey }) => {
      const snapshot = await getWeatherSnapshot(locationKey);
      return snapshot
        ? jsonResponse(snapshot, { headers: PRIVATE_LOCALE_CATALOG_HEADERS })
        : errorResponse("Weather data is unavailable", 503);
    },
  );
}
