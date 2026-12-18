import { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileJson,
  KeyRound,
  Layers,
  Lock,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Store,
  Trash2,
  Upload,
  Wrench,
  XCircle,
} from 'lucide-react';
import { CANONICAL_SITE_MODULES } from '../../shared/aAppRegistry';
import { buildPythonAgentScript, slugifyAgentFilename } from '../lib/agentTemplates';
import {
  fetchEnvironmentReadiness,
  sanitizeBaseUrl,
  type BackendPreference,
  type DualBackendConfig,
  type RuntimeTarget,
} from '../lib/dualClient';
import type {
  AAppSiteManifest,
  AgentToolsConfig,
  AuthUser,
  CustomAgentProfile,
  EnvironmentReadiness,
  ScanSourceMode,
} from '../types/scanner';

interface AgentLaunchpadViewProps {
  agents: CustomAgentProfile[];
  activeAgentId: string;
  activeAAppManifest: AAppSiteManifest;
  onSelectAndLaunchAgent: (agent: CustomAgentProfile) => void;
  onSaveAgent: (agent: CustomAgentProfile) => void;
  onDeleteAgent: (id: string) => void;
  authUser: AuthUser | null;
  onGoToCenter: () => void;
  onDeployToStore: (agent: CustomAgentProfile) => Promise<void>;
  backendPreference: BackendPreference;
  onChangeBackendPreference: (pref: BackendPreference) => void;
  serverlessUrl: string;
  onChangeServerlessUrl: (url: string) => void;
  activeRuntime: RuntimeTarget;
  sessionId: string;
  sessionToken: string;
  sessionStoreMode: string;
  isCheckingSession: boolean;
  backendStatusMessage: string | null;
  onSyncSession: (forceNew?: boolean) => Promise<void>;
  githubToken: string;
  onChangeGithubToken: (token: string) => void;
  isVerifyingToken: boolean;
  tokenVerifyInfo: { status: 'idle' | 'valid' | 'invalid'; message?: string };
  onVerifyGithubToken: () => Promise<void>;
  dualBackendConfig: DualBackendConfig;
  sessionSecretDraft: string;
  onChangeSessionSecretDraft: (val: string) => void;
  allowedOriginDraft: string;
  onChangeAllowedOriginDraft: (val: string) => void;
  upstashUrlDraft: string;
  onChangeUpstashUrlDraft: (val: string) => void;
  upstashTokenDraft: string;
  onChangeUpstashTokenDraft: (val: string) => void;
}

const DEFAULT_TOOLS: AgentToolsConfig = {
  googleSearch: true,
  githubCodeSearch: true,
  githubRepoExplorer: true,
  rawSourceInspect: true,
};

function generateHexSecret(bytesLen = 32): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateUrlSafeToken(bytesLen = 36): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function getDefaultOrigin(): string {
  return typeof window !== 'undefined' ? window.location.origin : 'https://deine-app.run.app';
}

