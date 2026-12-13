export type ConfirmationLabels =
  typeof import("../../../messages/en-us.json").confirmation;

export type ConfirmationFailure = "unconfirmed" | { error: string };
export type ConfirmationResult = "confirmed" | ConfirmationFailure;
export type ConfirmAction = (
  signal: AbortSignal,
) => Promise<ConfirmationResult>;

export const CONFIRMATION_TIMEOUT_MS = 15_000;

export function rejected(
  status: number | undefined,
  message: string,
): ConfirmationFailure {
  return status &&
    status >= 400 &&
    status < 500 &&
    status !== 408 &&
    message.trim()
    ? { error: message }
    : "unconfirmed";
}

export async function runConfirmation(
  action: ConfirmAction,
): Promise<ConfirmationResult> {
  try {
    return await action(AbortSignal.timeout(CONFIRMATION_TIMEOUT_MS));
  } catch {
    // A lost response doesn't tell us whether the server committed the operation.
    return "unconfirmed";
  }
}

export function reloadPage() {
  // A fresh GET also works when the current document was the result of a POST.
  window.location.replace(window.location.href);
}
