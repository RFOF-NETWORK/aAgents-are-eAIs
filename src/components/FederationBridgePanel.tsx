import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  GitBranch,
  Link2,
  RefreshCw,
} from 'lucide-react';
import {
  buildStaticFederationOverview,
  type FederationBridgeOverview,
} from '../../shared/repoFederation';
import { fetchFederationOverview, type DualBackendConfig } from '../lib/dualClient';

interface FederationBridgePanelProps {
  config: DualBackendConfig;
}

export function FederationBridgePanel({ config }: FederationBridgePanelProps) {
  const [overview, setOverview] = useState<FederationBridgeOverview>(() =>
    buildStaticFederationOverview('offline')
  );
  const [loading, setLoading] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const loadOverview = async (forceRefresh = false) => {
    setLoading(true);
    try {
      const data = await fetchFederationOverview(config, { forceRefresh });
      setOverview(data);
    } catch {
      // Keep existing static/cached overview
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview(false);
    // Re-sync when backend preference or auth/github token changes
  }, [config.preference, config.githubToken, config.serverlessUrl]);

  const copyCli = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(id);
      window.setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Clipboard optional
    }
  };

  const stateStyle = (state: FederationBridgeOverview['repos'][number]['state']) => {
    if (state === 'online-public') return 'text-emerald-700 bg-emerald-50 border-emerald-200';
    if (state === 'online-private') return 'text-blue-700 bg-blue-50 border-blue-200';
    if (state === 'requires-token-or-missing')
      return 'text-amber-800 bg-amber-50 border-amber-200';
    return 'text-rose-700 bg-rose-50 border-rose-200';
  };

  const stateLabel = (state: FederationBridgeOverview['repos'][number]['state']) => {
    if (state === 'online-public') return 'Öffentlich live';
    if (state === 'online-private') return 'Privat (Token)';
    if (state === 'requires-token-or-missing') return 'Token / Privat';
    return 'Offline';
  };

  return (
    <section
      id="landing-federation-bridge"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-slate-900">
              Full-Stack Multi-Repo Federation Bridge (Original-CLIs unverändert)
            </h2>
          </div>
          <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
            <strong>RFOF-NETWORK/aAgents-are-eAIs</strong> verbindet{' '}
            <strong>TON-Coin</strong>, <strong>TGRAM</strong>, <strong>SAI</strong> und{' '}
            <strong>cell-cloud-storage</strong> über die nicht-invasive Adapter-API (
            <code className="font-mono text-[11px] bg-slate-100 px-1 py-0.5 rounded">
              /api/federation/repos
            </code>
            ), ohne deren Quellcode oder CLI zu verändern.
          </p>
        </div>

        <button
          type="button"
          disabled={loading}
          onClick={() => void loadOverview(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>{loading ? 'Prüfe Repos...' : 'Live-Status prüfen'}</span>
        </button>
      </div>

      <div className="p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {overview.repos.map((entry) => {
          const { spec } = entry;
          return (
            <div
              key={spec.id}
              className="border border-slate-200 rounded-lg p-4 bg-slate-50/40 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <GitBranch className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {spec.fullName}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold border rounded-md whitespace-nowrap shrink-0 ${stateStyle(
                      entry.state
                    )}`}
                  >
                    {stateLabel(entry.state)}
                  </span>
                </div>

                <div className="text-[11px] font-medium text-slate-700">{spec.roleLabel}</div>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {spec.integrationNotes}
                </p>

                <div className="bg-slate-900 text-slate-100 rounded-md px-2.5 py-2 flex items-center justify-between gap-2">
                  <code className="font-mono text-[10px] truncate">{spec.cloneCli}</code>
                  <button
                    type="button"
                    onClick={() => void copyCli(spec.id, spec.cloneCli)}
                    className="inline-flex items-center gap-1 text-[10px] text-slate-300 hover:text-white cursor-pointer whitespace-nowrap shrink-0"
                    title="CLI-Befehl kopieren"
                  >
                    {copiedKey === spec.id ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedKey === spec.id ? 'Kopiert' : 'CLI'}</span>
                  </button>
                </div>

                {entry.detectedApiEntries.length > 0 && (
                  <div className="text-[10px] font-mono text-slate-500 leading-relaxed">
                    API-Module: {entry.detectedApiEntries.slice(0, 5).join(', ')}
                    {entry.detectedApiEntries.length > 5
                      ? ` (+${entry.detectedApiEntries.length - 5})`
                      : ''}
                  </div>
                )}
              </div>

              <div className="pt-2 border-t border-slate-200/70 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-mono text-[10px] text-slate-500 truncate">
                  {spec.hubBridgeEndpoint}
                </span>
                <div className="flex items-center gap-3">
                  <a
                    href={spec.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 hover:underline whitespace-nowrap"
                  >
                    <span>Repo</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </a>
                  {spec.defaultPagesUrl && (
                    <a
                      href={spec.defaultPagesUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline whitespace-nowrap"
                    >
                      <span>Frontend</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
