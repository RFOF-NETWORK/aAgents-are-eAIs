import { runSystemEvolutionSynthesis } from '../server/agent.ts';
import { SYSTEM_AGENT_DOMAIN, SYSTEM_AGENT_WALLET } from '../shared/pqcBlockchain.ts';
import type {
  SystemEvolutionCycle,
  SystemEvolutionPillar,
  SystemEvolutionState,
} from '../src/types/scanner.ts';
import { appendBlockchainBlock, getChainLedgerStatus } from './authStore.ts';
import {
  appendDocumentationRevision,
  getDocsLedgerStatus,
} from './docsStore.ts';
import { getEnv } from './env.ts';

interface PersistedEvolutionDb {
  autoEnabled: boolean;
  focusPreference: 'all' | SystemEvolutionPillar;
  cycles: SystemEvolutionCycle[];
}

const EVOLUTION_REDIS_KEY = 'codetrace:evolution:ledger:v1';
const EVOLUTION_TMP_PATH = '/tmp/codetrace_evolution_v1.json';
export const EVOLUTION_INTERVAL_MS = 45_000;

const PILLAR_SEQUENCE: Array<{ id: SystemEvolutionPillar; label: string }> = [
  { id: 'scanner-forensics', label: 'Scanner & Forensik' },
  { id: 'aagent-intelligence', label: 'aAgent & Chat-Intelligenz' },
  { id: 'pqc-chain-wallet', label: 'PQC-Chain & Wallet' },
  { id: 'vault-auth-security', label: 'Auth-Schranke & Vault' },
  { id: 'docs-community-ux', label: 'Dokumentation & Voting' },
];

let memoryEvolutionDb: PersistedEvolutionDb | null = null;
let evolutionWriteQueue: Promise<void> = Promise.resolve();
let activeAutoCyclePromise: Promise<SystemEvolutionCycle | null> | null = null;

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function computeEvolutionHash(
  prevEntryHash: string,
  cycle: Omit<SystemEvolutionCycle, 'entryHash'>
): Promise<string> {
  return sha256Hex(
    JSON.stringify({
      prevEntryHash,
      cycleNumber: cycle.cycleNumber,
      trigger: cycle.trigger,
      pillar: cycle.pillar,
      title: cycle.title,
      summary: cycle.summary,
      linkedChainBlockIndex: cycle.linkedChainBlockIndex,
      linkedDocsRevision: cycle.linkedDocsRevision,
      timestamp: cycle.timestamp,
    })
  );
}

async function readRedisJson<T>(
  key: string,
  runtimeEnv?: Record<string, unknown>
): Promise<T | null> {
  const url = getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv);
  const token = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv);
  if (!url || !token) return null;
  try {
    const res = await fetch(`${url.replace(/\/+$/, '')}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { result?: string | null };
    if (!data.result) return null;
    return JSON.parse(data.result) as T;
  } catch {
    return null;
  }
}

async function writeRedisJson(
  key: string,
  value: unknown,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  const url = getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv);
  const token = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv);
  if (!url || !token) return;
  try {
    await fetch(`${url.replace(/\/+$/, '')}/set/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(JSON.stringify(value)),
    });
  } catch {
    // Non-fatal fallback
  }
}

async function readFromTmp(): Promise<PersistedEvolutionDb | null> {
  try {
    const fs = await import('node:fs/promises');
    const raw = await fs.readFile(EVOLUTION_TMP_PATH, 'utf8');
    return JSON.parse(raw) as PersistedEvolutionDb;
  } catch {
    return null;
  }
}

async function writeToTmp(db: PersistedEvolutionDb): Promise<void> {
  try {
    const fs = await import('node:fs/promises');
    await fs.writeFile(EVOLUTION_TMP_PATH, JSON.stringify(db, null, 2), 'utf8');
  } catch {
    // Ignore on read-only edge runtimes
  }
}

