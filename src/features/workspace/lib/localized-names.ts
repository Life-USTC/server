export type LocalizedName = {
  namePrimary?: string | null;
  nameCn?: string | null;
  nameEn?: string | null;
};

export function namePrimary(item?: LocalizedName | null) {
  return item?.namePrimary || item?.nameCn || item?.nameEn || "";
}
