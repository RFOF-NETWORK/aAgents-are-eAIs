import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  GitMerge,
  Lock,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import {
  fetchWithDualFailover,
  parseJsonSafe,
  type DualBackendConfig,
} from '../lib/dualClient';
import {
  computeCoherentEpochPlan,
  type CoherentEpochPlan,
} from '../../shared/epochSync';
import {
  AAGENT_SYSTEM_GATEWAY_EXTENSION,
  SEEDED_GATEWAY_ARCHIVE,
  type ArchivedGatewayRecord,
} from '../../shared/sessionGatewayArchive';
import { PUBLIC_GLOBAL_SNAPSHOT } from '../data/publicGlobalSnapshot';
import type { ChainNetworkId } from '../types/scanner';

interface FusionSourceSummary {
  id: string;
  label: string;
  blockHeight: number;
  blockCount: number;
  status: 'active' | 'synced' | 'empty' | 'snapshot';
  lastTimestamp?: string;
  detail: string;
}

interface MaskedSecretSlot {
  key: string;
  maskId: string;
  source: 'env+sealed' | 'system-sealed';
  encrypted: true;
  updatedAt: string;
}

interface MaskedAccountBinding {
  userKey: string;
  displayName: string;
  role: string;
  maskedVaultId: string;
  coexistsOfflineAndCloud: true;
}

interface ChainFusionResponse {
  network: ChainNetworkId;
  report: {
    network: ChainNetworkId;
    unifiedGlobalHeight: number;
    liveHeight: number;
    snapshotHeight: number;
    archiveHeight: number;
    uniqueRealBlocks: number;
    knownGapRanges: Array<[number, number]>;
    sources: FusionSourceSummary[];
  };
  maskedIdentity: {
    vaultId: string;
    algorithm: string;
    rawSecretsExposed: false;
    slots: MaskedSecretSlot[];
    accountBindings: MaskedAccountBinding[];
  };
  fusionUpdatedAt: string;
  runtime: 'serverfull' | 'serverless';
}

interface BackupGuaranteeStatus {
  enabled: true;
  liveIntervalSeconds?: number;
  fastIntervalMinutes: number;
  deepIntervalHours: number;
  lastLiveSaveAt?: string | null;
  liveSaveCount?: number;
  lastLiveHeights?: {
    mainnet: number;
    testnet: number;
  };
  lastFastCheckpointAt: string | null;
  lastDeepSnapshotAt: string | null;
  rollingSnapshotsCount: number;
  totalRecoveredFromSnapshot: {
    mainnet: number;
    testnet: number;
  };
  redisMirrorStatus: 'synced' | 'error' | 'not-configured';
}

interface EcoLinkExtensionNode {
  nodeId: string;
  kind: string;
  label: string;
  origin: string;
  gatewayPath: string;
  runtime: string;
  status: 'online' | 'standby';
}

interface EcoLinkHubStatus {
  hubId: string;
  autonomousMode: string;
  totalRegisteredNodes: number;
  onlineNodesCount: number;
  redisHubMirrorStatus: 'synced' | 'error' | 'not-configured';
  extensions: EcoLinkExtensionNode[];
}

interface SyncEpochResponse {
  epochPlan: CoherentEpochPlan;
  publishedSharedUrl: string;
  githubPagesUrl: string;
  sharedBackendReachable: boolean;
  sharedBackendHttpStatus: number | null;
  sharedBackendCheckedAt: string;
}

interface ChainFusionPanelProps {
  selectedNetwork: ChainNetworkId;
  dualBackendConfig: DualBackendConfig;
}

function collectBrowserLocalBlocks(network: ChainNetworkId): unknown[] {
  if (typeof window === 'undefined') return [];
  const collected: unknown[] = [];
  const seenHashes = new Set<string>();
  const pushBlock = (b: unknown) => {
    if (!b || typeof b !== 'object') return;
    const h = (b as { blockHash?: unknown }).blockHash;
    if (typeof h === 'string' && h.length >= 16 && !seenHashes.has(h)) {
      seenHashes.add(h);
      collected.push(b);
    }
  };
  try {
    const raw = window.localStorage.getItem('codetrace_browser_mirror_db_v1');
    if (!raw) return [];
    const db = JSON.parse(raw) as {
      mainnetBlocks?: unknown[];
      testnetBlocks?: unknown[];
      pendingSyncBlocks?: Record<string, unknown[]>;
      cachedGlobal?: {
        chains?: Record<string, { blocks?: unknown[]; foundationBlocks?: unknown[] }>;
      };
    };
    const localList = network === 'testnet' ? db.testnetBlocks : db.mainnetBlocks;
    for (const b of localList || []) pushBlock(b);
    for (const b of db.pendingSyncBlocks?.[network] || []) pushBlock(b);
    const cachedChain = db.cachedGlobal?.chains?.[network];
    for (const b of cachedChain?.foundationBlocks || []) pushBlock(b);
    for (const b of cachedChain?.blocks || []) pushBlock(b);
  } catch {
    return [];
  }
  return collected;
}

