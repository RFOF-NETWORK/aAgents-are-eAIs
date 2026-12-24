import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { AAGENT_SYSTEM_GATEWAY_EXTENSION } from '../shared/sessionGatewayArchive.ts';
import { getChainLedgerStatus } from './authStore.ts';
import { getChainBackupGuaranteeStatus } from './chainBackupScheduler.ts';
import { getFusionHeights } from './chainFusion.ts';
import { getEnv } from './env.ts';

export type EcoLinkNodeKind =
  | 'hub-serverfull'
  | 'hub-serverless'
  | 'github-pages'
  | 'aagent-registry'
  | 'session-gateway'
  | 'login-extension';

export interface EcoLinkExtensionNode {
  nodeId: string;
  kind: EcoLinkNodeKind;
  label: string;
  origin: string;
  gatewayPath: string;
  runtime: 'serverfull' | 'serverless' | 'static-mirror';
  entryChannel?: string;
  accountMaskId?: string;
  sessionIdShort?: string;
  lastHeartbeatAt: string;
  connectedAt: string;
  status: 'online' | 'standby';
}

export interface EcoLinkHubStatus {
  hubId: string;
  autonomousMode: '24/7-active';
  backupGuarantee: {
    fastIntervalMinutes: number;
    deepIntervalHours: number;
    lastFastCheckpointAt: string | null;
    lastDeepSnapshotAt: string | null;
    redisMirrorStatus: 'synced' | 'error' | 'not-configured';
  };
  fusedHeights: {
    mainnet: number;
    testnet: number;
  };
  liveHeights: {
    mainnet: number;
    testnet: number;
  };
  redisHubMirrorStatus: 'synced' | 'error' | 'not-configured';
  totalRegisteredNodes: number;
  onlineNodesCount: number;
  updatedAt: string;
  extensions: EcoLinkExtensionNode[];
}

interface PersistedEcoLinkHub {
  version: 1;
  hubId: string;
  updatedAt: string;
  extensions: EcoLinkExtensionNode[];
}

const HUB_FILE = path.resolve(process.cwd(), '.codetrace-data', 'eco_link_hub.json');
const MAX_EXTENSION_NODES = 60;
const ONLINE_TTL_MS = 10 * 60 * 1000;

let hubCache: PersistedEcoLinkHub | null = null;
let hubMutex: Promise<unknown> = Promise.resolve();
let lastRedisMirrorStatus: 'synced' | 'error' | 'not-configured' = 'not-configured';

function withHubLock<T>(task: () => Promise<T>): Promise<T> {
  const next = hubMutex.then(task, task);
  hubMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function sanitizeSafeOrigin(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed.slice(0, 120);
  try {
    const parsed = new URL(trimmed);
    const isLocal = parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocal)) {
      return parsed.origin;
    }
    return '';
  } catch {
    return '';
  }
}

function sanitizeGatewayPath(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return '/';
  return trimmed.replace(/[\r\n\t]/g, '').slice(0, 140);
}

function buildCoreSeedNodes(nowIso: string): EcoLinkExtensionNode[] {
  return [
    {
      nodeId: 'core-hub-serverfull',
      kind: 'hub-serverfull',
      label: 'Zentrum Full-Cloud API',
      origin: '/api',
      gatewayPath: '/api',
      runtime: 'serverfull',
      entryChannel: 'primary-web',
      connectedAt: '2026-01-01T00:00:00.000Z',
      lastHeartbeatAt: nowIso,
      status: 'online',
    },
    {
      nodeId: 'core-hub-serverless',
      kind: 'hub-serverless',
      label: 'Zentrum Serverless-Spiegel',
      origin: '/serverless/api',
      gatewayPath: '/serverless/api',
      runtime: 'serverless',
      entryChannel: 'serverless',
      connectedAt: '2026-01-01T00:00:00.000Z',
      lastHeartbeatAt: nowIso,
      status: 'online',
    },
    {
      nodeId: 'core-github-pages',
      kind: 'github-pages',
      label: 'GitHub Pages Extension',
      origin: 'https://rfof-network.github.io',
      gatewayPath: '/aAgents-are-eAIs/',
      runtime: 'static-mirror',
      entryChannel: 'github-pages',
      connectedAt: '2026-01-01T00:00:00.000Z',
      lastHeartbeatAt: nowIso,
      status: 'online',
    },
    {
      nodeId: AAGENT_SYSTEM_GATEWAY_EXTENSION.nodeId,
      kind: AAGENT_SYSTEM_GATEWAY_EXTENSION.kind,
      label: AAGENT_SYSTEM_GATEWAY_EXTENSION.label,
      origin: AAGENT_SYSTEM_GATEWAY_EXTENSION.extensionDomain,
      gatewayPath: AAGENT_SYSTEM_GATEWAY_EXTENSION.gatewayPath,
      runtime: AAGENT_SYSTEM_GATEWAY_EXTENSION.runtime,
      entryChannel: AAGENT_SYSTEM_GATEWAY_EXTENSION.entryChannel,
      connectedAt: AAGENT_SYSTEM_GATEWAY_EXTENSION.connectedAt,
      lastHeartbeatAt: nowIso,
      status: 'online',
    },
  ];
}

