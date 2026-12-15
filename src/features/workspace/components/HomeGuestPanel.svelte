<script lang="ts">
import BookOpenIcon from "@lucide/svelte/icons/book-open";
import BusFrontIcon from "@lucide/svelte/icons/bus-front";
import CalendarClockIcon from "@lucide/svelte/icons/calendar-clock";
import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
import ContactRoundIcon from "@lucide/svelte/icons/contact-round";
import LinkIcon from "@lucide/svelte/icons/link";
import PresentationIcon from "@lucide/svelte/icons/presentation";
import SmartphoneIcon from "@lucide/svelte/icons/smartphone";
import { Button } from "#lib/components/ui/button/index.js";
import type { AnonymousHomePageCopy } from "@/features/workspace/server/workspace-page-load-types";
import HomeSection from "./HomeSection.svelte";

const destinations = {
  schedule: [
    { href: "/catalog/sections", key: "sections", icon: PresentationIcon },
    { href: "/catalog/courses", key: "courses", icon: BookOpenIcon },
    { href: "/catalog/teachers", key: "teachers", icon: ContactRoundIcon },
  ],
  shortcuts: [
    { href: "/catalog/links", key: "links", icon: LinkIcon },
    { href: "/catalog/bus", key: "bus", icon: BusFrontIcon },
    { href: "/usage/mobile", key: "mobileApp", icon: SmartphoneIcon },
  ],
} as const;

let {
  panel,
  home,
}: {
  panel: keyof typeof destinations;
  home: AnonymousHomePageCopy["homepage"];
} = $props();

const pub = $derived(home.publicWorkspace);
const schedule = $derived(panel === "schedule");
</script>

<HomeSection title={pub.layout[panel]} icon={schedule ? CalendarClockIcon : LinkIcon}>
  {#if schedule}
    <div class="flex items-center justify-between gap-3 @max-[15rem]/home-card:flex-col @max-[15rem]/home-card:items-start">
      <p class="min-w-0 text-sm text-muted-foreground">{home.information.signInPrompt.description}</p>
      <Button class="min-h-11 max-w-full whitespace-normal md:min-h-9" href="/account/sign-in">{home.actions.signIn}</Button>
    </div>
  {/if}
  <nav aria-label={pub.layout[panel]} class="grid min-w-0 divide-y @4xl/home-card:grid-cols-3 @4xl/home-card:divide-y-0">
    {#each destinations[panel] as item (item.key)}
      {@const label = pub.cards[item.key]}
      <a
        href={item.href}
        aria-label={label.title}
        aria-describedby={"home-link-" + item.key}
        class="group flex min-w-0 items-center gap-2 py-3 hover:text-primary-text @min-[13rem]/home-card:gap-3"
      >
        <span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-text @max-[13rem]/home-card:hidden">
          <item.icon class="size-4" />
        </span>
        <span class="grid min-w-0 flex-1 grid-cols-1 gap-0.5">
          <span class="record-title">{label.title}</span>
          <span class="record-meta wrap-anywhere" id={"home-link-" + item.key}>{label.description}</span>
        </span>
        <ChevronRightIcon aria-hidden="true" class="size-4 shrink-0 text-muted-foreground group-hover:text-current" />
      </a>
    {/each}
  </nav>
</HomeSection>
