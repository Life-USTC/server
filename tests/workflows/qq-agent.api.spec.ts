import { expect, test } from "@playwright/test";

test("the QQ channel is private and disabled on a Worker without its dedicated secret", async ({
  request,
}) => {
  for (const endpoint of ["/_internal/agent/qq", "/_internal/agent/qq/media"]) {
    const response = await request.post(endpoint, {
      headers: {
        "X-Campus-Agent-Key": "other-channel",
        Authorization: "Bearer unrelated",
      },
      data: {
        mode: "chat",
        messages: [{ role: "user", content: "test" }],
        tools: [],
      },
    });
    expect(response.status()).toBe(503);
    expect(await response.json()).toEqual({ error: "disabled" });
    expect(response.headers()["cache-control"]).toContain("no-store");
    expect(response.headers()["cloudflare-cdn-cache-control"]).toContain(
      "no-store",
    );
  }
});
