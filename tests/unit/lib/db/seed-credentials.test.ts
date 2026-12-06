import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { renderSeedCredentialVariables } from "../../../../prisma/seed-credentials";

describe("development seed credentials", () => {
  it("keeps plaintext passwords out of generated psql commands", async () => {
    const env = {
      DEV_ADMIN_PASSWORD: " admin-from-env ",
      DEV_DEBUG_PASSWORD: "debug-'\\-from-env",
    };
    const script = await renderSeedCredentialVariables(env);
    for (const password of Object.values(env)) {
      expect(script).not.toContain(password.trim());
    }
  });

  it("refuses the seed CLI without explicit opt-in", () => {
    const result = spawnSync("/bin/sh", ["prisma/seed.sh"], {
      env: { PATH: "", ALLOW_DATABASE_SEED: "" },
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr.trim()).toBe(
      "Refusing to seed without ALLOW_DATABASE_SEED=true",
    );
  });

  it.each([undefined, "", "  "])(
    "rejects missing or blank passwords (%j) without defaults",
    async (password) => {
      await expect(
        renderSeedCredentialVariables({
          DEV_ADMIN_PASSWORD: password,
          DEV_DEBUG_PASSWORD: "debug-from-env",
        }),
      ).rejects.toThrow("DEV_ADMIN_PASSWORD is required");
      await expect(
        renderSeedCredentialVariables({
          DEV_ADMIN_PASSWORD: "admin-from-env",
          DEV_DEBUG_PASSWORD: password,
        }),
      ).rejects.toThrow("DEV_DEBUG_PASSWORD is required");
    },
  );
});
