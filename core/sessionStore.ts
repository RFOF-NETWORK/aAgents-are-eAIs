import type { AgentChatMessage, ScanResponse } from '../src/types/scanner.ts';
import {
  appendGatewayToUnlimitedArchive,
  getHotGatewayWindow,
} from './gatewayArchive.ts';
import {
  mergeGatewayHistories,
  SEEDED_GATEWAY_ARCHIVE,
} from '../shared/sessionGatewayArchive.ts';
import { getEnv } from './env.ts';

export interface ApiSessionData {
  sessionId: string;
  createdAt: string;
  updatedAt: string;
  runtimeOrigin: 'serverfull' | 'serverless';
  lastScan?: ScanResponse;
  lastCode?: string;
  chatHistory: AgentChatMessage[];
}

export interface SessionBackendUrlRecord {
  sessionId: string;
  backendUrl: string;
  serverlessBackendUrl: string;
  gatewayPath: string;
  runtime: 'serverfull' | 'serverless';
  createdAt: string;
  active: boolean;
}

export interface IssuedSession {
  sessionId: string;
  sessionToken: string;
  expiresAt: string;
  storeMode: 'shared-redis' | 'signed-memory';
}

const HOT_BACKEND_URL_WINDOW = 50;
let urlHistoryLoadedFromDisk = false;
let localBackendUrlHistory: SessionBackendUrlRecord[] = [];

// In-memory fallback map for single-instance Serverfull / local dev
const localSessions = new Map<string, ApiSessionData>();

import fs from 'node:fs';
import path from 'node:path';

// Persistent fallback secret stored on disk so server reloads/restarts never invalidate active sessions
let persistentSecretHex: string | null = null;

export function getSessionSecret(runtimeEnv?: Record<string, unknown>): string {
  const configured = getEnv('SESSION_SECRET', runtimeEnv);
  if (configured && configured.length >= 16) return configured;

  if (persistentSecretHex) return persistentSecretHex;

  if (typeof process !== 'undefined' && process.versions?.node) {
    try {
      const secretFilePath = path.resolve(process.cwd(), '.codetrace-data', 'session_secret.key');
      if (fs.existsSync(secretFilePath)) {
        const fileContent = fs.readFileSync(secretFilePath, 'utf8').trim();
        if (fileContent.length >= 32) {
          persistentSecretHex = fileContent;
          return persistentSecretHex;
        }
      }
      const bytes = new Uint8Array(32);
      crypto.getRandomValues(bytes);
      persistentSecretHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
      const dir = path.dirname(secretFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(secretFilePath, persistentSecretHex, 'utf8');
      return persistentSecretHex;
    } catch {
      // Fall through to in-memory generation if filesystem is read-only
    }
  }

  if (!persistentSecretHex) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    persistentSecretHex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return persistentSecretHex;
}

export function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function fromBase64Url(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function signPayload(payloadB64: string, secret: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  return toBase64Url(new Uint8Array(sig));
}

export async function issueSessionToken(
  sessionId: string,
  ttlSeconds = 86_400,
  runtimeEnv?: Record<string, unknown>
): Promise<{ token: string; expiresAt: string }> {
  const expMs = Date.now() + ttlSeconds * 1000;
  const payload = JSON.stringify({ sid: sessionId, exp: expMs });
  const payloadB64 = toBase64Url(new TextEncoder().encode(payload));
  const sig = await signPayload(payloadB64, getSessionSecret(runtimeEnv));
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: new Date(expMs).toISOString(),
  };
}

export async function verifySessionToken(
  token: string | undefined | null,
  runtimeEnv?: Record<string, unknown>
): Promise<{ valid: boolean; sessionId?: string }> {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.split('.');
  if (parts.length !== 2) return { valid: false };

  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { valid: false };

  try {
    const expectedSig = await signPayload(payloadB64, getSessionSecret(runtimeEnv));
    if (expectedSig.length !== sigB64.length) return { valid: false };

    // Constant-time comparison
    let diff = 0;
    for (let i = 0; i < expectedSig.length; i++) {
      diff |= expectedSig.charCodeAt(i) ^ sigB64.charCodeAt(i);
    }
    if (diff !== 0) return { valid: false };

    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64))) as {
      sid?: string;
      exp?: number;
    };
    if (!decoded.sid || typeof decoded.exp !== 'number' || decoded.exp < Date.now()) {
      return { valid: false };
    }
    return { valid: true, sessionId: decoded.sid };
  } catch {
    return { valid: false };
  }
}

function getRedisRestConfig(runtimeEnv?: Record<string, unknown>): {
  url: string;
  token: string;
} | null {
  const url = getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv);
  const token = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv);
  if (url && token && url.startsWith('https://')) {
    return { url: url.replace(/\/+$/, ''), token };
  }
  return null;
}