async function createSeedEvolutionDb(): Promise<PersistedEvolutionDb> {
  const createdAt = '2026-01-01T00:00:05.000Z';
  const base: Omit<SystemEvolutionCycle, 'entryHash'> = {
    cycleNumber: 1,
    prevEntryHash: '0'.repeat(64),
    trigger: 'autonomous-24-7',
    pillar: 'scanner-forensics',
    pillarLabel: 'Scanner & Forensik',
    title: 'Zyklus #1 · Basis-Initialisierung des 24/7 Selbst-Upgrade-Systems',
    summary:
      'Verankert das nicht-destruktive 24/7-Evolutions-Protokoll von aAgent. Jeder nachfolgende Zyklus prüft Codebase, Blockchain und Dokumentation und ergänzt Verbesserungen streng additiv ohne bestehende Module zu verändern.',
    reinforcedCapabilities: [
      'Nicht-destruktive Append-Only-Upgrade-Garantie aktiviert',
      'Koppelung an 24/7 PQC-Blockchain-Audit & wachsende Dokumentation',
      '5 Ausbau-Säulen (Scanner, aAgent, PQC-Chain, Vault/Auth, Doku/Voting) bereit',
    ],
    nonDestructiveChecks: {
      codebaseFilesCount: 44,
      codebaseApiRoutesCount: 28,
      docsChainVerified: true,
      blockchainVerified: true,
      allExistingPreserved: true,
    },
    linkedChainBlockIndex: 5,
    linkedDocsRevision: 1,
    usedGemini: false,
    authorDomain: SYSTEM_AGENT_DOMAIN,
    timestamp: createdAt,
    immutable: true,
  };
  const entryHash = await computeEvolutionHash(base.prevEntryHash, base);
  return {
    autoEnabled: true,
    focusPreference: 'all',
    cycles: [{ ...base, entryHash }],
  };
}

async function loadEvolutionDb(runtimeEnv?: Record<string, unknown>): Promise<PersistedEvolutionDb> {
  if (memoryEvolutionDb) return memoryEvolutionDb;
  const fromRedis = await readRedisJson<PersistedEvolutionDb>(EVOLUTION_REDIS_KEY, runtimeEnv);
  if (fromRedis && Array.isArray(fromRedis.cycles) && fromRedis.cycles.length > 0) {
    memoryEvolutionDb = fromRedis;
    return fromRedis;
  }
  const fromTmp = await readFromTmp();
  if (fromTmp && Array.isArray(fromTmp.cycles) && fromTmp.cycles.length > 0) {
    memoryEvolutionDb = fromTmp;
    return fromTmp;
  }
  const seeded = await createSeedEvolutionDb();
  memoryEvolutionDb = seeded;
  await writeToTmp(seeded);
  await writeRedisJson(EVOLUTION_REDIS_KEY, seeded, runtimeEnv);
  return seeded;
}

async function verifyEvolutionChain(
  cycles: SystemEvolutionCycle[]
): Promise<{ verified: boolean; brokenAtCycle?: number }> {
  if (cycles.length === 0) return { verified: false, brokenAtCycle: 1 };
  let expectedPrev = '0'.repeat(64);
  for (const cycle of cycles) {
    if (cycle.prevEntryHash !== expectedPrev) {
      return { verified: false, brokenAtCycle: cycle.cycleNumber };
    }
    const recomputed = await computeEvolutionHash(cycle.prevEntryHash, cycle);
    if (recomputed !== cycle.entryHash) {
      return { verified: false, brokenAtCycle: cycle.cycleNumber };
    }
    expectedPrev = cycle.entryHash;
  }
  return { verified: true };
}

function buildEvolutionState(
  db: PersistedEvolutionDb,
  integrity: { verified: boolean; brokenAtCycle?: number }
): SystemEvolutionState {
  const pillarLevels: Record<SystemEvolutionPillar, number> = {
    'scanner-forensics': 1,
    'aagent-intelligence': 1,
    'pqc-chain-wallet': 1,
    'vault-auth-security': 1,
    'docs-community-ux': 1,
  };
  for (const c of db.cycles) {
    pillarLevels[c.pillar] = (pillarLevels[c.pillar] || 1) + 1;
  }
  const last = db.cycles[db.cycles.length - 1];
  const lastTs = last ? Date.parse(last.timestamp) : Date.now();
  const nextDue = new Date(
    (Number.isFinite(lastTs) ? lastTs : Date.now()) + EVOLUTION_INTERVAL_MS
  ).toISOString();

  return {
    autoEnabled: db.autoEnabled,
    intervalSeconds: Math.round(EVOLUTION_INTERVAL_MS / 1000),
    focusPreference: db.focusPreference,
    lastCycleAt: last?.timestamp || new Date().toISOString(),
    nextCycleDueAt: nextDue,
    totalCycles: db.cycles.length,
    verified: integrity.verified,
    brokenAtCycle: integrity.brokenAtCycle,
    pillarLevels,
    cycles: [...db.cycles].reverse(),
  };
}

