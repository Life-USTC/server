import { json } from "@sveltejs/kit";
import { mapRecords } from "@/features/campus-map/server/records";
export async function GET() {
  return json(await mapRecords());
}
