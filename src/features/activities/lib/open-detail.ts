export const activityDetailEvent = "life-activity-detail";

export function activityDetailPath(href: string) {
  const match = /^\/activities\/([A-Za-z0-9_-]+)$/.exec(href);
  if (!match || match[1] === "calendar" || match[1] === "organizers")
    return null;
  return href;
}

// An ordinary link remains usable without JavaScript and in a new tab.
export function openActivityDetail(href: string) {
  if (typeof window === "undefined" || !activityDetailPath(href)) return false;
  return !window.dispatchEvent(
    new CustomEvent(activityDetailEvent, { detail: href, cancelable: true }),
  );
}
