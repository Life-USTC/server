import { type APIRequestContext, expect } from "@playwright/test";
import { Client } from "pg";

export async function openDatabase() {
  const connectionString = process.env.FUNCTION_OWNER_DATABASE_URL;
  if (!connectionString) throw new Error("Missing isolated workflow database");
  const client = new Client({ connectionString });
  await client.connect();
  return client;
}

export async function signIn(
  request: APIRequestContext,
  actor: "user" | "admin" = "user",
) {
  const response = await request.post("/api/auth/sign-in/email", {
    data: {
      email: `dev-${actor}@debug.local`,
      password: actor === "admin" ? "dev-admin-password" : "dev-debug-password",
    },
  });
  await expect(response).toBeOK();
  return response;
}

export async function setLocale(
  request: APIRequestContext,
  locale: "zh-cn" | "en-us",
) {
  const response = await request.post("/api/account/preferences", {
    data: { locale },
  });
  await expect(response).toBeOK();
}
