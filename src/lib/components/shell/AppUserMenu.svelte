<script lang="ts">
import FilesIcon from "@lucide/svelte/icons/files";
import LogOutIcon from "@lucide/svelte/icons/log-out";
import SettingsIcon from "@lucide/svelte/icons/settings";
import UserRoundIcon from "@lucide/svelte/icons/user-round";
import WrenchIcon from "@lucide/svelte/icons/wrench";
import { Avatar, AvatarFallback, AvatarImage } from "@ui-sdk/svelte/avatar";
import { DEMO_EXIT_PATH } from "#lib/auth/demo-request-signal.js";
import * as DropdownMenu from "#lib/components/ui/dropdown-menu/index.js";
import type {
  LayoutCopy,
  LayoutUserSummary,
} from "#lib/shell/layout-server-data.js";
import type { DemoView } from "@/features/demo/lib/demo-types";

export let avatarFallback: string;
export let closeMenus: () => void;
export let copy: LayoutCopy;
export let currentPathname: string;
export let profileHref: string;
export let setUserMenuOpen: (open: boolean) => void;
export let user: LayoutUserSummary;
export let userMenuOpen: boolean;

export let demo: DemoView | null = null;
let exitDemoForm: HTMLFormElement;
let signOutForm: HTMLFormElement;
</script>

{#if user || demo}
  <div id={demo ? "demo-navigation-menu" : "app-user-menu"}>
    {#if demo}<form method="POST" action={DEMO_EXIT_PATH} bind:this={exitDemoForm}></form>{/if}
    {#if user}<form method="POST" action="/account/sign-out" bind:this={signOutForm}></form>{/if}
    <DropdownMenu.Root open={userMenuOpen} onOpenChange={setUserMenuOpen}>
      <DropdownMenu.ButtonTrigger
        variant="ghost"
        size="icon"
        class={demo ? "h-11 w-auto rounded-lg px-2 text-xs font-medium" : "size-11 shrink-0 rounded-full"}
        aria-label={demo?.displayName ?? copy.shell.profileMenu}
        title={user?.name ?? demo?.displayName ?? copy.shell.profileMenu}
      >
        {#if demo}{demo.displayName}{:else}<Avatar class="size-8 rounded-full">
          {#if user?.image}<AvatarImage src={user.image} alt="" />{/if}
          <AvatarFallback>{avatarFallback}</AvatarFallback>
        </Avatar>{/if}
      </DropdownMenu.ButtonTrigger>
      <DropdownMenu.Content
        align="end"
        class="w-56"
        side="bottom"
      >
        <DropdownMenu.Group>
          <DropdownMenu.Label class="grid min-w-0"
            ><span class="truncate"
              >{user?.name ?? demo?.displayName ?? copy.menu.me}</span
            >{#if user?.username}<span
                class="truncate text-muted-foreground text-xs"
                >@{user.username}</span
              >{/if}</DropdownMenu.Label
          >
          {#if demo}
            <DropdownMenu.Item onSelect={() => exitDemoForm.requestSubmit()}>
              <LogOutIcon />{demo.exitLabel}
            </DropdownMenu.Item>
          {/if}
          {#if user}
            <DropdownMenu.Item onSelect={closeMenus}>
              {#snippet render({ props })}
                <a
                  {...props}
                  aria-current={currentPathname === profileHref
                    ? "page"
                    : undefined}
                  href={profileHref}
                >
                  <UserRoundIcon />
                  {copy.menu.personalPage}
                </a>
              {/snippet}
            </DropdownMenu.Item>
          {/if}
          <DropdownMenu.Item onSelect={closeMenus}>
            {#snippet render({ props })}
              <a
                {...props}
                aria-current={currentPathname ===
                (demo
                  ? "/account/settings/profile"
                  : "/account/settings/preferences")
                  ? "page"
                  : undefined}
                href={demo
                  ? "/account/settings/profile"
                  : "/account/settings/preferences"}
              >
                <SettingsIcon />
                {copy.menu.settings}
              </a>
            {/snippet}
          </DropdownMenu.Item>
          {#if user}
            <DropdownMenu.Item onSelect={closeMenus}
              >{#snippet render({ props })}<a
                  {...props}
                  href="/workspace/uploads"><FilesIcon />{copy.nav.uploads}</a
                >{/snippet}</DropdownMenu.Item
            >
            {#if user.isAdmin}<DropdownMenu.Item
                onSelect={closeMenus}
                >{#snippet render({ props })}<a {...props} href="/admin/users"
                    ><WrenchIcon />{copy.nav.admin.title}</a
                  >{/snippet}</DropdownMenu.Item
              >{/if}
            <DropdownMenu.Item onSelect={() => signOutForm.requestSubmit()}>
              <LogOutIcon />
              {copy.menu.signOut}
            </DropdownMenu.Item>
          {/if}
        </DropdownMenu.Group>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  </div>
{/if}
