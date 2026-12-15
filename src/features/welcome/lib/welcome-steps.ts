export const WELCOME_STEPS = ["profile", "subscriptions", "finish"] as const;

export type WelcomeStep = (typeof WELCOME_STEPS)[number];

export function buildWelcomeStepUrl(step: WelcomeStep, callbackUrl: string) {
  return `/account/welcome?step=${step}&callbackUrl=${encodeURIComponent(callbackUrl)}`;
}
