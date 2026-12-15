<script lang="ts">
import WelcomeGuideCard from "@/features/welcome/components/WelcomeGuideCard.svelte";
import WelcomeOAuthProfileCard from "@/features/welcome/components/WelcomeOAuthProfileCard.svelte";
import WelcomeProfileForm from "@/features/welcome/components/WelcomeProfileForm.svelte";
import WelcomeStepper from "@/features/welcome/components/WelcomeStepper.svelte";
import WelcomeSubscriptionsStep from "@/features/welcome/components/WelcomeSubscriptionsStep.svelte";
import type { PageProps } from "./$types";

let { data, form }: PageProps = $props();

const welcomeCopy = $derived(data.copy.welcome);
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
      <WelcomeProfileForm {data} formMessage={form?.message} />
    {/key}
    <WelcomeOAuthProfileCard
      callbackUrl={data.callbackUrl}
      oauthProviders={data.oauthProviders}
      oauthRefreshed={data.oauthRefreshed}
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
