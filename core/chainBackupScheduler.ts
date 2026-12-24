import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PUBLIC_GLOBAL_SNAPSHOT } from '../src/data/publicGlobalSnapshot.ts';
import type { ChainBlock } from '../src/types/scanner.ts';
import { getChainLedgerStatus } from './authStore.ts';
import { getEnv } from './env.ts';
import { importExternalBlocksIntoFusionArchive } from './chainFusion.ts';
import { getGatewayArchiveIndex } from './gatewayArchive.ts';

export const LIVE_SAVE_INTERVAL_MS = 2 * 1000; // Every 2 seconds
export const FAST_BACKUP_INTERVAL_MS = 2 * 60 * 1000; // Every 2 minutes
export const DEEP_BACKUP_INTERVAL_MS = 6 * 60 * 60 * 1000; // Every 6 hours
const MAX_ROLLING_DEEP_SNAPSHOTS = 28; // 7 days * 4 snapshots/day

export interface BackupRunRecord {
  tier: '2s-live-save' | '2m-checkpoint' | '6h-snapshot' | 'boot-recovery';
  timestamp: string;
  mainnetRecovered: number;
  testnetRecovered: number;
  mainnetLiveHeight: number;
  testnetLiveHeight: number;
  mainnetFusedUnique: number;
  testnetFusedUnique: number;
  redisStatus: 'synced' | 'error' | 'not-configured';
  fileName: string;
}

export interface ChainBackupGuaranteeStatus {
  enabled: true;
  liveIntervalSeconds: 2;
  fastIntervalMinutes: 2;
  deepIntervalHours: 6;
  lastLiveSaveAt: string | null;
  nextLiveSaveAt: string;
  liveSaveCount: number;
  lastLiveHeights: {
    mainnet: number;
    testnet: number;
  };
  lastFastCheckpointAt: string | null;
  nextFastCheckpointAt: string;
  lastDeepSnapshotAt: string | null;
  nextDeepSnapshotAt: string;
  rollingSnapshotsCount: number;
  unlimitedHistoryEnabled: true;
  gatewayArchiveCount: number;
  gatewayArchiveSegments: number;
  totalRecoveredFromSnapshot: {
    mainnet: number;
    testnet: number;
  };
  redisMirrorStatus: 'synced' | 'error' | 'not-configured';
  recentRuns: BackupRunRecord[];
}

interface PersistedBackupState {
  version: 1;
  lastLiveSaveAt: string | null;
  liveSaveCount: number;
  lastLiveHeights: {
    mainnet: number;
    testnet: number;
  };
  lastFastCheckpointAt: string | null;
  lastDeepSnapshotAt: string | null;
  totalRecoveredFromSnapshot: {
    mainnet: number;
    testnet: number;
  };
  redisMirrorStatus: 'synced' | 'error' | 'not-configured';
  recentRuns: BackupRunRecord[];
}

const DATA_DIR = path.resolve(process.cwd(), '.codetrace-data');
const BACKUPS_DIR = path.resolve(DATA_DIR, 'backups');
const LIVE_SAVE_FILE = path.resolve(BACKUPS_DIR, 'live_2s_latest.json');
const CHECKPOINT_FILE = path.resolve(BACKUPS_DIR, 'checkpoint_latest.json');
const STATE_FILE = path.resolve(BACKUPS_DIR, 'backup_state.json');
const SNAPSHOT_MANIFEST_FILE = path.resolve(BACKUPS_DIR, 'snapshots_history.jsonl');

let stateCache: PersistedBackupState | null = null;
let started = false;
let runningPromise: Promise<BackupRunRecord> | null = null;
let liveSaveInFlight = false;
let lastArchivedLiveHeights: { mainnet: number; testnet: number } = { mainnet: -1, testnet: -1 };

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${crypto.randomUUID().slice(0, 8)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmp, filePath);
}

