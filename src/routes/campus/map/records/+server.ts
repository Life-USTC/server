import { error, json } from "@sveltejs/kit";
import { destination } from "@/features/campus-map/server/locations";
import { mapRecords } from "@/features/campus-map/server/records";
import type { RequestHandler } from "./$types";

export const GET: RequestHandler = async ({ url }) => {
  const query = url.searchParams.get("q")?.trim() || "";
  const places = url.searchParams.getAll("place");
  const offset = Number(url.searchParams.get("offset") ?? 0);
  if (
    !Number.isSafeInteger(offset) ||
    offset < 0 ||
    offset > 2147483647 ||
    query.length > 90 ||
    places.length > 64 ||
    (!query && !places.length) ||
    places.some((id) => !destination(id))
  )
    error(400);
  const placeIds = places.map((id) => {
    const place = destination(id);
    if (!place) error(400);
    return place.id;
  });
  return json(await mapRecords(query, placeIds, offset));
};
