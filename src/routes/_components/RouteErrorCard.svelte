<script lang="ts">
import ErrorRecoveryCard from "#lib/components/ErrorRecoveryCard.svelte";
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

let isNotFound = $derived(routePage.status === 404);
let canRetry = $derived(routePage.status >= 500 || routePage.status === 408);
let errorCopy = $derived(
  (routePage.data?.copy?.errorPage ?? fallbackErrorCopy) as ErrorCopy,
);
let title = $derived(
  isNotFound ? errorCopy.notFoundTitle : errorCopy.somethingWentWrong,
);
let description = $derived(
  isNotFound
    ? errorCopy.notFoundDescription
    : canRetry
      ? errorCopy.retryDescription
      : (routePage.error?.message ?? errorCopy.error),
);

let backLabel = $derived(
  backHref === "/catalog/courses"
    ? (routePage.data?.copy?.nav?.courses ?? errorCopy.backHome)
    : backHref === "/catalog/sections"
      ? (routePage.data?.copy?.nav?.sections ?? errorCopy.backHome)
      : backHref === "/catalog/teachers"
        ? (routePage.data?.copy?.nav?.teachers ?? errorCopy.backHome)
        : backHref.startsWith("/account/settings")
          ? (routePage.data?.copy?.menu?.settings ?? errorCopy.backHome)
          : errorCopy.backHome,
);
</script>

<ErrorRecoveryCard {title} {description} status={routePage.status}>
  {#if canRetry}
    <Button href={routePage.url.href} data-sveltekit-reload>{errorCopy.tryAgain}</Button>
  {/if}
  <Button href={backHref} variant={canRetry ? "outline" : "default"}>{backLabel}</Button>
</ErrorRecoveryCard>