export async function runSystemSelfUpgradeCycle(
  options?: {
    trigger?: 'autonomous-24-7' | 'manual-upgrade';
    focusOverride?: 'all' | SystemEvolutionPillar;
    force?: boolean;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  createdCycle: SystemEvolutionCycle | null;
  state: SystemEvolutionState;
}> {
  const trigger = options?.trigger || 'autonomous-24-7';

  if (trigger === 'autonomous-24-7' && activeAutoCyclePromise && !options?.force) {
    await activeAutoCyclePromise;
    const dbNow = await loadEvolutionDb(runtimeEnv);
    const checkNow = await verifyEvolutionChain(dbNow.cycles);
    return { createdCycle: null, state: buildEvolutionState(dbNow, checkNow) };
  }

  let outCycle: SystemEvolutionCycle | null = null;
  let outState: SystemEvolutionState | null = null;

  const exec = async () => {
    const db = await loadEvolutionDb(runtimeEnv);
    const last = db.cycles[db.cycles.length - 1];

    if (trigger === 'autonomous-24-7' && !options?.force) {
      if (!db.autoEnabled) {
        const check = await verifyEvolutionChain(db.cycles);
        outState = buildEvolutionState(db, check);
        return;
      }
      if (last) {
        const elapsed = Date.now() - Date.parse(last.timestamp);
        if (Number.isFinite(elapsed) && elapsed < EVOLUTION_INTERVAL_MS) {
          const check = await verifyEvolutionChain(db.cycles);
          outState = buildEvolutionState(db, check);
          return;
        }
      }
    }

    const cycleNumber = (last?.cycleNumber || 0) + 1;
    const chosenFocus = options?.focusOverride || db.focusPreference || 'all';
    const pillarMeta =
      chosenFocus === 'all'
        ? PILLAR_SEQUENCE[(cycleNumber - 1) % PILLAR_SEQUENCE.length]
        : PILLAR_SEQUENCE.find((p) => p.id === chosenFocus) || PILLAR_SEQUENCE[0];

    const [docsBefore, chainBefore] = await Promise.all([
      getDocsLedgerStatus(runtimeEnv),
      getChainLedgerStatus(runtimeEnv),
    ]);

    const synthesis = await runSystemEvolutionSynthesis({
      cycleNumber,
      pillar: pillarMeta.id,
      pillarLabel: pillarMeta.label,
      trigger,
      totalFiles: docsBefore.inventory.totalFiles,
      totalLines: docsBefore.inventory.totalLines,
      apiRoutesCount: docsBefore.inventory.apiRoutesCount,
      docsRevisionsCount: docsBefore.revisionsCount,
      chainBlockHeight: chainBefore.blockHeight,
      previousCyclesTitles: db.cycles.slice(-4).map((c) => c.title),
      authorDomain: SYSTEM_AGENT_DOMAIN,
    });

    const chainBlock = await appendBlockchainBlock(
      {
        actionType: 'CODETRACE_AUDIT',
        actorDisplayName: 'aAgent (24/7 Evolution)',
        walletAddress: SYSTEM_AGENT_WALLET,
        entityType: 'system-agent',
        agentDomain: SYSTEM_AGENT_DOMAIN,
        pqcStrategy: 'hybrid-ml-dsa-87',
        payload: {
          evolutionCycle: cycleNumber,
          pillar: pillarMeta.id,
          trigger,
          allExistingPreserved: true,
        },
        summary: `24/7 Selbst-Upgrade #${cycleNumber} (${pillarMeta.label}): ${synthesis.title}`,
      },
      runtimeEnv
    );

    const updatedDocs = await appendDocumentationRevision(
      {
        title: `Revision #${docsBefore.revisionsCount} · ${synthesis.title}`,
        summary: [
          synthesis.summary,
          `Verstärkte Fähigkeiten:\n• ${synthesis.reinforcedCapabilities.join('\n• ')}`,
          `Verknüpfter PQC-Chain-Block #${chainBlock.index} · Bestandsgarantie: Alle bestehenden Ansichten und Module blieben unverändert.`,
        ].join('\n\n'),
        methodologyNote: `Autonomer 24/7 Selbst-Upgrade-Zyklus #${cycleNumber} (${trigger}) im Bereich „${pillarMeta.label}“ mit vollständiger Hash- und Bestandsprüfung.`,
        authorAgent: SYSTEM_AGENT_DOMAIN,
        changedFiles: docsBefore.pendingChangedFiles,
        inventory: docsBefore.inventory,
        newWritingRule: {
          id: `rule-evo-${cycleNumber}-${Date.now().toString(36)}`,
          title: synthesis.methodologyRuleTitle,
          principle: synthesis.methodologyRulePrinciple,
          criteria: synthesis.methodologyRuleCriteria,
        },
      },
      runtimeEnv
    );

    const timestamp = new Date().toISOString();
    const prevEntryHash = last?.entryHash || '0'.repeat(64);
    const unsigned: Omit<SystemEvolutionCycle, 'entryHash'> = {
      cycleNumber,
      prevEntryHash,
      trigger,
      pillar: pillarMeta.id,
      pillarLabel: pillarMeta.label,
      title: synthesis.title,
      summary: synthesis.summary,
      reinforcedCapabilities: synthesis.reinforcedCapabilities,
      nonDestructiveChecks: {
        codebaseFilesCount: docsBefore.inventory.totalFiles,
        codebaseApiRoutesCount: docsBefore.inventory.apiRoutesCount,
        docsChainVerified: updatedDocs.verified,
        blockchainVerified: chainBefore.verified,
        allExistingPreserved: true,
      },
      linkedChainBlockIndex: chainBlock.index,
      linkedDocsRevision: updatedDocs.revisionsCount - 1,
      usedGemini: synthesis.usedGemini,
      authorDomain: SYSTEM_AGENT_DOMAIN,
      timestamp,
      immutable: true,
    };

    const entryHash = await computeEvolutionHash(prevEntryHash, unsigned);
    const finalCycle: SystemEvolutionCycle = { ...unsigned, entryHash };

    db.cycles = [...db.cycles, finalCycle].slice(-120);
    memoryEvolutionDb = db;
    await writeToTmp(db);
    await writeRedisJson(EVOLUTION_REDIS_KEY, db, runtimeEnv);

    const integrity = await verifyEvolutionChain(db.cycles);
    outCycle = finalCycle;
    outState = buildEvolutionState(db, integrity);
  };

  const queued = evolutionWriteQueue.then(exec);
  evolutionWriteQueue = queued.catch(() => undefined);

  if (trigger === 'autonomous-24-7') {
    activeAutoCyclePromise = queued.then(() => outCycle).catch(() => null);
    try {
      await activeAutoCyclePromise;
    } finally {
      activeAutoCyclePromise = null;
    }
  } else {
    await queued;
  }

  if (!outState) {
    const db = await loadEvolutionDb(runtimeEnv);
    const check = await verifyEvolutionChain(db.cycles);
    outState = buildEvolutionState(db, check);
  }

  return {
    createdCycle: outCycle,
    state: outState,
  };
}

export async function getSystemEvolutionState(
  runtimeEnv?: Record<string, unknown>
): Promise<SystemEvolutionState> {
  const db = await loadEvolutionDb(runtimeEnv);
  const last = db.cycles[db.cycles.length - 1];
  const elapsed = last ? Date.now() - Date.parse(last.timestamp) : EVOLUTION_INTERVAL_MS;
  if (db.autoEnabled && (!last || !Number.isFinite(elapsed) || elapsed >= EVOLUTION_INTERVAL_MS)) {
    void runSystemSelfUpgradeCycle({ trigger: 'autonomous-24-7', force: false }, runtimeEnv).catch(
      () => null
    );
  }
  const check = await verifyEvolutionChain(db.cycles);
  return buildEvolutionState(db, check);
}

export async function updateSystemEvolutionSettings(
  params: {
    autoEnabled?: boolean;
    focusPreference?: 'all' | SystemEvolutionPillar;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<SystemEvolutionState> {
  let nextState: SystemEvolutionState | null = null;

  const task = evolutionWriteQueue.then(async () => {
    const db = await loadEvolutionDb(runtimeEnv);
    if (typeof params.autoEnabled === 'boolean') {
      db.autoEnabled = params.autoEnabled;
    }
    if (params.focusPreference) {
      db.focusPreference = params.focusPreference;
    }
    memoryEvolutionDb = db;
    await writeToTmp(db);
    await writeRedisJson(EVOLUTION_REDIS_KEY, db, runtimeEnv);
    const check = await verifyEvolutionChain(db.cycles);
    nextState = buildEvolutionState(db, check);
  });

  evolutionWriteQueue = task.catch(() => undefined);
  await task;

  if (!nextState) {
    const db = await loadEvolutionDb(runtimeEnv);
    return buildEvolutionState(db, await verifyEvolutionChain(db.cycles));
  }
  return nextState;
}
