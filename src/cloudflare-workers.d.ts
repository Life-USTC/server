/**
 * Minimal surface of the `cloudflare:workers` runtime module used by
 * src/hooks.server.ts. `wrangler types --include-runtime=false` does not
 * generate runtime module declarations, and including the full
 * `@cloudflare/workers-types` globals would conflict with the DOM lib.
 */
declare module "cloudflare:workers" {
  export class DurableObject {
    protected readonly ctx: {
      storage: {
        kv: {
          get<T>(key: string): T | undefined;
          put<T>(key: string, value: T): void;
        };
      };
    };
  }
  export const env: unknown;
  export function waitUntil(promise: Promise<unknown>): void;
  export const exports: unknown;
  export const tracing: unknown;
}
