import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { verifyPassword } from "better-auth/crypto";
import { expect } from "vitest";
import { isolatedDatabaseTest as it } from "../shared/isolated-database";

const passwords = {
  DEV_ADMIN_PASSWORD: " seed-guard-admin ",
  DEV_DEBUG_PASSWORD: "seed-guard-'\\-debug",
};
const seed = (url: string, overrides: NodeJS.ProcessEnv = {}) =>
  promisify(execFile)("/bin/sh", ["prisma/seed.sh"], {
    env: {
      ...process.env,
      ALLOW_DATABASE_SEED: "true",
      DATABASE_URL: url,
      ...passwords,
      ...overrides,
    },
    timeout: 10_000,
  });

it("seeds usable credentials with fresh salts on each run", {
  tags: ["@Database/Runtime"],
}, async ({ isolatedDatabase: db }) => {
  const previous = new Map<string, string>();
  for (let run = 0; run < 2; run++) {
    await seed(db.connections.owner);
    const accounts = await db.owner.account.findMany({
      where: { provider: "credential" },
      select: { password: true, user: { select: { username: true } } },
    });
    expect(accounts.map(({ user }) => user.username).sort()).toEqual([
      "dev-admin",
      "dev-user",
    ]);
    for (const { user, password } of accounts) {
      const name = user.username ?? "";
      const hash = password ?? "";
      expect(hash).not.toBe(previous.get(name));
      await expect(
        verifyPassword({
          hash,
          password:
            name === "dev-admin"
              ? passwords.DEV_ADMIN_PASSWORD.trim()
              : passwords.DEV_DEBUG_PASSWORD,
        }),
      ).resolves.toBe(true);
      previous.set(name, hash);
    }
  }
  await expect(
    verifyPassword({
      hash: previous.get("dev-admin") ?? "",
      password: passwords.DEV_DEBUG_PASSWORD,
    }),
  ).resolves.toBe(false);
});

it.for(["DEV_ADMIN_PASSWORD", "DEV_DEBUG_PASSWORD"])(
  "rejects missing %s before seeding",
  { tags: ["@Database/Runtime"] },
  async (name, { isolatedDatabase: db }) => {
    await expect(
      seed(db.connections.owner, { [name]: "" }),
    ).rejects.toMatchObject({
      code: 1,
      stderr: `${name} is required to seed credentials\n`,
    });
    expect(await db.owner.user.count()).toBe(0);
  },
);

it("propagates a real PostgreSQL failure without partial writes", {
  tags: ["@Database/Runtime"],
}, async ({ isolatedDatabase: db }) => {
  await expect(seed(db.connections.app)).rejects.toMatchObject({
    code: 3,
    stderr: expect.stringMatching(
      /ERROR:.*(permission denied|row-level security)/,
    ),
  });
  expect(await db.owner.user.count()).toBe(0);
});
