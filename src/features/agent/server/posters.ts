import { getPublicationImageResponse } from "@/features/publications/server/publication-image-service";
import { getCloudflareImagesBinding } from "@/lib/adapters/cloudflare-runtime";
import { readRasterImage } from "@/lib/storage/read-raster-image";

export type Poster = { id: string; url: string };
export async function readPosters(
  ids: string[],
  signal: AbortSignal,
): Promise<Poster[]> {
  if (!ids.length || ids.length > 8) return [];
  const images = getCloudflareImagesBinding();
  const posters: Poster[] = [];
  let remaining = 5 * 1024 * 1024;
  for (const id of ids) {
    signal.throwIfAborted();
    if (!remaining || !/^[a-f0-9]{64}$/.test(id)) return [];
    // Only registered public image references, never a URL supplied by the model.
    const response = await getPublicationImageResponse({
      hash: id,
      request: new Request("https://life.invalid/", { signal }),
    });
    if (response === "retry_deferred")
      throw Error("poster temporarily unavailable");
    if (!response?.ok || !response.body) return [];
    const content = images
      ? (
          await images
            .input(response.body)
            .transform({ fit: "scale-down", width: 1600, height: 2400 })
            .output({ format: "image/webp", quality: 88 })
        ).response()
      : response;
    const image = await readRasterImage(
      content,
      content.headers.get("content-type"),
      signal,
      remaining,
    );
    if (
      "reason" in image ||
      !["image/jpeg", "image/png", "image/webp"].includes(image.contentType)
    )
      return [];
    remaining -= image.bytes.byteLength;
    posters.push({
      id,
      url: `data:${image.contentType};base64,${Buffer.from(image.bytes).toString("base64")}`,
    });
  }
  return posters;
}