function extractBlocksFromJsonExport(raw: unknown, network: ChainNetworkId): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as Record<string, unknown>;
  if (network === 'testnet' && Array.isArray(obj.testnetBlockchain)) {
    return obj.testnetBlockchain;
  }
  if (network === 'mainnet' && Array.isArray(obj.blockchain)) {
    return obj.blockchain;
  }
  const combined: unknown[] = [];
  if (Array.isArray(obj.foundationBlocks)) combined.push(...obj.foundationBlocks);
  if (Array.isArray(obj.blocks)) combined.push(...obj.blocks);
  if (combined.length > 0) return combined;
  if (obj.chain && typeof obj.chain === 'object') {
    return extractBlocksFromJsonExport(obj.chain, network);
  }
  return [];
}

export function ChainFusionPanel({
  selectedNetwork,
  dualBackendConfig,
}: ChainFusionPanelProps) {
  const [data, setData] = useState<ChainFusionResponse | null>(null);
  const [backupStatus, setBackupStatus] = useState<BackupGuaranteeStatus | null>(null);
  const [ecoHub, setEcoHub] = useState<EcoLinkHubStatus | null>(null);
  const [epochSync, setEpochSync] = useState<SyncEpochResponse | null>(null);
  const [gateways, setGateways] = useState<ArchivedGatewayRecord[]>(SEEDED_GATEWAY_ARCHIVE);
  const [gatewayTotalCount, setGatewayTotalCount] = useState<number>(SEEDED_GATEWAY_ARCHIVE.length);
  const [gatewaySegmentsCount, setGatewaySegmentsCount] = useState<number>(1);
  const [gatewayHasMore, setGatewayHasMore] = useState<boolean>(false);
  const [loadingMoreGateways, setLoadingMoreGateways] = useState(false);
  const [showAllGateways, setShowAllGateways] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [loading, setLoading] = useState(false);
  const [busyImport, setBusyImport] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadFusion = useCallback(async () => {
    setLoading(true);
    try {
      const [fusionRes, backupRes, hubRes, epochRes, gwRes] = await Promise.all([
        fetchWithDualFailover(
          `/api/chain/fusion?network=${encodeURIComponent(selectedNetwork)}`,
          { method: 'GET' },
          dualBackendConfig
        ),
        fetchWithDualFailover('/api/chain/backups', { method: 'GET' }, dualBackendConfig).catch(
          () => null
        ),
        fetchWithDualFailover('/api/hub/extensions', { method: 'GET' }, dualBackendConfig).catch(
          () => null
        ),
        fetchWithDualFailover(
          `/api/chain/sync-epoch?network=${encodeURIComponent(selectedNetwork)}`,
          { method: 'GET' },
          dualBackendConfig
        ).catch(() => null),
        fetchWithDualFailover('/api/aagent/gateways', { method: 'GET' }, dualBackendConfig).catch(
          () => null
        ),
      ]);
      if (fusionRes.response.ok) {
        const json = (await parseJsonSafe(fusionRes.response)) as ChainFusionResponse;
        if (json?.report && json?.maskedIdentity) {
          setData(json);
        }
      }
      if (backupRes && backupRes.response.ok) {
        const bJson = (await parseJsonSafe(backupRes.response)) as {
          backups?: BackupGuaranteeStatus;
        };
        if (bJson?.backups) {
          setBackupStatus(bJson.backups);
        }
      }
      if (hubRes && hubRes.response.ok) {
        const hJson = (await parseJsonSafe(hubRes.response)) as { hub?: EcoLinkHubStatus };
        if (hJson?.hub) {
          setEcoHub(hJson.hub);
        }
      }
      if (epochRes && epochRes.response.ok) {
        const eJson = (await parseJsonSafe(epochRes.response)) as SyncEpochResponse;
        if (eJson?.epochPlan) {
          setEpochSync(eJson);
        }
      }
      if (gwRes && gwRes.response.ok) {
        const gJson = (await parseJsonSafe(gwRes.response)) as {
          gateways?: ArchivedGatewayRecord[];
          totalCount?: number;
          segmentsCount?: number;
          hasMore?: boolean;
        };
        if (Array.isArray(gJson?.gateways) && gJson.gateways.length > 0) {
          setGateways((prev) => {
            if (prev.length <= 50) return gJson.gateways!;
            const byId = new Map(prev.map((g) => [g.sessionId, g]));
            for (const item of gJson.gateways!) byId.set(item.sessionId, item);
            return Array.from(byId.values()).sort(
              (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
            );
          });
        }
        if (typeof gJson?.totalCount === 'number') {
          setGatewayTotalCount(gJson.totalCount);
        }
        if (typeof gJson?.segmentsCount === 'number') {
          setGatewaySegmentsCount(gJson.segmentsCount);
        }
        if (typeof gJson?.hasMore === 'boolean') {
          setGatewayHasMore(gJson.hasMore);
        }
      }
    } catch {
      // Static/offline mode keeps panel minimal without breaking landing view
    } finally {
      setLoading(false);
    }
  }, [selectedNetwork, dualBackendConfig]);

  useEffect(() => {
    void loadFusion();
    const timer = window.setInterval(() => {
      void loadFusion();
    }, 12_000);
    const liveSaveTimer = window.setInterval(() => {
      void fetchWithDualFailover('/api/chain/backups', { method: 'GET' }, dualBackendConfig)
        .then(async (backupRes) => {
          if (backupRes.response.ok) {
            const bJson = (await parseJsonSafe(backupRes.response)) as {
              backups?: BackupGuaranteeStatus;
            };
            if (bJson?.backups) {
              setBackupStatus(bJson.backups);
            }
          }
        })
        .catch(() => null);
    }, 2_000);
    const epochTickTimer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(liveSaveTimer);
      window.clearInterval(epochTickTimer);
    };
  }, [loadFusion, dualBackendConfig]);

  const handleImportBlocks = async (blocks: unknown[], label: string) => {
    if (blocks.length === 0) {
      setNotice(`Keine importierbaren Blöcke in ${label} gefunden.`);
      return;
    }
    setBusyImport(true);
    setNotice(null);
    try {
      const { response } = await fetchWithDualFailover(
        '/api/chain/fusion/import',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            network: selectedNetwork,
            blocks,
          }),
        },
        dualBackendConfig
      );
      const res = (await parseJsonSafe(response)) as {
        importedCount?: number;
        skippedDuplicateCount?: number;
        status?: ChainFusionResponse;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(res.error || `Import fehlgeschlagen (HTTP ${response.status}).`);
      }
      if (res.status) setData(res.status);
      setNotice(
        `${res.importedCount ?? 0} neue Blöcke aus ${label} fusioniert (${res.skippedDuplicateCount ?? 0} bereits vorhanden).`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Block-Fusion fehlgeschlagen.');
    } finally {
      setBusyImport(false);
    }
  };

  const handleFuseBrowserMirror = async () => {
    const blocks = collectBrowserLocalBlocks(selectedNetwork);
    await handleImportBlocks(blocks, 'Browser-Speicher');
  };

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const blocks = extractBlocksFromJsonExport(parsed, selectedNetwork);
      await handleImportBlocks(blocks, file.name);
    } catch {
      setNotice('JSON-Datei konnte nicht gelesen werden.');
    }
  };

  const snapshotChain =
    selectedNetwork === 'testnet'
      ? PUBLIC_GLOBAL_SNAPSHOT.testnetChain
      : PUBLIC_GLOBAL_SNAPSHOT.mainnetChain;
  const effectiveReport = data?.report ?? {
    network: selectedNetwork,
    unifiedGlobalHeight: snapshotChain.blockHeight,
    liveHeight: 0,
    snapshotHeight: snapshotChain.blockHeight,
    archiveHeight: snapshotChain.blockHeight,
    uniqueRealBlocks: (snapshotChain.foundationBlocks?.length ?? 0) + (snapshotChain.blocks?.length ?? 0),
    knownGapRanges: [] as Array<[number, number]>,
    sources: [
      {
        id: 'snapshot-anchor',
        label: 'Global-Snapshot (Statischer Mirror)',
        blockHeight: snapshotChain.blockHeight,
        blockCount: (snapshotChain.foundationBlocks?.length ?? 0) + (snapshotChain.blocks?.length ?? 0),
        status: 'snapshot' as const,
        lastTimestamp: PUBLIC_GLOBAL_SNAPSHOT.capturedAt,
        detail: 'Cloud-Backend aktuell nicht erreichbar — GitHub Pages nutzt den eingebetteten Snapshot.',
      },
    ],
  };

  return (
    <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="text-sm font-semibold text-slate-900 inline-flex items-center gap-2">
            <GitMerge className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>Globale Block-Historien-Fusion &amp; Versiegelte System-Masken</span>
          </h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            Führt Live-Server, Global-Snapshot, importierte Browser-Historien und alle Core-Accounts zusammen — ausschließlich über AES-256-GCM versiegelte Masken-IDs ohne Offenlegung echter Secrets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyImport}
            onClick={() => void handleFuseBrowserMirror()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{busyImport ? 'Fusioniere...' : 'Browser-Blöcke fusionieren'}</span>
          </button>
          <button
            type="button"
            disabled={busyImport}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Backup-JSON importieren</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadFusion()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            title="Fusionsstatus aktualisieren"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />
        </div>
      </div>

      <div className="p-6 space-y-5">
        {notice && (
          <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2 text-xs text-blue-900">
            <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900">
                Fusionierte Block-Höhe ({selectedNetwork === 'testnet' ? 'Testnet' : 'Mainnet'})
              </h3>
              <span className="text-sm font-mono font-bold text-slate-900">
                #{effectiveReport.unifiedGlobalHeight}
              </span>
            </div>

            <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/50">
              {effectiveReport.sources.map((src) => (
                <div key={src.id} className="px-3 py-2 flex items-start justify-between gap-3">
                  <div className="min-w-0 space-y-0.5">
                    <div className="text-xs font-medium text-slate-900">{src.label}</div>
                    <p className="text-[11px] text-slate-600 leading-snug">{src.detail}</p>
                  </div>
                  <span className="font-mono text-xs font-semibold text-slate-800 shrink-0">
                    {src.blockHeight > 0 ? `#${src.blockHeight}` : `${src.blockCount}`}
                  </span>
                </div>
              ))}
            </div>

            {effectiveReport.knownGapRanges.length > 0 && (
              <p className="text-[11px] text-amber-800 leading-relaxed">
                Offene Lücken (nicht erfunden):{' '}
                {effectiveReport.knownGapRanges
                  .map(([start, end]) => (start === end ? `#${start}` : `#${start}–#${end}`))
                  .join(', ')}{' '}
                — lassen sich jederzeit über Browser-Speicher oder Backup-JSON verlustfrei auffüllen.
              </p>
            )}
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>System-Versiegelte Masken-IDs</span>
              </h3>
              <span className="text-[10px] font-mono text-slate-500">
                {data?.maskedIdentity.vaultId ?? 'Offline-Mirror (geschützt)'}
              </span>
            </div>

            {data ? (
              <>
                <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/50">
                  {data.maskedIdentity.slots.map((slot) => (
                    <div key={slot.key} className="px-3 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-mono font-semibold text-slate-800 truncate">
                          {slot.key}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          {slot.source === 'env+sealed' ? 'Env + AES-256 versiegelt' : 'System-generiert & versiegelt'}
                        </div>
                      </div>
                      <span className="font-mono text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded px-2 py-0.5 shrink-0">
                        {slot.maskId}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 space-y-1.5">
                  <div className="text-[11px] font-medium text-slate-700 inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                    <span>Verknüpfte Account-Masken (Cloud &amp; Lokal koexistierend)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                    {data.maskedIdentity.accountBindings.map((acct) => (
                      <div
                        key={acct.userKey}
                        className="flex items-center justify-between gap-2 text-[10px] bg-slate-50 border border-slate-100 rounded px-2 py-1"
                      >
                        <span className="font-semibold text-slate-800 truncate">{acct.displayName}</span>
                        <span className="font-mono text-slate-600 shrink-0">{acct.maskedVaultId}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2.5 text-[11px] text-amber-900 leading-relaxed">
                Das Live-Cloud-Backend ist auf diesem statischen Host noch nicht erreichbar (HTTP 404 bis Publish/Share im AI Studio). Es werden keine Geheimnisse oder Tokens im Browser gespeichert — der UTC-Epochen-Takt unten läuft dennoch live weiter.
              </div>
            )}
          </div>
        </div>
        {backupStatus && (
          <div className="pt-4 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-[11px]">
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2">
              <div className="font-semibold text-emerald-950">24/7 Live-Sicherung (alle 2 Sek)</div>
              <div className="text-emerald-800 mt-0.5 tabular-nums">
                {backupStatus.lastLiveSaveAt
                  ? `Zuletzt: ${new Date(backupStatus.lastLiveSaveAt).toLocaleTimeString('de-DE')} · ${backupStatus.liveSaveCount ?? 0}x`
                  : 'Startet...'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="font-semibold text-slate-900">24/7 Kurz-Sicherung (alle 2 Min)</div>
              <div className="text-slate-600 mt-0.5 tabular-nums">
                {backupStatus.lastFastCheckpointAt
                  ? `Zuletzt: ${new Date(backupStatus.lastFastCheckpointAt).toLocaleTimeString('de-DE')}`
                  : 'Wird initialisiert...'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="font-semibold text-slate-900">24/7 Voll-Snapshot (alle 6 Std)</div>
              <div className="text-slate-600 mt-0.5 tabular-nums">
                {backupStatus.lastDeepSnapshotAt
                  ? `Zuletzt: ${new Date(backupStatus.lastDeepSnapshotAt).toLocaleTimeString('de-DE')} · ${backupStatus.rollingSnapshotsCount} Sicherungen`
                  : 'Wird erstellt...'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2">
              <div className="font-semibold text-slate-900">Wiederherstellung &amp; Spiegel</div>
              <div className="text-slate-600 mt-0.5">
                Mainnet +{backupStatus.totalRecoveredFromSnapshot.mainnet} · Testnet +{backupStatus.totalRecoveredFromSnapshot.testnet} · Redis:{' '}
                {backupStatus.redisMirrorStatus === 'synced'
                  ? 'aktiv'
                  : backupStatus.redisMirrorStatus === 'error'
                  ? 'Fehler'
                  : 'lokal'}
              </div>
            </div>
          </div>
        )}
        {(() => {
          const plan = computeCoherentEpochPlan({
            network: selectedNetwork,
            verifiedHeight: effectiveReport.unifiedGlobalHeight,
            snapshotHeight: effectiveReport.snapshotHeight,
            liveHeight: effectiveReport.liveHeight,
            nowMs,
          });
          const sharedReachable = epochSync?.sharedBackendReachable ?? false;
          const sharedStatus = epochSync?.sharedBackendHttpStatus;
          return (
            <div className="pt-4 border-t border-slate-100 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">
                  Zeit- &amp; Agent-Planungs-Sync (Live-Node ↔ Repo-Page)
                </span>
                <span
                  className={`font-medium ${
                    sharedReachable ? 'text-emerald-700' : 'text-amber-700'
                  }`}
                >
                  {sharedReachable
                    ? 'Shared-App-URL online (1:1 Sync aktiv)'
                    : `Shared-App-URL offline${sharedStatus ? ` (HTTP ${sharedStatus})` : ''}`}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5">
                  <div className="text-[10px] text-slate-500">UTC-Epochen-Takt (alle {plan.intervalSeconds} Sek)</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                    Slot #{plan.epochSlot} · Plan #{plan.plannedHeight}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5">
                  <div className="text-[10px] text-slate-500">Verifiziert vs. Zeitplan</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                    #{plan.verifiedHeight} ({plan.driftBlocks >= 0 ? `+${plan.driftBlocks}` : plan.driftBlocks} Drift)
                  </div>
                </div>
                <div className="rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-1.5">
                  <div className="text-[10px] text-slate-500">Nächster koordinierter Agent-Slot</div>
                  <div className="font-mono font-semibold text-slate-900 tabular-nums">
                    in {plan.secondsUntilNextSlot}s ({new Date(plan.nextPlannedSlotAt).toLocaleTimeString('de-DE')})
                  </div>
                </div>
              </div>
              {!sharedReachable && (
                <p className="text-[10px] text-slate-600 leading-relaxed">
                  Solange die veröffentlichte Shared-App-URL noch nicht online ist (Publish/Share), zeigt die GitHub-Pages-Seite automatisch den letzten Snapshot (#{effectiveReport.snapshotHeight}). Nach dem Veröffentlichen gleichen sich beide Ansichten über den gemeinsamen UTC-Epochen-Plan automatisch 1:1 ab.
                </p>
              )}
            </div>
          );
        })()}
        {ecoHub && (
          <div className="pt-4 border-t border-slate-100 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-900">
                Zentrum Öko-Link-Netzknoten ({ecoHub.onlineNodesCount}/{ecoHub.totalRegisteredNodes} online)
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                {ecoHub.hubId} · Autonom 24/7
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {ecoHub.extensions.slice(0, 6).map((node) => (
                <div
                  key={node.nodeId}
                  className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-800 truncate">{node.label}</span>
                    <span
                      className={`font-medium shrink-0 ${
                        node.status === 'online' ? 'text-emerald-700' : 'text-slate-400'
                      }`}
                    >
                      {node.status === 'online' ? 'Online' : 'Standby'}
                    </span>
                  </div>
                  <div className="font-mono text-slate-500 truncate" title={`${node.origin}${node.gatewayPath}`}>
                    {node.runtime} · {node.gatewayPath}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
        <div className="pt-4 border-t border-slate-100 space-y-2 text-[11px]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <div className="font-semibold text-slate-900">
                aAgent Gateway-History Extension ({gatewayTotalCount} Links · kein Limit · {gatewaySegmentsCount} {gatewaySegmentsCount === 1 ? 'Segment' : 'Segmente'})
              </div>
              <div className="font-mono text-[10px] text-slate-500">
                {AAGENT_SYSTEM_GATEWAY_EXTENSION.extensionDomain} · Segmentiertes Endlos-Archiv (RAM &amp; Browser entlastet)
              </div>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowAllGateways((prev) => !prev)}
                className="px-2.5 py-1 text-[10px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 cursor-pointer"
              >
                {showAllGateways
                  ? 'Kompakt anzeigen'
                  : `Geladene ${gateways.length} anzeigen`}
              </button>
              {gatewayHasMore && (
                <button
                  type="button"
                  disabled={loadingMoreGateways}
                  onClick={() => {
                    setLoadingMoreGateways(true);
                    void fetchWithDualFailover(
                      `/api/aagent/gateways?offset=${gateways.length}&limit=50`,
                      { method: 'GET' },
                      dualBackendConfig
                    )
                      .then(async (res) => {
                        if (!res.response.ok) return;
                        const gJson = (await parseJsonSafe(res.response)) as {
                          gateways?: ArchivedGatewayRecord[];
                          hasMore?: boolean;
                          totalCount?: number;
                        };
                        if (Array.isArray(gJson.gateways)) {
                          setGateways((prev) => {
                            const byId = new Map(prev.map((g) => [g.sessionId, g]));
                            for (const item of gJson.gateways!) byId.set(item.sessionId, item);
                            return Array.from(byId.values()).sort(
                              (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
                            );
                          });
                        }
                        if (typeof gJson.hasMore === 'boolean') setGatewayHasMore(gJson.hasMore);
                        if (typeof gJson.totalCount === 'number') setGatewayTotalCount(gJson.totalCount);
                        setShowAllGateways(true);
                      })
                      .catch(() => null)
                      .finally(() => setLoadingMoreGateways(false));
                  }}
                  className="px-2.5 py-1 text-[10px] font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  {loadingMoreGateways ? 'Lade...' : 'Weitere laden'}
                </button>
              )}
            </div>
          </div>
          <div className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/50 max-h-60 overflow-y-auto">
            {(showAllGateways ? gateways : gateways.slice(0, 6)).map((gw) => (
              <div
                key={gw.sessionId}
                className="px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="font-mono font-semibold text-slate-800 truncate">
                    {gw.gatewayPath}
                    {gw.active ? ' · aktiv' : ''}
                  </div>
                  <div className="text-slate-500 truncate">
                    {gw.maskId} · {new Date(gw.createdAt).toLocaleString('de-DE')} · {gw.runtime}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(gw.backendUrl);
                    setNotice(`Gateway-Link ${gw.sessionId.slice(0, 8)} kopiert.`);
                  }}
                  className="px-2 py-0.5 rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer shrink-0"
                >
                  Kopieren
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
