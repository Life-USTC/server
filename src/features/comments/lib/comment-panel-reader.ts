import type { ViewerContext } from "@/lib/auth/viewer-context";
import { CONFIRMATION_TIMEOUT_MS } from "@/lib/browser/confirmation";
import type { CommentNode } from "../server/comment-types";
import type { CommentPanelState } from "./comment-panel-default-state";
import {
  type CommentTargetLoadState,
  loadCommentRepliesPage,
  loadCommentsForTargets,
  loadCommentThreadPage,
  mergeCommentNodes,
  mergeCommentThread,
} from "./comment-panel-load-data";
import { commentTargetCanLoad } from "./comment-panel-target-loading";
import type { CommentTargetOption, CommentTargetType } from "./comment-ui";
import type { CommentsCopy } from "./comments-copy";

type Read = () => Promise<void>;
const MAX_CONCURRENT_TARGETS = 3;

export type CommentPanelContext = {
  panel: CommentPanelState;
  signal: AbortSignal;
  owner: string | null | undefined;
  copy: CommentsCopy;
  targets: CommentTargetOption[];
  showAllTargets: boolean;
};

export function createCommentReader(input: CommentPanelContext) {
  const { panel, signal } = input;
  // A failed shell lookup can still resolve an account from the first private
  // page. No continuation or focused thread may change that account.
  let owner = input.owner;
  function acceptViewer(viewer: ViewerContext) {
    signal.throwIfAborted();
    if (owner !== undefined && owner !== viewer.userId)
      throw new ViewerChanged();
    owner = viewer.userId;
  }

  // A page requested before a confirmed edit or reaction must not
  // overwrite that newer state when its response arrives out of order.
  let reads = new AbortController();
  function cancelPendingReads() {
    reads.abort();
    reads = new AbortController();
  }

  function deadline() {
    return AbortSignal.any([
      signal,
      reads.signal,
      AbortSignal.timeout(CONFIRMATION_TIMEOUT_MS),
    ]);
  }

  function currentStates() {
    const existing = new Map(
      panel.targetLoadStates.map((state) => [state.target.key, state]),
    );
    return input.targets.map(
      (target): CommentTargetLoadState =>
        existing.get(target.key) ?? {
          target,
          comments: [],
          hiddenCount: 0,
          page: 0,
          loaded: false,
          total: 0,
          totalPages: 0,
        },
    );
  }

  async function pages(keys: string[], page = 1, background = false) {
    const request = deadline();
    const entries = await loadCommentsForTargets({
      signal: request,
      targets: input.targets,
      showAllTargets: input.showAllTargets,
      page,
      targetKeys: keys,
      background,
    });
    request.throwIfAborted();
    if (!entries.length) throw new Error("No discussion target");
    for (const { viewer } of entries) acceptViewer(viewer);
    const byKey = new Map(
      entries.map(({ viewer, ...page }) => [page.target.key, page]),
    );
    panel.targetLoadStates = currentStates().map((state) => {
      const entry = byKey.get(state.target.key);
      if (!entry) return state;
      return {
        ...entry,
        loaded: true,
        // A deep link can open a thread on an unloaded target before page one.
        // Keep that thread and its editor when the reader opens the full list.
        comments:
          page === 1 && state.loaded
            ? entry.comments
            : mergeCommentNodes(state.comments, entry.comments),
      };
    });
    panel.viewer = entries[0].viewer;
  }

  async function firstPages() {
    const states = currentStates();
    const loaded = states.filter((state) => state.loaded);
    const loadable = states.filter((state) =>
      commentTargetCanLoad(state.target),
    );
    const requested = loaded.length
      ? loaded
      : loadable.slice(0, input.showAllTargets ? MAX_CONCURRENT_TARGETS : 1);
    if (!requested.length) throw new Error("No discussion target");
    for (
      let start = 0;
      start < requested.length;
      start += MAX_CONCURRENT_TARGETS
    ) {
      await pages(
        requested
          .slice(start, start + MAX_CONCURRENT_TARGETS)
          .map((state) => state.target.key),
        1,
        true,
      );
    }
  }

  // Keep the failed read itself, including a focused reply or a later page.
  // Retry never receives a mutation callback.
  async function read(task: Read, saved = false) {
    if (signal.aborted) return;
    const batch = reads.signal;
    try {
      await task();
      if (!signal.aborted && !batch.aborted) panel.notice = null;
    } catch (error) {
      if (signal.aborted || batch.aborted) return;
      const text = saved
        ? input.copy.savedRefreshFailed
        : error instanceof ViewerChanged
          ? owner
            ? input.copy.draftAccountChanged
            : input.copy.draftOutdated
          : input.copy.loadFailed;
      panel.notice = { text, retry: () => read(task, saved) };
    }
  }

  async function loadComments() {
    panel.loading = true;
    try {
      await read(firstPages);
    } finally {
      panel.loading = false;
    }
  }

  function loadTargetPage(key: string, next = false) {
    const state = panel.targetLoadStates.find(
      (entry) => entry.target.key === key,
    );
    if (
      !state ||
      panel.loadingTargetKey ||
      (next ? !state.loaded || state.page >= state.totalPages : state.loaded)
    )
      return;
    const page = next ? state.page + 1 : 1;
    return read(async () => {
      panel.loadingTargetKey = key;
      try {
        await pages([key], page);
      } finally {
        panel.loadingTargetKey = null;
      }
    });
  }

  function mergeThread(target: CommentTargetOption, thread: CommentNode[]) {
    panel.targetLoadStates = currentStates().map((state) =>
      state.target.key === target.key
        ? {
            ...state,
            comments: mergeCommentThread({
              comments: state.comments,
              showAllTargets: input.showAllTargets,
              target,
              thread,
            }),
          }
        : state,
    );
  }

  async function loadMoreReplies(rootId: string) {
    if (panel.loadingReplyRootId) return;
    const state = panel.targetLoadStates.find((s) =>
      s.comments.some((root) => root.id === rootId),
    );
    const cursor = state?.comments.find(
      (root) => root.id === rootId,
    )?.repliesNextCursor;
    if (!state || !cursor) return;
    await read(async () => {
      panel.loadingReplyRootId = rootId;
      try {
        const request = deadline();
        const result = await loadCommentRepliesPage({
          rootId,
          cursor,
          signal: request,
        });
        request.throwIfAborted();
        acceptViewer(result.viewer);
        mergeThread(
          state.target,
          result.thread.filter(
            (node) => node.id === rootId || node.rootId === rootId,
          ),
        );
        panel.viewer = result.viewer;
      } finally {
        panel.loadingReplyRootId = null;
      }
    });
  }

  async function focusedThread(
    commentId: string,
    expected?: CommentTargetOption,
  ) {
    if (
      expected &&
      !panel.targetLoadStates.some(
        (state) => state.target.key === expected.key && state.loaded,
      )
    ) {
      await pages([expected.key]);
    }
    const request = deadline();
    const result = await loadCommentThreadPage({
      commentId,
      signal: request,
    });
    request.throwIfAborted();
    acceptViewer(result.viewer);
    const target = input.targets.find((candidate) =>
      focusedTargetMatches(candidate, result.target),
    );
    if (!target || (expected && expected.key !== target.key)) {
      if (expected) throw new Error("Wrong discussion target");
      return;
    }
    mergeThread(target, result.thread);
    panel.viewer = result.viewer;
  }

  return {
    cancelPendingReads,
    loadComments,
    loadTarget: async (key: string) => {
      await loadTargetPage(key);
    },
    loadMoreComments: async (key: string) => {
      await loadTargetPage(key, true);
    },
    loadMoreReplies,
    loadCommentForHash: (id: string) => read(() => focusedThread(id)),
    refreshThread: (id: string, target: CommentTargetOption) =>
      read(() => focusedThread(id, target), true),
    refreshAfterDelete: () => read(firstPages, true),
  };
}

