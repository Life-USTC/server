import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { expect, test } from "@playwright/test";
import { decodeJwt } from "jose";

test("authorize a client with PKCE, read personal data through MCP and revoke access", async ({
  page,
  browser,
  request,
  baseURL,
  playwright,
}) => {
  await expect(
    await page.request.post("/api/auth/sign-in/email", {
      data: {
        email: "dev-user@debug.local",
        password: "dev-debug-password",
      },
    }),
  ).toBeOK();
  await expect(
    await page.request.post("/api/account/preferences", {
      data: { locale: "en-us" },
    }),
  ).toBeOK();
  const resource = `${baseURL}/api/mcp`;
  const redirectURI = `${baseURL}/`;
  const clientName = `Workflow ${crypto.randomUUID()}`;
  const scope = "openid profile workspace.todo:read workspace.upload:write";
  const registration = await page.request.post("/api/auth/oauth2/register", {
    data: {
      application_type: "native",
      client_name: clientName,
      redirect_uris: [redirectURI],
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code"],
      response_types: ["code"],
      scope,
    },
  });
  await expect(registration).toBeOK();
  const { client_id: clientId } = await registration.json();
  const verifier = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  const challenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  ).toString("base64url");
  const state = crypto.randomUUID();
  const authorization = await page.request.get("/api/auth/oauth2/authorize", {
    params: {
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectURI,
      scope,
      state,
      prompt: "consent",
      code_challenge: challenge,
      code_challenge_method: "S256",
      resource,
    },
    maxRedirects: 0,
  });
  expect(authorization.status()).toBe(302);
  await page.goto(authorization.headers().location);
  await page.getByRole("button", { name: /allow|允许|授权/i }).click();
  await page.waitForURL(
    (url) => url.pathname === "/" && url.searchParams.has("code"),
  );
  const callback = new URL(page.url());
  expect(callback.searchParams.get("state")).toBe(state);
  const tokenResponse = await page.request.post("/api/auth/oauth2/token", {
    form: {
      grant_type: "authorization_code",
      client_id: clientId,
      code: callback.searchParams.get("code") ?? "",
      code_verifier: verifier,
      redirect_uri: redirectURI,
      resource,
    },
  });
  await expect(tokenResponse).toBeOK();
  const { access_token: token } = await tokenResponse.json();
  const created = await page.request.post("/api/workspace/todos", {
    data: { title: `OAuth workflow ${crypto.randomUUID()}` },
  });
  await expect(created).toBeOK();
  const todo = await created.json();
  const client = new Client({ name: "native-workflow", version: "1.0.0" });
  try {
    await client.connect(
      new StreamableHTTPClientTransport(new URL(resource), {
        requestInit: { headers: { authorization: `Bearer ${token}` } },
      }),
    );
    const result = await client.callTool({
      name: "workspace_todo_list",
      arguments: { mode: "full" },
    });
    expect(result.isError).not.toBe(true);
    expect(JSON.stringify(result)).toContain(todo.id);
    await test.step("read both registered Young activity detail versions", async () => {
      const youngId = "dev-scenario-young-event";
      const detail = await request.get(`/api/catalog/young-events/${youngId}`);
      await expect(detail).toBeOK();
      const activity = await detail.json();
      const legacy = await client.callTool({
        name: "graphql_operation_run",
        arguments: {
          operationId: "catalog.young_event.get.v1",
          variables: { youngId },
        },
      });
      expect(legacy.isError).not.toBe(true);
      expect(legacy.structuredContent).toHaveProperty(
        "data.catalog.youngEvent.rawJson",
        JSON.stringify(activity.rawJson),
      );
      const structured = await client.callTool({
        name: "graphql_operation_run",
        arguments: {
          operationId: "catalog.young_event.get.v2",
          variables: { youngId },
        },
      });
      expect(structured.isError).not.toBe(true);
      expect(structured.structuredContent).toHaveProperty(
        "data.catalog.youngEvent",
        expect.objectContaining({
          youngId,
          location: activity.location,
          description: activity.description,
          participationNotes: activity.participationNotes,
          signupStatusCode: activity.signupStatusCode,
          requiresSignup: activity.requiresSignup,
        }),
      );
      expect(structured.structuredContent).not.toHaveProperty(
        "data.catalog.youngEvent.rawJson",
      );
    });
  } finally {
    await client.close();
  }
  await test.step("keep MCP upload-write tokens scoped to MCP", async () => {
    const claims = decodeJwt(token);
    expect([claims.aud].flat()).toContain(resource);
    const grantedScopes = Array.isArray(claims.scope)
      ? claims.scope
      : String(claims.scope).split(/\s+/);
    expect(grantedScopes).toContain("workspace.upload:write");

    const filename = `mcp-audience-${crypto.randomUUID()}.txt`;
    const contents = "Owned upload";
    const contentType = "text/plain";
    const session = await page.request.post("/api/workspace/uploads", {
      data: { filename, contentType, size: Buffer.byteLength(contents) },
    });
    await expect(session).toBeOK();
    const { key, url } = await session.json();
    const denied = await request.put(url, {
      data: contents,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": contentType,
      },
    });
    expect(denied.status()).toBe(401);

    const uploadData = { key, filename, contentType };
    const premature = await page.request.post(
      "/api/workspace/uploads/complete",
      {
        data: uploadData,
      },
    );
    expect(premature.status()).toBe(400);
    expect(await premature.json()).toMatchObject({
      error: "Upload session expired",
    });
    await expect(
      await page.request.put(url, {
        data: contents,
        headers: { "content-type": contentType },
      }),
    ).toBeOK();
    const completion = await page.request.post(
      "/api/workspace/uploads/complete",
      {
        data: uploadData,
      },
    );
    await expect(completion).toBeOK();
    const { upload } = await completion.json();
    await expect(
      await page.request.delete(`/api/workspace/uploads/${upload.id}`),
    ).toBeOK();
  });
  // GraphQL sees the same committed record through the independent adapter.
  const graphql = await page.request.post("/api/graphql", {
    data: {
      query: "{ workspace { todos { items { id title } } } }",
    },
  });
  await expect(graphql).toBeOK();
  const graph = await graphql.json();
  expect(graph.errors).toBeUndefined();
  expect(JSON.stringify(graph.data)).toContain(todo.id);
  await test.step("render confirmation buttons disabled before hydration", async () => {
    const context = await browser.newContext({
      baseURL,
      javaScriptEnabled: false,
      storageState: await page.context().storageState(),
    });
    try {
      const serverRendered = await context.newPage();
      await serverRendered.goto("/account/settings/authorizations");
      await expect(
        serverRendered
          .getByRole("listitem")
          .filter({ hasText: clientName })
          .getByRole("button", { name: /revoke/i }),
      ).toBeDisabled();

      await serverRendered.goto("/account/settings/security");
      await expect(
        serverRendered.getByRole("button", {
          name: /rotate.*(calendar|link)/i,
        }),
      ).toBeDisabled();
    } finally {
      await context.close();
    }
  });
  await page.goto("/account/settings/authorizations");
  await page
    .getByRole("listitem")
    .filter({ hasText: clientName })
    .getByRole("button", { name: /revoke/i })
    .click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: /revoke/i })
    .click();
  await expect(
    page.getByRole("listitem").filter({ hasText: clientName }),
  ).toHaveCount(0);
  const bearer = await playwright.request.newContext({
    extraHTTPHeaders: { authorization: `Bearer ${token}` },
  });
  try {
    expect(
      (
        await bearer.post(resource, {
          data: {
            jsonrpc: "2.0",
            id: 1,
            method: "initialize",
            params: {
              protocolVersion: "2025-03-26",
              capabilities: {},
              clientInfo: { name: "revoked", version: "1" },
            },
          },
        })
      ).status(),
    ).toBe(401);
  } finally {
    await bearer.dispose();
  }
  await expect(
    await page.request.delete(`/api/workspace/todos/${todo.id}`),
  ).toBeOK();
});
