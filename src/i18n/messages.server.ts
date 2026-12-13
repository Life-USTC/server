import enUsMessages from "../../messages/en-us.json";
import zhCnMessages from "../../messages/zh-cn.json";
import { type AppLocale, DEFAULT_LOCALE, isAppLocale } from "./config";

const messages = {
  "en-us": enUsMessages,
  "zh-cn": zhCnMessages,
} satisfies Record<AppLocale, typeof enUsMessages>;

// Keep the full catalogs on the server. Each page selects its own labels.
export function getMessages(locale: string = DEFAULT_LOCALE) {
  return messages[isAppLocale(locale) ? locale : DEFAULT_LOCALE];
}
