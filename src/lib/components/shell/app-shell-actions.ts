import { createContext } from "svelte";
import {
  getLocalStorageItem,
  setLocalStorageItem,
} from "@/lib/browser/local-storage";
import {
  applyShellTheme,
  type ThemeMode,
} from "@/lib/components/shell/layout-shell";
import type { LayoutCopy } from "@/lib/shell/layout-server-data";

export const [getShellCopy, provideShellCopy] =
  createContext<() => LayoutCopy>();

export const [getContentStatus, provideContentStatus] =
  createContext<() => LayoutCopy["contentStatus"]>();

export const [getShellTheme, provideShellTheme] = createContext<{
  readonly mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
}>();

export function loadStoredThemeMode(fallback: ThemeMode): ThemeMode {
  const storedTheme = getLocalStorageItem("life-ustc-theme");
  return storedTheme === "light" ||
    storedTheme === "dark" ||
    storedTheme === "system"
    ? storedTheme
    : fallback;
}

export function setStoredThemeMode(themeMode: ThemeMode) {
  setLocalStorageItem("life-ustc-theme", themeMode);
  applyShellTheme(themeMode);
  return themeMode;
}
