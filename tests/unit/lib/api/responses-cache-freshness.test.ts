import { afterEach, expect, it, vi } from "vitest";
import { runWithCloudflareRuntimeEnv } from "@/lib/adapters/cloudflare-runtime";
import { jsonResponse } from "@/lib/api/responses";
import { recordPublicDataDeadline } from "@/lib/cache/public-data-freshness";
import { PUBLIC_CATALOG_HEADERS } from "@/lib/public-cache-control";

afterEach(() => vi.useRealTimers());

it("does not restart a catalog fact's lifetime at the JSON response boundary", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(100_000);
  await runWithCloudflareRuntimeEnv({}, async () => {
    recordPublicDataDeadline(112_500);
    vi.setSystemTime(101_000);
    const response = jsonResponse(
      { data: [] },
      { headers: PUBLIC_CATALOG_HEADERS },
    );
    expect(response.headers.get("Cloudflare-CDN-Cache-Control")).toBe(
      "public, max-age=11",
    );
    expect(response.headers.get("Cache-Control")).toBe(
      "public, max-age=0, must-revalidate",
    );
    vi.setSystemTime(112_500);
    expect(
      jsonResponse({}, { headers: PUBLIC_CATALOG_HEADERS }).headers.get(
        "Cloudflare-CDN-Cache-Control",
      ),
    ).toBe("no-store");
    expect(jsonResponse({ private: true }).headers.get("Cache-Control")).toBe(
      "private, no-store",
    );
  });
});
