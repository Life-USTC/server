import type { AppLocale } from "@/i18n/config";
import { oauth as enUsOAuth } from "../../../../messages/en-us.json";
import { oauth as zhCnOAuth } from "../../../../messages/zh-cn.json";

const oauth = {
  "en-us": enUsOAuth,
  "zh-cn": zhCnOAuth,
} satisfies Record<AppLocale, typeof enUsOAuth>;

export function getOAuthCopy(locale: AppLocale) {
  return oauth[locale];
}

export function formatOAuthMessage(
  template: string,
  values: Record<string, string>,
) {
  return template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? "");
}

function scopeLabelFromMessages(
  messages: Record<string, unknown>,
  scope: string,
): string | undefined {
  const value = messages[`scope_${scope}`];
  return typeof value === "string" ? value : undefined;
}

export function oauthScopeLabel(locale: AppLocale, scope: string) {
  const oauth = getOAuthCopy(locale) as Record<string, unknown>;
  const scopeKeys = [scope, `workspace.${scope}`];

  for (const scopeKey of scopeKeys) {
    const label = scopeLabelFromMessages(oauth, scopeKey);
    if (label) return label;
  }

  return scope;
}

export function oauthFeatureLabel(locale: AppLocale, feature: string) {
  const oauth = getOAuthCopy(locale) as Record<string, unknown>;
  const value = oauth[`scopeFeature_${feature}`];
  return typeof value === "string" ? value : feature;
}
