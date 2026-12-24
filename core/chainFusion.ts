import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PUBLIC_GLOBAL_SNAPSHOT } from '../src/data/publicGlobalSnapshot.ts';
import type { ChainBlock, ChainNetworkId } from '../src/types/scanner.ts';
import { getChainLedgerStatus } from './authStore.ts';
import { getEnv } from './env.ts';
import {
  getMaskedRuntimeIdentity,
  type MaskedRuntimeIdentitySummary,
} from './systemSealedVault.ts';

export interface FusionSourceSummary {
  id: 'live-runtime' | 'snapshot-anchor' | 'fusion-archive' | 'redis-mirror';
  label: string;
  blockHeight: number;
  blockCount: number;
  status: 'active' | 'synced' | 'empty' | 'snapshot';
  lastTimestamp?: string;
  detail: string;
}

export interface ChainFusionNetworkReport {
  network: ChainNetworkId;
  unifiedGlobalHeight: number;
  liveHeight: number;
  snapshotHeight: number;
  archiveHeight: number;
  uniqueRealBlocks: number;
  knownGapRanges: Array<[number, number]>;
  sources: FusionSourceSummary[];
}

export interface ChainFusionStatusResponse {
  network: ChainNetworkId;
  report: ChainFusionNetworkReport;
  maskedIdentity: MaskedRuntimeIdentitySummary;
  fusionUpdatedAt: string;
  runtime: 'serverfull' | 'serverless';
}

interface PersistedFusionArchive {
  version: 1;
  updatedAt: string;
  mainnet: ChainBlock[];
  testnet: ChainBlock[];
}

const ARCHIVE_FILE = path.resolve(process.cwd(), '.codetrace-data', 'fusion_archive.json');
let memoryArchive: PersistedFusionArchive | null = null;
let archiveMutex: Promise<unknown> = Promise.resolve();

