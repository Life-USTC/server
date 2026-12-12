import { expect, test } from "@playwright/test";

const endpoint = "/api/graphql";
const headers = {
  accept: "application/graphql-response+json",
  "content-type": "application/json",
};

test("GraphQL limits UTF-8 bytes and operations and times out unfinished bodies", async ({
  request,
  baseURL,
}) => {
  const operation = { query: "{ __typename } # 科大" };
  const json = JSON.stringify(operation);
  const body = json + " ".repeat(64 * 1024 - Buffer.byteLength(json));
  const accepted = await request.post(endpoint, {
    headers,
    data: Buffer.from(body),
  });
  await expect(accepted).toBeOK();
  expect(accepted.headers()["cache-control"]).toBe("no-store");
  expect(await accepted.json()).toEqual({ data: { __typename: "Query" } });

  const oversized = await request.post(endpoint, {
    headers,
    data: Buffer.from(`${body} `),
  });
  expect(oversized.status()).toBe(413);
  expect(oversized.headers()["cache-control"]).toBe("no-store");
  const tooLarge = await oversized.json();
  expect(tooLarge).toMatchObject({
    errors: [{ extensions: { code: "REQUEST_TOO_LARGE" } }],
  });
  expect(tooLarge).not.toHaveProperty("data");

  const batch = await request.post(endpoint, {
    headers,
    data: [operation, operation],
  });
  expect(batch.status()).toBe(413);
  expect(await batch.json()).toMatchObject({
    errors: [{ extensions: { code: "BAD_REQUEST" } }],
  });

  // Playwright buffers request bodies. Fetch can omit Content-Length and
  // hold an upload open so the Worker must apply its own read deadline.
  for (const pending of [false, true]) {
    await test.step(
      pending ? "unfinished upload" : "oversized stream",
      async () => {
        const upload = new ReadableStream({
          start(controller) {
            controller.enqueue(Buffer.from(body));
            if (!pending) {
              controller.enqueue(Buffer.from(" "));
              controller.close();
            }
          },
        });
        const init = {
          method: "POST",
          headers,
          body: upload,
          duplex: "half",
          signal: AbortSignal.timeout(15_000),
        };
        const response = await fetch(new URL(endpoint, baseURL), init);
        expect(response.status).toBe(pending ? 504 : 413);
        expect(response.headers.get("cache-control")).toBe("no-store");
        if (pending) {
          expect(await response.json()).toMatchObject({
            errors: [{ extensions: { code: "REQUEST_TIMEOUT" } }],
          });
        } else {
          expect(await response.json()).toEqual(tooLarge);
        }
      },
    );
  }
});

test("GraphQL applies document limits and recalculates cost for each page size", async ({
  request,
}) => {
  const validationError = "Syntax Error: Query validation error.";
  for (const { name, limit, query, message } of [
    {
      name: "top-level fields after fragment expansion",
      limit: 10,
      query: (n: number) =>
        `{ ...Fields } fragment Fields on Query { ${"__typename ".repeat(n)} }`,
      message: "Query has too many top-level fields.",
    },
    {
      name: "aliases",
      limit: 15,
      query: (n: number) => `{ __typename catalog @skip(if: true) {
        ${Array.from({ length: n }, (_, i) => `s${i}: currentSemester { id }`).join(" ")}
      } }`,
      message: validationError,
    },
    {
      name: "directives",
      limit: 10,
      query: (n: number) =>
        `{ catalog { ${"__typename @include(if: true) ".repeat(n)} } }`,
      message: validationError,
    },
    {
      name: "tokens",
      limit: 1000,
      // The document has 27 fixed tokens. Skipping the field isolates parsing
      // from the catalog's separate list-size limit.
      query: (n: number) => `{ catalog { __typename
        sections(filter: { ids: [${"1 ".repeat(n - 27)}] }) @skip(if: true) { __typename }
      } }`,
      message: validationError,
    },
  ]) {
    await test.step(name, async () => {
      const allowed = await request.post(endpoint, {
        headers,
        data: { query: query(limit) },
      });
      await expect(allowed).toBeOK();
      expect(await allowed.json()).toEqual({ data: expect.any(Object) });

      const rejected = await request.post(endpoint, {
        headers,
        data: { query: query(limit + 1) },
      });
      const result = await rejected.json();
      expect(result).not.toHaveProperty("data");
      expect(result.errors).toMatchObject([{ message }]);
    });
  }

  // The same document costs 2 + (2 + 49) × pageSize. The first request
  // costs exactly 5,000 and the second remains within the 100-row page limit.
  const query = `query ($size: Int!) {
    catalog { semesters(page: { pageSize: $size }) { ${"__typename ".repeat(49)} } }
  }`;
  const allowed = await request.post(endpoint, {
    headers,
    data: { query, variables: { size: 98 } },
  });
  expect(await allowed.json()).toEqual({
    data: { catalog: { semesters: { __typename: "SemesterPage" } } },
  });
  const rejected = await request.post(endpoint, {
    headers,
    data: { query, variables: { size: 99 } },
  });
  expect(await rejected.json()).toEqual({
    errors: [
      {
        message: "Query cost limit exceeded.",
        extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
      },
    ],
  });
});

test("GraphQL limits introspection depth in development and disables discovery in production", async ({
  request,
}) => {
  const query = (depth: number) => `{
    __schema { queryType { name } }
    __type(name: "Catalog") { ${"ofType { ".repeat(depth - 2)}name${" }".repeat(depth - 2)} }
  }`;
  for (const audience of ["anonymous", "signed in"]) {
    if (audience === "signed in") {
      await expect(
        await request.post("/api/auth/sign-in/email", {
          data: {
            email: "dev-user@debug.local",
            password: "dev-debug-password",
          },
        }),
      ).toBeOK();
      const account = await request.post(endpoint, {
        headers,
        data: { query: "{ account { __typename } }" },
      });
      expect(await account.json()).toEqual({
        data: { account: { __typename: "Account" } },
      });
    }
    const response = await request.post(endpoint, {
      headers,
      data: { query: query(8) },
    });
    const result = await response.json();
    if (process.env.NODE_ENV === "production") {
      expect(response.status()).toBe(400);
      expect(result).not.toHaveProperty("data");
      for (const field of ["__schema", "__type"]) {
        expect(result.errors).toContainEqual(
          expect.objectContaining({
            message: expect.stringContaining(`"${field}"`),
            extensions: { code: "GRAPHQL_VALIDATION_FAILED" },
          }),
        );
      }
      continue;
    }
    expect(result).toEqual({
      data: {
        __schema: { queryType: { name: "Query" } },
        __type: { ofType: null },
      },
    });
    const deeper = await request.post(endpoint, {
      headers,
      data: { query: query(9) },
    });
    expect(await deeper.json()).toEqual({
      errors: [{ message: "Syntax Error: Query depth limit exceeded." }],
    });
  }
});
