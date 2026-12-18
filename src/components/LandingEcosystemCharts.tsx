import { useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type {
  ChainNetworkId,
  EcosystemPublicStats,
  PqcStrategyId,
  SystemEvolutionPillar,
} from '../types/scanner';

interface LandingEcosystemChartsProps {
  stats: EcosystemPublicStats | null;
  loading: boolean;
  selectedNetwork: ChainNetworkId;
  onSelectNetwork: (network: ChainNetworkId) => void;
  onRefresh: () => void;
}

type ChartDimension = 'all' | 'chain' | 'evolution' | 'community';

const PQC_LABELS: Record<PqcStrategyId, string> = {
  'hybrid-ml-dsa-87': 'ML-DSA-87 Hybrid',
  'slh-dsa-sha512': 'SLH-DSA SHA-512',
  'lattice-kyber-seal': 'Kyber-1024 Seal',
};

const PILLAR_ORDER: SystemEvolutionPillar[] = [
  'scanner-forensics',
  'aagent-intelligence',
  'pqc-chain-wallet',
  'vault-auth-security',
  'docs-community-ux',
];

const CATEGORY_COLORS: Record<string, string> = {
  frontend: '#1d4ed8',
  backend: '#0f172a',
  'blockchain-pqc': '#059669',
  'security-vault': '#d97706',
  'serverless-edge': '#64748b',
};

function formatShortTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '—';
  return new Date(ts).toLocaleTimeString('de-DE', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatActionLabel(action: string): string {
  switch (action) {
    case 'SYSTEM_HEARTBEAT':
      return '24/7 System-Takt';
    case 'CODETRACE_AUDIT':
      return 'CodeTrace / Evolution';
    case 'GENESIS':
      return 'Genesis-Fundament';
    case 'WALLET_CREATED':
      return 'Wallet-Erstellung';
    case 'STORE_DEPLOY':
      return 'Store-Deployment';
    case 'SETTINGS_ANCHOR':
      return 'Settings-Anker';
    case 'WALLET_EXT_SYNC':
      return 'Wallet-Erweiterung';
    case 'IDENTITY_LINKED':
      return 'Identität verknüpft';
    case 'CHAT_AUDIT':
      return 'Chat-Audit';
    default:
      return action;
  }
}

export function LandingEcosystemCharts({
  stats,
  loading,
  selectedNetwork,
  onSelectNetwork,
  onRefresh,
}: LandingEcosystemChartsProps) {
  const [dimension, setDimension] = useState<ChartDimension>('all');
  const [hoveredBlockIndex, setHoveredBlockIndex] = useState<number | null>(null);
  const [hoveredPillar, setHoveredPillar] = useState<SystemEvolutionPillar | null>(null);
  const [hoveredEntity, setHoveredEntity] = useState<
    'system-agent' | 'admin-agent' | 'user-agent' | null
  >(null);

  const timeline = stats?.chain.timeline ?? [];
  const activeTimelinePoint = useMemo(() => {
    if (timeline.length === 0) return null;
    if (hoveredBlockIndex !== null) {
      const found = timeline.find((item) => item.index === hoveredBlockIndex);
      if (found) return found;
    }
    return timeline[timeline.length - 1];
  }, [timeline, hoveredBlockIndex]);

  const timelineGeometry = useMemo(() => {
    const width = 620;
    const height = 210;
    const padLeft = 42;
    const padRight = 18;
    const padTop = 20;
    const padBottom = 32;
    const innerW = width - padLeft - padRight;
    const innerH = height - padTop - padBottom;

    if (timeline.length === 0) {
      return {
        width,
        height,
        padLeft,
        padBottom,
        innerW,
        innerH,
        linePath: '',
        areaPath: '',
        points: [] as Array<{
          x: number;
          y: number;
          item: EcosystemPublicStats['chain']['timeline'][number];
        }>,
        minIdx: 0,
        maxIdx: 1,
      };
    }

    const indices = timeline.map((t) => t.index);
    const minIdx = Math.min(...indices);
    const maxIdx = Math.max(...indices);
    const span = Math.max(1, maxIdx - minIdx);

    const points = timeline.map((item, i) => {
      const xRatio = timeline.length === 1 ? 0.5 : i / (timeline.length - 1);
      const yRatio = (item.index - minIdx) / span;
      const x = padLeft + xRatio * innerW;
      const y = padTop + (1 - yRatio) * innerH;
      return { x, y, item };
    });

    const linePath = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath =
      points.length > 0
        ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
        : '';

    return {
      width,
      height,
      padLeft,
      padBottom,
      innerW,
      innerH,
      linePath,
      areaPath,
      points,
      minIdx,
      maxIdx,
    };
  }, [timeline]);

  const radarGeometry = useMemo(() => {
    const levels = stats?.evolution.pillarLevels;
    const labels = stats?.evolution.pillarLabels;
    const cx = 160;
    const cy = 148;
    const maxR = 88;
    const maxLevel = Math.max(
      4,
      ...(levels ? PILLAR_ORDER.map((k) => levels[k] || 1) : [4])
    );

    const rings = [0.25, 0.5, 0.75, 1].map((factor) => {
      const pts = PILLAR_ORDER.map((_, idx) => {
        const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / PILLAR_ORDER.length;
        const r = maxR * factor;
        return `${(cx + Math.cos(angle) * r).toFixed(1)},${(cy + Math.sin(angle) * r).toFixed(1)}`;
      }).join(' ');
      return { factor, pts };
    });

    const axes = PILLAR_ORDER.map((pillar, idx) => {
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / PILLAR_ORDER.length;
      const level = levels?.[pillar] ?? 1;
      const ratio = Math.max(0.22, level / maxLevel);
      const vx = cx + Math.cos(angle) * maxR * ratio;
      const vy = cy + Math.sin(angle) * maxR * ratio;
      const ax = cx + Math.cos(angle) * maxR;
      const ay = cy + Math.sin(angle) * maxR;
      const lx = cx + Math.cos(angle) * (maxR + 28);
      const ly = cy + Math.sin(angle) * (maxR + 22);
      return {
        pillar,
        label: labels?.[pillar] ?? pillar,
        level,
        vx,
        vy,
        ax,
        ay,
        lx,
        ly,
        textAnchor:
          Math.abs(Math.cos(angle)) < 0.25
            ? ('middle' as const)
            : Math.cos(angle) > 0
            ? ('start' as const)
            : ('end' as const),
      };
    });

    const polygonPoints = axes
      .map((a) => `${a.vx.toFixed(1)},${a.vy.toFixed(1)}`)
      .join(' ');

    return { cx, cy, maxLevel, rings, axes, polygonPoints };
  }, [stats]);

  const entityDonut = useMemo(() => {
    const byEntity = stats?.chain.byEntity ?? {
      'system-agent': 1,
      'admin-agent': 0,
      'user-agent': 0,
    };
    const total = Math.max(
      1,
      byEntity['system-agent'] + byEntity['admin-agent'] + byEntity['user-agent']
    );
    const items: Array<{
      key: 'system-agent' | 'admin-agent' | 'user-agent';
      label: string;
      count: number;
      percent: number;
      color: string;
    }> = [
      {
        key: 'system-agent',
        label: 'System-Agent (24/7)',
        count: byEntity['system-agent'],
        percent: Math.round((byEntity['system-agent'] / total) * 1000) / 10,
        color: '#1d4ed8',
      },
      {
        key: 'admin-agent',
        label: 'Admin-Agent (@RFOF-NETWORK)',
        count: byEntity['admin-agent'],
        percent: Math.round((byEntity['admin-agent'] / total) * 1000) / 10,
        color: '#0f172a',
      },
      {
        key: 'user-agent',
        label: 'User-Agenten',
        count: byEntity['user-agent'],
        percent: Math.round((byEntity['user-agent'] / total) * 1000) / 10,
        color: '#059669',
      },
    ];

    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    let cumulativeOffset = 0;

    const slices = items.map((item) => {
      const length = (item.count / total) * circumference;
      const slice = {
        ...item,
        dashArray: `${Math.max(0, length).toFixed(2)} ${circumference.toFixed(2)}`,
        dashOffset: -cumulativeOffset,
      };
      cumulativeOffset += length;
      return slice;
    });

    const activeSlice =
      slices.find((s) => s.key === hoveredEntity) ?? slices[0];

    return { total, radius, slices, activeSlice };
  }, [stats, hoveredEntity]);

  const docsSparkline = useMemo(() => {
    const series = stats?.docs.revisionSeries ?? [];
    const w = 280;
    const h = 68;
    const pad = 8;
    if (series.length === 0) return { w, h, path: '', points: [] as Array<{ x: number; y: number; rev: number; count: number }> };
    const maxVal = Math.max(2, ...series.map((s) => s.changedFilesCount));
    const points = series.map((s, idx) => {
      const x =
        series.length === 1
          ? w / 2
          : pad + (idx / (series.length - 1)) * (w - pad * 2);
      const y = pad + (1 - s.changedFilesCount / maxVal) * (h - pad * 2);
      return { x, y, rev: s.revision, count: s.changedFilesCount };
    });
    const path = points
      .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(' ');
    return { w, h, path, points };
  }, [stats]);

  const topActions = useMemo(() => {
    const entries = Object.entries(stats?.chain.byAction ?? {});
    return entries.sort((a, b) => b[1] - a[1]).slice(0, 5);
  }, [stats]);

  const showChainCard = dimension === 'all' || dimension === 'chain';
  const showEvolutionCard = dimension === 'all' || dimension === 'evolution';
  const showEntityCard = dimension === 'all' || dimension === 'chain';
  const showCommunityCard = dimension === 'all' || dimension === 'community' || dimension === 'evolution';

  return (
    <section
      id="landing-ecosystem-stats"
      className="space-y-6 border-t border-slate-200 pt-8"
      aria-labelledby="ecosystem-stats-heading"
    >
      {/* Header + Segmented Dimension Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Ökosystem-Telemetrie</span>
            <span aria-hidden="true">·</span>
            <span>Aggregierte Echtzeit-Insights ohne Benutzerdaten</span>
            {stats && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">Stand {formatShortTime(stats.generatedAt)}</span>
              </>
            )}
          </div>
          <h2
            id="ecosystem-stats-heading"
            className="text-2xl font-semibold tracking-tight text-slate-900 text-balance"
          >
            aAgent Ökosystem-Statistik &amp; Live-Insights
          </h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Diagramme und Grafiken zeigen Blockchain-Aktivität, autonome 24/7-Ausbaustufen, Codebase-Verteilung sowie Community-Insights direkt aus dem laufenden System.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
            {(['mainnet', 'testnet'] as const).map((net) => {
              const peerHeight = stats?.chain.networks?.[net]?.blockHeight;
              const isSelected = selectedNetwork === net;
              return (
                <button
                  key={net}
                  type="button"
                  onClick={() => onSelectNetwork(net)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                    isSelected
                      ? net === 'testnet'
                        ? 'bg-amber-600 text-white shadow-xs'
                        : 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {net === 'mainnet' ? 'Mainnet' : 'Testnet'}
                  {typeof peerHeight === 'number' ? ` #${peerHeight}` : ''}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg">
            {(
              [
                { id: 'all', label: 'Alle Insights' },
                { id: 'chain', label: 'Chain & PQC' },
                { id: 'evolution', label: '24/7 Evolution' },
                { id: 'community', label: 'Codebase & Voting' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDimension(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  dimension === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-blue-700 ${loading ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>Aktualisieren</span>
          </button>
        </div>
      </div>

      {/* Loading / Empty Guard */}
      {!stats ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-medium text-slate-900">
            {loading
              ? 'Lade statistische Ökosystem-Insights...'
              : 'Ökosystem-Statistik momentan nicht geladen.'}
          </p>
          <p className="text-xs text-slate-500">
            Daten werden automatisch über Serverfull / Serverless synchronisiert.
          </p>
        </div>
      ) : (
        <>
          {/* 4-Column Quantitative KPI Strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500">
                PQC-Chain ({selectedNetwork === 'testnet' ? 'Testnet Sandbox' : 'Mainnet Produktiv'})
              </div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                #{stats.chain.blockHeight} Blöcke
              </div>
              <div className="text-xs text-slate-600 tabular-nums">
                {stats.chain.networks
                  ? `Mainnet #${stats.chain.networks.mainnet.blockHeight} · Testnet #${stats.chain.networks.testnet.blockHeight}`
                  : `${stats.chain.autonomousBlocksCount} autonom · ${stats.chain.merkleIntegrityPercent}% Integrität`}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500">24/7 Selbst-Upgrades</div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                {stats.evolution.totalCycles} Zyklen
              </div>
              <div className="text-xs text-slate-600 tabular-nums">
                {stats.evolution.autoEnabled ? `Aktiv (${stats.evolution.intervalSeconds}s-Takt)` : 'Pausiert'} · 5 Säulen
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500">Codebase &amp; Doku-Historie</div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                {stats.docs.totalLines.toLocaleString('de-DE')} Zeilen
              </div>
              <div className="text-xs text-slate-600 tabular-nums">
                {stats.docs.totalFiles} Dateien · {stats.docs.apiRoutesCount} APIs · {stats.docs.revisionsCount} Revisionen
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-1">
              <div className="text-xs text-slate-500">Insights &amp; Agent Store</div>
              <div className="text-2xl font-bold text-slate-900 tabular-nums">
                {stats.insights.liveCount + stats.insights.votingCount} Insights
              </div>
              <div className="text-xs text-slate-600 tabular-nums">
                {stats.insights.totalVotesUp} Pro-Stimmen · {stats.insights.storeAgentsCount} Store-aApps
              </div>
            </div>
          </div>

          {/* Primary Charts Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            {/* CHART 1: Blockchain Timeline & Growth Trajectory */}
            {showChainCard && (
              <div
                className={`${
                  dimension === 'chain' ? 'lg:col-span-7' : 'lg:col-span-7'
                } bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      01. Block-Wachstum &amp; Hash-Stabilität (Letzte {timeline.length} Blöcke)
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      Mittlere Hash-Entropie {stats.chain.meanHashEntropyBits} Bit · {stats.chain.uniqueDomainsCount} .ai.agent-Domains · {stats.chain.uniqueWalletsCount} Wallets
                    </p>
                  </div>
                  <div className="text-xs font-mono text-slate-600 tabular-nums">
                    {stats.chain.verified ? 'Kette verifiziert' : 'Prüfung aktiv'}
                  </div>
                </div>

                <div className="w-full overflow-x-auto">
                  <svg
                    viewBox={`0 0 ${timelineGeometry.width} ${timelineGeometry.height}`}
                    className="w-full h-52 min-w-[440px]"
                    role="img"
                    aria-label="Liniendiagramm des aktuellen Block-Wachstums im CodeTrace-Ökosystem"
                  >
                    <defs>
                      <linearGradient id="chainAreaGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="#1d4ed8" stopOpacity="0.20" />
                        <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0.01" />
                      </linearGradient>
                    </defs>

                    {/* Horizontal reference grid */}
                    {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
                      const y = 20 + (1 - tick) * timelineGeometry.innerH;
                      const labelVal = Math.round(
                        timelineGeometry.minIdx +
                          tick * (timelineGeometry.maxIdx - timelineGeometry.minIdx)
                      );
                      return (
                        <g key={tick}>
                          <line
                            x1={timelineGeometry.padLeft}
                            x2={timelineGeometry.width - 18}
                            y1={y}
                            y2={y}
                            stroke="#e2e8f0"
                            strokeWidth="1"
                          />
                          <text
                            x={timelineGeometry.padLeft - 6}
                            y={y + 3}
                            textAnchor="end"
                            className="fill-slate-400 text-[10px] font-mono tabular-nums"
                          >
                            #{labelVal}
                          </text>
                        </g>
                      );
                    })}

                    {/* Area + Line */}
                    {timelineGeometry.areaPath && (
                      <path d={timelineGeometry.areaPath} fill="url(#chainAreaGrad)" />
                    )}
                    {timelineGeometry.linePath && (
                      <path
                        d={timelineGeometry.linePath}
                        fill="none"
                        stroke="#1d4ed8"
                        strokeWidth="2.5"
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    )}

                    {/* Interactive Nodes */}
                    {timelineGeometry.points.map(({ x, y, item }) => {
                      const isActive = activeTimelinePoint?.index === item.index;
                      const nodeColor =
                        item.actionType === 'CODETRACE_AUDIT'
                          ? '#059669'
                          : item.entityType === 'admin-agent'
                          ? '#0f172a'
                          : '#1d4ed8';
                      return (
                        <g
                          key={item.index}
                          onMouseEnter={() => setHoveredBlockIndex(item.index)}
                          onClick={() => setHoveredBlockIndex(item.index)}
                          className="cursor-pointer"
                        >
                          <circle cx={x} cy={y} r={10} fill="transparent" />
                          <circle
                            cx={x}
                            cy={y}
                            r={isActive ? 5 : 3.2}
                            fill={nodeColor}
                            stroke="#ffffff"
                            strokeWidth={isActive ? 2 : 1.5}
                          />
                        </g>
                      );
                    })}

                    {/* X-Axis bounds */}
                    {timelineGeometry.points.length > 0 && (
                      <>
                        <text
                          x={timelineGeometry.padLeft}
                          y={timelineGeometry.height - 8}
                          textAnchor="start"
                          className="fill-slate-500 text-[10px] font-mono tabular-nums"
                        >
                          Block #{timelineGeometry.points[0].item.index} (
                          {formatShortTime(timelineGeometry.points[0].item.timestamp)})
                        </text>
                        <text
                          x={timelineGeometry.width - 18}
                          y={timelineGeometry.height - 8}
                          textAnchor="end"
                          className="fill-slate-500 text-[10px] font-mono tabular-nums"
                        >
                          Block #{timelineGeometry.points[timelineGeometry.points.length - 1].item.index} (
                          {formatShortTime(
                            timelineGeometry.points[timelineGeometry.points.length - 1].item.timestamp
                          )}
                          )
                        </text>
                      </>
                    )}
                  </svg>
                </div>

                {/* Live Hover Readout Strip */}
                {activeTimelinePoint && (
                  <div className="border-t border-slate-100 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-slate-900 font-mono tabular-nums">
                        Block #{activeTimelinePoint.index}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{formatActionLabel(activeTimelinePoint.actionType)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize">{activeTimelinePoint.entityType}</span>
                    </div>
                    <div className="font-mono text-slate-500 tabular-nums">
                      {PQC_LABELS[activeTimelinePoint.pqcStrategy] || activeTimelinePoint.pqcStrategy} ·{' '}
                      {formatShortTime(activeTimelinePoint.timestamp)}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* CHART 2: 5-Säulen 24/7 Ausbau-Radar */}
            {showEvolutionCard && (
              <div
                className={`${
                  dimension === 'evolution' ? 'lg:col-span-6' : 'lg:col-span-5'
                } bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-3`}
              >
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    02. 5-Säulen 24/7 Ausbau-Radar
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    Ausbau-Stufen des autonomen aAgent-Systems (Zyklus #1 bis #{stats.evolution.totalCycles})
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row lg:flex-col xl:flex-row items-center gap-4">
                  <svg
                    viewBox="0 0 320 295"
                    className="w-64 h-56 shrink-0"
                    role="img"
                    aria-label="Radar-Diagramm der fünf 24/7-Ausbausäulen"
                  >
                    {/* Concentric Pentagons */}
                    {radarGeometry.rings.map((ring) => (
                      <polygon
                        key={ring.factor}
                        points={ring.pts}
                        fill="none"
                        stroke="#e2e8f0"
                        strokeWidth="1"
                      />
                    ))}

                    {/* Axis Spokes */}
                    {radarGeometry.axes.map((axis) => (
                      <line
                        key={axis.pillar}
                        x1={radarGeometry.cx}
                        y1={radarGeometry.cy}
                        x2={axis.ax}
                        y2={axis.ay}
                        stroke="#e2e8f0"
                        strokeWidth="1"
                      />
                    ))}

                    {/* Shaded Value Polygon */}
                    <polygon
                      points={radarGeometry.polygonPoints}
                      fill="rgba(29, 78, 216, 0.16)"
                      stroke="#1d4ed8"
                      strokeWidth="2.2"
                      strokeLinejoin="round"
                    />

                    {/* Axis Labels & Interactive Nodes */}
                    {radarGeometry.axes.map((axis) => {
                      const active = hoveredPillar === axis.pillar;
                      return (
                        <g
                          key={axis.pillar}
                          onMouseEnter={() => setHoveredPillar(axis.pillar)}
                          onMouseLeave={() => setHoveredPillar(null)}
                          className="cursor-pointer"
                        >
                          <circle
                            cx={axis.vx}
                            cy={axis.vy}
                            r={active ? 6 : 4}
                            fill="#1d4ed8"
                            stroke="#ffffff"
                            strokeWidth="2"
                          />
                          <text
                            x={axis.lx}
                            y={axis.ly}
                            textAnchor={axis.textAnchor}
                            className={`text-[10px] font-medium ${
                              active ? 'fill-blue-700 font-semibold' : 'fill-slate-600'
                            }`}
                          >
                            {axis.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  <div className="flex-1 w-full space-y-2">
                    {radarGeometry.axes.map((axis) => (
                      <div
                        key={axis.pillar}
                        onMouseEnter={() => setHoveredPillar(axis.pillar)}
                        onMouseLeave={() => setHoveredPillar(null)}
                        className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                          hoveredPillar === axis.pillar
                            ? 'border-blue-300 bg-blue-50/60'
                            : 'border-slate-100 bg-slate-50/50'
                        }`}
                      >
                        <span className="text-slate-700 truncate">{axis.label}</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                          Stufe {axis.level}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* CHART 3: Entitäten Donut & PQC-Strategien */}
            {showEntityCard && (
              <div
                className={`${
                  dimension === 'chain' ? 'lg:col-span-5' : 'lg:col-span-5'
                } bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4`}
              >
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    03. Entitäten- &amp; Post-Quantum-Verteilung
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Anteil der 3 Agent-Entitäten sowie genutzter Kryptografie-Suiten &amp; Aktionen
                  </p>
                </div>

                <div className="flex flex-col sm:flex-row items-center gap-5">
                  <svg
                    viewBox="0 0 144 144"
                    className="w-36 h-36 shrink-0"
                    role="img"
                    aria-label="Ringdiagramm der Blockverteilung nach Agent-Entität"
                  >
                    <g transform="rotate(-90 72 72)">
                      <circle
                        cx="72"
                        cy="72"
                        r={entityDonut.radius}
                        fill="none"
                        stroke="#f1f5f9"
                        strokeWidth="16"
                      />
                      {entityDonut.slices.map((slice) => (
                        <circle
                          key={slice.key}
                          cx="72"
                          cy="72"
                          r={entityDonut.radius}
                          fill="none"
                          stroke={slice.color}
                          strokeWidth={hoveredEntity === slice.key ? 19 : 16}
                          strokeDasharray={slice.dashArray}
                          strokeDashoffset={slice.dashOffset}
                          onMouseEnter={() => setHoveredEntity(slice.key)}
                          onMouseLeave={() => setHoveredEntity(null)}
                          className="cursor-pointer transition-all"
                        />
                      ))}
                    </g>
                    <text
                      x="72"
                      y="68"
                      textAnchor="middle"
                      className="fill-slate-900 text-lg font-bold tabular-nums"
                    >
                      {entityDonut.activeSlice.percent}%
                    </text>
                    <text
                      x="72"
                      y="84"
                      textAnchor="middle"
                      className="fill-slate-500 text-[10px] tabular-nums"
                    >
                      {entityDonut.activeSlice.count} Blöcke
                    </text>
                  </svg>

                  <div className="flex-1 w-full space-y-2.5">
                    {entityDonut.slices.map((slice) => (
                      <div
                        key={slice.key}
                        onMouseEnter={() => setHoveredEntity(slice.key)}
                        onMouseLeave={() => setHoveredEntity(null)}
                        className="space-y-1 cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-xs">
                          <span className="inline-flex items-center gap-2 text-slate-700">
                            <span
                              className="w-2.5 h-2.5 rounded-xs shrink-0"
                              style={{ backgroundColor: slice.color }}
                              aria-hidden="true"
                            />
                            <span>{slice.label}</span>
                          </span>
                          <span className="font-mono text-slate-900 tabular-nums">
                            {slice.count} ({slice.percent}%)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* PQC Suites & Top Actions Proportional Bars */}
                <div className="border-t border-slate-100 pt-3 space-y-3">
                  <div className="space-y-1.5">
                    <div className="text-xs font-medium text-slate-700">
                      PQC-Kryptografie-Verteilung
                    </div>
                    {(Object.keys(PQC_LABELS) as PqcStrategyId[]).map((strat) => {
                      const count = stats.chain.byStrategy[strat] ?? 0;
                      const pct = Math.round((count / entityDonut.total) * 100);
                      return (
                        <div key={strat} className="space-y-1 text-xs">
                          <div className="flex justify-between text-slate-600 tabular-nums">
                            <span>{PQC_LABELS[strat]}</span>
                            <span className="font-mono">
                              {count} ({pct}%)
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-blue-700 rounded-full"
                              style={{ width: `${Math.max(count > 0 ? 4 : 0, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {topActions.length > 0 && (
                    <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 tabular-nums">
                      {topActions.map(([action, count]) => (
                        <span key={action}>
                          {formatActionLabel(action)}: <strong className="text-slate-800">{count}</strong>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* CHART 4: Codebase-Architektur, Lebende Doku & Insights Quorum */}
            {showCommunityCard && (
              <div
                className={`${
                  dimension === 'community' || dimension === 'evolution'
                    ? 'lg:col-span-6'
                    : 'lg:col-span-7'
                } bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between space-y-4`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      04. Codebase-Schichten, Doku-Wachstum &amp; Insights-Quorum
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                      Live-Bestandsanalyse ({stats.docs.totalFiles} Module · {stats.docs.rulesCount} Schreib-Regeln) &amp; Community-Stimmen
                    </p>
                  </div>
                  <div className="text-xs font-mono text-slate-600 tabular-nums">
                    {stats.insights.rfofStoreAgentsCount} @RFOF · {stats.insights.communityStoreAgentsCount} Community
                  </div>
                </div>

                {/* Stacked Proportional Bar of Codebase Layers */}
                <div className="space-y-2.5">
                  <div className="h-3 w-full rounded-full overflow-hidden flex bg-slate-100">
                    {stats.docs.categoryBreakdown.map((cat) => (
                      <div
                        key={cat.category}
                        title={`${cat.label}: ${cat.linesCount} Zeilen (${cat.sharePercent}%)`}
                        style={{
                          width: `${Math.max(cat.linesCount > 0 ? 3 : 0, cat.sharePercent)}%`,
                          backgroundColor: CATEGORY_COLORS[cat.category] || '#334155',
                        }}
                      />
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs">
                    {stats.docs.categoryBreakdown.map((cat) => (
                      <div
                        key={cat.category}
                        className="flex items-center justify-between gap-2 tabular-nums"
                      >
                        <span className="inline-flex items-center gap-2 text-slate-700 truncate">
                          <span
                            className="w-2.5 h-2.5 rounded-xs shrink-0"
                            style={{ backgroundColor: CATEGORY_COLORS[cat.category] || '#334155' }}
                            aria-hidden="true"
                          />
                          <span className="truncate">{cat.label}</span>
                        </span>
                        <span className="font-mono text-slate-900 shrink-0">
                          {cat.linesCount.toLocaleString('de-DE')} Z. ({cat.sharePercent}%)
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Lower Split: Docs Growth Sparkline + Insights Statistical Bars */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 border-t border-slate-100 pt-4 items-center">
                  <div className="md:col-span-5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        Doku-Historie (#0 → #{Math.max(0, stats.docs.revisionsCount - 1)})
                      </span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        {stats.docs.revisionsCount} Rev.
                      </span>
                    </div>
                    <svg
                      viewBox={`0 0 ${docsSparkline.w} ${docsSparkline.h}`}
                      className="w-full h-16 bg-slate-50/70 border border-slate-100 rounded-lg"
                      role="img"
                      aria-label="Sparkline der Dokumentations-Revisionen"
                    >
                      {docsSparkline.path && (
                        <path
                          d={docsSparkline.path}
                          fill="none"
                          stroke="#059669"
                          strokeWidth="2"
                          strokeLinejoin="round"
                        />
                      )}
                      {docsSparkline.points.map((pt) => (
                        <circle
                          key={pt.rev}
                          cx={pt.x}
                          cy={pt.y}
                          r="2.8"
                          fill="#059669"
                          stroke="#ffffff"
                          strokeWidth="1"
                        >
                          <title>
                            Revision #{pt.rev}: {pt.count} geänderte Dateien
                          </title>
                        </circle>
                      ))}
                    </svg>
                  </div>

                  <div className="md:col-span-7 space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-slate-800">
                        Button-Sites &amp; Insights Quorum-Statistik
                      </span>
                      <span className="text-slate-500 tabular-nums">
                        {stats.insights.totalVotesUp} Pro / {stats.insights.totalVotesDown} Contra
                      </span>
                    </div>
                    {stats.insights.topInsights.length === 0 ? (
                      <div className="text-xs text-slate-500 py-2">
                        Noch keine Community-Insights veröffentlicht. Nach dem Login im aAgent Chat erstellbar.
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {stats.insights.topInsights.slice(0, 3).map((ins) => {
                          const netVotes = Math.max(0, ins.votesUp - ins.votesDown);
                          const pct =
                            ins.status === 'live-admin' || ins.status === 'approved'
                              ? 100
                              : Math.min(100, Math.round((netVotes / Math.max(1, ins.quorumTarget)) * 100));
                          return (
                            <div key={ins.id} className="space-y-1 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-slate-700 truncate font-medium">
                                  {ins.buttonLabel}
                                </span>
                                <span className="font-mono text-slate-500 tabular-nums shrink-0">
                                  {ins.status === 'live-admin'
                                    ? `Admin Live (v${ins.editsCount || 1})`
                                    : ins.status === 'approved'
                                    ? 'Community Live'
                                    : `${netVotes}/${ins.quorumTarget} Quorum`}
                                </span>
                              </div>
                              <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    ins.status === 'live-admin' || ins.status === 'approved'
                                      ? 'bg-emerald-600'
                                      : 'bg-blue-700'
                                  }`}
                                  style={{ width: `${Math.max(8, pct)}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
