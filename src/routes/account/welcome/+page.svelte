<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import WelcomeGuideCard from "@/features/welcome/components/WelcomeGuideCard.svelte";
import WelcomeOAuthProfileCard from "@/features/welcome/components/WelcomeOAuthProfileCard.svelte";
import WelcomeProfileForm from "@/features/welcome/components/WelcomeProfileForm.svelte";
import WelcomeStepper from "@/features/welcome/components/WelcomeStepper.svelte";
import WelcomeSubscriptionsStep from "@/features/welcome/components/WelcomeSubscriptionsStep.svelte";
import { afterNavigate, goto } from "$app/navigation";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();

const welcomeCopy = $derived(data.copy.welcome);
afterNavigate(({ shallow, to }) => {
  if (shallow || to?.url.searchParams.get("oauthRefreshed") !== "1") return;
  if (data.step !== "profile" || !data.oauthProviders.length) return;
  toast.success(welcomeCopy.oauthRefreshSuccess);
  const nextUrl = new URL(to.url);
  nextUrl.searchParams.delete("oauthRefreshed");
  void goto(nextUrl, { shallow: true, replace: true });
});

const { title, description } = $derived(
  {
    profile: { title: welcomeCopy.title, description: welcomeCopy.description },
    subscriptions: {
      title: welcomeCopy.nextStepsTitle,
      description: welcomeCopy.subscriptionGuidance,
    },
    finish: {
      title: welcomeCopy.finishTitle,
      description: welcomeCopy.finishDescription,
    },
  }[data.step],
);
</script>

<svelte:head>
  <title>{title} - Life@USTC</title>
</svelte:head>

<section class="mx-auto grid min-h-[calc(100dvh-8rem)] w-full max-w-2xl content-start gap-5 py-6 sm:py-8">
  <WelcomeStepper step={data.step} copy={welcomeCopy} />
  <header class="grid min-w-0 gap-2">
    <h1 class="text-xl font-semibold tracking-tight text-balance sm:text-2xl">{title}</h1>
    <p class="text-sm leading-6 text-muted-foreground">{description}</p>
  </header>

  {#if data.step === "profile"}
    {#key data.user.id}
      <WelcomeProfileForm {data} {form} />
    {/key}
    <WelcomeOAuthProfileCard
      callbackUrl={data.callbackUrl}
      oauthProviders={data.oauthProviders}
      {welcomeCopy}
    />
  {:else if data.step === "subscriptions"}
    {#key data.userId}
      <WelcomeSubscriptionsStep {data} />
    {/key}
  {:else}
    <WelcomeGuideCard
      backUrl={data.backUrl}
      finishUrl={data.callbackUrl}
      {welcomeCopy}
    />
  {/if}
</section>
