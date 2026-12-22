import type { TypedSql } from "@prisma/client/runtime/client";
import type { Prisma } from "@/generated/prisma/client";
import type { RuntimeDatabaseAdapter } from "./prisma-adapter";

type Statement = Parameters<RuntimeDatabaseAdapter["queryRaw"]>[0];
type ArgumentType = Statement["argTypes"][number];

// The driver needs PostgreSQL parameter metadata even when the SQL is generated.
// Check the metadata count against the generated parameter tuple.
export function typedStatement<Args extends unknown[]>(
  query: Pick<TypedSql<Args, unknown>, "sql" | "values">,
  argTypes: NoInfer<{ [K in keyof Args]: ArgumentType }>,
): Statement {
  return { sql: query.sql, args: query.values, argTypes };
}

// These direct reads bind only integers and text. Keep the request's Prisma
// transaction path and the direct adapter path on the exact same statement.
export function prismaStatement(query: Prisma.Sql): Statement {
  return {
    sql: query.text,
    args: query.values,
    argTypes: query.values.map((value) => ({
      scalarType: typeof value === "number" ? "int" : "string",
      arity: "scalar",
    })),
  };
}
