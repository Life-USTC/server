<script lang="ts">
import { toast } from "@ui-sdk/svelte/toast";
import { onMount, tick, untrack } from "svelte";
import { on } from "svelte/events";
import { SvelteMap } from "svelte/reactivity";
import { signInHrefForPage } from "#lib/auth/auth-routing.js";
import SuspensionAlert from "#lib/components/SuspensionAlert.svelte";
import * as Alert from "#lib/components/ui/alert/index.js";
import { Button } from "#lib/components/ui/button/index.js";
import { createCampusTimestampFormatter } from "@/lib/time/shanghai-format";
import { formatMessage } from "@/shared/lib/format-message";
import { formatSmartDateTime } from "@/shared/lib/smart-date-format";
import { page } from "$app/state";
import {
  type CommentDraft,
  createCommentDraft,
  createCommentPanelDefaultState,
} from "../lib/comment-panel-default-state";
import { createCommentHashScroller } from "../lib/comment-panel-hash-scroll";
import { createCommentPanelInteractions } from "../lib/comment-panel-interactions";
import { createCommentReader } from "../lib/comment-panel-reader";
import {
  commentPostTargetOptions,
  resolveCommentTargets,
} from "../lib/comment-panel-target-data";
import { commentTargetCanLoad } from "../lib/comment-panel-target-loading";
import type { CommentTargetOption, CommentTargetType } from "../lib/comment-ui";
import { uploadCommentFile } from "../lib/comment-upload-client";
import { getCommentsCopy } from "../lib/comments-copy";
import type { CommentNode } from "../server/comment-types";
import CommentDeleteDialog from "./CommentDeleteDialog.svelte";
import CommentEditor from "./CommentEditor.svelte";
import CommentReactionControls from "./CommentReactionControls.svelte";
import CommentsHiddenNotice from "./CommentsHiddenNotice.svelte";
import CommentsPanelLoadingComposer from "./CommentsPanelLoadingComposer.svelte";
import CommentsThreadSection from "./CommentsThreadSection.svelte";
import CommentThreadBody from "./CommentThreadBody.svelte";
import CommentThreadHeader from "./CommentThreadHeader.svelte";

let {
  owner,
  targetType,
  targetId = null,
  sectionId = null,
  showAllTargets = false,
  permalinkBaseHref = null,
  targets = [],
  teacherId = null,
  youngId = null,
  heading = null,
}: {
  owner: string | null | undefined;
  targetType: CommentTargetType;
  targetId?: number | string | null;
  sectionId?: number | null;
  showAllTargets?: boolean;
  permalinkBaseHref?: string | null;
  targets?: CommentTargetOption[];
  teacherId?: number | null;
  youngId?: string | null;
  heading?: string | null;
} = $props();

const newActionId = $props.id();
const panel = $state(createCommentPanelDefaultState());
const locale = $derived(page.data.locale ?? "zh-cn");
const labels = $derived(getCommentsCopy(locale));
const copy = $derived(labels.comments);
const formatTime = $derived(createCampusTimestampFormatter(locale));
let commentNow = $state(Date.now());
const commentTime = $derived.by(() => {
  const now = commentNow;
  const relative = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  return (value: string) => {
    const minutes = Math.floor((now - Date.parse(value)) / 60000);
    if (minutes >= 0 && minutes < 60)
      return relative.format(-minutes, "minute");
    return formatSmartDateTime(value, now, locale);
  };
});
const signInHref = $derived(signInHrefForPage(page.url));
const resolved = $derived(
  resolveCommentTargets({
    copy,
    permalinkBaseHref,
    sectionId,
    targetId,
    targets,
    targetType,
    teacherId,
    youngId,
  }),
);
const states = $derived(panel.targetLoadStates);
const viewerResolved = $derived(states.some((state) => state.loaded));
const comments = $derived(
  showAllTargets
    ? states.flatMap((state) => state.comments)
    : (states[0]?.comments ?? []),
);
const hiddenCount = $derived(
  states.reduce((sum, state) => sum + state.hiddenCount, 0),
);
const sectionDiscussion = $derived(targetType === "section");
const showHiddenNotice = $derived(
  hiddenCount > 0 && !panel.viewer.isAuthenticated,
);
const busy = $derived(Boolean(panel.pending) || panel.retrying);
const blocked = $derived(
  busy || panel.viewer.isSuspended || !panel.viewer.isAuthenticated,
);
const lifetime = new AbortController();
const context = {
  panel,
  signal: lifetime.signal,
  owner: untrack(() => owner),
  get copy() {
    return copy;
  },
  get targets() {
    return resolved;
  },
  get showAllTargets() {
    return showAllTargets;
  },
};
const reader = createCommentReader(context);
const nextRootPage = $derived(
  states.find((state) => !state.loaded && commentTargetCanLoad(state.target)) ??
    states.find((state) => state.page < state.totalPages),
);
const showEmpty = $derived(
  viewerResolved &&
    !panel.notice &&
    !panel.pending &&
    (!showAllTargets || !nextRootPage) &&
    !(
      sectionDiscussion &&
      (panel.composing || panel.viewer.isSuspended || showHiddenNotice)
    ),
);
const canContinue = $derived(
  showAllTargets &&
    nextRootPage &&
    !busy &&
    !panel.loading &&
    !panel.loadingTargetKey &&
    !panel.notice?.retry,
);
function observeContinuation(element: HTMLElement) {
  if (typeof IntersectionObserver === "undefined") return;
  const observer = new IntersectionObserver(
    ([entry]) => {
      if (!entry?.isIntersecting || !canContinue || !nextRootPage) return;
      observer.disconnect();
      if (nextRootPage.loaded)
        void reader.loadMoreComments(nextRootPage.target.key);
      else void reader.loadTarget(nextRootPage.target.key);
    },
    { rootMargin: "200px" },
  );
  observer.observe(element);
  return () => observer.disconnect();
}
const { submitComment, saveEdit, deleteComment, copyCommentLink, react } =
  createCommentPanelInteractions(context, reader, (message) =>
    toast.success(message),
  );

