import { getPublishedBusRelease } from "@/features/bus/server/bus-release";
import { mapTransit } from "@/features/campus-map/server/transit";

export async function GET() {
  const body = mapTransit(await getPublishedBusRelease("zh-cn"));
  return new Response(body, {
    headers: {
      "content-type": "application/json",
      "content-length": String(body.byteLength),
    },
  });
}
