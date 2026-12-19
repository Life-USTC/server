<script lang="ts">
import FilesIcon from "@lucide/svelte/icons/files";
import LogOutIcon from "@lucide/svelte/icons/log-out";
import SettingsIcon from "@lucide/svelte/icons/settings";
import UserRoundIcon from "@lucide/svelte/icons/user-round";
import WrenchIcon from "@lucide/svelte/icons/wrench";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/svelte/avatar";
import {
  type ThemeMode,
  topbarActionClass,
} from "#lib/components/shell/layout-shell.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import type {
  LayoutCopy,
  LayoutUserSummary,
} from "#lib/shell/layout-server-data.js";
import AppPreferencesMenu from "./AppPreferencesMenu.svelte";

let {
  accountMenuOpen,
  avatarFallback,
  closeMenus,
  copy,
  currentPathname,
  locale,
  profileHref,
  setAccountMenuOpen,
  setLocale,
  setThemeMode,
  themeMode,
  user,
}: {
  accountMenuOpen: boolean;
  avatarFallback: string;
  closeMenus: () => void;
  copy: LayoutCopy;
  currentPathname: string;
  locale: "en-us" | "zh-cn";
  profileHref: string;
  setAccountMenuOpen: (open: boolean) => void;
  setLocale: (locale: "en-us" | "zh-cn") => void;
  setThemeMode: (mode: ThemeMode) => void;
  themeMode: ThemeMode;
  user: NonNullable<LayoutUserSummary>;
} = $props();
let signOutForm: HTMLFormElement;

const destinations = $derived([
  { href: profileHref, icon: UserRoundIcon, label: copy.menu.personalPage },
  {
    href: "/account/settings/preferences",
    icon: SettingsIcon,
    label: copy.menu.settings,
  },
  { href: "/workspace/uploads", icon: FilesIcon, label: copy.nav.uploads },
  ...(user.isAdmin
    ? [{ href: "/admin/users", icon: WrenchIcon, label: copy.nav.admin.title }]
    : []),
]);
</script>

<div id="app-user-menu">
  <form method="POST" action="/account/sign-out" bind:this={signOutForm}></form>
  <DropdownMenu.Root open={accountMenuOpen} onOpenChange={setAccountMenuOpen}>
    <DropdownMenu.ButtonTrigger
      variant="ghost"
      size="icon"
      class={topbarActionClass}
      aria-label={copy.shell.profileMenu}
      title={user.name ?? copy.shell.profileMenu}
    >
      <Avatar data-agent-hidden aria-hidden="true" class="size-8 rounded-full">
        {#if user.image}<AvatarImage src={user.image} alt="" />{/if}
        <AvatarFallback>{avatarFallback}</AvatarFallback>
      </Avatar>
    </DropdownMenu.ButtonTrigger>
    <DropdownMenu.Content align="end" sideOffset={8} class="w-64 max-w-[calc(100vw-1rem)] max-h-[var(--available-height)] p-1.5">
      <DropdownMenu.Label class="grid min-w-0 gap-0.5 px-2 py-2.5">
        <span class="truncate text-sm font-semibold text-foreground">{user.name ?? copy.menu.me}</span>
        {#if user.username}<span class="truncate text-xs">@{user.username}</span>{/if}
      </DropdownMenu.Label>
      <DropdownMenu.Separator class="my-1 border-t border-border" />
      <DropdownMenu.Group>
        {#each destinations as item (item.href)}
          <DropdownMenu.Item class="min-h-10 gap-2 px-2" onSelect={closeMenus}>
            {#snippet render({ props })}
              <a {...props} aria-current={currentPathname === item.href ? "page" : undefined} href={item.href}>
                <item.icon aria-hidden="true" />
                {item.label}
              </a>
            {/snippet}
          </DropdownMenu.Item>
        {/each}
      </DropdownMenu.Group>
      <DropdownMenu.Separator class="my-1 border-t border-border" />
      <AppPreferencesMenu {copy} {locale} {setLocale} {setThemeMode} {themeMode} />
      <DropdownMenu.Separator class="my-1 border-t border-border" />
      <DropdownMenu.Item
        class="min-h-10 gap-2 px-2"
        variant="destructive"
        onSelect={() => signOutForm.requestSubmit()}
      >
        <LogOutIcon aria-hidden="true" />
        {copy.menu.signOut}
      </DropdownMenu.Item>
    </DropdownMenu.Content>
  </DropdownMenu.Root>
</div>
