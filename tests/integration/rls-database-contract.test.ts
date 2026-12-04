import { describe, expect } from "vitest";
import { Prisma } from "@/generated/prisma/client";
import { withUserDbContext } from "@/lib/db/prisma";
import { isolatedNodeTest as it } from "../shared/isolated-node-fixture";
import type { TestPrismaClient } from "../shared/prisma";

const protectedTables = [
  "BusUserPreference",
  "CatalogLinkClick",
  "CommentReaction",
  "HomeworkCompletion",
  "Todo",
  "Upload",
  "UploadPending",
  "UserSectionSubscription",
  "UserUstcIdentity",
  "WorkspaceLinkPin",
] as const;

async function createScopedFixture(owner: TestPrismaClient) {
  const marker = `rls-database-contract-${crypto.randomUUID()}`;
  const scopedFixture = {
    marker,
    adminUserId: `${marker}-admin`,
    firstUserId: `${marker}-user-a`,
    secondUserId: `${marker}-user-b`,
    clientId: `${marker}-client`,
    auditIds: { first: `${marker}-audit-a`, second: `${marker}-audit-b` },
    usageIds: { first: `${marker}-usage-a`, second: `${marker}-usage-b` },
  };
  await owner.$transaction(async (tx) => {
    await tx.user.createMany({
      data: [
        {
          id: scopedFixture.adminUserId,
          email: `${scopedFixture.adminUserId}@example.invalid`,
          name: `${scopedFixture.marker} admin`,
          isAdmin: true,
        },
        {
          id: scopedFixture.firstUserId,
          email: `${scopedFixture.firstUserId}@example.invalid`,
          name: `${scopedFixture.marker} user A`,
        },
        {
          id: scopedFixture.secondUserId,
          email: `${scopedFixture.secondUserId}@example.invalid`,
          name: `${scopedFixture.marker} user B`,
        },
      ],
    });
    await tx.oAuthClient.create({
      data: {
        clientId: scopedFixture.clientId,
        name: `${scopedFixture.marker} client`,
        redirectUris: ["https://rls-database-contract.example/callback"],
        skipConsent: false,
      },
    });
    await tx.auditLog.createMany({
      data: [
        {
          id: scopedFixture.auditIds.first,
          action: "account_sign_in",
          channel: "web",
          subjectUserId: scopedFixture.firstUserId,
          targetId: scopedFixture.firstUserId,
          targetType: "account",
        },
        {
          id: scopedFixture.auditIds.second,
          action: "account_sign_in",
          channel: "web",
          subjectUserId: scopedFixture.secondUserId,
          targetId: scopedFixture.secondUserId,
          targetType: "account",
        },
      ],
    });
    await tx.oAuthGrantUsageDaily.createMany({
      data: [
        {
          id: scopedFixture.usageIds.first,
          userId: scopedFixture.firstUserId,
          clientId: scopedFixture.clientId,
          grantKey: `${scopedFixture.marker}-grant-a`,
          day: new Date("2026-08-15T00:00:00.000Z"),
          feature: "account.profile",
          channel: "web",
          readCount: 1,
          lastUsedAt: new Date("2026-08-15T10:00:00.000Z"),
        },
        {
          id: scopedFixture.usageIds.second,
          userId: scopedFixture.secondUserId,
          clientId: scopedFixture.clientId,
          grantKey: `${scopedFixture.marker}-grant-b`,
          day: new Date("2026-08-15T00:00:00.000Z"),
          feature: "account.profile",
          channel: "web",
          readCount: 1,
          lastUsedAt: new Date("2026-08-15T10:00:00.000Z"),
        },
      ],
    });
  });
  return scopedFixture;
}
type ScopedFixture = Awaited<ReturnType<typeof createScopedFixture>>;

type ScopedRows = {
  audit: Array<{ id: string; subjectUserId: string | null }>;
  usage: Array<{ id: string; userId: string }>;
};

