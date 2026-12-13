import iconUrl from "#lib/assets/life-ustc-icon-192.png";
import type { AppLocale } from "@/i18n/config";
import { renderEmbeddedMarkdown } from "@/lib/components/markdown-preview-renderer";
import enUsMessages from "../../../../messages/en-us.json";
import zhCnMessages from "../../../../messages/zh-cn.json";
import type { PageServerLoad } from "./$types";
import { buildMarkdownGuideSections } from "./markdown-guide-sections";

const messages = {
  "zh-cn": zhCnMessages,
  "en-us": enUsMessages,
} satisfies Record<AppLocale, typeof enUsMessages>;

function buildGuide(locale: AppLocale) {
  const { commentsGuide } = messages[locale];
  const { title, subtitle, previewTitle } = commentsGuide;
  const sections = buildMarkdownGuideSections(commentsGuide, iconUrl).map(
    ({ preview, ...section }) => ({
      ...section,
      html: renderEmbeddedMarkdown(preview ?? section.code),
    }),
  );
  return { title, subtitle, previewTitle, sections };
}

// The examples and their translations are fixed for a build.
const guides: Partial<Record<AppLocale, ReturnType<typeof buildGuide>>> = {};

export const load: PageServerLoad = ({ locals: { locale } }) =>
  (guides[locale] ??= buildGuide(locale));
