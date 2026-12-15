<script lang="ts">
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import LanguagesIcon from "@lucide/svelte/icons/languages";
import MonitorCogIcon from "@lucide/svelte/icons/monitor-cog";
import MoonIcon from "@lucide/svelte/icons/moon";
import SunIcon from "@lucide/svelte/icons/sun";
import { MenuSub, MenuSubContent, MenuSubTrigger } from "@ui-sdk/svelte/menu";
import type { ThemeMode } from "#lib/components/shell/layout-shell.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import type { LayoutCopy } from "#lib/shell/layout-server-data.js";

let {
  copy,
  locale,
  setLocale,
  setThemeMode,
  themeMode,
}: {
  copy: LayoutCopy;
  locale: "en-us" | "zh-cn";
  setLocale: (locale: "en-us" | "zh-cn") => void;
  setThemeMode: (mode: ThemeMode) => void;
  themeMode: ThemeMode;
} = $props();

const themeIcons = { system: MonitorCogIcon, light: SunIcon, dark: MoonIcon };
const themeOptions = ["system", "light", "dark"] as const;
const languageOptions = [
  { value: "en-us", key: "english" },
  { value: "zh-cn", key: "chinese" },
] as const;

const rowClass =
  "flex min-h-10 w-full cursor-default items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm outline-none focus:bg-accent data-open:bg-accent **:[svg]:shrink-0";
const panelClass =
  "z-50 max-h-[var(--available-height)] min-w-40 overflow-auto rounded-xl bg-popover p-1.5 text-popover-foreground shadow-md ring-1 ring-foreground/10 outline-none";
</script>

<MenuSub>
  <MenuSubTrigger class={rowClass}>
    <LanguagesIcon class="size-4 text-muted-foreground" aria-hidden="true" />
    <span class="flex-1">{copy.language.selector}</span>
    <ChevronRightIcon class="size-4 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
  </MenuSubTrigger>
  <MenuSubContent sideOffset={6} class={panelClass}>
    <DropdownMenu.RadioGroup
      value={locale}
      onValueChange={(next) => setLocale(next === "zh-cn" ? "zh-cn" : "en-us")}
    >
      {#each languageOptions as option (option.value)}
        <DropdownMenu.RadioItem class="min-h-10 px-2" value={option.value}>
          {copy.language[option.key]}
        </DropdownMenu.RadioItem>
      {/each}
    </DropdownMenu.RadioGroup>
  </MenuSubContent>
</MenuSub>

<MenuSub>
  <MenuSubTrigger class={rowClass}>
    {@const ThemeIcon = themeIcons[themeMode]}
    <ThemeIcon class="size-4 text-muted-foreground" aria-hidden="true" />
    <span class="flex-1">{copy.theme.selector}</span>
    <ChevronRightIcon class="size-4 text-muted-foreground rtl:rotate-180" aria-hidden="true" />
  </MenuSubTrigger>
  <MenuSubContent sideOffset={6} class={panelClass}>
    <DropdownMenu.RadioGroup
      value={themeMode}
      onValueChange={(next) => {
        if (next === "system" || next === "light" || next === "dark") setThemeMode(next);
      }}
    >
      {#each themeOptions as value (value)}
        {@const ThemeIcon = themeIcons[value]}
        <DropdownMenu.RadioItem class="min-h-10 ps-2" {value}>
          <ThemeIcon aria-hidden="true" />
          {copy.theme[value]}
        </DropdownMenu.RadioItem>
      {/each}
    </DropdownMenu.RadioGroup>
  </MenuSubContent>
</MenuSub>
