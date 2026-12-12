import {
  OAUTH_EMAIL_SCOPE,
  OAUTH_OFFLINE_ACCESS_SCOPE,
  OAUTH_OPENID_SCOPE,
  OAUTH_PROFILE_SCOPE,
} from "@/lib/oauth/constants";
import { isSensitiveOAuthScope } from "@/lib/oauth/scope-registry";

export type OAuthScopeListItem = {
  label: string;
  value: string;
};

export type OAuthScopeBaseRow = {
  kind: "base";
  label: string;
  value: string;
};

export type OAuthScopeFeatureRow = {
  feature: string;
  featureLabel: string;
  kind: "feature";
  read?: OAuthScopeListItem;
  write?: OAuthScopeListItem;
};

export type OAuthScopePickerRow = OAuthScopeBaseRow | OAuthScopeFeatureRow;

export type OAuthScopePickerGroup = {
  id: string;
  title: string;
  rows: OAuthScopePickerRow[];
};

const BASE_SCOPE_SET = new Set([
  OAUTH_OPENID_SCOPE,
  OAUTH_PROFILE_SCOPE,
  OAUTH_EMAIL_SCOPE,
  OAUTH_OFFLINE_ACCESS_SCOPE,
]);

const GROUP_ORDER = [
  "identity",
  "account",
  "catalog",
  "community",
  "workspace",
  "admin",
  "other",
] as const;

export type OAuthScopeGroupId = (typeof GROUP_ORDER)[number];

export type OAuthScopeGroupLabels = {
  featureLabel: (feature: string) => string;
  groupTitle: (groupId: OAuthScopeGroupId) => string;
};

function parseFeatureScope(scope: string): {
  action: "read" | "write";
  feature: string;
} | null {
  const match = /^(.*):(read|write)$/.exec(scope);
  const feature = match?.[1];
  const action = match?.[2];
  if (!feature || (action !== "read" && action !== "write")) return null;
  return {
    feature,
    action,
  };
}

function groupIdForScope(scope: string): OAuthScopeGroupId {
  if (BASE_SCOPE_SET.has(scope)) return "identity";
  const parsed = parseFeatureScope(scope);
  if (!parsed) return "other";
  if (parsed.feature === "admin") return "admin";
  const prefix = parsed.feature.split(".")[0] ?? "other";
  if (
    prefix === "account" ||
    prefix === "catalog" ||
    prefix === "community" ||
    prefix === "workspace"
  ) {
    return prefix;
  }
  return "other";
}

function humanizeFeature(feature: string) {
  const leaf = feature.includes(".")
    ? feature.slice(feature.lastIndexOf(".") + 1)
    : feature;
  return leaf
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function defaultOAuthFeatureLabel(feature: string) {
  return humanizeFeature(feature);
}

export function groupOAuthScopeItems(items: ReadonlyArray<OAuthScopeListItem>) {
  const byGroup = new Map<OAuthScopeGroupId, OAuthScopeListItem[]>();

  for (const item of items) {
    const groupId = groupIdForScope(item.value);
    const group = byGroup.get(groupId);
    if (group) group.push(item);
    else byGroup.set(groupId, [item]);
  }

  return GROUP_ORDER.flatMap((id) => {
    const items = byGroup.get(id);
    return items ? [{ id, items }] : [];
  });
}

type OAuthConsentScopeSection = {
  id: OAuthScopeGroupId | "sensitive" | "ungrouped";
  items: OAuthScopeListItem[];
};

export function groupOAuthConsentScopes(
  items: ReadonlyArray<OAuthScopeListItem>,
  groupByArea: boolean,
) {
  const identity: OAuthScopeListItem[] = [];
  const sensitive: OAuthScopeListItem[] = [];
  const regular: OAuthScopeListItem[] = [];
  for (const item of items) {
    if (BASE_SCOPE_SET.has(item.value)) identity.push(item);
    else if (isSensitiveOAuthScope(item.value)) sensitive.push(item);
    else regular.push(item);
  }
  identity.sort(
    (a, b) =>
      Number(isSensitiveOAuthScope(b.value)) -
      Number(isSensitiveOAuthScope(a.value)),
  );
  const sections: OAuthConsentScopeSection[] = [
    { id: "identity", items: identity },
    { id: "sensitive", items: sensitive },
    ...(groupByArea
      ? groupOAuthScopeItems(regular)
      : [{ id: "ungrouped" as const, items: regular }]),
  ];
  return sections.filter((section) => section.items.length > 0);
}

export function buildOAuthScopePickerGroups(
  items: ReadonlyArray<OAuthScopeListItem>,
  labels: OAuthScopeGroupLabels,
): OAuthScopePickerGroup[] {
  return groupOAuthScopeItems(items).map(({ id, items }) => {
    const rows = new Map<string, OAuthScopePickerRow>();

    for (const item of items) {
      const parsed = parseFeatureScope(item.value);
      if (BASE_SCOPE_SET.has(item.value) || !parsed) {
        rows.set(`base:${item.value}`, {
          kind: "base",
          label: item.label,
          value: item.value,
        });
        continue;
      }

      const key = `feature:${parsed.feature}`;
      const existing = rows.get(key);
      const featureRow: OAuthScopeFeatureRow =
        existing && existing.kind === "feature"
          ? existing
          : {
              kind: "feature",
              feature: parsed.feature,
              featureLabel: labels.featureLabel(parsed.feature),
            };

      if (parsed.action === "read") featureRow.read = item;
      else featureRow.write = item;
      rows.set(key, featureRow);
    }

    return { id, title: labels.groupTitle(id), rows: [...rows.values()] };
  });
}

export function scopesInPickerGroup(group: OAuthScopePickerGroup): string[] {
  return group.rows.flatMap((row) => {
    if (row.kind === "base") return [row.value];
    return [row.read?.value, row.write?.value].filter(
      (value): value is string => Boolean(value),
    );
  });
}

export function allPickerScopeValues(
  groups: ReadonlyArray<OAuthScopePickerGroup>,
): string[] {
  return groups.flatMap(scopesInPickerGroup);
}
