import { json } from "@sveltejs/kit";
import { mapTransit } from "@/features/campus-map/server/transit";

export async function GET() {
  return json(await mapTransit());
}
