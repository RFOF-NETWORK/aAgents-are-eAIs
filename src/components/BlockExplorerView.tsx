import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Blocks,
  Cpu,
  Globe,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Wallet,
} from 'lucide-react';
import {
  buildWalletAgentExtension,
  CHAIN_NETWORKS,
  computeChainWalletAnalytics,
  describeChainHashMeaning,
  enrichChainBlockMetadata,
  PQC_STRATEGIES,
  toAiAgentDomain,
  toNetworkDomain,
  toNetworkWalletAddress,
} from '../../shared/pqcBlockchain';
import type {
  AgentEntityType,
  AuthUser,
  ChainBlock,
  ChainLedgerStatus,
  ChainNetworkId,
} from '../types/scanner';

type ExplorerTab = 'live' | 'foundation' | 'mine';
type EntityFilter = 'all' | AgentEntityType;

interface BlockExplorerViewProps {
  authUser: AuthUser | null;
  chainStatus: ChainLedgerStatus | null;
  chainLoading: boolean;
  selectedNetwork: ChainNetworkId;
  onSelectNetwork: (network: ChainNetworkId) => void;
  activeRuntime: string;
  onRefreshChain: () => Promise<void>;
  onAnchorChainBlock: (summary: string) => Promise<void>;
  onTriggerTestnetFaucet?: () => Promise<void>;
  onOpenLogin: () => void;
  onOpenSettings: () => void;
}

function entityLabelDe(entity: AgentEntityType | undefined): string {
  switch (entity) {
    case 'admin-agent':
      return 'Admin Agent';
    case 'system-agent':
      return 'System Agent';
    default:
      return 'User Agent';
  }
}

