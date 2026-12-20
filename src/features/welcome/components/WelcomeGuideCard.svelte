<script lang="ts">
import ArrowLeft from "@lucide/svelte/icons/arrow-left";
import CalendarDays from "@lucide/svelte/icons/calendar-days";
import ChevronRight from "@lucide/svelte/icons/chevron-right";
import Presentation from "@lucide/svelte/icons/presentation";
import ShieldCheck from "@lucide/svelte/icons/shield-check";
import Smartphone from "@lucide/svelte/icons/smartphone";
import { Button } from "#lib/components/ui/button/index.js";
import { savedSectionsPath } from "@/lib/navigation/directory";
import type { WelcomeCopy } from "./welcome-component-types";

let {
  backUrl,
  finishUrl,
  welcomeCopy,
}: {
  backUrl: string;
  finishUrl: string;
  welcomeCopy: WelcomeCopy;
} = $props();

const guides = $derived([
  {
    href: savedSectionsPath,
    icon: Presentation,
    title: welcomeCopy.guideWorkspaceTitle,
    description: welcomeCopy.guideWorkspaceDescription,
  },
  {
    href: "/workspace/calendar",
    icon: CalendarDays,
    title: welcomeCopy.guideCalendarTitle,
    description: welcomeCopy.guideCalendarDescription,
  },
  {
    href: "/account/settings/security",
    icon: ShieldCheck,
    title: welcomeCopy.guideSecurityTitle,
    description: welcomeCopy.guideSecurityDescription,
  },
  {
    href: "/usage/mobile",
    icon: Smartphone,
    title: welcomeCopy.guideAppsTitle,
    description: welcomeCopy.guideAppsDescription,
  },
]);
</script>

<section class="grid min-w-0 gap-5">
  <ul class="divide-y">
    {#each guides as guide (guide.href)}
      <li>
        <a href={guide.href} class="group flex items-center gap-3 py-3">
          <span class="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary-text">
            <guide.icon aria-hidden="true" class="size-4" />
          </span>
          <span class="grid min-w-0 flex-1 gap-1">
            <span class="text-sm font-medium group-hover:text-primary-text">{guide.title}</span>
            <span class="text-sm text-muted-foreground">{guide.description}</span>
          </span>
          <ChevronRight aria-hidden="true" class="size-4 shrink-0 text-muted-foreground" />
        </a>
      </li>
    {/each}
  </ul>

  <footer class="flex flex-wrap justify-between gap-2">
    <Button icon={ArrowLeft} href={backUrl} variant="ghost">{welcomeCopy.back}</Button>
    <Button class="ms-auto" href={finishUrl}>{welcomeCopy.continue}</Button>
  </footer>
</section>
