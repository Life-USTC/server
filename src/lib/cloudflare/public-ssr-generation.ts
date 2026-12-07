import { setPrivateCacheDefaults } from "@/lib/http-cache-control";

export function preventSharedStorage(response: Response) {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "private, no-store");
  headers.delete("CDN-Cache-Control");
  setPrivateCacheDefaults(headers);
  return new Response(response.body, {
    headers,
    status: response.status,
    statusText: response.statusText,
  });
}
