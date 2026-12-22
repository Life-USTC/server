import { deviceGrant } from "@/generated/prisma/sql/deviceGrant";
import { authPrisma as defaultPrisma } from "@/lib/db/auth-prisma";
import {
  DEVICE_CODE_ERRORS,
  DEVICE_CODE_EXPIRES_IN,
  DEVICE_CODE_POLL_INTERVAL,
  DEVICE_CODE_STATUS,
  generateDeviceCode,
  generateUserCode,
} from "@/lib/oauth/device-code";
import { getDeviceAuthorizationClientPolicyFailure } from "./device-authorization-policy.server";

type DeviceGrantRecord = NonNullable<
  Awaited<ReturnType<typeof resolveFreshDeviceGrantRecord>>
>;

type DeviceGrantRecordResult =
  | { record: DeviceGrantRecord }
  | { error: { code: string; status?: number } };

export async function createDeviceAuthorizationGrant({
  clientId,
  prisma = defaultPrisma,
  requestedResources,
  requestedScopes,
}: {
  clientId: string;
  prisma?: Pick<typeof defaultPrisma, "deviceCode">;
  requestedResources: string[];
  requestedScopes: string[];
}) {
  const deviceCode = generateDeviceCode();
  const userCode = generateUserCode();
  const expiresAt = new Date(Date.now() + DEVICE_CODE_EXPIRES_IN * 1000);

  await prisma.deviceCode.create({
    data: {
      deviceCode,
      userCode,
      clientId,
      scopes: requestedScopes,
      resources: requestedResources,
      expiresAt,
    },
  });

  return { deviceCode, userCode };
}

export function deviceGrantResourceSetsMatch(left: string[], right: string[]) {
  if (left.length !== right.length) return false;
  const rightSet = new Set(right);
  return left.every((resource) => rightSet.has(resource));
}

export async function resolveDeviceGrantRecord({
  clientId,
  deviceCode,
  prisma = defaultPrisma,
}: {
  clientId: string;
  deviceCode: string;
  prisma?: Pick<typeof defaultPrisma, "deviceCode" | "$queryRawTyped">;
}): Promise<DeviceGrantRecordResult> {
  const record = await resolveFreshDeviceGrantRecord(prisma, deviceCode);

  if (!record || record.client.clientId !== clientId) {
    return { error: { code: "invalid_grant" } };
  }

  if (record.client.disabled) {
    return { error: { code: "invalid_client" } };
  }

  if (getDeviceAuthorizationClientPolicyFailure(record.client)) {
    return { error: { code: "invalid_client" } };
  }

  if (record.client.dpopBoundAccessTokens === true) {
    return { error: { code: "invalid_dpop_proof" } };
  }

  if (record.expiresAt < new Date()) {
    return { error: { code: DEVICE_CODE_ERRORS.EXPIRED_TOKEN } };
  }

  if (record.lastPolledAt) {
    const elapsed = Date.now() - record.lastPolledAt.getTime();
    if (elapsed < DEVICE_CODE_POLL_INTERVAL * 1000) {
      await prisma.deviceCode.update({
        where: { id: record.id },
        data: { lastPolledAt: new Date() },
      });
      return { error: { code: DEVICE_CODE_ERRORS.SLOW_DOWN } };
    }
  }

  await prisma.deviceCode.update({
    where: { id: record.id },
    data: { lastPolledAt: new Date() },
  });

  if (record.status === DEVICE_CODE_STATUS.DENIED) {
    return { error: { code: DEVICE_CODE_ERRORS.ACCESS_DENIED } };
  }

  if (record.status === DEVICE_CODE_STATUS.PENDING) {
    return {
      error: { code: DEVICE_CODE_ERRORS.AUTHORIZATION_PENDING },
    };
  }

  if (!record.userId) {
    return { error: { code: "server_error", status: 500 } };
  }

  return { record };
}

async function resolveFreshDeviceGrantRecord(
  prisma: Pick<typeof defaultPrisma, "$queryRawTyped">,
  deviceCode: string,
) {
  const [row] = await prisma.$queryRawTyped(deviceGrant(deviceCode));
  if (!row || row.resources === null || row.scopes === null) return null;
  return {
    id: row.id,
    expiresAt: row.expiresAt,
    lastPolledAt: row.lastPolledAt,
    resources: row.resources,
    status: row.status,
    userId: row.userId,
    scopes: row.scopes,
    client: {
      clientId: row.clientClientId,
      disabled: row.clientDisabled,
      dpopBoundAccessTokens: row.clientDpopBoundAccessTokens,
      grantTypes: row.clientGrantTypes,
      tokenEndpointAuthMethod: row.clientTokenEndpointAuthMethod,
    },
  };
}