const scroller = createCommentHashScroller({
  loadMissingComment: reader.loadCommentForHash,
  setHighlightedId: (id) => (panel.highlightedId = id),
  waitForDom: tick,
});
onMount(() => {
  const clock = setInterval(() => (commentNow = Date.now()), 60000);
  const detach = on(
    window,
    "hashchange",
    () => void scroller.scrollToHashComment(),
  );
  void reader.loadComments().then(() => {
    if (!lifetime.signal.aborted && viewerResolved)
      void scroller.scrollToHashComment();
  });
  return () => {
    clearInterval(clock);
    lifetime.abort();
    detach();
    scroller.clear();
  };
});

// Keep unsent text when following another branch of the same discussion.
const replies = new SvelteMap<string, CommentDraft>();
const edits = new SvelteMap<string, CommentDraft>();
function startEdit(comment: CommentNode) {
  panel.actionMenuId = null;
  if (panel.editingId === comment.id || panel.drafts.edit.uploading) return;
  if (panel.editingId) edits.set(panel.editingId, panel.drafts.edit);
  panel.drafts.edit = edits.get(comment.id) ?? createCommentDraft(comment);
  edits.delete(comment.id);
  panel.editingId = comment.id;
}
function toggleReply(comment: CommentNode) {
  if (panel.drafts.reply.uploading) return;
  if (panel.replyingId) replies.set(panel.replyingId, panel.drafts.reply);
  panel.replyingId = panel.replyingId === comment.id ? null : comment.id;
  if (panel.replyingId) {
    panel.drafts.reply = replies.get(comment.id) ?? createCommentDraft();
    replies.delete(comment.id);
  }
}
function openDeleteDialog(comment: CommentNode) {
  panel.actionMenuId = null;
  panel.deleteError = "";
  panel.deleteTarget = comment;
}
async function upload(file: File, draft: CommentDraft) {
  if (blocked || !panel.viewer.userId) return;
  const name = await uploadCommentFile(
    file,
    draft,
    panel.viewer.userId,
    labels,
    lifetime.signal,
  );
  if (name && !lifetime.signal.aborted)
    toast.success(
      formatMessage(labels.uploads.toastUploadSuccessDescription, { name }),
    );
}
async function retry() {
  if (busy || !panel.notice?.retry) return;
  panel.retrying = true;
  const initial = !viewerResolved;
  try {
    await panel.notice.retry();
    if (initial && viewerResolved && !lifetime.signal.aborted)
      await scroller.scrollToHashComment();
  } finally {
    panel.retrying = false;
  }
}
function reveal(element: HTMLElement) {
  element.scrollIntoView({ block: "center" });
}
</script>