async function saveHub(hub: PersistedEcoLinkHub): Promise<void> {
  hubCache = hub;
  try {
    await fs.mkdir(path.dirname(HUB_FILE), { recursive: true, mode: 0o700 });
    const tmp = `${HUB_FILE}.${crypto.randomUUID().slice(0, 8)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(hub, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmp, HUB_FILE);
  } catch {
    // Keep safely in memory on read-only filesystems
  }
}

async function loadHub(): Promise<PersistedEcoLinkHub> {
  if (hubCache) return hubCache;
  const nowIso = new Date().toISOString();
  try {
    const raw = await fs.readFile(HUB_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedEcoLinkHub>;
    if (parsed && parsed.version === 1 && Array.isArray(parsed.extensions)) {
      const existingList = [...parsed.extensions];
      if (!existingList.some((n) => n.nodeId === AAGENT_SYSTEM_GATEWAY_EXTENSION.nodeId)) {
        existingList.push({
          nodeId: AAGENT_SYSTEM_GATEWAY_EXTENSION.nodeId,
          kind: AAGENT_SYSTEM_GATEWAY_EXTENSION.kind,
          label: AAGENT_SYSTEM_GATEWAY_EXTENSION.label,
          origin: AAGENT_SYSTEM_GATEWAY_EXTENSION.extensionDomain,
          gatewayPath: AAGENT_SYSTEM_GATEWAY_EXTENSION.gatewayPath,
          runtime: AAGENT_SYSTEM_GATEWAY_EXTENSION.runtime,
          entryChannel: AAGENT_SYSTEM_GATEWAY_EXTENSION.entryChannel,
          connectedAt: AAGENT_SYSTEM_GATEWAY_EXTENSION.connectedAt,
          lastHeartbeatAt: nowIso,
          status: 'online',
        });
      }
      hubCache = {
        version: 1,
        hubId: typeof parsed.hubId === 'string' && parsed.hubId ? parsed.hubId : 'rfof-eco-hub-main',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : nowIso,
        extensions: existingList,
      };
      return hubCache;
    }
  } catch {
    // Seed initial hub below
  }
  hubCache = {
    version: 1,
    hubId: 'rfof-eco-hub-main',
    updatedAt: nowIso,
    extensions: buildCoreSeedNodes(nowIso),
  };
  await saveHub(hubCache);
  return hubCache;
}

async function mirrorHubToRedis(
  summary: Record<string, unknown>,
  runtimeEnv?: Record<string, unknown>
): Promise<'synced' | 'error' | 'not-configured'> {
  const url = (getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv) || '').replace(/\/+$/, '');
  const token = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv) || '';
  if (!url || !token || !url.startsWith('https://')) {
    return 'not-configured';
  }
  try {
    const res = await fetch(`${url}/set/${encodeURIComponent('codetrace:ecolink:hub')}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(summary),
      signal: AbortSignal.timeout(3500),
    });
    return res.ok ? 'synced' : 'error';
  } catch {
    return 'error';
  }
}