class ViewerChanged extends Error {}

type FocusedCommentTarget = Awaited<
  ReturnType<typeof loadCommentThreadPage>
>["target"];

function focusedTargetMatches(
  target: CommentTargetOption,
  focused: FocusedCommentTarget,
) {
  const focusedType = focusedCommentTargetType(focused);
  if (focusedType && target.type !== focusedType) return false;
  switch (target.type) {
    case "section":
      return sameTargetId(
        target.targetId ?? target.sectionId,
        focused.sectionId,
      );
    case "course":
      return sameTargetId(target.targetId, focused.courseId);
    case "teacher":
      return sameTargetId(target.targetId, focused.teacherId);
    case "homework":
      return sameTargetId(target.targetId, focused.homeworkId);
    case "young-event":
      return (
        sameTargetId(target.youngId, focused.youngId) ||
        sameTargetId(target.targetId, focused.youngEventId)
      );
    case "section-teacher":
      return (
        sameTargetId(target.targetId, focused.sectionTeacherId) ||
        (sameTargetId(target.sectionId, focused.sectionTeacherSectionId) &&
          sameTargetId(target.teacherId, focused.sectionTeacherTeacherId))
      );
  }
}

function focusedCommentTargetType(
  focused: FocusedCommentTarget,
): CommentTargetType | null {
  if (focused.youngEventId !== null || focused.youngId !== null) {
    return "young-event";
  }
  if (
    focused.sectionTeacherId !== null ||
    focused.sectionTeacherSectionId !== null ||
    focused.sectionTeacherTeacherId !== null
  ) {
    return "section-teacher";
  }
  if (focused.homeworkId !== null) return "homework";
  if (focused.sectionId !== null) return "section";
  if (focused.courseId !== null) return "course";
  if (focused.teacherId !== null) return "teacher";
  return null;
}

function sameTargetId(
  targetId: number | string | null | undefined,
  focusedId: number | string | null | undefined,
) {
  return (
    targetId !== null &&
    targetId !== undefined &&
    focusedId !== null &&
    focusedId !== undefined &&
    String(targetId) === String(focusedId)
  );
}