export function AgentLaunchpadView({
  agents,
  activeAgentId,
  activeAAppManifest,
  onSelectAndLaunchAgent,
  onSaveAgent,
  onDeleteAgent,
  authUser,
  onGoToCenter,
  onDeployToStore,
  backendPreference,
  onChangeBackendPreference,
  serverlessUrl,
  onChangeServerlessUrl,
  activeRuntime,
  sessionId,
  sessionToken,
  sessionStoreMode,
  isCheckingSession,
  backendStatusMessage,
  onSyncSession,
  githubToken,
  onChangeGithubToken,
  isVerifyingToken,
  tokenVerifyInfo,
  onVerifyGithubToken,
  dualBackendConfig,
  sessionSecretDraft,
  onChangeSessionSecretDraft,
  allowedOriginDraft,
  onChangeAllowedOriginDraft,
  upstashUrlDraft,
  onChangeUpstashUrlDraft,
  upstashTokenDraft,
  onChangeUpstashTokenDraft,
}: AgentLaunchpadViewProps) {
  const [readiness, setReadiness] = useState<EnvironmentReadiness | null>(null);
  const [readinessError, setReadinessError] = useState<string | null>(null);
  const [isCheckingReadiness, setIsCheckingReadiness] = useState(false);

  const [showTokenPlain, setShowTokenPlain] = useState(false);
  const [copiedSessionToken, setCopiedSessionToken] = useState(false);
  const [copiedEnvSnippet, setCopiedEnvSnippet] = useState(false);
  const [copiedFieldKey, setCopiedFieldKey] = useState<string | null>(null);
  const [urlValidationError, setUrlValidationError] = useState<string | null>(null);

  // Agent Builder form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [defaultSourceMode, setDefaultSourceMode] = useState<ScanSourceMode>('all');
  const [category, setCategory] = useState<NonNullable<CustomAgentProfile['category']>>('plagiarism');
  const [thinkingDepth, setThinkingDepth] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('LOW');
  const [maxTurns, setMaxTurns] = useState<number>(5);
  const [tools, setTools] = useState<AgentToolsConfig>(DEFAULT_TOOLS);
  const [builderFeedback, setBuilderFeedback] = useState<string | null>(null);
  const [deployingAgentId, setDeployingAgentId] = useState<string | null>(null);
  const agentImportRef = useRef<HTMLInputElement | null>(null);

  const loadReadiness = async () => {
    setIsCheckingReadiness(true);
    setReadinessError(null);
    try {
      const result = await fetchEnvironmentReadiness(dualBackendConfig);
      setReadiness(result);
    } catch (err) {
      setReadinessError(
        err instanceof Error ? err.message : 'Health-Status konnte nicht geladen werden.'
      );
    } finally {
      setIsCheckingReadiness(false);
    }
  };

  useEffect(() => {
    void loadReadiness();
  }, []);

  const resetBuilder = () => {
    setEditingId(null);
    setName('');
    setDescription('');
    setSystemPrompt('');
    setDefaultSourceMode('all');
    setCategory('plagiarism');
    setThinkingDepth('LOW');
    setMaxTurns(5);
    setTools(DEFAULT_TOOLS);
    setBuilderFeedback(null);
  };

  const loadIntoBuilder = (source: CustomAgentProfile, asClone: boolean) => {
    setEditingId(asClone ? null : source.id);
    setName(asClone ? `${source.name} (Kopie)` : source.name);
    setDescription(source.description);
    setSystemPrompt(source.systemPrompt);
    setDefaultSourceMode(source.defaultSourceMode);
    setCategory(source.category || 'plagiarism');
    setThinkingDepth(source.thinkingDepth);
    setMaxTurns(source.maxTurns);
    setTools({ ...source.tools });
    setBuilderFeedback(
      asClone
        ? `Vorlage „${source.name}“ geladen – passe sie nach Wunsch an und speichere.`
        : `Bearbeite Agent „${source.name}“.`
    );
  };

  const buildProfileFromForm = (): CustomAgentProfile | null => {
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setBuilderFeedback('Bitte gib dem Agenten einen Namen (mindestens 2 Zeichen).');
      return null;
    }
    if (systemPrompt.trim().length < 15) {
      setBuilderFeedback(
        'Bitte beschreibe die Agent-Mission im System-Prompt (mindestens 15 Zeichen).'
      );
      return null;
    }

    const existing = editingId ? agents.find((a) => a.id === editingId) : undefined;
    return {
      id: existing && !existing.isBuiltin ? existing.id : `agent-${crypto.randomUUID()}`,
      name: trimmedName.slice(0, 80),
      description:
        description.trim().slice(0, 280) ||
        'Benutzerdefinierter KI-Agent aus dem CodeTrace Launchpad.',
      systemPrompt: systemPrompt.trim().slice(0, 2000),
      defaultSourceMode,
      category,
      thinkingDepth,
      maxTurns: Math.max(2, Math.min(6, maxTurns)),
      tools: { ...tools },
      isBuiltin: false,
      visibility: 'private',
      authorUsername: authUser?.displayName,
      createdAt: existing?.createdAt || new Date().toISOString(),
    };
  };

  const handleSave = (launchImmediately: boolean) => {
    const profile = buildProfileFromForm();
    if (!profile) return;
    onSaveAgent(profile);
    if (launchImmediately) {
      onSelectAndLaunchAgent(profile);
    } else {
      setEditingId(profile.id);
      setBuilderFeedback(
        authUser
          ? `Agent „${profile.name}“ unter ${authUser.displayName} gespeichert.`
          : `Agent „${profile.name}“ in der aktuellen Sitzung gespeichert (für dauerhafte Kontospeicherung im Agent Center anmelden).`
      );
    }
  };

  const handleDeployAgent = async (agent: CustomAgentProfile) => {
    if (!authUser) {
      setBuilderFeedback('Bitte melde dich zuerst im Agent Center an, um im Store zu deployen.');
      onGoToCenter();
      return;
    }
    setDeployingAgentId(agent.id);
    setBuilderFeedback(null);
    try {
      await onDeployToStore(agent);
      setBuilderFeedback(`„${agent.name}“ wurde unter ${authUser.displayName} im Agent Store deployed.`);
    } catch (err) {
      setBuilderFeedback(
        err instanceof Error ? err.message : 'Store-Deployment fehlgeschlagen.'
      );
    } finally {
      setDeployingAgentId(null);
    }
  };

  const handleSaveAndDeploy = async () => {
    const profile = buildProfileFromForm();
    if (!profile) return;
    onSaveAgent(profile);
    setEditingId(profile.id);
    await handleDeployAgent(profile);
  };

  const handleImportAgentJson = async (file: File | undefined) => {
    if (!file || file.size > 250_000) return;
    try {
      const raw = JSON.parse(await file.text()) as Partial<CustomAgentProfile>;
      if (typeof raw.name !== 'string' || typeof raw.systemPrompt !== 'string') {
        setBuilderFeedback('Ungültige Agent-JSON-Datei.');
        return;
      }
      const imported: CustomAgentProfile = {
        id: `agent-${crypto.randomUUID()}`,
        name: raw.name.trim().slice(0, 80) || 'Importierter Agent',
        description:
          typeof raw.description === 'string'
            ? raw.description.trim().slice(0, 280)
            : 'Importierte Agent-Konfiguration.',
        systemPrompt: raw.systemPrompt.trim().slice(0, 2000),
        defaultSourceMode:
          raw.defaultSourceMode === 'github' || raw.defaultSourceMode === 'web'
            ? raw.defaultSourceMode
            : 'all',
        category:
          raw.category === 'cloud-auth' ||
          raw.category === 'license' ||
          raw.category === 'security'
            ? raw.category
            : 'plagiarism',
        thinkingDepth:
          raw.thinkingDepth === 'HIGH' || raw.thinkingDepth === 'MEDIUM'
            ? raw.thinkingDepth
            : 'LOW',
        maxTurns:
          typeof raw.maxTurns === 'number'
            ? Math.max(2, Math.min(6, Math.round(raw.maxTurns)))
            : 5,
        tools: {
          googleSearch: raw.tools?.googleSearch !== false,
          githubCodeSearch: raw.tools?.githubCodeSearch !== false,
          githubRepoExplorer: raw.tools?.githubRepoExplorer !== false,
          rawSourceInspect: raw.tools?.rawSourceInspect !== false,
        },
        isBuiltin: false,
        visibility: 'private',
        authorUsername: authUser?.displayName,
        createdAt: new Date().toISOString(),
      };
      onSaveAgent(imported);
      loadIntoBuilder(imported, false);
      setBuilderFeedback(`Agent „${imported.name}“ importiert.`);
    } catch {
      setBuilderFeedback('Agent-JSON konnte nicht gelesen werden.');
    }
  };

  const handleDownloadPython = (agent: CustomAgentProfile) => {
    const content = buildPythonAgentScript(agent);
    const blob = new Blob([content], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `agent_${slugifyAgentFilename(agent.name)}.py`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleDownloadJson = (agent: CustomAgentProfile) => {
    const content = JSON.stringify(agent, null, 2);
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${slugifyAgentFilename(agent.name)}.agent.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCopySessionToken = async () => {
    if (!sessionToken) return;
    await navigator.clipboard.writeText(sessionToken);
    setCopiedSessionToken(true);
    setTimeout(() => setCopiedSessionToken(false), 1800);
  };

  const assembledEnvBundle = [
    '# CodeTrace Konfigurations-Baukasten (ohne GitHub & Google/Gemini)',
    '# Copyright (c) 2026 @RFOF-NETEORK',
    `VITE_SERVERLESS_API_URL="${serverlessUrl.trim() || `${getDefaultOrigin()}/serverless`}"`,
    `SESSION_SECRET="${sessionSecretDraft.trim() || '<noch nicht generiert>'}"`,
    `ALLOWED_ORIGIN="${allowedOriginDraft.trim() || getDefaultOrigin()}"`,
    `UPSTASH_REDIS_REST_URL="${upstashUrlDraft.trim()}"`,
    `UPSTASH_REDIS_REST_TOKEN="${upstashTokenDraft.trim()}"`,
  ].join('\n');

  const handleCopyEnvSnippet = async () => {
    await navigator.clipboard.writeText(assembledEnvBundle);
    setCopiedEnvSnippet(true);
    setTimeout(() => setCopiedEnvSnippet(false), 1800);
  };

  const handleCopyField = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedFieldKey(key);
    setTimeout(() => setCopiedFieldKey(null), 1500);
  };

  const handleUseBuiltInServerlessMirror = () => {
    const mirror = `${getDefaultOrigin()}/serverless`;
    onChangeServerlessUrl(mirror);
    setUrlValidationError(null);
  };

  const handleGenerateAllPlaceholders = () => {
    const origin = getDefaultOrigin();
    onChangeServerlessUrl(`${origin}/serverless`);
    setUrlValidationError(null);
    onChangeSessionSecretDraft(generateHexSecret(32));
    onChangeAllowedOriginDraft(origin);
    if (!upstashUrlDraft.trim()) {
      onChangeUpstashUrlDraft('https://codetrace-kv-01.upstash.io');
    }
    onChangeUpstashTokenDraft(`ct_kv_${generateUrlSafeToken(32)}`);
  };

  const toggleTool = (key: keyof AgentToolsConfig) => {
    setTools((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-slate-200 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Agent Launchpad & Verbindungs-Hub
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Erstelle deinen eigenen KI-Agenten mit individuellem System-Prompt, Werkzeugen und Reasoning-Tiefe – und starte ihn direkt auf Serverfull, Serverless oder lokal im Browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => void loadReadiness()}
            disabled={isCheckingReadiness}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isCheckingReadiness ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>{isCheckingReadiness ? 'Prüfe...' : 'Status aktualisieren'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (!authUser) {
                onGoToCenter();
                return;
              }
              void onSyncSession(true);
            }}
            disabled={isCheckingSession}
            title={!authUser ? 'Manuelles Generieren erfordert Login im Agent Center' : undefined}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              authUser
                ? 'text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60'
                : 'text-slate-600 bg-slate-100 border border-slate-200 hover:bg-slate-200'
            }`}
          >
            {authUser ? (
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {!authUser
                ? 'Session-Neugenerierung (Login)'
                : isCheckingSession
                ? 'Generiere...'
                : 'Neue API-Session generieren'}
            </span>
          </button>
        </div>
      </div>

      {/* Hardcoded Full-Site aApp Registry Strip */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <Layers className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>
              Aktive Site-aApp: {activeAAppManifest.appName} ({activeAAppManifest.ownerDisplayName})
            </span>
          </div>
          <span className="text-xs font-medium text-slate-600">
            Gesamte Site fest in <span className="font-mono">aApps</span> zugeordnet · Manuelles Generieren:{' '}
            <strong className={authUser ? 'text-emerald-700' : 'text-amber-700'}>
              {authUser ? `Freigeschaltet (${authUser.displayName})` : 'Gesperrt (Öffentlich)'}
            </strong>
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-2 text-[11px]">
          {CANONICAL_SITE_MODULES.map((mod) => (
            <div
              key={mod.module}
              className="px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50/70"
            >
              <div className="font-mono font-semibold text-slate-800">{mod.module}</div>
              <div className="text-slate-600 truncate">{mod.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 1: Connection Readiness & Session Hub */}
      <section className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
        {/* Live Readiness Telemetry (clean text + icons, zero pills) */}
        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          <div>
            <div className="text-xs text-slate-500">Gemini KI-Engine (Server)</div>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              {readiness?.geminiConfigured ? (
                <>
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>Verbunden & einsatzbereit</span>
                </>
              ) : readinessError ? (
                <>
                  <XCircle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
                  <span>Offline / Nicht geprüft</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  <span>{readiness ? 'Key fehlt in Secrets' : 'Wird geprüft...'}</span>
                </>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Wird sicher serverseitig über AI Studio Secrets injiziert.
            </p>
          </div>

          <div>
            <div className="text-xs text-slate-500">Aktive Dual-Laufzeit</div>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-900 capitalize">
              <Server className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
              <span>{activeRuntime}</span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Failover zwischen Serverfull, Serverless & Offline.
            </p>
          </div>

          <div>
            <div className="text-xs text-slate-500">Signierte API-Session</div>
            <div className="mt-1.5 flex items-center gap-2 text-sm font-semibold text-slate-900 font-mono tabular-nums">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              <span>{sessionId ? sessionId.slice(0, 12) : 'Lokal bereit'}</span>
              {sessionToken && (
                <button
                  type="button"
                  onClick={() => void handleCopySessionToken()}
                  title="X-Session-Token für API-Aufrufe kopieren"
                  className="text-xs font-sans font-medium text-blue-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedSessionToken ? (
                    <>
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>Kopiert</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3 h-3" aria-hidden="true" />
                      <span>Token</span>
                    </>
                  )}
                </button>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Speicher: <span className="font-mono">{readiness?.sessionStore || sessionStoreMode}</span>
            </p>
          </div>

          <div>
            <div className="text-xs text-slate-500">GitHub-Zugang (API & Suche)</div>
            <div className="mt-1.5 flex items-center gap-1.5 text-sm font-semibold text-slate-900">
              <KeyRound
                className={`w-4 h-4 shrink-0 ${
                  githubToken.trim() || readiness?.serverGithubTokenConfigured
                    ? 'text-emerald-600'
                    : 'text-slate-400'
                }`}
                aria-hidden="true"
              />
              <span>
                {githubToken.trim()
                  ? 'Browser-Token aktiv'
                  : readiness?.serverGithubTokenConfigured
                  ? 'Server-Token aktiv'
                  : 'Öffentlicher Modus (ohne Token)'}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Optional für globale GitHub-Code-Index-Suche.
            </p>
          </div>
        </div>

        {/* Interactive Connection Controls: Backend Routing, Serverless URL, GitHub Token */}
        <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Backend-Routing & Serverless-Endpunkt
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="launchpad-backend-pref"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Ausführungsmodus
                </label>
                <select
                  id="launchpad-backend-pref"
                  value={backendPreference}
                  onChange={(e) => onChangeBackendPreference(e.target.value as BackendPreference)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="auto">Auto-Failover (Serverfull ↔ Serverless)</option>
                  <option value="serverfull">Serverfull bevorzugen (lokaler Server)</option>
                  <option value="serverless">Serverless bevorzugen</option>
                  <option value="offline">Offline (nur lokal im Browser)</option>
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label
                    htmlFor="launchpad-serverless-url"
                    className="block text-xs font-medium text-slate-700"
                  >
                    Serverless-URL (VITE_SERVERLESS_API_URL)
                  </label>
                  <button
                    type="button"
                    onClick={handleUseBuiltInServerlessMirror}
                    className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Auto-URL setzen
                  </button>
                </div>
                <input
                  id="launchpad-serverless-url"
                  type="url"
                  value={serverlessUrl}
                  onChange={(e) => {
                    const next = e.target.value;
                    onChangeServerlessUrl(next);
                    if (next.trim() && sanitizeBaseUrl(next) === null) {
                      setUrlValidationError('Nur https:// oder http://localhost erlaubt.');
                    } else {
                      setUrlValidationError(null);
                    }
                  }}
                  placeholder={`${getDefaultOrigin()}/serverless`}
                  className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => void onSyncSession(false)}
                disabled={isCheckingSession || Boolean(urlValidationError)}
                className="px-3.5 py-2 text-xs font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isCheckingSession ? 'Verbinde...' : 'Verbindung & Session testen'}
              </button>
              {urlValidationError && (
                <span className="text-xs text-rose-700 font-medium">{urlValidationError}</span>
              )}
              {!urlValidationError && backendStatusMessage && (
                <span className="text-xs text-slate-600">{backendStatusMessage}</span>
              )}
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Persönlicher GitHub Access Token (Arbeitsspeicher)
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[220px] flex items-center">
                <input
                  type={showTokenPlain ? 'text' : 'password'}
                  value={githubToken}
                  onChange={(e) => onChangeGithubToken(e.target.value)}
                  placeholder="ghp_... oder github_pat_..."
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="GitHub Personal Access Token im Launchpad"
                  className="w-full pl-3 pr-9 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={() => setShowTokenPlain((prev) => !prev)}
                  aria-label={showTokenPlain ? 'Token verbergen' : 'Token anzeigen'}
                  className="absolute right-2.5 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showTokenPlain ? (
                    <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>

              <button
                type="button"
                onClick={() => void onVerifyGithubToken()}
                disabled={isVerifyingToken || !githubToken.trim()}
                className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
              >
                {isVerifyingToken ? 'Prüfe...' : 'GitHub testen'}
              </button>

              {githubToken && (
                <button
                  type="button"
                  onClick={() => onChangeGithubToken('')}
                  className="px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-slate-200 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  Entfernen
                </button>
              )}
            </div>

            {tokenVerifyInfo.status !== 'idle' ? (
              <p
                className={`text-xs font-medium ${
                  tokenVerifyInfo.status === 'valid' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {tokenVerifyInfo.status === 'valid' ? 'Gültig · ' : 'Fehler · '}
                {tokenVerifyInfo.message}
              </p>
            ) : (
              <p className="text-xs text-slate-500">
                Bleibt ausschließlich im RAM der Browser-Sitzung. Ohne Token nutzen alle Agenten Google Search + öffentliche GitHub-APIs.
              </p>
            )}
          </div>
        </div>

        {/* Modular Placeholder & Secret Composer (excluding GitHub & Google/Gemini) */}
        <div className="p-5 bg-slate-50/70 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="max-w-3xl space-y-1">
              <h3 className="text-xs font-semibold text-slate-800">
                Platzhalter-Baukasten: 1× automatisch vorbelegt · Manuelles Generieren nur nach Login (ohne GitHub &amp; Google)
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Alle System-Platzhalter wurden bereits 1× automatisch für dieses Gerät generiert, damit Serverfull &amp; Serverless ab sofort laufen.{' '}
                {authUser
                  ? 'Da du eingeloggt bist, kannst du alle Parameter frei anpassen oder neu generieren.'
                  : 'Im öffentlichen Modus (ohne Login) ist manuelles Neugenerieren und Ändern gesperrt.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {!authUser ? (
                <button
                  type="button"
                  onClick={onGoToCenter}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Login zum Generieren</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleGenerateAllPlaceholders}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Alle neu generieren</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => void handleCopyEnvSnippet()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedEnvSnippet ? (
                  <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedEnvSnippet ? 'Block kopiert' : 'Kompletten Block kopieren'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 pt-2 border-t border-slate-200/80 text-xs">
            {/* VITE_SERVERLESS_API_URL */}
            <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-800">VITE_SERVERLESS_API_URL</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!authUser}
                    onClick={handleUseBuiltInServerlessMirror}
                    className="text-blue-700 hover:underline font-medium disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                  >
                    Live-Spiegel generieren
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyField('VITE_SERVERLESS_API_URL', serverlessUrl)}
                    className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                  >
                    {copiedFieldKey === 'VITE_SERVERLESS_API_URL' ? 'Kopiert' : 'Kopieren'}
                  </button>
                </div>
              </div>
              <input
                type="url"
                value={serverlessUrl}
                disabled={!authUser}
                readOnly={!authUser}
                onChange={(e) => onChangeServerlessUrl(e.target.value)}
                placeholder={`${getDefaultOrigin()}/serverless`}
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-900 disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {/* SESSION_SECRET */}
            <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-800">SESSION_SECRET</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!authUser}
                    onClick={() => onChangeSessionSecretDraft(generateHexSecret(32))}
                    className="text-blue-700 hover:underline font-medium disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                  >
                    256-Bit Key neu generieren
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyField('SESSION_SECRET', sessionSecretDraft)}
                    className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                  >
                    {copiedFieldKey === 'SESSION_SECRET' ? 'Kopiert' : 'Kopieren'}
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={sessionSecretDraft}
                disabled={!authUser}
                readOnly={!authUser}
                onChange={(e) => onChangeSessionSecretDraft(e.target.value)}
                placeholder="Kryptografischer HMAC-SHA256-Schlüssel..."
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-900 disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {/* ALLOWED_ORIGIN */}
            <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-800">ALLOWED_ORIGIN</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!authUser}
                    onClick={() => onChangeAllowedOriginDraft(getDefaultOrigin())}
                    className="text-blue-700 hover:underline font-medium disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                  >
                    Aktuelle Origin setzen
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyField('ALLOWED_ORIGIN', allowedOriginDraft)}
                    className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                  >
                    {copiedFieldKey === 'ALLOWED_ORIGIN' ? 'Kopiert' : 'Kopieren'}
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={allowedOriginDraft}
                disabled={!authUser}
                readOnly={!authUser}
                onChange={(e) => onChangeAllowedOriginDraft(e.target.value)}
                placeholder="https://deine-domain.tld"
                className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-900 disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {/* UPSTASH_REDIS_REST_URL & UPSTASH_REDIS_REST_TOKEN */}
            <div className="bg-white border border-slate-200 rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-semibold text-slate-800">UPSTASH_REDIS_REST_URL &amp; _TOKEN</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={!authUser}
                    onClick={() => {
                      if (!upstashUrlDraft.trim()) {
                        onChangeUpstashUrlDraft('https://codetrace-kv-01.upstash.io');
                      }
                      onChangeUpstashTokenDraft(`ct_kv_${generateUrlSafeToken(32)}`);
                    }}
                    className="text-blue-700 hover:underline font-medium disabled:opacity-40 disabled:no-underline cursor-pointer disabled:cursor-not-allowed"
                  >
                    KV-Token neu generieren
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyField(
                        'UPSTASH',
                        `UPSTASH_REDIS_REST_URL="${upstashUrlDraft}"\nUPSTASH_REDIS_REST_TOKEN="${upstashTokenDraft}"`
                      )
                    }
                    className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                  >
                    {copiedFieldKey === 'UPSTASH' ? 'Kopiert' : 'Kopieren'}
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="url"
                  value={upstashUrlDraft}
                  disabled={!authUser}
                  readOnly={!authUser}
                  onChange={(e) => onChangeUpstashUrlDraft(e.target.value)}
                  placeholder="https://<region>.upstash.io"
                  aria-label="UPSTASH_REDIS_REST_URL Entwurf"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-900 disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <input
                  type="text"
                  value={upstashTokenDraft}
                  disabled={!authUser}
                  readOnly={!authUser}
                  onChange={(e) => onChangeUpstashTokenDraft(e.target.value)}
                  placeholder="REST-Token (optional für externen KV)"
                  aria-label="UPSTASH_REDIS_REST_TOKEN Entwurf"
                  className="w-full px-2.5 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded text-slate-900 disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
          </div>

          <pre className="p-3 bg-slate-950 text-slate-100 rounded-lg text-[11px] font-mono overflow-x-auto leading-relaxed">
            <code>{assembledEnvBundle}</code>
          </pre>
        </div>
      </section>

      {/* Section 2: Agent Roster & Custom Agent Builder */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Saved & Built-in Agents */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Verfügbare Agenten ({agents.length})
              </h2>
              <p className="text-xs text-slate-500">
                {authUser
                  ? `Privat gesichert unter ${authUser.displayName} (Full & Less Cloud).`
                  : 'Sitzungs-Modus: Für dauerhafte Trennung unter deinem Nutzernamen im Agent Center anmelden.'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <input
                ref={agentImportRef}
                type="file"
                accept=".json"
                className="hidden"
                onChange={(e) => {
                  void handleImportAgentJson(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                disabled={!authUser}
                onClick={() => agentImportRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>.json Import</span>
              </button>
              <button
                type="button"
                disabled={!authUser}
                onClick={resetBuilder}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-blue-50 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Neu</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {agents.map((agent) => {
              const isActive = agent.id === activeAgentId;
              const enabledCount = Object.values(agent.tools).filter(Boolean).length;
              return (
                <div
                  key={agent.id}
                  className={`p-4 space-y-2.5 transition-colors ${
                    isActive ? 'bg-blue-50/40' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {agent.name}
                        </span>
                        {isActive && (
                          <span className="text-xs font-semibold text-blue-700">
                            · Aktiv im Scanner
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500 flex flex-wrap items-center gap-x-2">
                        <span>{agent.isBuiltin ? 'System-aApp' : 'Eigene Site-aApp'}</span>
                        <span aria-hidden="true">·</span>
                        <span>Thinking: {agent.thinkingDepth}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{agent.maxTurns} Zyklen</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{enabledCount}/4 Tools</span>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {agent.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => onSelectAndLaunchAgent(agent)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
                    >
                      <Play className="w-3 h-3" aria-hidden="true" />
                      <span>Im Scanner starten</span>
                    </button>

                    <button
                      type="button"
                      disabled={!authUser}
                      onClick={() => loadIntoBuilder(agent, Boolean(agent.isBuiltin))}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-not-allowed"
                    >
                      {agent.isBuiltin ? 'Als Vorlage klonen' : 'Bearbeiten'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadPython(agent)}
                      title="Als Python-Agent-Skript (.py) exportieren"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>.py</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadJson(agent)}
                      title="Agent-Konfiguration (.json) exportieren"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <FileJson className="w-3 h-3" aria-hidden="true" />
                      <span>.json</span>
                    </button>

                    {!agent.isBuiltin && (
                      <button
                        type="button"
                        onClick={() => void handleDeployAgent(agent)}
                        disabled={!authUser || deployingAgentId === agent.id}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-blue-50 disabled:opacity-45 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Store className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {deployingAgentId === agent.id ? 'Deploye...' : 'In Store'}
                        </span>
                      </button>
                    )}

                    {!agent.isBuiltin && (
                      <button
                        type="button"
                        disabled={!authUser}
                        onClick={() => onDeleteAgent(agent.id)}
                        aria-label={`Agent ${agent.name} löschen`}
                        className="p-1.5 text-slate-400 hover:text-rose-700 disabled:opacity-40 transition-colors cursor-pointer disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Right: Custom Agent Builder Form */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                {editingId ? 'Eigene Site-aApp bearbeiten' : 'Neue Site-aApp erstellen'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {authUser
                  ? 'Definiere Mission, Kategorie & Werkzeuge — wird automatisch in allen Site-Modulen als komplette aApp verankert.'
                  : 'Öffentlicher Schutz: Manuelles Erstellen und Generieren neuer aApps ist nur nach Login freigeschaltet.'}
              </p>
            </div>
            {editingId && authUser && (
              <button
                type="button"
                onClick={resetBuilder}
                className="text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Abbrechen & neu beginnen
              </button>
            )}
          </div>

          {!authUser && (
            <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-amber-900 font-medium">
                <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  Du bist im öffentlichen Gast-Modus. Melde dich an, um eigene aApps oder Secrets manuell zu generieren.
                </span>
              </div>
              <button
                type="button"
                onClick={onGoToCenter}
                className="px-3 py-1.5 font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
              >
                Zum Agent Center Login
              </button>
            </div>
          )}

          <fieldset disabled={!authUser} className="space-y-5 disabled:opacity-65">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="agent-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Name der Site-aApp
                </label>
                <input
                  id="agent-name"
                  type="text"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="z. B. Security & License Auditor"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div>
                <label htmlFor="agent-mode" className="block text-xs font-medium text-slate-700 mb-1">
                  Standard-Suchbereich
                </label>
                <select
                  id="agent-mode"
                  value={defaultSourceMode}
                  onChange={(e) => setDefaultSourceMode(e.target.value as ScanSourceMode)}
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="all">Web & GitHub kombiniert</option>
                  <option value="github">Nur GitHub & Gists</option>
                  <option value="web">Nur offenes Web (Google Search)</option>
                </select>
              </div>

              <div>
                <label htmlFor="agent-category" className="block text-xs font-medium text-slate-700 mb-1">
                  Store-Kategorie
                </label>
                <select
                  id="agent-category"
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as NonNullable<CustomAgentProfile['category']>)
                  }
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="plagiarism">Plagiatsprüfung</option>
                  <option value="cloud-auth">Cloud &amp; Auth/OAuth</option>
                  <option value="license">Lizenz &amp; Open-Source</option>
                  <option value="security">Security Audit</option>
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="agent-desc" className="block text-xs font-medium text-slate-700 mb-1">
                Kurzbeschreibung
              </label>
              <input
                id="agent-desc"
                type="text"
                maxLength={280}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Wofür ist diese Site-aApp optimiert?"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div>
              <label htmlFor="agent-prompt" className="block text-xs font-medium text-slate-700 mb-1">
                System-Prompt &amp; Analyse-Mission
              </label>
              <textarea
                id="agent-prompt"
                maxLength={2000}
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                placeholder="Beschreibe präzise, wonach deine aApp suchen und wie sie Treffer bewerten soll..."
                className="w-full h-32 p-3 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <div className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
                {systemPrompt.length} / 2000 Zeichen
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div>
                <div className="text-xs font-medium text-slate-700 mb-1.5">
                  Denk-Tiefe (Gemini Thinking Level)
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {(['LOW', 'MEDIUM', 'HIGH'] as const).map((level) => (
                    <button
                      key={level}
                      type="button"
                      onClick={() => setThinkingDepth(level)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                        thinkingDepth === level
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {level}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-700 mb-1.5">
                  Max. Tool-Zyklen pro Lauf ({maxTurns})
                </div>
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {[2, 3, 4, 5, 6].map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setMaxTurns(n)}
                      className={`px-2.5 py-1.5 text-xs font-mono font-medium rounded-md transition-colors tabular-nums cursor-pointer ${
                        maxTurns === n
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-2.5">
                <Wrench className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Aktivierte Agent-Werkzeuge (Function Calling &amp; Grounding)</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                {(
                  [
                    {
                      key: 'googleSearch',
                      label: 'Google Search Grounding',
                      sub: 'Durchsucht Web, Docs, StackOverflow & Gists',
                    },
                    {
                      key: 'githubCodeSearch',
                      label: 'GitHub Code-Index (/search/code)',
                      sub: 'Nutzt deinen GitHub-Token für exakte Code-Treffer',
                    },
                    {
                      key: 'githubRepoExplorer',
                      label: 'GitHub Repo- & Dateibaum-Explorer',
                      sub: 'Listet Repositories und Dateipfade öffentlich auf',
                    },
                    {
                      key: 'rawSourceInspect',
                      label: 'Raw-Quelltext-Download & 4-Gram Diff',
                      sub: 'Lädt Originale und misst algorithmische Ähnlichkeit',
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start gap-2.5 p-2.5 border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={tools[item.key]}
                      onChange={() => toggleTool(item.key)}
                      className="mt-0.5 accent-blue-700"
                    />
                    <div>
                      <div className="font-medium text-slate-800">{item.label}</div>
                      <div className="text-[11px] text-slate-500">{item.sub}</div>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {builderFeedback && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                {builderFeedback}
              </div>
            )}

            <div className="pt-2 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => handleSave(true)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Speichern &amp; im Scanner starten</span>
              </button>

              <button
                type="button"
                onClick={() => handleSave(false)}
                className="px-4 py-2.5 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Nur privat speichern
              </button>

              <button
                type="button"
                onClick={() => void handleSaveAndDeploy()}
                disabled={Boolean(deployingAgentId)}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-blue-50 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <Store className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Speichern &amp; im Agent Store deployen</span>
              </button>
            </div>
          </fieldset>
        </section>
      </div>
    </div>
  );
}
