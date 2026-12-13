import type { AppLocale } from "@/i18n/config";
import enUsMessages from "../../../../messages/en-us.json";
import zhCnMessages from "../../../../messages/zh-cn.json";

export function getUploadPageCopy(locale: AppLocale) {
  const { common, uploads } = locale === "en-us" ? enUsMessages : zhCnMessages;
  const { applyFilters, applyShort, close, tableFilters, endlessScroll } =
    common;
  return {
    common: { applyFilters, applyShort, close, tableFilters, endlessScroll },
    uploads,
  };
}
