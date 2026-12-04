import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { betterAuth } from "better-auth";
import { EventSourceParserStream } from "eventsource-parser/stream";
import { signResourceBoundOAuthAccessToken } from "@/features/oauth/server/device-token-issuer.server";
import {
  mcpDeleteRoute,
  mcpGetRoute,
  mcpOptionsRoute,
  mcpPostRoute,
} from "@/lib/api/routes/mcp";
import { buildBetterAuthOptions } from "@/lib/auth/better-auth-options";
import { DEV_SEED_ANCHOR } from "../fixtures/dev-seed";
import {
  type IsolatedDatabase,
  isolatedDatabaseTest,
} from "./isolated-database";
import { mcpFetchOptions } from "./mcp-http-request";
import { ownHttpServer } from "./node-http-contract-fixture";
import { createNodeRuntime } from "./node-runtime";

export const call = (name: string, args: Record<string, unknown> = {}) => ({
  jsonrpc: "2.0",
  id: 1,
  method: "tools/call",
  params: { name, arguments: args },
});

export async function payload(response: Response) {
  if (!response.headers.get("content-type")?.includes("text/event-stream"))
    return response.json();
  if (!response.body) throw new Error("Expected MCP response body");
  const events = response.body
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream({ onError: "terminate" }));
  let message: ReturnType<typeof JSON.parse> | undefined;
  for await (const event of events) message = JSON.parse(event.data);
  if (!message) throw new Error("Missing MCP SSE message");
  return message;
}