async function readScopedRows(
  prisma: TestPrismaClient,
  scopedFixture: ScopedFixture,
  userId?: string,
): Promise<ScopedRows> {
  const read = async (client: {
    auditLog: {
      findMany(input: {
        where: { id: { in: string[] } };
        select: { id: true; subjectUserId: true };
        orderBy: { id: "asc" };
      }): Promise<ScopedRows["audit"]>;
    };
    oAuthGrantUsageDaily: {
      findMany(input: {
        where: { id: { in: string[] } };
        select: { id: true; userId: true };
        orderBy: { id: "asc" };
      }): Promise<ScopedRows["usage"]>;
    };
  }): Promise<ScopedRows> => {
    const [audit, usage] = await Promise.all([
      client.auditLog.findMany({
        where: {
          id: {
            in: [scopedFixture.auditIds.first, scopedFixture.auditIds.second],
          },
        },
        select: { id: true, subjectUserId: true },
        orderBy: { id: "asc" },
      }),
      client.oAuthGrantUsageDaily.findMany({
        where: {
          id: {
            in: [scopedFixture.usageIds.first, scopedFixture.usageIds.second],
          },
        },
        select: { id: true, userId: true },
        orderBy: { id: "asc" },
      }),
    ]);
    return { audit, usage };
  };

  if (userId === undefined) return read(prisma);
  // The enclosing nodeRuntime.run binds the production wrapper to this case's
  // app connection and owns its request-local client through workflow completion.
  return withUserDbContext(userId, read);
}

function expectedScopedRows(userId: string, auditId: string, usageId: string) {
  return {
    audit: [{ id: auditId, subjectUserId: userId }],
    usage: [{ id: usageId, userId }],
  };
}

async function assertScopedReadContract(
  prisma: TestPrismaClient,
  scopedFixture: ScopedFixture,
) {
  await expect(
    readScopedRows(prisma, scopedFixture, scopedFixture.firstUserId),
  ).resolves.toEqual(
    expectedScopedRows(
      scopedFixture.firstUserId,
      scopedFixture.auditIds.first,
      scopedFixture.usageIds.first,
    ),
  );
  await expect(
    readScopedRows(prisma, scopedFixture, scopedFixture.secondUserId),
  ).resolves.toEqual(
    expectedScopedRows(
      scopedFixture.secondUserId,
      scopedFixture.auditIds.second,
      scopedFixture.usageIds.second,
    ),
  );
  await expect(readScopedRows(prisma, scopedFixture)).resolves.toEqual({
    audit: [],
    usage: [],
  });
}

