/**
 * Universal environment lookup across Node.js (Serverfull) and Edge/Serverless runtimes.
 */
export function getEnv(name: string, runtimeEnv?: Record<string, unknown>): string | undefined {
  if (runtimeEnv && typeof runtimeEnv[name] === 'string') {
    return runtimeEnv[name] as string;
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[name] === 'string') {
    return process.env[name];
  }
  return undefined;
}