export function getStoreMode(runtimeEnv?: Record<string, unknown>): 'shared-redis' | 'signed-memory' {
  return getRedisRestConfig(runtimeEnv) ? 'shared-redis' : 'signed-memory';
}

export async function getSessionData(
  sessionId: string,
  runtimeEnv?: Record<string, unknown>
): Promise<ApiSessionData | null> {
  const redis = getRedisRestConfig(runtimeEnv);
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/get/${encodeURIComponent(`codetrace:sess:${sessionId}`)}`, {
        headers: { Authorization: `Bearer ${redis.token}` },
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string | null };
        if (json.result) {
          return JSON.parse(json.result) as ApiSessionData;
        }
      }
    } catch {
      // Fallback to local memory if remote KV transiently fails
    }
  }
  return localSessions.get(sessionId) ?? null;
}

export async function saveSessionData(
  data: ApiSessionData,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  localSessions.set(data.sessionId, data);

  const redis = getRedisRestConfig(runtimeEnv);
  if (redis) {
    try {
      await fetch(`${redis.url}/set/${encodeURIComponent(`codetrace:sess:${data.sessionId}`)}?EX=86400`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(data),
      });
    } catch {
      // Non-fatal in hybrid mode
    }
  }
}

export async function createOrResumeSession(
  existingToken: string | undefined,
  runtimeOrigin: 'serverfull' | 'serverless',
  runtimeEnv?: Record<string, unknown>
): Promise<{ session: ApiSessionData; issued: IssuedSession }> {
  if (existingToken) {
    const verified = await verifySessionToken(existingToken, runtimeEnv);
    if (verified.valid && verified.sessionId) {
      const existing = await getSessionData(verified.sessionId, runtimeEnv);
      if (existing) {
        return {
          session: existing,
          issued: {
            sessionId: existing.sessionId,
            sessionToken: existingToken,
            expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
            storeMode: getStoreMode(runtimeEnv),
          },
        };
      }
      // Valid signed token from the sibling backend (Serverfull <-> Serverless failover):
      // Rehydrate clean session record under the exact same sessionId!
      const now = new Date().toISOString();
      const rehydrated: ApiSessionData = {
        sessionId: verified.sessionId,
        createdAt: now,
        updatedAt: now,
        runtimeOrigin,
        chatHistory: [],
      };
      await saveSessionData(rehydrated, runtimeEnv);
      return {
        session: rehydrated,
        issued: {
          sessionId: rehydrated.sessionId,
          sessionToken: existingToken,
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          storeMode: getStoreMode(runtimeEnv),
        },
      };
    }
  }

  const sessionId = crypto.randomUUID();
  const now = new Date().toISOString();
  const session: ApiSessionData = {
    sessionId,
    createdAt: now,
    updatedAt: now,
    runtimeOrigin,
    chatHistory: [],
  };
  await saveSessionData(session, runtimeEnv);

  const { token, expiresAt } = await issueSessionToken(sessionId, 86_400, runtimeEnv);
  return {
    session,
    issued: {
      sessionId,
      sessionToken: token,
      expiresAt,
      storeMode: getStoreMode(runtimeEnv),
    },
  };
}

export function buildSessionGatewayUrls(origin: string, sessionId: string): {
  gatewayPath: string;
  backendUrl: string;
  serverlessBackendUrl: string;
} {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const gatewayPath = `/api/session-gateway/${sessionId}`;
  return {
    gatewayPath,
    backendUrl: `${cleanOrigin}${gatewayPath}`,
    serverlessBackendUrl: `${cleanOrigin}/serverless${gatewayPath}`,
  };
}

function getBackendUrlHistoryFilePath(): string | null {
  if (typeof process === 'undefined' || !process.versions?.node) return null;
  return path.resolve(process.cwd(), '.codetrace-data', 'backend_url_history.json');
}

function ensureBackendUrlHistoryLoadedFromDisk(): void {
  if (urlHistoryLoadedFromDisk) return;
  urlHistoryLoadedFromDisk = true;
  let fromDisk: SessionBackendUrlRecord[] = [];
  const filePath = getBackendUrlHistoryFilePath();
  if (filePath) {
    try {
      if (fs.existsSync(filePath)) {
        const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
        if (Array.isArray(parsed)) {
          fromDisk = parsed.filter(
            (e): e is SessionBackendUrlRecord =>
              Boolean(
                e &&
                  typeof e === 'object' &&
                  typeof (e as SessionBackendUrlRecord).sessionId === 'string'
              )
          );
        }
      }
    } catch {
      // Ignore corrupt disk cache
    }
  }
  localBackendUrlHistory = mergeGatewayHistories(fromDisk, SEEDED_GATEWAY_ARCHIVE)
    .slice(0, HOT_BACKEND_URL_WINDOW)
    .map((item) => ({
      sessionId: item.sessionId,
      backendUrl: item.backendUrl,
      serverlessBackendUrl: item.serverlessBackendUrl,
      gatewayPath: item.gatewayPath,
      runtime: item.runtime === 'serverless' ? 'serverless' : 'serverfull',
      createdAt: item.createdAt,
      active: item.active,
    }));
}

function persistBackendUrlHistoryToDisk(): void {
  const filePath = getBackendUrlHistoryFilePath();
  if (!filePath) return;
  try {
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(localBackendUrlHistory, null, 2), 'utf8');
  } catch {
    // Read-only runtime fallback
  }
}

export async function getSessionBackendUrlHistory(
  runtimeEnv?: Record<string, unknown>
): Promise<SessionBackendUrlRecord[]> {
  ensureBackendUrlHistoryLoadedFromDisk();
  try {
    const hot = await getHotGatewayWindow(HOT_BACKEND_URL_WINDOW);
    if (hot.length > 0) {
      localBackendUrlHistory = hot.map((item) => ({
        sessionId: item.sessionId,
        backendUrl: item.backendUrl,
        serverlessBackendUrl: item.serverlessBackendUrl,
        gatewayPath: item.gatewayPath,
        runtime: item.runtime === 'serverless' ? 'serverless' : 'serverfull',
        createdAt: item.createdAt,
        active: item.active,
      }));
    }
  } catch {
    // Fall back to in-memory hot window
  }
  const redis = getRedisRestConfig(runtimeEnv);
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/get/${encodeURIComponent('codetrace:backend-url-history')}`, {
        headers: { Authorization: `Bearer ${redis.token}` },
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string | null };
        if (json.result) {
          const parsed = JSON.parse(json.result) as SessionBackendUrlRecord[];
          if (Array.isArray(parsed)) {
            for (const rec of parsed) {
              if (rec?.sessionId && rec?.backendUrl) {
                await appendGatewayToUnlimitedArchive(rec).catch(() => {});
              }
            }
            localBackendUrlHistory = mergeGatewayHistories(
              localBackendUrlHistory,
              parsed,
              SEEDED_GATEWAY_ARCHIVE
            )
              .slice(0, HOT_BACKEND_URL_WINDOW)
              .map((item) => ({
                sessionId: item.sessionId,
                backendUrl: item.backendUrl,
                serverlessBackendUrl: item.serverlessBackendUrl,
                gatewayPath: item.gatewayPath,
                runtime: item.runtime === 'serverless' ? 'serverless' : 'serverfull',
                createdAt: item.createdAt,
                active: item.active,
              }));
          }
        }
      }
    } catch {
      // Fallback to local hot window
    }
  }
  return localBackendUrlHistory;
}

