import type { AppLocale } from "@/i18n/config";
import enUsMessages from "../../../../messages/en-us.json";
import zhCnMessages from "../../../../messages/zh-cn.json";

function settingsCopy(messages: typeof enUsMessages) {
  const {
    accessibility,
    common,
    confirmation,
    language,
    profile,
    settings,
    theme,
  } = messages;
  return {
    accessibility,
    common,
    confirmation,
    language,
    profile,
    settings,
    theme,
  };
}

const messages = {
  "en-us": settingsCopy(enUsMessages),
  "zh-cn": settingsCopy(zhCnMessages),
};

export function getSettingsCopy(locale: AppLocale) {
  return messages[locale];
}
