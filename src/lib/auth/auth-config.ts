import { getAuthEnv, isAppProductionBuildPhase } from "@/app-env";

export function getAuthRuntimeConfig() {
  const authEnv = getAuthEnv();
  const isDevelopment = authEnv.NODE_ENV === "development";
  return {
    authEnv,
    isDevelopment,
    allowDebugAuth: isDevelopment,
  };
}

export const isDevelopment = () => getAuthRuntimeConfig().isDevelopment;
export const allowDebugAuth = () => getAuthRuntimeConfig().allowDebugAuth;

export function getBetterAuthSecret() {
  const { authEnv } = getAuthRuntimeConfig();
  if (authEnv.AUTH_SECRET) {
    return authEnv.AUTH_SECRET;
  }

  if (isAppProductionBuildPhase()) {
    return "life-ustc-build-placeholder-not-for-production";
  }

  if (authEnv.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is required");
  }

  return undefined;
}