export async function recordSessionBackendUrl(
  entry: Omit<SessionBackendUrlRecord, 'active'>,
  runtimeEnv?: Record<string, unknown>
): Promise<SessionBackendUrlRecord[]> {
  ensureBackendUrlHistoryLoadedFromDisk();
  // Persist permanently into the unbounded monthly-segmented JSONL archive (ZERO hard cap!)
  await appendGatewayToUnlimitedArchive({ ...entry, active: true }).catch(() => {});

  const existing = await getSessionBackendUrlHistory(runtimeEnv);
  const withoutDuplicate = existing
    .filter((item) => item.sessionId !== entry.sessionId)
    .map((item) => ({ ...item, active: false }));

  const next: SessionBackendUrlRecord[] = mergeGatewayHistories(
    [{ ...entry, active: true }],
    withoutDuplicate,
    SEEDED_GATEWAY_ARCHIVE
  )
    .slice(0, HOT_BACKEND_URL_WINDOW)
    .map((item) => ({
      sessionId: item.sessionId,
      backendUrl: item.backendUrl,
      serverlessBackendUrl: item.serverlessBackendUrl,
      gatewayPath: item.gatewayPath,
      runtime: item.runtime === 'serverless' ? 'serverless' : 'serverfull',
      createdAt: item.createdAt,
      active: item.sessionId === entry.sessionId,
    }));

  localBackendUrlHistory = next;
  persistBackendUrlHistoryToDisk();

  const redis = getRedisRestConfig(runtimeEnv);
  if (redis) {
    try {
      await fetch(`${redis.url}/set/${encodeURIComponent('codetrace:backend-url-history')}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redis.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(next),
      });
    } catch {
      // Non-fatal in hybrid mode
    }
  }
  return next;
}
