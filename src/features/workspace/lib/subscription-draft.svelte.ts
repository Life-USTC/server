import { onDestroy } from "svelte";
import { appendSubscribedSectionIds } from "@/features/subscriptions/lib/subscription-import-client";
import { formatMessage } from "@/shared/lib/format-message";
import {
  findSubscriptionSections,
  type SubscriptionMatches,
} from "./subscription-client-actions";
import type { WorkspaceSubscriptionsCopy } from "./workspace-controller-types";

type SubscriptionOptions = {
  mode: "bulk" | "quick";
  copy: WorkspaceSubscriptionsCopy;
  locale: string;
  semesterId: string;
  subscribed: ReadonlySet<number>;
};

export type SubscriptionSave = {
  matchedSectionIds: number[];
  summary: string;
  partial: boolean;
};

// The welcome step and each add dialog own a separate draft and request.
export class SubscriptionDraft {
  text = $state("");
  matches = $state.raw<SubscriptionMatches | null>(null);
  selected = $state<number[]>([]);
  result = $state.raw<SubscriptionSave | null>(null);
  error = $state("");
  saving = $state(false);
  #search = $state<AbortController | null>(null);

  constructor(readonly options: () => SubscriptionOptions) {
    onDestroy(() => this.#search?.abort());
  }

  get searching() {
    return this.#search !== null;
  }

  get canSearch() {
    return (
      !!this.options().semesterId &&
      !!this.text.trim() &&
      !this.searching &&
      !this.saving
    );
  }

  get selection() {
    const { subscribed } = this.options();
    return this.selected.filter((id) => !subscribed.has(id));
  }

  get selectionTitle() {
    const { bulkImport: copy } = this.options().copy;
    const count = this.selection.length;
    return formatMessage(
      count === 1 ? copy.confirmTitleOne : copy.confirmTitle,
      { count },
    );
  }

  get actionLabel() {
    const { bulkImport: copy } = this.options().copy;
    const count = this.selection.length;
    if (!count) return copy.noneSelected;
    return formatMessage(
      count === 1 ? copy.subscribeSelectedOne : copy.subscribeSelected,
      { count },
    );
  }

  clear = () => {
    this.#search?.abort();
    this.#search = null;
    this.matches = null;
    this.result = null;
    this.selected = [];
    this.error = "";
  };

  showResult(save: SubscriptionSave) {
    // One course code may cover several sections, including a skipped one.
    if (!save.partial)
      this.text = this.matches?.unmatchedCodes.join("\n") ?? "";
    this.clear();
    this.result = save;
  }

  async find() {
    if (!this.canSearch) return false;
    this.clear();
    const { mode, locale, semesterId, copy } = this.options();
    const request = new AbortController();
    this.#search = request;
    try {
      const result = await findSubscriptionSections({
        mode,
        locale,
        semesterId,
        text: this.text,
        copy: copy.bulkImport,
        signal: AbortSignal.any([request.signal, AbortSignal.timeout(15_000)]),
      });
      if (request.signal.aborted) return false;
      if (!result) {
        this.error = copy.bulkImport.invalidCodes;
        return false;
      }
      this.matches = result;
      if (mode === "bulk" || result.sections.length === 1) {
        const { subscribed } = this.options();
        this.selected = result.sections
          .map(({ id }) => id)
          .filter((id) => !subscribed.has(id));
      }
      return true;
    } catch {
      if (!request.signal.aborted) this.error = copy.bulkImport.searchFailed;
      return false;
    } finally {
      if (this.#search === request) this.#search = null;
    }
  }

  async subscribe(onSaved: (result: SubscriptionSave) => void | Promise<void>) {
    const ids = this.selection;
    if (this.saving || !ids.length) return;
    this.saving = true;
    this.error = "";
    const { bulkImport: copy } = this.options().copy;
    try {
      const result = await appendSubscribedSectionIds({
        importFailedMessage: copy.importFailed,
        selectedSectionIds: ids,
        signal: AbortSignal.timeout(15_000),
      }).catch(() => null);
      if (!result) {
        this.error = copy.saveUnconfirmed;
        return;
      }
      const { addedCount, matchedSectionIds, unmatchedSectionIds } = result;
      await onSaved({
        matchedSectionIds,
        summary: formatMessage(copy.successDescription, {
          count: addedCount,
          plural: addedCount === 1 ? "" : "s",
        }),
        partial: unmatchedSectionIds.length > 0,
      });
    } finally {
      this.saving = false;
    }
  }
}
