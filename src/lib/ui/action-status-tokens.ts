/**
 * Shared action + status color roles.
 *
 * - `primary`: at most one solid CTA per view (login/submit/official register).
 * - `secondary`: outline / muted actions (subscribe, clear filters, follow).
 * - `status-*`: lifecycle badges (进行中 / 报名中 / 逾期 / 已结束), never primary fill.
 */

export const STATUS_TOKEN_KEYS = [
  "active",
  "open",
  "overdue",
  "ended",
] as const;
export type StatusToken = (typeof STATUS_TOKEN_KEYS)[number];

/** Tailwind utility classes bound to CSS status tokens in `svelte.css`. */
export const STATUS_BADGE_CLASS = {
  active:
    "border-transparent bg-status-active text-status-active-foreground [a]:hover:bg-status-active/80",
  open: "border-transparent bg-status-open text-status-open-foreground [a]:hover:bg-status-open/80",
  overdue:
    "border-transparent bg-status-overdue text-status-overdue-foreground [a]:hover:bg-status-overdue/80",
  ended:
    "border-transparent bg-status-ended text-status-ended-foreground [a]:hover:bg-status-ended/80",
} as const satisfies Record<StatusToken, string>;