export async function registerEcoLinkExtension(
  input: {
    origin: string;
    gatewayPath?: string;
    runtime: 'serverfull' | 'serverless' | 'static-mirror';
    entryChannel?: string;
    sessionId?: string;
    accountKey?: string;
    label?: string;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<EcoLinkExtensionNode> {
  const safeOrigin = sanitizeSafeOrigin(input.origin) || '/api';
  const safePath = sanitizeGatewayPath(input.gatewayPath || '/');
  const nowIso = new Date().toISOString();

  const sessionShort =
    typeof input.sessionId === 'string' && input.sessionId.trim()
      ? input.sessionId.trim().slice(0, 8)
      : undefined;
  const accountMaskId =
    typeof input.accountKey === 'string' && input.accountKey.trim()
      ? `acct_ext_${crypto
          .createHash('sha256')
          .update(`ecolink:${input.accountKey.trim().toLowerCase()}`)
          .digest('hex')
          .slice(0, 10)}`
      : undefined;

  const nodeId = `ext_${crypto
    .createHash('sha256')
    .update(`${safeOrigin}|${safePath}|${input.runtime}`)
    .digest('hex')
    .slice(0, 12)}`;

  const kind: EcoLinkNodeKind = safePath.includes('/api/session-gateway/')
    ? 'session-gateway'
    : safeOrigin.includes('github.io')
    ? 'github-pages'
    : 'login-extension';

  const nodeLabel =
    input.label?.trim().slice(0, 64) ||
    (kind === 'session-gateway'
      ? `Session-Gateway ${sessionShort || nodeId.slice(-6)}`
      : kind === 'github-pages'
      ? 'GitHub Pages Extension'
      : `Login-Extension (${input.entryChannel || input.runtime})`);

  const savedNode = await withHubLock(async () => {
    const hub = await loadHub();
    const existingIdx = hub.extensions.findIndex((n) => n.nodeId === nodeId);
    const node: EcoLinkExtensionNode = {
      nodeId,
      kind,
      label: nodeLabel,
      origin: safeOrigin,
      gatewayPath: safePath,
      runtime: input.runtime,
      entryChannel: input.entryChannel?.trim().slice(0, 40) || undefined,
      accountMaskId,
      sessionIdShort: sessionShort,
      connectedAt: existingIdx >= 0 ? hub.extensions[existingIdx].connectedAt : nowIso,
      lastHeartbeatAt: nowIso,
      status: 'online',
    };

    const next = [...hub.extensions];
    if (existingIdx >= 0) {
      next[existingIdx] = node;
    } else {
      next.push(node);
    }

    // Always keep core hub nodes + newest extension nodes
    const core = next.filter((n) => n.nodeId.startsWith('core-'));
    const extras = next
      .filter((n) => !n.nodeId.startsWith('core-'))
      .sort((a, b) => Date.parse(b.lastHeartbeatAt) - Date.parse(a.lastHeartbeatAt))
      .slice(0, MAX_EXTENSION_NODES);

    hub.extensions = [...core, ...extras];
    hub.updatedAt = nowIso;
    await saveHub(hub);
    return node;
  });

  void mirrorHubToRedis(
    {
      hubId: 'rfof-eco-hub-main',
      updatedAt: nowIso,
      latestNodeId: savedNode.nodeId,
      totalNodes: hubCache?.extensions.length ?? 0,
    },
    runtimeEnv
  ).then((st) => {
    lastRedisMirrorStatus = st;
  });

  return savedNode;
}

export async function getEcoLinkHubStatus(
  runtimeEnv?: Record<string, unknown>
): Promise<EcoLinkHubStatus> {
  const [hub, mainLive, testLive, backup] = await Promise.all([
    loadHub(),
    getChainLedgerStatus(runtimeEnv, 'mainnet'),
    getChainLedgerStatus(runtimeEnv, 'testnet'),
    getChainBackupGuaranteeStatus(),
  ]);

  const fusion = await getFusionHeights({
    mainnet: mainLive.blockHeight,
    testnet: testLive.blockHeight,
  });

  const now = Date.now();
  const extensions: EcoLinkExtensionNode[] = hub.extensions.map((node) => {
    const isCore = node.nodeId.startsWith('core-');
    const ageMs = now - Date.parse(node.lastHeartbeatAt);
    return {
      ...node,
      status: isCore || (Number.isFinite(ageMs) && ageMs <= ONLINE_TTL_MS) ? 'online' : 'standby',
    };
  });

  return {
    hubId: hub.hubId,
    autonomousMode: '24/7-active',
    backupGuarantee: {
      fastIntervalMinutes: backup.fastIntervalMinutes,
      deepIntervalHours: backup.deepIntervalHours,
      lastFastCheckpointAt: backup.lastFastCheckpointAt,
      lastDeepSnapshotAt: backup.lastDeepSnapshotAt,
      redisMirrorStatus: backup.redisMirrorStatus,
    },
    fusedHeights: {
      mainnet: fusion.mainnet.unifiedGlobalHeight,
      testnet: fusion.testnet.unifiedGlobalHeight,
    },
    liveHeights: {
      mainnet: mainLive.blockHeight,
      testnet: testLive.blockHeight,
    },
    redisHubMirrorStatus: lastRedisMirrorStatus,
    totalRegisteredNodes: extensions.length,
    onlineNodesCount: extensions.filter((n) => n.status === 'online').length,
    updatedAt: hub.updatedAt,
    extensions,
  };
}

export async function pulseEcoLinkHub(runtimeEnv?: Record<string, unknown>): Promise<void> {
  const nowIso = new Date().toISOString();
  await withHubLock(async () => {
    const hub = await loadHub();
    let changed = false;
    for (const node of hub.extensions) {
      if (
        node.nodeId === 'core-hub-serverfull' ||
        node.nodeId === 'core-hub-serverless' ||
        node.nodeId === AAGENT_SYSTEM_GATEWAY_EXTENSION.nodeId
      ) {
        node.lastHeartbeatAt = nowIso;
        node.status = 'online';
        changed = true;
      }
    }
    if (changed) {
      hub.updatedAt = nowIso;
      await saveHub(hub);
    }
  });
  lastRedisMirrorStatus = await mirrorHubToRedis(
    {
      hubId: 'rfof-eco-hub-main',
      updatedAt: nowIso,
      autonomousMode: '24/7-active',
      nodesCount: hubCache?.extensions.length ?? 0,
    },
    runtimeEnv
  );
}
