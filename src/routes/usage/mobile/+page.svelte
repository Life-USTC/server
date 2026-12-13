<script lang="ts">
import ArrowUpRightIcon from "@lucide/svelte/icons/arrow-up-right";
import CalendarDaysIcon from "@lucide/svelte/icons/calendar-days";
import ChartIcon from "@lucide/svelte/icons/chart-no-axes-column";
import HomeIcon from "@lucide/svelte/icons/house";
import ExamsIcon from "@lucide/svelte/icons/notebook-pen";
import { cn } from "#lib/utils.js";
import {
  usageMarketingBlurbClass,
  usageMarketingHeroShellClass,
  usageMarketingTitleClass,
} from "@/features/usage/lib/usage-marketing-layout.js";
import { page } from "$app/state";
import type { PageProps } from "./$types";

let { data }: PageProps = $props();

const previews = [
  { id: "home", icon: HomeIcon, src: "/images/mobile-app/screenshot-01.png" },
  {
    id: "timetable",
    icon: CalendarDaysIcon,
    src: "/images/mobile-app/screenshot-02.png",
  },
  { id: "exams", icon: ExamsIcon, src: "/images/mobile-app/screenshot-03.png" },
  {
    id: "grades",
    icon: ChartIcon,
    src: "/images/mobile-app/screenshot-04.png",
  },
] as const;

const selected = $derived(
  previews.find((item) => item.id === page.url.searchParams.get("screen")) ??
    previews[0],
);
</script>

<svelte:head><title>{data.metadataTitle} - Life@USTC</title></svelte:head>

<section class="@container min-w-0" data-usage-marketing="page">
  <div class={usageMarketingHeroShellClass} data-usage-marketing="hero">
    <div
      class="mx-auto grid max-w-[62rem] items-center gap-6 px-4 py-6 sm:px-5 @2xl:min-h-[calc(100svh-8rem)] @2xl:grid-cols-2 @2xl:gap-10 @2xl:py-8 lg:px-6"
    >
      <div class="grid min-w-0 gap-6 @2xl:max-w-md @2xl:gap-9">
        <header class="grid min-w-0 justify-items-start gap-4 @2xl:gap-5">
          <div class="flex min-w-0 max-w-full items-center gap-3 @2xl:gap-4">
            <img
              alt=""
              class="hidden size-11 shrink-0 rounded-xl border border-border shadow-sm @[15rem]:block @2xl:size-14"
              height="56"
              width="56"
              src="/images/mobile-app/app-icon.png"
            />
            <h1 class={cn(usageMarketingTitleClass, "wrap-anywhere text-3xl sm:text-4xl lg:text-4xl @4xl:text-5xl")}>
              {data.copy.title}
            </h1>
          </div>
          <p class={cn(usageMarketingBlurbClass, "max-w-sm sm:text-base @2xl:text-lg")}>{data.copy.subtitle}</p>
          <a
            class="rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
            href="https://apps.apple.com/us/app/life-ustc/id1660437438"
            rel="noreferrer"
            target="_blank"
          >
            <img alt={data.downloadBadgeAlt} height="48" width="144" src="/images/appstore.svg" />
          </a>
        </header>

        <nav
          aria-label={data.copy.galleryTitle}
          class="grid min-w-0 grid-cols-1 border-b border-border @[10rem]:grid-cols-2 @[16rem]:grid-cols-[auto_auto_auto_auto] @2xl:grid-cols-1 @2xl:gap-1 @2xl:border-0"
          data-sveltekit-reset="false"
        >
          {#each previews as item (item.id)}
            {@const label = data.copy.screenshots[item.id]}
            <a
              href={`?screen=${item.id}`}
              aria-current={item === selected ? "page" : undefined}
              class="flex min-h-11 min-w-0 items-center justify-center gap-3 border-transparent border-b-2 px-1 text-sm text-muted-foreground no-underline
                hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring
                aria-[current=page]:border-primary-text aria-[current=page]:text-primary-text
                @2xl:justify-start @2xl:rounded-e-lg @2xl:border-b-0 @2xl:border-s-2 @2xl:px-4 @2xl:py-3 @2xl:text-base @2xl:aria-[current=page]:bg-primary/5"
            >
              <item.icon class="hidden size-5 shrink-0 @2xl:block" aria-hidden="true" />
              <span class="min-w-0 wrap-anywhere">
                <span class="font-medium">{label.title}</span>
                <span class="hidden text-muted-foreground text-sm @2xl:block">{label.description}</span>
              </span>
            </a>
          {/each}
        </nav>
      </div>

      <figure class="grid min-w-0 justify-items-center">
        <a
          class="grid w-fit justify-items-center gap-3 rounded-xl text-sm text-muted-foreground no-underline hover:text-primary-text focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring"
          href={selected.src}
          target="_blank"
          rel="noreferrer"
        >
          {#key selected.id}
            <img
              alt={data.copy.screenshots[selected.id].alt}
              class="preview cursor-zoom-in"
              src={selected.src}
              width="1290"
              height="2796"
              fetchpriority="high"
            />
          {/key}
          <span class="inline-flex items-center gap-1.5 py-1">
            {data.copy.fullSize}
            <ArrowUpRightIcon class="size-4" aria-hidden="true" />
          </span>
        </a>
      </figure>
    </div>
  </div>
</section>

<style>
  @container (width < 18rem) {
    h1 {
      font-size: min(1.875rem, 18cqi);
    }
  }

  .preview {
    width: min(76cqi, clamp(14rem, calc((100svh - 15rem) * 0.46), 21rem));
    border: 6px solid #17191b;
    border-radius: 14% / 6.5%;
    box-shadow:
      0 0 0 2px #727579,
      0 18px 36px -12px rgb(0 0 0 / 24%);
  }
</style>