function withArchiveLock<T>(task: () => Promise<T>): Promise<T> {
  const next = archiveMutex.then(task, task);
  archiveMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

async function loadFusionArchive(): Promise<PersistedFusionArchive> {
  if (memoryArchive) return memoryArchive;
  try {
    const raw = await fs.readFile(ARCHIVE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedFusionArchive>;
    memoryArchive = {
      version: 1,
      updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      mainnet: Array.isArray(parsed.mainnet) ? parsed.mainnet : [],
      testnet: Array.isArray(parsed.testnet) ? parsed.testnet : [],
    };
  } catch {
    memoryArchive = {
      version: 1,
      updatedAt: new Date().toISOString(),
      mainnet: [],
      testnet: [],
    };
  }
  return memoryArchive;
}

async function saveFusionArchive(archive: PersistedFusionArchive): Promise<void> {
  memoryArchive = archive;
  try {
    await fs.mkdir(path.dirname(ARCHIVE_FILE), { recursive: true, mode: 0o700 });
    const tmp = `${ARCHIVE_FILE}.${crypto.randomUUID().slice(0, 8)}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(archive), { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmp, ARCHIVE_FILE);
  } catch {
    // Keep safely in memory on read-only filesystems
  }
}

function isValidChainBlockShape(raw: unknown): raw is ChainBlock {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Record<string, unknown>;
  return (
    typeof obj.index === 'number' &&
    Number.isInteger(obj.index) &&
    obj.index >= 0 &&
    typeof obj.blockHash === 'string' &&
    obj.blockHash.trim().length >= 16 &&
    typeof obj.prevHash === 'string' &&
    typeof obj.timestamp === 'string'
  );
}

function computeGapRanges(indices: Set<number>, maxHeight: number): Array<[number, number]> {
  if (maxHeight <= 0 || indices.size === 0) return [];
  const gaps: Array<[number, number]> = [];
  let gapStart: number | null = null;
  for (let i = 0; i < maxHeight; i += 1) {
    if (!indices.has(i)) {
      if (gapStart === null) gapStart = i;
    } else if (gapStart !== null) {
      gaps.push([gapStart, i - 1]);
      gapStart = null;
    }
  }
  if (gapStart !== null) {
    gaps.push([gapStart, maxHeight - 1]);
  }
  return gaps;
}

async function checkRedisKeySummary(
  network: ChainNetworkId,
  runtimeEnv?: Record<string, unknown>
): Promise<FusionSourceSummary> {
  const url = (getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv) || '').replace(/\/+$/, '');
  const token = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv) || '';
  if (!url || !token) {
    return {
      id: 'redis-mirror',
      label: 'Shared Redis (Masked)',
      blockHeight: 0,
      blockCount: 0,
      status: 'empty',
      detail: 'Nutzt aktuell lokale System-Versiegelung.',
    };
  }
  const key =
    network === 'testnet' ? 'codetrace:blockchain:testnet:blocks' : 'codetrace:blockchain:blocks';
  try {
    const res = await fetch(`${url}/strlen/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) {
      return {
        id: 'redis-mirror',
        label: 'Shared Redis (Masked)',
        blockHeight: 0,
        blockCount: 0,
        status: 'empty',
        detail: `Redis-Antwortstatus HTTP ${res.status} (maskierte Kennung aktiv).`,
      };
    }
    const json = (await res.json()) as { result?: number };
    const byteLen = typeof json.result === 'number' ? json.result : 0;
    return {
      id: 'redis-mirror',
      label: 'Shared Redis (Masked)',
      blockHeight: 0,
      blockCount: byteLen > 0 ? 1 : 0,
      status: byteLen > 0 ? 'active' : 'empty',
      detail:
        byteLen > 0
          ? `Redis-Key vorhanden (${byteLen} Bytes, maskiert).`
          : 'Redis ist verbunden, enthält aktuell 0 Blöcke unter diesem Key.',
    };
  } catch {
    return {
      id: 'redis-mirror',
      label: 'Shared Redis (Masked)',
      blockHeight: 0,
      blockCount: 0,
      status: 'empty',
      detail: 'Redis momentan nicht erreichbar (lokaler Speicher aktiv).',
    };
  }
}

export async function getChainFusionStatus(
  network: ChainNetworkId,
  runtime: 'serverfull' | 'serverless',
  runtimeEnv?: Record<string, unknown>
): Promise<ChainFusionStatusResponse> {
  const [liveStatus, archive, maskedIdentity, redisSource] = await Promise.all([
    getChainLedgerStatus(runtimeEnv, network),
    loadFusionArchive(),
    getMaskedRuntimeIdentity(runtimeEnv),
    checkRedisKeySummary(network, runtimeEnv),
  ]);

  const snapChain =
    network === 'testnet'
      ? PUBLIC_GLOBAL_SNAPSHOT.testnetChain
      : PUBLIC_GLOBAL_SNAPSHOT.mainnetChain;
  const archiveBlocks = network === 'testnet' ? archive.testnet : archive.mainnet;

  const uniqueHashes = new Set<string>();
  const uniqueIndices = new Set<number>();

  // Note: liveStatus.blocks has the latest 80; indices 0..liveStatus.blockHeight-1 exist contiguously on live
  for (let i = 0; i < liveStatus.blockHeight; i += 1) {
    uniqueIndices.add(i);
  }
  for (const blk of liveStatus.foundationBlocks || []) {
    if (blk?.blockHash) uniqueHashes.add(blk.blockHash);
    if (typeof blk?.index === 'number') uniqueIndices.add(blk.index);
  }
  for (const blk of liveStatus.blocks || []) {
    if (blk?.blockHash) uniqueHashes.add(blk.blockHash);
    if (typeof blk?.index === 'number') uniqueIndices.add(blk.index);
  }

  for (const blk of snapChain.foundationBlocks || []) {
    if (blk?.blockHash) uniqueHashes.add(blk.blockHash);
    if (typeof blk?.index === 'number') uniqueIndices.add(blk.index);
  }
  for (const blk of snapChain.blocks || []) {
    if (blk?.blockHash) uniqueHashes.add(blk.blockHash);
    if (typeof blk?.index === 'number') uniqueIndices.add(blk.index);
  }

  let archiveMaxIndex = -1;
  let archiveLastTs: string | undefined;
  for (const blk of archiveBlocks) {
    if (blk?.blockHash) uniqueHashes.add(blk.blockHash);
    if (typeof blk?.index === 'number') {
      uniqueIndices.add(blk.index);
      if (blk.index > archiveMaxIndex) {
        archiveMaxIndex = blk.index;
        archiveLastTs = blk.timestamp;
      }
    }
  }

  const liveHeight = liveStatus.blockHeight;
  const snapshotHeight = snapChain.blockHeight;
  const archiveHeight = archiveMaxIndex >= 0 ? archiveMaxIndex + 1 : 0;
  const unifiedGlobalHeight = computeUnifiedGlobalHeight(liveHeight, snapshotHeight, archiveHeight);

  const knownGapRanges = computeGapRanges(
    uniqueIndices,
    Math.max(liveHeight, snapshotHeight, archiveHeight)
  );

  const sources: FusionSourceSummary[] = [
    {
      id: 'live-runtime',
      label: 'Laufender Server (Live)',
      blockHeight: liveHeight,
      blockCount: liveHeight,
      status: 'active',
      lastTimestamp: liveStatus.blocks?.[0]?.timestamp,
      detail: `Verifizierte Live-Kette #0..#${Math.max(0, liveHeight - 1)} (${runtime}).`,
    },
    {
      id: 'snapshot-anchor',
      label: 'Global-Snapshot (19.12.)',
      blockHeight: snapshotHeight,
      blockCount: (snapChain.foundationBlocks?.length || 0) + (snapChain.blocks?.length || 0),
      status: 'snapshot',
      lastTimestamp: PUBLIC_GLOBAL_SNAPSHOT.capturedAt,
      detail: `Echte Sicherungsblöcke #0..#5 und Tail bis #${Math.max(0, snapshotHeight - 1)}.`,
    },
    {
      id: 'fusion-archive',
      label: 'Importiertes Fusions-Archiv',
      blockHeight: archiveHeight,
      blockCount: archiveBlocks.length,
      status: archiveBlocks.length > 0 ? 'synced' : 'empty',
      lastTimestamp: archiveLastTs,
      detail:
        archiveBlocks.length > 0
          ? `${archiveBlocks.length} echte externe/Browser-Blöcke dauerhaft fusioniert.`
          : 'Bereit für Browser-Mirror- oder JSON-Backup-Import.',
    },
    redisSource,
  ];

  return {
    network,
    report: {
      network,
      unifiedGlobalHeight,
      liveHeight,
      snapshotHeight,
      archiveHeight,
      uniqueRealBlocks: Math.max(uniqueHashes.size, liveHeight),
      knownGapRanges,
      sources,
    },
    maskedIdentity,
    fusionUpdatedAt: archive.updatedAt,
    runtime,
  };
}

export async function importExternalBlocksIntoFusionArchive(
  params: {
    network: ChainNetworkId;
    blocks: unknown[];
    runtime: 'serverfull' | 'serverless';
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  importedCount: number;
  skippedDuplicateCount: number;
  invalidCount: number;
  status: ChainFusionStatusResponse;
}> {
  const archive = await loadFusionArchive();
  const targetList = params.network === 'testnet' ? archive.testnet : archive.mainnet;
  const knownHashes = new Set(targetList.map((b) => b.blockHash));

  let importedCount = 0;
  let skippedDuplicateCount = 0;
  let invalidCount = 0;

  for (const raw of params.blocks.slice(0, 10_000)) {
    if (!isValidChainBlockShape(raw)) {
      invalidCount += 1;
      continue;
    }
    const cleanHash = raw.blockHash.trim();
    if (knownHashes.has(cleanHash)) {
      skippedDuplicateCount += 1;
      continue;
    }
    targetList.push({
      ...raw,
      network: params.network,
    });
    knownHashes.add(cleanHash);
    importedCount += 1;
  }

  if (importedCount > 0) {
    targetList.sort((a, b) => a.index - b.index);
    archive.updatedAt = new Date().toISOString();
    await saveFusionArchive(archive);
  }

  const status = await getChainFusionStatus(params.network, params.runtime, runtimeEnv);
  return {
    importedCount,
    skippedDuplicateCount,
    invalidCount,
    status,
  };
}

function computeUnifiedGlobalHeight(
  liveHeight: number,
  snapshotHeight: number,
  archiveHeight: number
): number {
  const newLiveBlocksBeyondFoundation = Math.max(0, liveHeight - 6);
  if (liveHeight < snapshotHeight) {
    // Add newly mined live autonomous blocks (#6..#N) on top of historical snapshot without double-counting #0..#5
    return Math.max(archiveHeight, snapshotHeight + newLiveBlocksBeyondFoundation);
  }
  return Math.max(liveHeight, snapshotHeight, archiveHeight);
}

export async function getFusionHeights(liveHeights: {
  mainnet: number;
  testnet: number;
}): Promise<{
  mainnet: { unifiedGlobalHeight: number; liveHeight: number; snapshotHeight: number; archiveHeight: number };
  testnet: { unifiedGlobalHeight: number; liveHeight: number; snapshotHeight: number; archiveHeight: number };
}> {
  const archive = await loadFusionArchive();
  const compute = (net: ChainNetworkId, liveHeight: number) => {
    const snapHeight =
      net === 'testnet'
        ? PUBLIC_GLOBAL_SNAPSHOT.testnetChain.blockHeight
        : PUBLIC_GLOBAL_SNAPSHOT.mainnetChain.blockHeight;
    const archList = net === 'testnet' ? archive.testnet : archive.mainnet;
    let archMax = -1;
    for (const b of archList) {
      if (typeof b?.index === 'number' && b.index > archMax) archMax = b.index;
    }
    const archiveHeight = archMax >= 0 ? archMax + 1 : 0;
    return {
      unifiedGlobalHeight: computeUnifiedGlobalHeight(liveHeight, snapHeight, archiveHeight),
      liveHeight,
      snapshotHeight: snapHeight,
      archiveHeight,
    };
  };
  return {
    mainnet: compute('mainnet', liveHeights.mainnet),
    testnet: compute('testnet', liveHeights.testnet),
  };
}

export async function getFusedTimelineBlocks(
  network: ChainNetworkId,
  liveBlocks: ChainBlock[]
): Promise<ChainBlock[]> {
  // Always surface the actively ticking live blocks so the chart timeline visibly grows every 12–18s
  if (liveBlocks.length > 0) {
    return [...liveBlocks].sort((a, b) => a.index - b.index).slice(-24);
  }
  const snapChain =
    network === 'testnet'
      ? PUBLIC_GLOBAL_SNAPSHOT.testnetChain
      : PUBLIC_GLOBAL_SNAPSHOT.mainnetChain;
  return [...(snapChain.blocks || [])].sort((a, b) => a.index - b.index).slice(-24);
}

