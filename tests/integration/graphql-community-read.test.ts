import type { RequestEvent } from "@sveltejs/kit";
import {
  createGraphqlRequestHandler,
  createGraphqlYoga,
} from "@/lib/graphql/server";
import { commentReadTest as it } from "../shared/comment-read-contract-fixture";

it("graphql.community-read-parity", async ({
  reader,
  isolatedDatabase,
  protocolRuntime,
  expect,
}) =>
  protocolRuntime.run(async () => {
    async function query(source: string, viewer: string | null = null) {
      const base = reader.request("/api/graphql", viewer);
      const headers = new Headers(base.headers);
      headers.set("content-type", "application/json");
      headers.set("origin", reader.origin);
      const response = await protocolRuntime.request(() =>
        createGraphqlRequestHandler(false)({
          request: new Request(base.url, {
            method: "POST",
            headers,
            body: JSON.stringify({ query: source }),
          }),
          locals: { locale: "zh-cn" },
        } as RequestEvent),
      );
      return response.json();
    }
    const target = `{targetType: TEACHER, teacherId: "${reader.teacherId}"}`;
    for (const viewer of [null, reader.owner, reader.other, reader.admin]) {
      const rest = await (
        await reader.getCommentsRoute(reader.request(reader.listPath(), viewer))
      ).json();
      const body = await query(
        `{ community { comments(target: ${target}) { items { id authorHidden author { id } attachments { id } canEdit canDelete canModerate } pageInfo { total } hiddenCount viewer { userId } } } }`,
        viewer,
      );
      expect(body.errors).toBeUndefined();
      const page = body.data.community.comments;
      expect(page.items).toEqual(
        rest.data.map(
          (row: {
            id: string;
            authorHidden: boolean;
            author: { id: string } | null;
            attachments: { id: string }[];
            canEdit: boolean;
            canDelete: boolean;
            canModerate: boolean;
          }) => ({
            id: row.id,
            authorHidden: row.authorHidden,
            author: row.author && { id: row.author.id },
            attachments: row.attachments.map((a) => ({ id: a.id })),
            canEdit: row.canEdit,
            canDelete: row.canDelete,
            canModerate: row.canModerate,
          }),
        ),
      );
      expect(page.pageInfo.total).toBe(rest.pagination.total);
      expect(page.hiddenCount).toBe(rest.meta.hiddenCount);
      expect(page.viewer.userId).toBe(viewer);
    }
    const focused = await query(
      `{community {comment(id: "${reader.rootId}") { focusId thread { id } }}}`,
      reader.owner,
    );
    expect(focused.errors).toBeUndefined();
    expect(focused.data.community.comment.focusId).toBe(reader.rootId);
    const replies = await query(
      `{community {commentReplies(id: "${reader.rootId}", limit: 2) { rootId thread {id replies {id}} nextCursor }}}`,
      reader.owner,
    );
    expect(replies.errors).toBeUndefined();
    expect(replies.data.community.commentReplies.nextCursor).toBeTruthy();
    const cursor = JSON.stringify(
      replies.data.community.commentReplies.nextCursor,
    );
    const next = await query(
      `{community {commentReplies(id: "${reader.rootId}", limit: 2, cursor: ${cursor}) { thread {id replies {id}} nextCursor }}}`,
      reader.owner,
    );
    expect(next.errors).toBeUndefined();
    expect(next.data.community.commentReplies.thread).not.toEqual(
      replies.data.community.commentReplies.thread,
    );
    const description =
      await isolatedDatabase.owner.description.findFirstOrThrow({
        where: { teacherId: reader.teacherId },
      });
    await isolatedDatabase.owner.descriptionEdit.create({
      data: {
        descriptionId: description.id,
        editorId: reader.owner,
        previousContent: "before",
        nextContent: description.content,
      },
    });
    for (const includeHistory of [false, true]) {
      const body = await query(
        `{community {description(target: {targetType: TEACHER, teacherId: ${reader.teacherId}}, includeHistory: ${includeHistory}) { description { content renderedHtml lastEditedBy {id} } history {id} viewer {userId} }}}`,
      );
      expect(body.errors).toBeUndefined();
      expect(body.data.community.description.description.content).toBe(
        `${reader.marker} description one`,
      );
      expect(body.data.community.description.viewer.userId).toBeNull();
      expect(body.data.community.description.history).toHaveLength(
        includeHistory ? 1 : 0,
      );
    }
    const hidden = await query(
      `{community {comment(id: "${reader.hiddenId}") {focusId}}}`,
    );
    expect(hidden.errors?.[0].extensions.code).toBe("NOT_FOUND");
    const document = `{community {comments(target: ${target}) {hiddenCount}}}`;
    const mcp = await reader.mcp(reader.owner).call<{
      success: boolean;
      data: { community: { comments: { hiddenCount: number } } };
    }>("graphql_operation_run", { document });
    expect(mcp.success).toBe(true);
    const denied = await protocolRuntime.request(() =>
      createGraphqlYoga(false).fetch(
        `${reader.origin}/api/graphql`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ query: document }),
        },
        {
          locals: { locale: "zh-cn" },
          principal: {
            kind: "oauth",
            userId: reader.owner,
            scopes: new Set(),
            resource: `${reader.origin}/api/graphql`,
            clientId: "test",
          },
        },
      ),
    );
    expect((await denied.json()).errors?.[0].extensions.code).toBe("FORBIDDEN");
  }));
