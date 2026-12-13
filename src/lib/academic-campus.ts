import { toLocalizedNameDto } from "./localized-name";

export type CampusName = {
  jwId: number;
  nameCn: string;
  nameEn: string | null;
};

// Match the registrar's unique campus key and both original labels. A new
// translation or rename should immediately take precedence over this alias.
const gaoxinSource = {
  jwId: 63,
  nameCn: "高新区",
  nameEn: "high and new  campus",
} as const;
const gaoxinLabel = "Gaoxin Campus";

export function toLocalizedCampusName(campus: CampusName, locale: string) {
  if (
    campus.jwId !== gaoxinSource.jwId ||
    campus.nameCn !== gaoxinSource.nameCn ||
    campus.nameEn !== gaoxinSource.nameEn
  ) {
    return toLocalizedNameDto(campus, locale);
  }

  return {
    ...toLocalizedNameDto(
      { nameCn: campus.nameCn, nameEn: gaoxinLabel },
      locale,
    ),
    nameEn: campus.nameEn,
  };
}

// Campus tags match either raw name by substring. Also search the label
// students see, using the same identity guard as the displayed name.
export function campusAliasMatch(value: string) {
  const term = value.trim().replace(/\s+/g, " ").toLowerCase();
  return term && gaoxinLabel.toLowerCase().includes(term) ? gaoxinSource : null;
}
