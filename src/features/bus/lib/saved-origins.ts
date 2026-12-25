import {
  getLocalStorageItem,
  setLocalStorageItem,
} from "@/lib/browser/local-storage";

function key(viewer: string | null) {
  return `life-ustc:bus-origins:v1:${viewer === null ? "guest" : `user:${viewer}`}`;
}

export function parseOrigins(value: string | null) {
  if (!value || value.length > 512) return [];
  return [
    ...new Set(
      value
        .split(",")
        .filter((part) => /^[1-9]\d*$/.test(part))
        .map(Number)
        .filter(Number.isSafeInteger),
    ),
  ];
}

export function savedOrigins(viewer: string | null | undefined) {
  return viewer === undefined
    ? []
    : parseOrigins(getLocalStorageItem(key(viewer)));
}

export function saveOrigins(viewer: string | null, ids: number[]) {
  const value = ids.join(",");
  setLocalStorageItem(key(viewer), value);
  return getLocalStorageItem(key(viewer)) === value;
}