<section class="grid min-w-0 grid-cols-1" class:gap-3={sectionDiscussion} class:gap-4={!sectionDiscussion}>
  <div class="flex min-w-0 flex-wrap items-center justify-between gap-3">
    {#if heading}
      <h2 class="section-heading">{heading}</h2>
    {/if}
    {#if viewerResolved && !panel.viewer.isAuthenticated}
      <Button href={signInHref} variant="outline" class="max-w-full text-center whitespace-normal wrap-anywhere">{copy.loginToComment}</Button>
    {:else if viewerResolved && !panel.composing}
      <Button
        id={newActionId}
        variant="outline"
        disabled={blocked}
        onclick={() => {
          panel.composing = true;
          panel.postTargetKey ||= resolved[0]?.key ?? "";
        }}
      >
        {copy.postAction}
      </Button>
    {/if}
  </div>

  {#if panel.notice}
    <div
      class="grid min-w-0 gap-2 max-md:scroll-mb-16"
      {@attach panel.notice.retry &&
      (viewerResolved ||
        targetType === "teacher" ||
        targetType === "course" ||
        page.url.hash === "#comments")
        ? reveal
        : undefined}
    >
      <Alert.Root variant="destructive">
        <Alert.Description class="wrap-anywhere">{panel.notice.text}</Alert.Description>
        {#if panel.notice.retry}
          <div>
            <Button variant="outline" size="sm" disabled={busy} onclick={retry}>
              {copy.retry}
            </Button>
          </div>
        {/if}
      </Alert.Root>
    </div>
  {/if}
  {#if panel.viewer.isSuspended}
    <SuspensionAlert {copy} formatDate={formatTime} viewer={panel.viewer} />
  {/if}
  {#if panel.loading && !viewerResolved}
    <CommentsPanelLoadingComposer />
  {:else if panel.composing}
    <CommentEditor
      mode="new"
      triggerId={newActionId}
      bind:draft={panel.drafts.new}
      {labels}
      {upload}
      bind:targetKey={panel.postTargetKey}
      targetOptions={commentPostTargetOptions(resolved)}
      disabled={blocked}
      saving={panel.pending === "new"}
      cancel={() => (panel.composing = false)}
      submit={() => submitComment()}
    />
  {/if}

  <CommentsThreadSection
    {showEmpty}
    emptyVariant={sectionDiscussion ? "quiet" : "compact"}
    {busy}
    highlightedId={panel.highlightedId}
    commentCopy={{
      ...copy,
      emptyDescription: panel.viewer.isSuspended
        ? copy.suspendedMessage
        : panel.viewer.isAuthenticated || sectionDiscussion
          ? copy.emptyAuthenticatedDescription
          : copy.emptyDescription,
    }}
    {comments}
    loading={panel.loading}
    loadingReplyRootId={panel.loadingReplyRootId}
    loadingTargetKey={panel.loadingTargetKey}
    continuationBelow={showAllTargets}
    observeContinuation={canContinue ? observeContinuation : undefined}
    loadMoreComments={reader.loadMoreComments}
    loadMoreReplies={reader.loadMoreReplies}
    loadTarget={reader.loadTarget}
    targetLoadStates={showAllTargets && nextRootPage ? [nextRootPage] : states}
  >
    {#snippet renderItem(comment)}
      <CommentThreadHeader
        bind:actionMenuId={panel.actionMenuId}
        {comment}
        commentCopy={copy}
        {busy}
        {copyCommentLink}
        formatTime={commentTime}
        {openDeleteDialog}
        {startEdit}
        {toggleReply}
      />
      {#if panel.editingId === comment.id}
        <CommentEditor
          mode="edit"
          triggerId={"comment-edit-" + comment.id}
          bind:draft={panel.drafts.edit}
          {labels}
          {upload}
          disabled={blocked}
          saving={panel.pending === "edit"}
          cancel={() => (panel.editingId = null)}
          submit={() => saveEdit(comment)}
        />
      {:else}
        <CommentThreadBody {comment} commentCopy={copy} />
      {/if}
      {#if panel.reactionError?.id === comment.id}
        <div class="max-md:scroll-mb-24" {@attach reveal}>
          <Alert.Message variant="destructive" class="wrap-anywhere">
            {panel.reactionError.text}
          </Alert.Message>
        </div>
      {/if}
      <CommentReactionControls
        {comment}
        commentCopy={copy}
        pending={busy}
        {react}
        bind:reactionMenuId={panel.reactionMenuId}
        viewer={panel.viewer}
      />
      {#if panel.replyingId === comment.id}
        <CommentEditor
          mode="reply"
          triggerId={"comment-reply-" + comment.id}
          bind:draft={panel.drafts.reply}
          {labels}
          {upload}
          disabled={blocked}
          saving={panel.pending === "reply"}
          cancel={() => (panel.replyingId = null)}
          submit={() => submitComment(comment)}
        />
      {/if}
    {/snippet}
  </CommentsThreadSection>
  {#if showHiddenNotice}
    <CommentsHiddenNotice commentCopy={copy} {hiddenCount} {signInHref} />
  {/if}
</section>

<CommentDeleteDialog
  close={() => (panel.deleteTarget = null)}
  commentCopy={copy}
  deleting={panel.pending === "delete"}
  error={panel.deleteError}
  deleteComment={() => void deleteComment()}
  open={Boolean(panel.deleteTarget)}
/>
