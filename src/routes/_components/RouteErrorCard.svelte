<script lang="ts">
import ErrorRecoveryCard from "#lib/components/ErrorRecoveryCard.svelte";
import SearchField from "#lib/components/SearchField.svelte";
import { Button } from "#lib/components/ui/button/index.js";
import { page as routePage } from "$app/state";

type ErrorCopy = {
  backHome: string;
  error: string;
  notFoundDescription: string;
  notFoundTitle: string;
  retryDescription: string;
  somethingWentWrong: string;
  tryAgain: string;
};

const fallbackErrorCopy: ErrorCopy = {
  backHome: "Back to Home",
  error: "Error",
  notFoundDescription: "The page you are looking for does not exist.",
  notFoundTitle: "Page Not Found",
  retryDescription:
    "Refresh this page in a moment or return to the previous section.",
  somethingWentWrong: "Unable to load this page",
  tryAgain: "Try again",
};

interface Props {
  backHref?: string;
}

let { backHref = "/" }: Props = $props();

const isNotFound = $derived(routePage.status === 404);
const catalog = $derived(
  isNotFound ? routePage.error?.catalogSearch : undefined,
);
const canRetry = $derived(routePage.status >= 500 || routePage.status === 408);
const errorCopy = $derived(
  (routePage.data?.copy?.errorPage ?? fallbackErrorCopy) as ErrorCopy,
);
const title = $derived.by(() => {
  if (!isNotFound) return errorCopy.somethingWentWrong;
  if (catalog && routePage.error) return routePage.error.message;
  return errorCopy.notFoundTitle;
});
const description = $derived.by(() => {
  if (isNotFound) return catalog?.label ?? errorCopy.notFoundDescription;
  if (canRetry) return errorCopy.retryDescription;
  return routePage.error?.message ?? errorCopy.error;
});

const backLabel = $derived.by(() => {
  const copy = routePage.data?.copy;
  const fallback = errorCopy.backHome;
  switch (backHref) {
    case "/catalog/courses":
      return copy?.nav?.courses ?? fallback;
    case "/catalog/sections":
      return copy?.nav?.sections ?? fallback;
    case "/catalog/teachers":
      return copy?.nav?.teachers ?? fallback;
    default:
      return backHref.startsWith("/account/settings")
        ? (copy?.menu?.settings ?? fallback)
        : fallback;
  }
});
</script>

<ErrorRecoveryCard {title} {description} status={routePage.status} compact={!!catalog}>
  {#if catalog}
    <form
      method="get"
      action={backHref}
      role="search"
      aria-label={catalog.label}
      class="@container grid w-full min-w-0 gap-2"
    >
      <!-- A single non-BMP character also meets the directory’s two UTF-16 unit minimum. -->
      <SearchField
        id="catalog-recovery-search"
        name="search"
        label={catalog.label}
        title={routePage.data?.copy?.globalSearch?.hint}
        required
        minlength={catalog.minlength}
        maxlength={catalog.maxlength}
        pattern="\s*(?:\S.*\S|[^\u0000-\uFFFF])\s*"
      />
      <div class="flex min-w-0 flex-col gap-2 @min-[19rem]:flex-row @min-[19rem]:items-center">
        <Button type="submit" class="md:px-5">{catalog.submit}</Button>
        <Button href={backHref} variant="ghost" class="min-w-0 whitespace-normal px-2 text-center">{catalog.browse}</Button>
      </div>
    </form>
  {:else}
    {#if canRetry}
      <Button href={routePage.url.href} data-sveltekit-reload>{errorCopy.tryAgain}</Button>
    {/if}
    <Button href={backHref} variant={canRetry ? "outline" : "default"}>{backLabel}</Button>
  {/if}
</ErrorRecoveryCard>
