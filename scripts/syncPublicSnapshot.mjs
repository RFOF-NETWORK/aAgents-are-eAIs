import fs from 'node:fs';
import path from 'node:path';

const BASE = process.env.SNAPSHOT_SOURCE_URL || 'http://127.0.0.1:3000';

async function fetchJson(endpoint) {
  const res = await fetch(`${BASE}${endpoint}`);
  if (!res.ok) {
    throw new Error(`Snapshot fetch failed for ${endpoint}: HTTP ${res.status}`);
  }
  return res.json();
}

async function main() {
  const [
    mainnetChainRaw,
    testnetChainRaw,
    mainnetStatsRes,
    testnetStatsRes,
    governanceRes,
    storeRes,
    docsRes,
  ] = await Promise.all([
    fetchJson('/api/chain?network=mainnet'),
    fetchJson('/api/chain?network=testnet'),
    fetchJson('/api/ecosystem/stats?network=mainnet'),
    fetchJson('/api/ecosystem/stats?network=testnet'),
    fetchJson('/api/community/governance'),
    fetchJson('/api/store/agents'),
    fetchJson('/api/docs/ledger'),
  ]);

  const trimChain = (chain) => {
    const { runtime: _runtime, ...clean } = chain;
    return {
      ...clean,
      blocks: Array.isArray(chain.blocks) ? chain.blocks.slice(0, 30) : [],
      foundationBlocks: Array.isArray(chain.foundationBlocks)
        ? chain.foundationBlocks.slice(0, 6)
        : [],
    };
  };

  const trimDocs = (docs) => ({
    ...docs,
    writingMethodology: Array.isArray(docs.writingMethodology)
      ? docs.writingMethodology.slice(0, 10)
      : [],
    history: Array.isArray(docs.history) ? docs.history.slice(-12) : [],
  });

  const mainnetStats = mainnetStatsRes.stats;
  const nowIso = new Date().toISOString();

  const evolution = {
    autoEnabled: mainnetStats.evolution.autoEnabled,
    intervalSeconds: mainnetStats.evolution.intervalSeconds,
    focusPreference: 'all',
    lastCycleAt: nowIso,
    nextCycleDueAt: nowIso,
    totalCycles: mainnetStats.evolution.totalCycles,
    verified: mainnetStats.evolution.verified,
    pillarLevels: mainnetStats.evolution.pillarLevels,
    cycles: [],
  };

  const snapshot = {
    capturedAt: nowIso,
    mainnetChain: trimChain(mainnetChainRaw),
    testnetChain: trimChain(testnetChainRaw),
    mainnetStats,
    testnetStats: testnetStatsRes.stats,
    governance: governanceRes.catalog,
    storeAgents: Array.isArray(storeRes.items) ? storeRes.items : [],
    docs: trimDocs(docsRes.docs),
    evolution,
  };

  const outPath = path.resolve(process.cwd(), 'src/data/publicGlobalSnapshot.ts');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const tsContent = `import type {
  ChainLedgerStatus,
  DocsLedgerState,
  EcosystemPublicStats,
  GovernanceCatalogState,
  StoreAgentApp,
  SystemEvolutionState,
} from '../types/scanner';

export interface PublicGlobalSnapshot {
  capturedAt: string;
  mainnetChain: ChainLedgerStatus;
  testnetChain: ChainLedgerStatus;
  mainnetStats: EcosystemPublicStats;
  testnetStats: EcosystemPublicStats;
  governance: GovernanceCatalogState;
  storeAgents: StoreAgentApp[];
  docs: DocsLedgerState;
  evolution: SystemEvolutionState;
}

export const PUBLIC_GLOBAL_SNAPSHOT: PublicGlobalSnapshot = ${JSON.stringify(snapshot, null, 2)};
`;

  fs.writeFileSync(outPath, tsContent, 'utf8');
  console.log(
    `Wrote ${outPath} (${tsContent.length} bytes) — Mainnet #${snapshot.mainnetChain.blockHeight}, Testnet #${snapshot.testnetChain.blockHeight}, Store ${snapshot.storeAgents.length} aApps, Evolution ${snapshot.evolution.totalCycles} cycles.`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