export function BlockExplorerView({
  authUser,
  chainStatus,
  chainLoading,
  selectedNetwork,
  onSelectNetwork,
  activeRuntime,
  onRefreshChain,
  onAnchorChainBlock,
  onTriggerTestnetFaucet,
  onOpenLogin,
  onOpenSettings,
}: BlockExplorerViewProps) {
  const [explorerTab, setExplorerTab] = useState<ExplorerTab>('live');
  const [entityFilter, setEntityFilter] = useState<EntityFilter>('all');
  const [livePolling, setLivePolling] = useState(true);
  const [selectedBlockHash, setSelectedBlockHash] = useState<string | null>(null);

  const activeNetMeta = CHAIN_NETWORKS[selectedNetwork];

  // Live 24/7 polling to surface autonomous System Agent block movement
  useEffect(() => {
    if (!livePolling) return;
    const timer = setInterval(() => {
      void onRefreshChain().catch(() => {});
    }, 7000);
    return () => clearInterval(timer);
  }, [livePolling, onRefreshChain]);

  const allMergedBlocks = useMemo(() => {
    const byIndex = new Map<number, ChainBlock>();
    for (const b of chainStatus?.foundationBlocks || []) {
      byIndex.set(b.index, enrichChainBlockMetadata(b));
    }
    for (const b of chainStatus?.blocks || []) {
      byIndex.set(b.index, enrichChainBlockMetadata(b));
    }
    return Array.from(byIndex.values()).sort((a, b) => b.index - a.index);
  }, [chainStatus]);

  const foundationBlocks = useMemo(() => {
    return allMergedBlocks
      .filter((b) => b.index < 6)
      .sort((a, b) => a.index - b.index);
  }, [allMergedBlocks]);

  const analytics = useMemo(() => {
    if (chainStatus?.analytics) return chainStatus.analytics;
    return computeChainWalletAnalytics(allMergedBlocks);
  }, [chainStatus?.analytics, allMergedBlocks]);

  const walletExt = useMemo(
    () => buildWalletAgentExtension(authUser, selectedNetwork),
    [authUser, selectedNetwork]
  );

  const userEntityType: AgentEntityType = authUser
    ? authUser.isRfofNetwork || authUser.role === 'owner'
      ? 'admin-agent'
      : 'user-agent'
    : 'user-agent';

  const userBaseDomain = authUser
    ? authUser.agentDomain ||
      toAiAgentDomain(authUser.username || authUser.displayName, authUser.walletAddress, userEntityType)
    : null;

  const userAiDomain = userBaseDomain ? toNetworkDomain(userBaseDomain, selectedNetwork) : null;
  const userNetWallet = authUser?.walletAddress
    ? toNetworkWalletAddress(authUser.walletAddress, selectedNetwork)
    : '';

  const myInteractions = useMemo(() => {
    if (!authUser) return [];
    const targetWallet = userNetWallet.toLowerCase();
    const rawWallet = (authUser.walletAddress || '').toLowerCase();
    const targetDomain = (userAiDomain || '').toLowerCase();
    const targetDisplay = authUser.displayName.toLowerCase();
    return allMergedBlocks.filter((b) => {
      const blkWallet = b.walletAddress?.toLowerCase() || '';
      if (targetWallet && blkWallet === targetWallet) return true;
      if (rawWallet && blkWallet === rawWallet) return true;
      if (targetDomain && b.agentDomain?.toLowerCase() === targetDomain) return true;
      if (b.actorDisplayName.toLowerCase() === targetDisplay) return true;
      return false;
    });
  }, [allMergedBlocks, authUser, userNetWallet, userAiDomain]);

  const visibleBlocks = useMemo(() => {
    const source =
      explorerTab === 'foundation'
        ? foundationBlocks
        : explorerTab === 'mine'
        ? myInteractions
        : allMergedBlocks;
    return source.filter((b) => {
      if (entityFilter !== 'all' && b.entityType !== entityFilter) return false;
      return true;
    });
  }, [explorerTab, foundationBlocks, myInteractions, allMergedBlocks, entityFilter]);

  const inspectedBlock = useMemo(() => {
    if (selectedBlockHash) {
      const hit = allMergedBlocks.find((b) => b.blockHash === selectedBlockHash);
      if (hit) return hit;
    }
    return visibleBlocks[0] ?? allMergedBlocks[0] ?? null;
  }, [selectedBlockHash, allMergedBlocks, visibleBlocks]);

  const inspectedMeaning = useMemo(
    () => (inspectedBlock ? inspectedBlock.hashMeaning || describeChainHashMeaning(inspectedBlock) : null),
    [inspectedBlock]
  );

  return (
    <section
      id="center-blockchain-explorer"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Top Explorer Header */}
      <div className="p-5 sm:p-6 border-b border-slate-200 bg-slate-50/70 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-base font-semibold text-slate-900">
            <Blocks className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>
              CodeTrace Blockchain Explorer &amp; Wallet Agent Extension
            </span>
          </div>
          <p className="text-xs text-slate-600">
            Autonomer 24/7 Ledger (<span className="font-mono">{chainStatus?.chainId || activeNetMeta.chainId}</span> ·{' '}
            <strong>{selectedNetwork === 'testnet' ? 'Testnet (Sandbox)' : 'Mainnet (Produktiv)'}</strong>) mit drei Entitäten: <strong>Admin Agent</strong>, <strong>System Agent ({activeNetMeta.systemDomain})</strong> und <strong>User Agent</strong>. Integrität:{' '}
            <strong className={chainStatus?.verified !== false ? 'text-emerald-700' : 'text-rose-700'}>
              {chainStatus?.verified !== false ? '100% Verifiziert' : 'Abweichung erkannt'}
            </strong>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {/* Segmented Mainnet / Testnet Switcher */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(['mainnet', 'testnet'] as const).map((net) => {
              const peerHeight = chainStatus?.peerNetworkSummary?.[net]?.blockHeight;
              const isSelected = selectedNetwork === net;
              return (
                <button
                  key={net}
                  type="button"
                  onClick={() => onSelectNetwork(net)}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    isSelected
                      ? net === 'testnet'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-700 hover:text-slate-900'
                  }`}
                >
                  {net === 'mainnet' ? 'Mainnet' : 'Testnet'}
                  {typeof peerHeight === 'number' ? ` (#${peerHeight})` : ''}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setLivePolling((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              livePolling
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-white border-slate-200 text-slate-700'
            }`}
          >
            <Activity className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{livePolling ? '24/7 Live-Sync aktiv' : 'Live-Sync pausiert'}</span>
          </button>

          <button
            type="button"
            onClick={() => void onRefreshChain()}
            disabled={chainLoading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${chainLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Sync</span>
          </button>

          {selectedNetwork === 'testnet' && authUser && onTriggerTestnetFaucet && (
            <button
              type="button"
              onClick={() => void onTriggerTestnetFaucet()}
              disabled={chainLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-amber-600 rounded-lg hover:bg-amber-700 whitespace-nowrap cursor-pointer"
            >
              <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Testnet Faucet (+1000 tCT)</span>
            </button>
          )}

          {authUser && (
            <button
              type="button"
              onClick={() =>
                void onAnchorChainBlock(
                  `${activeNetMeta.label} Checkpoint durch ${userAiDomain || authUser.displayName} (${activeRuntime})`
                )
              }
              disabled={chainLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Block auf {activeNetMeta.label} verankern</span>
            </button>
          )}
        </div>
      </div>

      {/* Wallet Agent Extension & Live Hash Statistics */}
      <div className="p-5 sm:p-6 border-b border-slate-200 space-y-5">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
          {/* Wallet as Agent Extension of System Main Agent */}
          <div className="lg:col-span-5 p-4 bg-slate-950 text-slate-100 rounded-xl flex flex-col justify-between space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-300">
                  <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Wallet als Agent-Erweiterung ({activeNetMeta.label})</span>
                </span>
                <span className="text-[11px] font-mono text-emerald-300">
                  {entityLabelDe(walletExt.entityType)}
                </span>
              </div>
              <div className="text-xs text-slate-300">
                Erweiterung <span className="font-mono text-white">{walletExt.extensionId}</span> des Haupt-Agenten <span className="font-mono text-white">{walletExt.parentSystemAgent}</span> ({walletExt.parentSystemDomain})
              </div>
            </div>

            <div className="space-y-1 text-[11px] font-mono border-t border-slate-800 pt-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Domain ({activeNetMeta.domainSuffix}):</span>
                <span className="text-emerald-300 truncate">{walletExt.agentDomain}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Wallet-Adresse:</span>
                <span className="text-slate-100 truncate">{walletExt.walletAddress}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">System 24/7 Wallet:</span>
                <span className="text-slate-400 truncate">{activeNetMeta.systemWallet}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">PQC-Suite:</span>
                <span className="text-blue-200 truncate">
                  {PQC_STRATEGIES[walletExt.pqcStrategy].name}
                </span>
              </div>
            </div>

            <ul className="text-[11px] text-slate-300 space-y-1 border-t border-slate-800 pt-2.5">
              {walletExt.capabilities.map((cap) => (
                <li key={cap}>· {cap}</li>
              ))}
            </ul>
          </div>

          {/* Hash- & Entity Statistics Matrix */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div className="text-[11px] text-slate-500">Block-Höhe &amp; Basis</div>
              <div className="text-xl font-semibold text-slate-900 tabular-nums font-mono">
                #{analytics.totalBlocks}
              </div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                {analytics.foundationCount}/6 Basis · +{analytics.liveBlocksSinceFoundation} Live
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div className="text-[11px] text-slate-500">Hash-Entropie (SHA-512)</div>
              <div className="text-xl font-semibold text-slate-900 tabular-nums font-mono">
                {analytics.meanHashEntropyBits} b
              </div>
              <div className="text-[11px] text-emerald-700 tabular-nums">
                Merkle {analytics.merkleIntegrityPercent}% intakt
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div className="text-[11px] text-slate-500">Drei Entitäten</div>
              <div className="text-xs font-mono text-slate-900 tabular-nums space-y-0.5 pt-0.5">
                <div>Admin: {analytics.byEntity['admin-agent']}</div>
                <div>System: {analytics.byEntity['system-agent']}</div>
                <div>User: {analytics.byEntity['user-agent']}</div>
              </div>
            </div>

            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-1">
              <div className="text-[11px] text-slate-500">.ai.agent Netzwerk</div>
              <div className="text-xl font-semibold text-slate-900 tabular-nums font-mono">
                {analytics.uniqueDomainsCount}
              </div>
              <div className="text-[11px] text-slate-600 tabular-nums">
                {analytics.uniqueWalletsCount} Wallets · {analytics.autonomousBlocksCount} Auto-24/7
              </div>
            </div>

            {/* PQC Strategy & Hash Usage Bar */}
            <div className="col-span-2 sm:col-span-4 p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-4 text-slate-700">
                <span className="font-medium text-slate-900">PQC-Hash-Verteilung:</span>
                <span className="font-mono tabular-nums">
                  ML-DSA-87: {analytics.byStrategy['hybrid-ml-dsa-87']}
                </span>
                <span className="font-mono tabular-nums">
                  SLH-DSA: {analytics.byStrategy['slh-dsa-sha512']}
                </span>
                <span className="font-mono tabular-nums">
                  ML-KEM-1024: {analytics.byStrategy['lattice-kyber-seal']}
                </span>
              </div>
              {analytics.lastAutonomousAt && (
                <span className="text-[11px] text-slate-500 font-mono tabular-nums">
                  Letzter 24/7 System-Block:{' '}
                  {new Date(analytics.lastAutonomousAt).toLocaleTimeString('de-DE')}
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Interactive Tabs: All Live Blocks / First 6 Foundation Blocks / My .ai.agent Interactions */}
      <div className="px-5 sm:px-6 py-3.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setExplorerTab('live')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              explorerTab === 'live'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Live-Bewegung ({allMergedBlocks.length})
          </button>
          <button
            type="button"
            onClick={() => setExplorerTab('foundation')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              explorerTab === 'foundation'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Erste 6 Basis-Blöcke (#0–#5)
          </button>
          <button
            type="button"
            onClick={() => setExplorerTab('mine')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              explorerTab === 'mine'
                ? 'bg-white text-blue-700 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Eigene Interaktionen{authUser ? ` (${myInteractions.length})` : ''}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
          {(
            [
              { id: 'all', label: 'Alle Entitäten' },
              { id: 'admin-agent', label: 'Admin Agent' },
              { id: 'system-agent', label: 'System Agent' },
              { id: 'user-agent', label: 'User Agent' },
            ] as const
          ).map((ent) => (
            <button
              key={ent.id}
              type="button"
              onClick={() => setEntityFilter(ent.id)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                entityFilter === ent.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {ent.label}
            </button>
          ))}
        </div>
      </div>

      {/* Dedicated "Eigene Interaktionen" Banner showing Wallet Address + Username.ai.agent */}
      {explorerTab === 'mine' && (
        <div className="px-5 sm:px-6 py-4 border-b border-slate-200 bg-blue-50/40">
          {authUser ? (
            <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">
                  <Globe className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  <span className="font-mono">{userAiDomain}</span>
                  <span className="text-slate-400" aria-hidden="true">·</span>
                  <span>{entityLabelDe(userEntityType)}</span>
                </div>
                <div className="text-slate-600 font-mono">
                  Nutzername: {authUser.displayName} · Wallet:{' '}
                  {authUser.walletAddress || 'Noch keine Wallet verknüpft'}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenSettings}
                className="px-3 py-1.5 text-xs font-medium text-blue-700 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 cursor-pointer"
              >
                Wallet &amp; Phrase in Settings öffnen
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <span className="text-slate-700">
                Melde dich an (Benutzername &amp; Passwort oder Wallet &amp; Phrase), um hier deine eigene{' '}
                <span className="font-mono">.ai.agent</span> Domain, deine Wallet-Adresse und deine persönlichen Blockchain-Interaktionen zu sehen.
              </span>
              <button
                type="button"
                onClick={onOpenLogin}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                Jetzt anmelden
              </button>
            </div>
          )}
        </div>
      )}

      {/* Split Explorer: Live Block List (left) + Hash Meaning & Statistical Inspector (right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="lg:col-span-7 divide-y divide-slate-200 max-h-[460px] overflow-y-auto">
          {visibleBlocks.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Keine Blöcke in dieser Filteransicht gefunden.
            </div>
          ) : (
            visibleBlocks.map((blk) => {
              const selected = inspectedBlock?.blockHash === blk.blockHash;
              return (
                <button
                  key={blk.blockHash}
                  type="button"
                  onClick={() => setSelectedBlockHash(blk.blockHash)}
                  className={`w-full text-left px-5 py-3.5 transition-colors cursor-pointer ${
                    selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        #{blk.index}
                      </span>
                      <span className="text-[11px] font-medium text-slate-700">
                        {entityLabelDe(blk.entityType)}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-blue-700 truncate">
                        {blk.agentDomain}
                      </span>
                      <span className="text-slate-300" aria-hidden="true">·</span>
                      <span className="font-mono text-[11px] text-slate-600">
                        {blk.actionType}
                      </span>
                      {blk.index < 6 && (
                        <span className="text-[11px] font-medium text-amber-700">
                          · Basis-Block
                        </span>
                      )}
                    </div>
                    <span className="font-mono text-[10px] text-slate-500 tabular-nums shrink-0">
                      {new Date(blk.timestamp).toLocaleTimeString('de-DE')}
                    </span>
                  </div>

                  <div className="mt-1 text-xs text-slate-700">{blk.summary}</div>

                  <div className="mt-1 flex flex-wrap items-center gap-3 font-mono text-[10px] text-slate-500">
                    <span>Hash: {blk.blockHash.slice(0, 18)}…</span>
                    <span>Merkle: {blk.merkleRoot.slice(0, 14)}…</span>
                    {blk.walletAddress && <span>Wallet: {blk.walletAddress.slice(0, 14)}…</span>}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right: Detailed Hash Inspector & Statistical Meaning */}
        <div className="lg:col-span-5 p-5 bg-slate-50/40 space-y-4">
          {inspectedBlock && inspectedMeaning ? (
            <>
              <div className="flex items-start justify-between gap-2 border-b border-slate-200 pb-3">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <Cpu className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    <span className="font-mono tabular-nums">Block #{inspectedBlock.index}</span>
                    <span>· {entityLabelDe(inspectedBlock.entityType)}</span>
                  </div>
                  <div className="text-xs font-mono text-blue-700 mt-0.5">
                    {inspectedBlock.agentDomain} ({inspectedBlock.actorDisplayName})
                  </div>
                </div>
                <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                  {new Date(inspectedBlock.timestamp).toLocaleString('de-DE')}
                </span>
              </div>

              <div className="space-y-3 text-xs">
                <div>
                  <div className="font-semibold text-slate-800">Block-Hash (SHA-512)</div>
                  <div className="font-mono text-[11px] text-slate-600 break-all mt-0.5">
                    {inspectedBlock.blockHash}
                  </div>
                  <p className="text-slate-600 mt-1">{inspectedMeaning.blockHashMeaning}</p>
                </div>

                <div>
                  <div className="font-semibold text-slate-800">Merkle-Root</div>
                  <div className="font-mono text-[11px] text-slate-600 break-all mt-0.5">
                    {inspectedBlock.merkleRoot}
                  </div>
                  <p className="text-slate-600 mt-1">{inspectedMeaning.merkleMeaning}</p>
                </div>

                <div>
                  <div className="font-semibold text-slate-800">Payload-Hash</div>
                  <div className="font-mono text-[11px] text-slate-600 break-all mt-0.5">
                    {inspectedBlock.payloadHash}
                  </div>
                  <p className="text-slate-600 mt-1">{inspectedMeaning.payloadMeaning}</p>
                </div>

                <div>
                  <div className="font-semibold text-slate-800">PQC-Signatur</div>
                  <div className="font-mono text-[11px] text-emerald-700 break-all mt-0.5">
                    {inspectedBlock.pqcSignature}
                  </div>
                  <p className="text-slate-600 mt-1">{inspectedMeaning.pqcMeaning}</p>
                </div>

                {inspectedBlock.walletAddress && (
                  <div className="pt-2 border-t border-slate-200 font-mono text-[11px] text-slate-600">
                    Signierende Wallet: {inspectedBlock.walletAddress}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="text-xs text-slate-500">
              Wähle links einen Block aus, um alle Hashes und deren Bedeutung zu inspizieren.
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
