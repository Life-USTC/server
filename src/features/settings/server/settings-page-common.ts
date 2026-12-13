import type { Cookies } from "@sveltejs/kit";
import type { AppLocale } from "@/i18n/config";

export type SettingsActionInput = {
  cookies?: Cookies;
  locale: AppLocale;
  request: Request;
  url: URL;
};
