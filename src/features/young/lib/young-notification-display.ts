import type { AppLocale } from "@/i18n/config";
import type { AppPageCopy } from "@/lib/shell/page-copy";

type WorkspaceCopy = AppPageCopy["youngEvents"]["workspace"];
type NotificationCopy = Pick<
  WorkspaceCopy,
  | "notificationDescriptions"
  | "digestPrefix"
  | "digestPrefixOne"
  | "sourceUnavailableDescription"
>;

const UNAVAILABLE =
  "来源暂缺，请核实校方信息 / Source unavailable; check the official event page.";

export function youngNotificationDescription(
  notification: { kind: string; body: string; youngId: string | null },
  copy: NotificationCopy,
  locale: AppLocale,
): string {
  if (notification.kind === "organizer_digest" && !notification.youngId) {
    return notification.body.replace(
      /^(\d+) 个新活动 \/ new events: /,
      (_prefix, count: string) =>
        (Number(count) === 1
          ? copy.digestPrefixOne
          : copy.digestPrefix
        ).replace("{count}", count),
    );
  }
  if (notification.kind === "event_changed") {
    if (notification.body === UNAVAILABLE)
      return copy.sourceUnavailableDescription;
    // New event changes contain one paragraph per language. Old records
    // keep their generic summary and show current event context separately.
    const paragraphs = notification.body.split("\n\n");
    if (paragraphs.length === 2 && paragraphs.every(Boolean)) {
      return paragraphs[locale === "zh-cn" ? 0 : 1];
    }
  }
  return (
    copy.notificationDescriptions[
      notification.kind as keyof typeof copy.notificationDescriptions
    ] ?? notification.body
  );
}
