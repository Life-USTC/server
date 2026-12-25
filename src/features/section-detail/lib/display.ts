type PrimaryName = {
  nameCn?: string | null;
  namePrimary?: string | null;
};

export function primaryName(item?: PrimaryName | null) {
  return item?.namePrimary ?? item?.nameCn ?? "";
}

export function yesNoLabel(
  value: boolean | null | undefined,
  labels: { fallback: string; no: string; yes: string },
) {
  if (value === true) return labels.yes;
  if (value === false) return labels.no;
  return labels.fallback;
}