// Native gates remain outside fixture acquisition. Each case owns its database;
// the runtime drains its entire callback before those clients are disconnected.
describe.skipIf(process.env.RLS_TEST_ENABLED !== "true")(
  "PostgreSQL row security contract",
  () => {
    it("uses an unprivileged runtime role that owns none of the protected tables", async ({
      isolatedDatabase: { app: prisma },
      nodeRuntime,
    }) => {
      await nodeRuntime.run(async () => {
        const [role] = await prisma.$queryRaw<
          {
            currentUser: string;
            sessionUser: string;
            canLogin: boolean;
            canCreateDatabase: boolean;
            canCreateRole: boolean;
            superuser: boolean;
            bypassRls: boolean;
            inheritsRoles: boolean;
            replication: boolean;
          }[]
        >(Prisma.sql`
            SELECT
              current_user AS "currentUser",
              session_user AS "sessionUser",
              rolcanlogin AS "canLogin",
              rolcreatedb AS "canCreateDatabase",
              rolcreaterole AS "canCreateRole",
              rolsuper AS superuser,
              rolbypassrls AS "bypassRls",
              rolinherit AS "inheritsRoles",
              rolreplication AS replication
            FROM pg_roles
            WHERE rolname = current_user
          `);
        expect(role).toEqual({
          currentUser: "life_ustc_runtime",
          sessionUser: "life_ustc_runtime",
          canLogin: true,
          canCreateDatabase: false,
          canCreateRole: false,
          superuser: false,
          bypassRls: false,
          inheritsRoles: false,
          replication: false,
        });

        const tables = await prisma.$queryRaw<
          {
            tableName: string;
            owner: string;
            rlsEnabled: boolean;
            rlsForced: boolean;
          }[]
        >(Prisma.sql`
            SELECT
              relname AS "tableName",
              pg_get_userbyid(relowner) AS owner,
              relrowsecurity AS "rlsEnabled",
              relforcerowsecurity AS "rlsForced"
            FROM pg_class
            JOIN pg_namespace ON pg_namespace.oid = pg_class.relnamespace
            WHERE nspname = 'public'
              AND relname IN (${Prisma.join(protectedTables)})
            ORDER BY relname
          `);
        expect(tables).toHaveLength(protectedTables.length);
        expect(tables.map(({ tableName }) => tableName)).toEqual([
          ...protectedTables,
        ]);
        for (const table of tables) {
          expect(table).toMatchObject({ rlsEnabled: true, rlsForced: true });
          expect(table.owner).not.toBe(role.currentUser);
        }
      });
    });

    it("allows the owner-scoped app runtime to append trusted profile picture URLs", async ({
      isolatedDatabase: { app: prisma, owner: adminPrisma },
      nodeRuntime,
    }) => {
      await nodeRuntime.run(async () => {
        const marker = `runtime-avatar-${crypto.randomUUID()}`;
        const user = await adminPrisma.user.create({
          data: {
            email: `${marker}@example.test`,
            name: marker,
          },
          select: { id: true },
        });

        await expect(
          prisma.$transaction(async (tx) => {
            await tx.$queryRaw`SELECT set_config('app.user_id', ${user.id}, true)`;
            return tx.user.update({
              where: { id: user.id },
              data: {
                profilePictures: {
                  push: `https://example.test/${marker}.webp`,
                },
              },
              select: { profilePictures: true },
            });
          }),
        ).resolves.toEqual({
          profilePictures: [`https://example.test/${marker}.webp`],
        });
      });
    });

    it("enforces scoped reads for audit and OAuth usage tables", async ({
      isolatedDatabase: { app: prisma, owner: adminPrisma },
      nodeRuntime,
    }) => {
      await nodeRuntime.run(async () => {
        const scopedFixture = await createScopedFixture(adminPrisma);
        const tables = await adminPrisma.$queryRaw<
          Array<{ rlsEnabled: boolean; tableName: string }>
        >(Prisma.sql`
            SELECT relname AS "tableName", relrowsecurity AS "rlsEnabled"
            FROM pg_class
            JOIN pg_namespace ON pg_namespace.oid = pg_class.relnamespace
            WHERE nspname = 'public'
              AND relname IN ('AuditLog', 'OAuthGrantUsageDaily')
            ORDER BY relname
          `);
        expect(tables).toEqual([
          { rlsEnabled: true, tableName: "AuditLog" },
          { rlsEnabled: true, tableName: "OAuthGrantUsageDaily" },
        ]);

        await assertScopedReadContract(prisma, scopedFixture);
        await expect(
          readScopedRows(prisma, scopedFixture, scopedFixture.adminUserId),
        ).resolves.toEqual({
          audit: [
            {
              id: scopedFixture.auditIds.first,
              subjectUserId: scopedFixture.firstUserId,
            },
            {
              id: scopedFixture.auditIds.second,
              subjectUserId: scopedFixture.secondUserId,
            },
          ],
          usage: [
            {
              id: scopedFixture.usageIds.first,
              userId: scopedFixture.firstUserId,
            },
            {
              id: scopedFixture.usageIds.second,
              userId: scopedFixture.secondUserId,
            },
          ],
        });
      });
    });

    it("keeps exactly one runtime-applicable owner policy per table", async ({
      isolatedDatabase: { app: prisma },
      nodeRuntime,
    }) => {
      await nodeRuntime.run(async () => {
        const policies = await prisma.$queryRaw<
          {
            tableName: string;
            policyName: string;
            permissive: string;
            roles: string[];
            command: string;
            usingExpression: string;
            checkExpression: string;
          }[]
        >(Prisma.sql`
            SELECT
              tablename AS "tableName",
              policyname AS "policyName",
              permissive,
              roles::text[] AS roles,
              cmd AS command,
              qual AS "usingExpression",
              with_check AS "checkExpression"
            FROM pg_policies
            WHERE schemaname = 'public'
              AND tablename IN (${Prisma.join(protectedTables)})
              AND roles && ARRAY['public'::name, current_user::name]
            ORDER BY tablename, policyname
          `);

        expect(policies).toHaveLength(protectedTables.length);
        for (const policy of policies) {
          expect(policy).toMatchObject({
            policyName: `${policy.tableName}_owner_isolation`,
            permissive: "PERMISSIVE",
            roles: ["public"],
            command: "ALL",
          });
          expect(policy.usingExpression.replaceAll("::text", "")).toBe(
            `("userId" = NULLIF(current_setting('app.user_id', true), ''))`,
          );
          expect(policy.checkExpression.replaceAll("::text", "")).toBe(
            policy.usingExpression.replaceAll("::text", ""),
          );
        }
      });
    });

    it("treats an empty transaction-local user context as missing", async ({
      isolatedDatabase: { app: prisma, owner: adminPrisma },
      nodeRuntime,
    }) => {
      await nodeRuntime.run(async () => {
        const emptyOwnerTodoId = "rls-empty-owner-todo";
        // The empty primary key is the security probe, confined to this private DB.
        await adminPrisma.$transaction(async (tx) => {
          await tx.user.create({
            data: {
              id: "",
              email: "rls-empty-owner@example.invalid",
              name: "RLS empty owner probe",
            },
          });
          await tx.todo.create({
            data: {
              id: emptyOwnerTodoId,
              title: "RLS empty owner probe",
              userId: "",
            },
          });
        });

        const result = await prisma.$transaction(async (tx) => {
          await tx.$queryRaw`
              SELECT set_config('app.user_id', '', true)
            `;
          return {
            row: await tx.todo.findUnique({
              where: { id: emptyOwnerTodoId },
              select: { id: true },
            }),
            update: await tx.todo.updateMany({
              where: { id: emptyOwnerTodoId },
              data: { completed: true },
            }),
          };
        });

        expect(result).toEqual({ row: null, update: { count: 0 } });
      });
    });

    it("reserves migration records and non-writer sequences for their owning roles", async ({
      isolatedDatabase: { app },
      nodeRuntime,
    }) => {
      await nodeRuntime.run(async () => {
        await expect(
          app.$queryRawUnsafe('SELECT id FROM "_prisma_migrations"'),
        ).rejects.toThrow(/permission denied/);
        for (const sequence of ["VerifiedEmail_id_seq", "Course_id_seq"]) {
          await expect(
            app.$queryRaw`SELECT nextval(${`public."${sequence}"`}::regclass)`,
          ).rejects.toThrow(/permission denied/);
        }
        for (const sequence of [
          "BusRouteStop_id_seq",
          "BusScheduleVersion_id_seq",
          "BusTrip_id_seq",
          "SectionTeacher_id_seq",
        ]) {
          const [row] = await app.$queryRaw<{ value: bigint }[]>`
            SELECT nextval(${`public."${sequence}"`}::regclass) AS value
          `;
          expect(row.value).toBe(1n);
        }
      });
    });

    it("has no role memberships in either direction", async ({
      isolatedDatabase: { app: prisma },
      nodeRuntime,
    }) => {
      await nodeRuntime.run(async () => {
        const memberships = await prisma.$queryRaw<
          { grantedRole: string }[]
        >(Prisma.sql`
            SELECT parent.rolname AS "grantedRole"
            FROM pg_auth_members
            JOIN pg_roles member ON member.oid = pg_auth_members.member
            JOIN pg_roles parent ON parent.oid = pg_auth_members.roleid
            WHERE member.rolname = current_user OR parent.rolname = current_user
            ORDER BY parent.rolname
          `);
        expect(memberships).toEqual([]);
      });
    });

    it("cannot access authentication-owned tables", async ({
      isolatedDatabase: { app: prisma },
      nodeRuntime,
    }) => {
      await nodeRuntime.run(async () => {
        const authTables = [
          "Account",
          "DeviceCode",
          "Jwks",
          "OAuthAccessToken",
          "OAuthClient",
          "OAuthConsent",
          "OAuthRefreshToken",
          "Passkey",
          "Session",
          "VerificationToken",
        ];
        const privileges = await prisma.$queryRaw<
          Array<{
            canDelete: boolean;
            canInsert: boolean;
            canSelect: boolean;
            canUpdate: boolean;
          }>
        >(Prisma.sql`
            SELECT
              pg_catalog.has_table_privilege(
                current_user,
                pg_catalog.format('public.%I', table_name),
                'SELECT'
              ) AS "canSelect",
              pg_catalog.has_table_privilege(
                current_user,
                pg_catalog.format('public.%I', table_name),
                'INSERT'
              ) AS "canInsert",
              pg_catalog.has_table_privilege(
                current_user,
                pg_catalog.format('public.%I', table_name),
                'UPDATE'
              ) AS "canUpdate",
              pg_catalog.has_table_privilege(
                current_user,
                pg_catalog.format('public.%I', table_name),
                'DELETE'
              ) AS "canDelete"
            FROM unnest(ARRAY[${Prisma.join(authTables)}]::text[]) AS table_name
          `);

        expect(privileges).toHaveLength(authTables.length);
        for (const privilege of privileges) {
          expect(privilege).toEqual({
            canDelete: false,
            canInsert: false,
            canSelect: false,
            canUpdate: false,
          });
        }
      });
    });
  },
);
