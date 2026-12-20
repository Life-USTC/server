export const ANALYTICS_DOCUMENT_PATH = "/_internal/web-analytics";

// Enhanced Measurement inspects its own document, including history and forms.
// Give the tag a fixed URL and no application content or referring URL.
export function analyticsDocument(request: Request) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(null, {
      status: 405,
      headers: { Allow: "GET, HEAD" },
    });
  }
  return new Response(
    request.method === "HEAD"
      ? null
      : "<!doctype html><title>Analytics</title><body></body>",
    {
      headers: {
        // Keep Cloudflare from inserting detection scripts and a second analytics beacon.
        "Cache-Control": "private, no-store, no-transform",
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": [
          "default-src 'none'",
          "script-src https://www.googletagmanager.com",
          "connect-src https://*.google-analytics.com https://analytics.google.com https://*.analytics.google.com https://www.googletagmanager.com",
          "img-src https://*.google-analytics.com https://www.googletagmanager.com",
          "frame-ancestors 'self'",
          "base-uri 'none'",
          "form-action 'none'",
        ].join("; "),
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "SAMEORIGIN",
        "X-Content-Type-Options": "nosniff",
        "X-Robots-Tag": "noindex",
      },
    },
  );
}