/** Raw HTTP protocol and JWT/JWKS edge cases. Runtime/storage behavior uses the real Worker suite. */
function ownMcpHttpFixture(database: IsolatedDatabase) {
  const db = database.owner;
  const marker = crypto.randomUUID();
  const userId = `mcp-http-${marker}`;
  const clientId = `mcp-http-client-${marker}`;
  const grantId = `mcp-http-grant-${marker}`;
  const scopes = [
    "workspace.todo:read",
    "workspace.todo:write",
    "account.profile:read",
    "workspace.upload:write",
    "workspace.upload:read",
    "workspace.overview:read",
    "workspace.schedule:read",
    "workspace.calendar:read",
  ];
  let origin = "";
  let publicOrigin = "";
  let canonicalOrigin = "";
  let publicJwksRequests = 0;
  let auth: ReturnType<
    typeof betterAuth<ReturnType<typeof buildBetterAuthOptions>>
  >;
  const runtimes: ReturnType<typeof createNodeRuntime>[] = [];
  const workflows = createNodeRuntime({});
  let initialization: Promise<void> | undefined;
  let token = "";
  let closing: Promise<void> | undefined;
  let requestsClosed = false;
  const clients: Client[] = [];
  function request<T>(work: () => T | Promise<T>): Promise<T> {
    if (requestsClosed)
      return Promise.reject(new Error("MCP HTTP requests are closed"));
    const runtime = createNodeRuntime({
      APP_PUBLIC_ORIGIN: publicOrigin,
      APP_CANONICAL_ORIGIN: canonicalOrigin,
      HYPERDRIVE: { connectionString: database.connections.app },
      HYPERDRIVE_AUTH: { connectionString: database.connections.auth },
      CALENDAR_EXPORT_REBUILD: { send: async () => {} },
      USER_WRITE_RATE_LIMITER: { limit: async () => ({ success: true }) },
    });
    runtimes.push(runtime);
    return runtime.run(work);
  }
  const runtime = {
    request,
    drain: workflows.close,
    async close() {
      const results = await Promise.allSettled([workflows.close()]);
      requestsClosed = true;
      // A workflow may admit more requests after its native test times out.
      // Finish it before taking the final set of request runtimes.
      results.push(
        ...(await Promise.allSettled(runtimes.map((item) => item.close()))),
      );
      const failures = results.flatMap((result) =>
        result.status === "rejected" ? [result.reason] : [],
      );
      if (failures.length)
        throw new AggregateError(failures, "MCP HTTP runtime cleanup failed");
    },
  };
  const server = ownHttpServer(runtime, (incoming) => {
    const path = new URL(incoming.url).pathname;
    if (path === "/api/auth/jwks") {
      publicJwksRequests++;
      return auth.handler(incoming);
    }
    return (
      {
        POST: mcpPostRoute,
        GET: mcpGetRoute,
        DELETE: mcpDeleteRoute,
        OPTIONS: mcpOptionsRoute,
      }[incoming.method] ?? (() => new Response(null, { status: 405 }))
    )(incoming);
  });
  function close() {
    closing ??= (async () => {
      // The server drains workflows, client bodies and handlers while the JWKS
      // listener remains available. This owner reports runtime cleanup failures.
      const results = await Promise.allSettled(
        clients.map((client) => client.close()),
      );
      results.push(...(await Promise.allSettled([server.close()])));
      results.push(...(await Promise.allSettled([runtime.close()])));
      const failures = results.flatMap((result) =>
        result.status === "rejected" ? [result.reason] : [],
      );
      if (failures.length)
        throw new AggregateError(failures, "MCP HTTP fixture cleanup failed");
    })();
    return closing;
  }
  async function sign(
    input: {
      resource?: string;
      scopes?: string[];
      expired?: boolean;
      grantId?: string;
    } = {},
  ) {
    const issuedAt = Math.floor(Date.now() / 1000);
    const signed = await request(() =>
      signResourceBoundOAuthAccessToken({
        userId,
        clientId,
        grantId: input.grantId ?? grantId,
        scopes: input.scopes ?? scopes,
        resources: [input.resource ?? `${origin}/api/mcp`],
        issuedAt: input.expired ? issuedAt - 600 : issuedAt,
        expiresAt: input.expired ? issuedAt - 300 : issuedAt + 300,
      }),
    );
    if (!signed) throw new Error("Expected signed MCP token");
    return signed;
  }
  function initialize() {
    if (closing)
      return Promise.reject(new Error("MCP HTTP fixture is closing"));
    initialization ??= workflows.run(async () => {
      await server.initialize();
      origin = server.origin;
      publicOrigin = origin;
      canonicalOrigin = origin;
      auth = await request(async () => {
        const instance = betterAuth(buildBetterAuthOptions());
        await instance.$context;
        return instance;
      });
      await db.$transaction(async (tx) => {
        await tx.user.create({
          data: { id: userId, email: `${userId}@example.test` },
        });
        await tx.oAuthClient.create({
          data: {
            clientId,
            name: "MCP HTTP contract",
            scopes,
            redirectUris: ["https://example.test/callback"],
            consents: { create: { userId, grantId, scopes } },
          },
        });
      });
      token = await sign();
    });
    return initialization;
  }
  async function arrangeClock() {
    return db.$transaction(async (db) => {
      const semester = await db.semester.create({
        data: {
          jwId: 1,
          code: "clock",
          nameCn: "Clock semester",
          startDate: new Date("2026-02-01"),
          endDate: new Date("2026-07-01"),
        },
      });
      const course = await db.course.create({
        data: { jwId: 1, code: "clock", nameCn: "Clock course" },
      });
      const section = await db.section.create({
        data: {
          jwId: 1,
          code: "clock.01",
          courseId: course.id,
          semesterId: semester.id,
        },
      });
      const group = await db.scheduleGroup.create({
        data: {
          jwId: 1,
          sectionId: section.id,
          no: 1,
          limitCount: 1,
          stdCount: 1,
          actualPeriods: 2,
          isDefault: true,
        },
      });
      await db.schedule.create({
        data: {
          sectionId: section.id,
          scheduleGroupId: group.id,
          periods: 2,
          date: new Date(DEV_SEED_ANCHOR.date),
          weekday: 3,
          startTime: 1000,
          endTime: 1150,
          weekIndex: 1,
          startUnit: 3,
          endUnit: 4,
        },
      });
      await db.busCampus.createMany({
        data: [1, 2].map((id) => ({
          id,
          nameCn: `Clock campus ${id}`,
          latitude: 0,
          longitude: 0,
        })),
      });
      await db.busRoute.create({
        data: {
          id: 1,
          nameCn: "Clock route",
          stops: {
            create: [1, 2].map((campusId, stopOrder) => ({
              campusId,
              stopOrder,
            })),
          },
        },
      });
      await db.busScheduleVersion.create({
        data: {
          key: marker,
          title: "Clock timetable",
          checksum: marker,
          rawJson: {
            campuses: [1, 2].map((id) => ({
              id,
              name: `Clock campus ${id}`,
              latitude: 0,
              longitude: 0,
            })),
            routes: [
              {
                id: 1,
                campuses: [1, 2].map((id) => ({
                  id,
                  name: `Clock campus ${id}`,
                  latitude: 0,
                  longitude: 0,
                })),
              },
            ],
            weekday_routes: [],
            saturday_routes: [],
            sunday_routes: [],
            message: {
              message: "Clock timetable",
              url: "https://example.test/clock",
            },
          },
          trips: {
            create: {
              routeId: 1,
              dayType: "weekday",
              position: 0,
              stopTimes: ["09:00", "09:20"],
            },
          },
        },
      });
      return section;
    });
  }
  return {
    db,
    userId,
    get origin() {
      return origin;
    },
    get token() {
      return token;
    },
    run: workflows.run,
    request,
    initialize,
    sign,
    async client(authorization?: string) {
      const client = new Client(
        { name: "http-contract", version: "1" },
        { versionNegotiation: { mode: { pin: "2026-07-28" } } },
      );
      clients.push(client);
      await client.connect(
        new StreamableHTTPClientTransport(new URL(`${origin}/api/mcp`), {
          fetch: server.fetch,
          requestInit: { headers: authorization ? { authorization } : {} },
        }),
      );
      return client;
    },
    close,
    arrangeClock,
    fetch: server.fetch,
    get publicJwksRequests() {
      return publicJwksRequests;
    },
    setOrigins(next: { public?: string; canonical?: string }) {
      publicOrigin = next.public ?? origin;
      canonicalOrigin = next.canonical ?? origin;
    },
    signJwt: (claims: Record<string, unknown>) =>
      request(() => auth.api.signJWT({ body: { payload: claims } })),
    post: (
      body: unknown,
      authorization?: string,
      headers: Record<string, string> = {},
    ) => {
      const options = {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          ...(authorization ? { authorization } : {}),
          ...headers,
        },
        body: typeof body === "string" ? body : JSON.stringify(body),
      };
      return server.fetch(
        `${origin}/api/mcp`,
        typeof body === "string" ? options : mcpFetchOptions(options),
      );
    },
  };
}

export const mcpHttpTest = isolatedDatabaseTest.extend<{
  _mcpHttpResources: ReturnType<typeof ownMcpHttpFixture>;
  http: ReturnType<typeof ownMcpHttpFixture>;
}>({
  _mcpHttpResources: async ({ isolatedDatabase, onTestFinished }, use) => {
    const http = ownMcpHttpFixture(isolatedDatabase);
    try {
      // Register ownership before starting the listener, auth or database setup.
      await use(http);
    } finally {
      try {
        await http.close();
      } catch (error) {
        onTestFinished(() => {
          throw error;
        });
      }
    }
  },
  http: async ({ _mcpHttpResources }, use) => {
    await _mcpHttpResources.initialize();
    await use(_mcpHttpResources);
  },
});
