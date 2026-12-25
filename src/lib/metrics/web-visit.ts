export const VISIT_PATH = "/_internal/visit";
export const VISIT_SECONDS_HEADER = "x-life-visit-seconds";
export const VISIT_AUDIENCE_HEADER = "x-life-visit-audience";
export type VisitAudience = "anonymous" | "authenticated" | "unknown";
export const MAX_VISIT_SECONDS = 2 * 60 * 60;

export function trackingProtectionEnabled() {
  return (
    navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator &&
      navigator.globalPrivacyControl === true)
  );
}

/** One continuous foreground interval per tab, across in-app navigation. */
export function trackForegroundVisit(readAudience: () => VisitAudience) {
  if (trackingProtectionEnabled()) return;

  let started: number | undefined;
  function finish() {
    if (started === undefined) return;
    const seconds = Math.round((performance.now() - started) / 1000);
    started = undefined;
    if (trackingProtectionEnabled()) return;
    // A keepalive request can outlive this page without sending the session
    // cookie or the address of the page the visitor was reading.
    void fetch(VISIT_PATH, {
      method: "POST",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      keepalive: true,
      headers: {
        [VISIT_AUDIENCE_HEADER]: readAudience(),
        [VISIT_SECONDS_HEADER]: String(
          Math.max(1, Math.min(MAX_VISIT_SECONDS, seconds)),
        ),
      },
    }).catch(() => {});
  }

  function update() {
    if (document.visibilityState === "visible") started ??= performance.now();
    else finish();
  }
  update();
  document.addEventListener("visibilitychange", update);
  window.addEventListener("pagehide", finish);
  window.addEventListener("pageshow", update);
  return () => {
    document.removeEventListener("visibilitychange", update);
    window.removeEventListener("pagehide", finish);
    window.removeEventListener("pageshow", update);
    finish();
  };
}
