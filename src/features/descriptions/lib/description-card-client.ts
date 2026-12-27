import { apiClient } from "@/lib/api/client";
import { viewerHeaders } from "@/lib/api/expected-viewer";
import {
  CONFIRMATION_TIMEOUT_MS,
  rejected,
  runConfirmation,
} from "@/lib/browser/confirmation";
import { ACTIVITY_HEADER } from "@/lib/metrics/activity-header";
import type {
  DescriptionPayload,
  DescriptionTargetType,
} from "./description-payload-types";

const path = "/api/community/descriptions";

type Target = {
  targetType: DescriptionTargetType;
  targetId: number | string;
};

export async function fetchDescriptionPayload(
  target: Target,
  signal: AbortSignal,
) {
  const { data } = await apiClient.GET<DescriptionPayload>(path, {
    headers: { [ACTIVITY_HEADER]: "background" },
    params: { query: { ...target, includeHistory: false } },
    signal: AbortSignal.any([
      signal,
      AbortSignal.timeout(CONFIRMATION_TIMEOUT_MS),
    ]),
  });
  return data;
}

export function saveDescriptionPayload(
  body: Target & { content: string },
  viewerId: string,
  lifetime: AbortSignal,
  copy: {
    draftSignedOut: string;
    draftAccountChanged: string;
    updateError: string;
  },
) {
  return runConfirmation(async (timeout) => {
    const { data, response } = await apiClient.POST<{
      id: string;
      updated: boolean;
    }>(path, {
      body,
      headers: viewerHeaders(viewerId),
      signal: AbortSignal.any([lifetime, timeout]),
    });
    if (response.redirected) return "unconfirmed";
    if (response.status === 401) return { error: copy.draftSignedOut };
    if (response.status === 409) return { error: copy.draftAccountChanged };
    if (!response.ok) return rejected(response.status, copy.updateError);
    return typeof data?.id === "string" &&
      data.id.length > 0 &&
      typeof data.updated === "boolean"
      ? "confirmed"
      : "unconfirmed";
  });
}