async function loadState(): Promise<PersistedBackupState> {
  if (stateCache) return stateCache;
  try {
    const raw = await fs.readFile(STATE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedBackupState>;
    stateCache = {
      version: 1,
      lastLiveSaveAt:
        typeof parsed.lastLiveSaveAt === 'string' ? parsed.lastLiveSaveAt : null,
      liveSaveCount:
        typeof parsed.liveSaveCount === 'number' && Number.isFinite(parsed.liveSaveCount)
          ? parsed.liveSaveCount
          : 0,
      lastLiveHeights: {
        mainnet: parsed.lastLiveHeights?.mainnet ?? 0,
        testnet: parsed.lastLiveHeights?.testnet ?? 0,
      },
      lastFastCheckpointAt:
        typeof parsed.lastFastCheckpointAt === 'string' ? parsed.lastFastCheckpointAt : null,
      lastDeepSnapshotAt:
        typeof parsed.lastDeepSnapshotAt === 'string' ? parsed.lastDeepSnapshotAt : null,
      totalRecoveredFromSnapshot: {
        mainnet: parsed.totalRecoveredFromSnapshot?.mainnet ?? 0,
        testnet: parsed.totalRecoveredFromSnapshot?.testnet ?? 0,
      },
      redisMirrorStatus:
        parsed.redisMirrorStatus === 'synced' || parsed.redisMirrorStatus === 'error'
          ? parsed.redisMirrorStatus
          : 'not-configured',
      recentRuns: Array.isArray(parsed.recentRuns) ? parsed.recentRuns.slice(0, 20) : [],
    };
  } catch {
    stateCache = {
      version: 1,
      lastLiveSaveAt: null,
      liveSaveCount: 0,
      lastLiveHeights: { mainnet: 0, testnet: 0 },
      lastFastCheckpointAt: null,
      lastDeepSnapshotAt: null,
      totalRecoveredFromSnapshot: { mainnet: 0, testnet: 0 },
      redisMirrorStatus: 'not-configured',
      recentRuns: [],
    };
  }
  return stateCache;
}

async function trySyncBackupMetaToRedis(
  payload: Record<string, unknown>,
  runtimeEnv?: Record<string, unknown>
): Promise<'synced' | 'error' | 'not-configured'> {
  const url = (getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv) || '').replace(/\/+$/, '');
  const token = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv) || '';
  if (!url || !token || !url.startsWith('https://')) {
    return 'not-configured';
  }
  try {
    const res = await fetch(`${url}/set/${encodeURIComponent('codetrace:backup:latest-meta')}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(4000),
    });
    return res.ok ? 'synced' : 'error';
  } catch {
    return 'error';
  }
}

async function pruneOldDeepSnapshots(): Promise<number> {
  try {
    await fs.mkdir(BACKUPS_DIR, { recursive: true, mode: 0o700 });
    const entries = await fs.readdir(BACKUPS_DIR);
    const snapshots = entries
      .filter((name) => name.startsWith('snapshot_') && name.endsWith('.json'))
      .sort();
    while (snapshots.length > MAX_ROLLING_DEEP_SNAPSHOTS) {
      const oldest = snapshots.shift();
      if (oldest) {
        await fs.unlink(path.resolve(BACKUPS_DIR, oldest)).catch(() => {});
      }
    }
    return snapshots.length;
  } catch {
    return 0;
  }
}

function collectSnapshotBlocks(network: 'mainnet' | 'testnet'): ChainBlock[] {
  const snap =
    network === 'testnet'
      ? PUBLIC_GLOBAL_SNAPSHOT.testnetChain
      : PUBLIC_GLOBAL_SNAPSHOT.mainnetChain;
  const out: ChainBlock[] = [];
  const seen = new Set<string>();
  for (const blk of [...(snap.foundationBlocks || []), ...(snap.blocks || [])]) {
    if (blk?.blockHash && !seen.has(blk.blockHash)) {
      seen.add(blk.blockHash);
      out.push(blk);
    }
  }
  return out;
}

export async function runChainBackupCycle(
  tier: '2m-checkpoint' | '6h-snapshot' | 'boot-recovery',
  runtimeEnv?: Record<string, unknown>
): Promise<BackupRunRecord> {
  if (runningPromise) return runningPromise;
  runningPromise = (async () => {
    try {
      const state = await loadState();
      const nowIso = new Date().toISOString();

      // 1. Always preserve every real recoverable snapshot block in the persistent fusion archive (append-only)
      const mainSnapImport = await importExternalBlocksIntoFusionArchive(
        {
          network: 'mainnet',
          blocks: collectSnapshotBlocks('mainnet'),
          runtime: 'serverfull',
        },
        runtimeEnv
      );
      const testSnapImport = await importExternalBlocksIntoFusionArchive(
        {
          network: 'testnet',
          blocks: collectSnapshotBlocks('testnet'),
          runtime: 'serverfull',
        },
        runtimeEnv
      );
      const [mainLive, testLive] = await Promise.all([
        getChainLedgerStatus(runtimeEnv, 'mainnet'),
        getChainLedgerStatus(runtimeEnv, 'testnet'),
      ]);

      // 2. Also persist latest live blocks into the fusion archive so nothing ever disappears
      await importExternalBlocksIntoFusionArchive(
        {
          network: 'mainnet',
          blocks: [...(mainLive.foundationBlocks || []), ...(mainLive.blocks || [])],
          runtime: 'serverfull',
        },
        runtimeEnv
      );
      await importExternalBlocksIntoFusionArchive(
        {
          network: 'testnet',
          blocks: [...(testLive.foundationBlocks || []), ...(testLive.blocks || [])],
          runtime: 'serverfull',
        },
        runtimeEnv
      );

      state.totalRecoveredFromSnapshot.mainnet += mainSnapImport.importedCount;
      state.totalRecoveredFromSnapshot.testnet += testSnapImport.importedCount;

      const snapshotPayload = {
        version: 1,
        tier,
        createdAt: nowIso,
        mainnet: {
          liveHeight: mainLive.blockHeight,
          unifiedGlobalHeight: mainSnapImport.status.report.unifiedGlobalHeight,
          uniqueRealBlocks: mainSnapImport.status.report.uniqueRealBlocks,
          foundationBlocks: mainLive.foundationBlocks || [],
          recentBlocks: mainLive.blocks || [],
        },
        testnet: {
          liveHeight: testLive.blockHeight,
          unifiedGlobalHeight: testSnapImport.status.report.unifiedGlobalHeight,
          uniqueRealBlocks: testSnapImport.status.report.uniqueRealBlocks,
          foundationBlocks: testLive.foundationBlocks || [],
          recentBlocks: testLive.blocks || [],
        },
      };

      // 3. Atomic 2-minute checkpoint write
      await atomicWriteJson(CHECKPOINT_FILE, snapshotPayload).catch(() => {});

      // 4. Atomic 6-hour rolling deep snapshot write (and on boot if no 6h snapshot exists yet)
      let fileName = 'checkpoint_latest.json';
      const shouldWriteDeep = tier === '6h-snapshot' || tier === 'boot-recovery' || !state.lastDeepSnapshotAt;
      if (shouldWriteDeep) {
        const stamp = nowIso.replace(/[:.]/g, '-');
        fileName = `snapshot_${stamp}.json`;
        await atomicWriteJson(path.resolve(BACKUPS_DIR, fileName), snapshotPayload).catch(() => {});
        // Append permanent ledger record of every snapshot ever created (unbounded history)
        await fs.mkdir(BACKUPS_DIR, { recursive: true, mode: 0o700 }).catch(() => {});
        const manifestEntry = {
          tier,
          fileName,
          createdAt: nowIso,
          mainnetLiveHeight: mainLive.blockHeight,
          mainnetUnifiedHeight: mainSnapImport.status.report.unifiedGlobalHeight,
          testnetLiveHeight: testLive.blockHeight,
          testnetUnifiedHeight: testSnapImport.status.report.unifiedGlobalHeight,
        };
        await fs
          .appendFile(SNAPSHOT_MANIFEST_FILE, `${JSON.stringify(manifestEntry)}\n`, {
            encoding: 'utf8',
            mode: 0o600,
          })
          .catch(() => {});
        state.lastDeepSnapshotAt = nowIso;
        await pruneOldDeepSnapshots();
      }
      state.lastFastCheckpointAt = nowIso;
      const gwIndex = await getGatewayArchiveIndex().catch(() => null);

      // 5. Mirror compact backup metadata to Redis (never leaks URL/token)
      const redisStatus = await trySyncBackupMetaToRedis(
        {
          tier,
          createdAt: nowIso,
          mainnetLiveHeight: mainLive.blockHeight,
          mainnetUnifiedHeight: mainSnapImport.status.report.unifiedGlobalHeight,
          testnetLiveHeight: testLive.blockHeight,
          testnetUnifiedHeight: testSnapImport.status.report.unifiedGlobalHeight,
          gatewayArchiveCount: gwIndex?.totalCount ?? 0,
          gatewayArchiveSegments: gwIndex?.segmentsCount ?? 0,
          unlimitedHistoryEnabled: true,
        },
        runtimeEnv
      );
      state.redisMirrorStatus = redisStatus;

      const record: BackupRunRecord = {
        tier,
        timestamp: nowIso,
        mainnetRecovered: mainSnapImport.importedCount,
        testnetRecovered: testSnapImport.importedCount,
        mainnetLiveHeight: mainLive.blockHeight,
        testnetLiveHeight: testLive.blockHeight,
        mainnetFusedUnique: mainSnapImport.status.report.uniqueRealBlocks,
        testnetFusedUnique: testSnapImport.status.report.uniqueRealBlocks,
        redisStatus,
        fileName,
      };
      state.recentRuns = [record, ...state.recentRuns].slice(0, 20);
      await atomicWriteJson(STATE_FILE, state).catch(() => {});
      return record;
    } finally {
      runningPromise = null;
    }
  })();
  return runningPromise;
}

export async function runLiveTwoSecondSave(
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  if (liveSaveInFlight) return;
  liveSaveInFlight = true;
  try {
    const state = await loadState();
    const nowIso = new Date().toISOString();
    const [mainLive, testLive] = await Promise.all([
      getChainLedgerStatus(runtimeEnv, 'mainnet'),
      getChainLedgerStatus(runtimeEnv, 'testnet'),
    ]);

    const mainChanged = mainLive.blockHeight > lastArchivedLiveHeights.mainnet;
    const testChanged = testLive.blockHeight > lastArchivedLiveHeights.testnet;

    if (mainChanged) {
      await importExternalBlocksIntoFusionArchive(
        {
          network: 'mainnet',
          blocks: [...(mainLive.foundationBlocks || []), ...(mainLive.blocks || [])],
          runtime: 'serverfull',
        },
        runtimeEnv
      );
      lastArchivedLiveHeights.mainnet = mainLive.blockHeight;
    }

    if (testChanged) {
      await importExternalBlocksIntoFusionArchive(
        {
          network: 'testnet',
          blocks: [...(testLive.foundationBlocks || []), ...(testLive.blocks || [])],
          runtime: 'serverfull',
        },
        runtimeEnv
      );
      lastArchivedLiveHeights.testnet = testLive.blockHeight;
    }

    state.lastLiveSaveAt = nowIso;
    state.liveSaveCount += 1;
    state.lastLiveHeights = {
      mainnet: mainLive.blockHeight,
      testnet: testLive.blockHeight,
    };

    const livePayload = {
      version: 1,
      tier: '2s-live-save',
      savedAt: nowIso,
      saveCount: state.liveSaveCount,
      mainnet: {
        liveHeight: mainLive.blockHeight,
        lastBlockHash:
          mainLive.blocks?.[mainLive.blocks.length - 1]?.blockHash ?? null,
        lastBlockTimestamp:
          mainLive.blocks?.[mainLive.blocks.length - 1]?.timestamp ?? null,
        foundationBlocks: mainLive.foundationBlocks || [],
        recentBlocks: mainLive.blocks || [],
      },
      testnet: {
        liveHeight: testLive.blockHeight,
        lastBlockHash:
          testLive.blocks?.[testLive.blocks.length - 1]?.blockHash ?? null,
        lastBlockTimestamp:
          testLive.blocks?.[testLive.blocks.length - 1]?.timestamp ?? null,
        foundationBlocks: testLive.foundationBlocks || [],
        recentBlocks: testLive.blocks || [],
      },
    };

    await atomicWriteJson(LIVE_SAVE_FILE, livePayload).catch(() => {});

    // Persist state counter on every new block or every 30th save (~60s)
    if (mainChanged || testChanged || state.liveSaveCount % 30 === 0) {
      await atomicWriteJson(STATE_FILE, state).catch(() => {});
    }
  } finally {
    liveSaveInFlight = false;
  }
}

export async function getChainBackupGuaranteeStatus(): Promise<ChainBackupGuaranteeStatus> {
  const [state, rollingSnapshotsCount, gwIndex] = await Promise.all([
    loadState(),
    pruneOldDeepSnapshots(),
    getGatewayArchiveIndex().catch(() => null),
  ]);
  const now = Date.now();
  const lastLiveMs = state.lastLiveSaveAt ? Date.parse(state.lastLiveSaveAt) : now;
  const lastFastMs = state.lastFastCheckpointAt ? Date.parse(state.lastFastCheckpointAt) : now;
  const lastDeepMs = state.lastDeepSnapshotAt ? Date.parse(state.lastDeepSnapshotAt) : now;

  return {
    enabled: true,
    liveIntervalSeconds: 2,
    fastIntervalMinutes: 2,
    deepIntervalHours: 6,
    lastLiveSaveAt: state.lastLiveSaveAt,
    nextLiveSaveAt: new Date(lastLiveMs + LIVE_SAVE_INTERVAL_MS).toISOString(),
    liveSaveCount: state.liveSaveCount,
    lastLiveHeights: state.lastLiveHeights,
    lastFastCheckpointAt: state.lastFastCheckpointAt,
    nextFastCheckpointAt: new Date(lastFastMs + FAST_BACKUP_INTERVAL_MS).toISOString(),
    lastDeepSnapshotAt: state.lastDeepSnapshotAt,
    nextDeepSnapshotAt: new Date(lastDeepMs + DEEP_BACKUP_INTERVAL_MS).toISOString(),
    rollingSnapshotsCount,
    unlimitedHistoryEnabled: true,
    gatewayArchiveCount: gwIndex?.totalCount ?? 0,
    gatewayArchiveSegments: gwIndex?.segmentsCount ?? 0,
    totalRecoveredFromSnapshot: state.totalRecoveredFromSnapshot,
    redisMirrorStatus: state.redisMirrorStatus,
    recentRuns: state.recentRuns.slice(0, 8),
  };
}

export function startChainBackupScheduler(): void {
  if (started) return;
  started = true;

  // Immediate boot recovery + initial checkpoint & 6h snapshot + immediate 2s live save
  void runChainBackupCycle('boot-recovery').catch(() => {});
  void runLiveTwoSecondSave().catch(() => {});

  const liveTimer = setInterval(() => {
    void runLiveTwoSecondSave().catch(() => {});
  }, LIVE_SAVE_INTERVAL_MS);
  if (typeof liveTimer.unref === 'function') {
    liveTimer.unref();
  }

  const fastTimer = setInterval(() => {
    void runChainBackupCycle('2m-checkpoint').catch(() => {});
  }, FAST_BACKUP_INTERVAL_MS);
  if (typeof fastTimer.unref === 'function') {
    fastTimer.unref();
  }

  const deepTimer = setInterval(() => {
    void runChainBackupCycle('6h-snapshot').catch(() => {});
  }, DEEP_BACKUP_INTERVAL_MS);
  if (typeof deepTimer.unref === 'function') {
    deepTimer.unref();
  }
}
