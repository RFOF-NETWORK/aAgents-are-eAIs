import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  GitBranch,
  Globe,
  History,
  KeyRound,
  Link2,
  Lock,
  LogIn,
  RefreshCw,
  Server,
  ShieldCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import heroVaultImg from '../assets/images/hero_codetrace_vault_1797584533765.jpg';
import {
  isStaticDeploymentHost,
  probeBackendHealth,
  type BackendPreference,
  type DualBackendConfig,
  type RuntimeTarget,
  type SessionBackendUrlEntry,
} from '../lib/dualClient';
import type { ChainNetworkId, EcosystemPublicStats } from '../types/scanner';
import { ChainFusionPanel } from './ChainFusionPanel';
import { FederationBridgePanel } from './FederationBridgePanel';
import { LandingEcosystemCharts } from './LandingEcosystemCharts';

interface LandingGateViewProps {
  centerFocus: 'login' | 'connect';
  onChangeFocus: (focus: 'login' | 'connect') => void;
  authLoading: boolean;
  authError: string | null;
  activeRuntime: RuntimeTarget;
  backendPreference: BackendPreference;
  onChangeBackendPreference: (pref: BackendPreference) => void;
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string, createSystemWallet?: boolean) => Promise<void>;
  onWalletLogin: (walletAddress: string, phrase: string) => Promise<void>;
  onWalletRegister: (params: {
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
  }) => Promise<void>;
  onRequestRecoveryCode: (username: string) => Promise<string>;
  onVerifyRecoveryCode: (params: {
    username: string;
    code: string;
    newPassword?: string;
  }) => Promise<void>;
  onOpenTempRecovery?: () => void;
  entryChannel?: string;
  onDismissEntryChannel?: () => void;
  onVerifyConnection: (
    targetMode: 'serverfull' | 'serverless',
    autoLoginCredentials?: {
      username?: string;
      password?: string;
      walletAddress?: string;
      phrase?: string;
    }
  ) => Promise<string>;
  liveChainHeight: number;
  headerConnectMessage: string | null;
  autoLogoutNotice: string | null;
  onDismissAutoLogoutNotice: () => void;
  ecosystemStats: EcosystemPublicStats | null;
  ecosystemLoading: boolean;
  onRefreshEcosystemStats: () => void;
  selectedNetwork: ChainNetworkId;
  onSelectNetwork: (network: ChainNetworkId) => void;
  dualBackendConfig: DualBackendConfig;
  activeSessionBackendUrl: string;
  backendUrlHistory: SessionBackendUrlEntry[];
  onGenerateNewSessionUrl: () => Promise<string>;
  onSelectHistoryBackendUrl: (entry: SessionBackendUrlEntry) => void;
}

export function LandingGateView({
  centerFocus,
  onChangeFocus,
  authLoading,
  authError,
  activeRuntime,
  backendPreference,
  onChangeBackendPreference,
  onLogin,
  onRegister,
  onWalletLogin,
  onWalletRegister,
  onRequestRecoveryCode,
  onVerifyRecoveryCode,
  onOpenTempRecovery,
  entryChannel,
  onDismissEntryChannel,
  onVerifyConnection,
  liveChainHeight,
  headerConnectMessage,
  autoLogoutNotice,
  onDismissAutoLogoutNotice,
  ecosystemStats,
  ecosystemLoading,
  onRefreshEcosystemStats,
  selectedNetwork,
  onSelectNetwork,
  dualBackendConfig,
  activeSessionBackendUrl,
  backendUrlHistory,
  onGenerateNewSessionUrl,
  onSelectHistoryBackendUrl,
}: LandingGateViewProps) {
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const [authKind, setAuthKind] = useState<'credentials' | 'wallet'>('credentials');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [createSystemWalletOnReg, setCreateSystemWalletOnReg] = useState(true);

  const [walletAddressInput, setWalletAddressInput] = useState('');
  const [walletPhraseInput, setWalletPhraseInput] = useState('');

  const [recoveryActive, setRecoveryActive] = useState(false);
  const [recoveryStage, setRecoveryStage] = useState<'request' | 'verify'>('request');
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [recoveryNewPassword, setRecoveryNewPassword] = useState('');
  const [recoveryStatusMsg, setRecoveryStatusMsg] = useState<string | null>(null);
  const [recoveryErrorMsg, setRecoveryErrorMsg] = useState<string | null>(null);
  const [recoveryBusy, setRecoveryBusy] = useState(false);

  const [isTestingConnect, setIsTestingConnect] = useState(false);
  const [connectMessage, setConnectMessage] = useState<string | null>(null);
  const [copiedEntryId, setCopiedEntryId] = useState<string | null>(null);
  const [customBackendUrl, setCustomBackendUrl] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem('codetrace_backend_api_url') || '';
    } catch {
      return '';
    }
  });
  const [backendUrlSavedNotice, setBackendUrlSavedNotice] = useState<string | null>(null);
  const [backendUrlCheckOk, setBackendUrlCheckOk] = useState<boolean | null>(null);
  const [checkingBackendUrl, setCheckingBackendUrl] = useState(false);
  const [generatingSessionUrl, setGeneratingSessionUrl] = useState(false);

  const handleCopySessionUrl = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedEntryId(id);
      window.setTimeout(() => {
        setCopiedEntryId((prev) => (prev === id ? null : prev));
      }, 1800);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const handleRotateSessionUrl = async () => {
    setGeneratingSessionUrl(true);
    setBackendUrlSavedNotice(null);
    try {
      const nextUrl = await onGenerateNewSessionUrl();
      setCustomBackendUrl(nextUrl);
      setBackendUrlCheckOk(true);
      setBackendUrlSavedNotice('Neue Session-Backend-URL generiert & in History gespeichert.');
    } catch (err) {
      setBackendUrlCheckOk(false);
      setBackendUrlSavedNotice(
        err instanceof Error ? err.message : 'Session-Backend-URL konnte nicht generiert werden.'
      );
    } finally {
      setGeneratingSessionUrl(false);
    }
  };

  const formatHistoryTime = (iso: string) => {
    const parsed = Date.parse(iso);
    if (!Number.isFinite(parsed)) return '';
    return new Date(parsed).toLocaleTimeString('de-DE', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  };

  const handleSaveCustomBackendUrl = async () => {
    if (typeof window === 'undefined') return;
    const cleaned = customBackendUrl.trim().replace(/\/+$/, '').replace(/\/serverless$/, '');
    try {
      if (!cleaned) {
        window.localStorage.removeItem('codetrace_backend_api_url');
        setBackendUrlCheckOk(null);
        setBackendUrlSavedNotice('Benutzerdefinierte Backend-URL zurückgesetzt.');
        return;
      }
      setCheckingBackendUrl(true);
      const probe = await probeBackendHealth(cleaned);
      if (probe.normalizedBaseUrl) {
        window.localStorage.setItem('codetrace_backend_api_url', probe.normalizedBaseUrl);
        setCustomBackendUrl(probe.normalizedBaseUrl);
      }
      setBackendUrlCheckOk(probe.ok);
      setBackendUrlSavedNotice(probe.message);
      if (probe.ok && probe.runtime) {
        setConnectMessage(probe.message);
        onRefreshEcosystemStats();
      }
    } catch {
      setBackendUrlCheckOk(false);
      setBackendUrlSavedNotice('Konnte URL nicht im lokalen Browser-Speicher ablegen.');
    } finally {
      setCheckingBackendUrl(false);
    }
  };

  useEffect(() => {
    if (headerConnectMessage) {
      setConnectMessage(headerConnectMessage);
    }
  }, [headerConnectMessage]);

  const scrollToAccessPanel = (mode: 'login' | 'connect') => {
    onChangeFocus(mode);
    const targetId = mode === 'login' ? 'landing-login-card' : 'landing-connect-card';
    const el = document.getElementById(targetId) || document.getElementById('landing-access-panel');
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (recoveryActive && authKind === 'credentials' && authMode === 'login') {
      setRecoveryErrorMsg(null);
      if (recoveryStage === 'request') {
        setRecoveryBusy(true);
        try {
          const msg = await onRequestRecoveryCode(username);
          setRecoveryStatusMsg(msg);
          setRecoveryStage('verify');
        } catch (err) {
          setRecoveryErrorMsg(
            err instanceof Error ? err.message : 'Einmal-Code konnte nicht angefordert werden.'
          );
        } finally {
          setRecoveryBusy(false);
        }
      } else {
        setRecoveryBusy(true);
        try {
          await onVerifyRecoveryCode({
            username,
            code: recoveryCodeInput,
            newPassword: recoveryNewPassword.trim() || undefined,
          });
          setRecoveryActive(false);
          setRecoveryStage('request');
          setRecoveryCodeInput('');
          setRecoveryNewPassword('');
          setRecoveryStatusMsg(null);
        } catch (err) {
          setRecoveryErrorMsg(
            err instanceof Error ? err.message : 'Einmal-Code ungültig oder abgelaufen.'
          );
        } finally {
          setRecoveryBusy(false);
        }
      }
      return;
    }

    if (authKind === 'credentials') {
      if (authMode === 'login') {
        await onLogin(username, password);
      } else {
        await onRegister(username, password, createSystemWalletOnReg);
      }
    } else if (authMode === 'login') {
      await onWalletLogin(walletAddressInput, walletPhraseInput);
    } else {
      await onWalletRegister({
        walletAddress: walletAddressInput.trim() || undefined,
        phrase: walletPhraseInput.trim() || undefined,
        generateSystemWallet: !walletPhraseInput.trim(),
      });
    }
  };

  const handleRunConnectCheck = async (target: 'serverfull' | 'serverless') => {
    setIsTestingConnect(true);
    setConnectMessage(null);
    try {
      const msg = await onVerifyConnection(target, {
        username: username.trim() || undefined,
        password: password || undefined,
        walletAddress: walletAddressInput.trim() || undefined,
        phrase: walletPhraseInput.trim() || undefined,
      });
      setConnectMessage(msg);
    } catch (err) {
      setConnectMessage(
        err instanceof Error ? err.message : 'Cloud-Verbindung konnte nicht geprüft werden.'
      );
    } finally {
      setIsTestingConnect(false);
    }
  };

  return (
    <div className="space-y-16 pb-8">
      {autoLogoutNotice && (
        <div
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950"
        >
          <span>{autoLogoutNotice}</span>
          <button
            type="button"
            onClick={onDismissAutoLogoutNotice}
            className="text-xs font-semibold text-amber-900 underline hover:text-amber-950 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Verstanden
          </button>
        </div>
      )}

      {entryChannel && (
        <div
          role="status"
          className="rounded-xl border border-blue-200 bg-blue-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-blue-950"
        >
          <span className="leading-relaxed">
            {entryChannel === 'github-pages'
              ? 'Verbundener GitHub-Pages-Parallelzugang aktiv — dein Konto, Workspace und Login-Status sind dauerhaft mit dem Hauptportal synchron.'
              : entryChannel === 'github-repo'
              ? 'Entwickler-Einstieg aus dem Repository aktiv — melde dich an oder verbinde deine Wallet, um direkt in dein eigenes System zu gelangen.'
              : entryChannel === 'serverless'
              ? 'Less-Cloud-Spiegelzugang aktiv — identische Konten und persistenter Login über /serverless/api/*.'
              : `Paralleler Web-Einstieg aktiv (${entryChannel}) — dauerhaft mit demselben Kontosystem verknüpft.`}
          </span>
          {onDismissEntryChannel && (
            <button
              type="button"
              onClick={onDismissEntryChannel}
              className="text-xs font-semibold text-blue-800 underline hover:text-blue-950 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Schließen
            </button>
          )}
        </div>
      )}

      {/* SECTION 1: Hero Gate (Only Login & Connect actions exposed) */}
      <section
        id="landing-overview"
        className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch pt-2"
      >
        <div className="lg:col-span-6 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span>CodeTrace Sicherheitsplattform</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                {selectedNetwork === 'testnet' ? 'Testnet' : 'Mainnet'} #{ecosystemStats?.chain?.blockHeight ?? liveChainHeight}
              </span>
              <span aria-hidden="true">·</span>
              <span className="capitalize">Cloud: {activeRuntime}</span>
            </div>

            <h1 className="text-[clamp(2.15rem,3.8vw,3.35rem)] leading-[1.08] font-bold tracking-tight text-slate-900 text-balance">
              Geschützter Zugang zu Scanner, aAgent, Store &amp; Dokumentation
            </h1>

            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Alle Arbeitsbereiche, Live-Button-Sites, Chat-Werkzeuge, Explorer-Ansichten und Konfigurationen sind vor unbefugtem Zugriff geschützt. Melde dich mit deinem Konto an oder verbinde eine System-Wallet, um die gesamte Plattform freizuschalten.
            </p>
          </div>

          {/* Exclusively Login & Connect buttons */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => scrollToAccessPanel('login')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>Anmelden (Login)</span>
              </button>

              <button
                type="button"
                onClick={() => scrollToAccessPanel('connect')}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Link2 className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>Verbinden (Connect &amp; Wallet)</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-slate-200 text-xs">
              <div>
                <div className="font-semibold text-slate-900 tabular-nums">Dual-Auth</div>
                <div className="text-slate-500 mt-0.5">Passwort ↔ Wallet-Phrase</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900 tabular-nums">Post-Quantum</div>
                <div className="text-slate-500 mt-0.5">ML-DSA-87 · .ai.agent</div>
              </div>
              <div>
                <div className="font-semibold text-slate-900 tabular-nums">Full ↔ Less Cloud</div>
                <div className="text-slate-500 mt-0.5">Nahtloses Auto-Failover</div>
              </div>
            </div>
          </div>
        </div>

        {/* Hero Visual (16:9 framed architectural workstation with zero-broken-image fallback) */}
        <div className="lg:col-span-6">
          <div className="h-full min-h-[280px] rounded-xl border border-slate-200 bg-slate-900 overflow-hidden flex flex-col">
            {!heroImgFailed ? (
              <img
                src={heroVaultImg}
                alt="CodeTrace Architektur-Arbeitsplatz mit geschützter Code-Analyse"
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="w-full h-full lg:min-h-[340px] object-cover flex-1"
              />
            ) : (
              <div className="flex-1 p-8 flex flex-col justify-between bg-gradient-to-br from-slate-900 via-slate-800 to-blue-950 text-white">
                <ShieldCheck className="w-10 h-10 text-blue-400" aria-hidden="true" />
                <div className="space-y-2">
                  <p className="text-lg font-semibold">CodeTrace Vault &amp; aAgent Infrastruktur</p>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    Geschützte Analyse-, Blockchain- und Store-Umgebung. Anmeldung oder Wallet-Verbindung erforderlich.
                  </p>
                </div>
              </div>
            )}
            <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between gap-4 text-xs text-slate-600">
              <span>Zugang erst nach Authentifizierung</span>
              <span className="font-mono text-slate-500 tabular-nums">
                Mainnet #{ecosystemStats?.chain?.networks?.mainnet?.blockHeight ?? liveChainHeight} · Testnet #{ecosystemStats?.chain?.networks?.testnet?.blockHeight ?? 6}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 1.5: Live aAgent Ökosystem-Statistik & Insights (Diagramme & Grafiken) */}
      <LandingEcosystemCharts
        stats={ecosystemStats}
        loading={ecosystemLoading}
        onRefresh={onRefreshEcosystemStats}
        selectedNetwork={selectedNetwork}
        onSelectNetwork={onSelectNetwork}
      />

      {/* SECTION 2: What unlocks after Login (Informational Architecture Overview — no workspace buttons) */}
      <section id="landing-architecture" className="space-y-6">
        <div className="border-t border-slate-200 pt-8 flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
              Nach dem Login vollständig verfügbar
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
              Um Code, Secrets, private Agents, Button-Sites und Governance-Aktionen zuverlässig an dein Konto zu binden, bleiben alle Werkzeuge bis zum Login verborgen.
            </p>
          </div>
          <div className="text-xs text-slate-500">
            Vier integrierte Module hinter einem Login
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
          <div className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-2">
            <div className="text-xs text-slate-500">01. Forensik &amp; Deployment</div>
            <h3 className="text-lg font-semibold text-slate-900">
              Code-Plagiat-Scanner, Ordner-Analyse &amp; Launchpad
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Durchsuche Dateien, komplette Repositories, GitHub-Konten und Web-Quellen nach Übereinstimmungen, erstelle eigene Agent-Profile und generiere ausführbare Python-Skripte.
            </p>
          </div>

          <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-2">
            <div className="text-xs text-slate-500">02. System-Agent</div>
            <h3 className="text-lg font-semibold text-slate-900">
              aAgent Workspace &amp; DIN-A4 Vollfokus-Chat
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Schreiben, Codieren, Git-Workflows (Push, Pull, Merge), automatische Secret-Erkennung für Settings sowie Live Button-Sites &amp; Insights.
            </p>
          </div>

          <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-2">
            <div className="text-xs text-slate-500">03. Store, Voting &amp; Chain</div>
            <h3 className="text-lg font-semibold text-slate-900">
              Agent Center, PQC-Blockchain &amp; Community-Arena
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Live Block-Explorer ab Genesis-Block #1, .ai.agent-Domain-Identitäten, OAuth-Client-Verwaltung und gamifiziertes Community-Voting mit Rängen und XP.
            </p>
          </div>

          <div className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-2">
            <div className="text-xs text-slate-500">04. Wachsende Historie &amp; Vault</div>
            <h3 className="text-lg font-semibold text-slate-900">
              Settings-Tresor &amp; selbstwachsende Dokumentation
            </h3>
            <p className="text-sm text-slate-600 leading-relaxed">
              Getrennter Tresor für API-Secrets und Wallet-Phrasen mit Tutorial-Leitsystem sowie eine Dokumentation, die jede Code-Änderung unveränderlich fortschreibt.
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 3: Parallel & Linked Gate — Login & Connect rendered simultaneously */}
      <section
        id="landing-access-panel"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-900">
                Zugang freischalten — Login &amp; Connect parallel verknüpft
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Anmelden verbindet automatisch die Cloud · Verbinden loggt automatisch mit deinen Zugangsdaten, gespeicherter Session oder System-Wallet ein.
            </p>
          </div>

          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => scrollToAccessPanel('login')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                centerFocus === 'login'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fokus: Login</span>
            </button>
            <button
              type="button"
              onClick={() => scrollToAccessPanel('connect')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                centerFocus === 'connect'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Fokus: Connect</span>
            </button>
          </div>
        </div>

        {isStaticDeploymentHost() && activeRuntime === 'offline' && (
          <div className="px-6 py-3 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <p className="leading-relaxed">
              <strong>GitHub Pages Mirror aktiv:</strong> Die Cloud-URL liefert aktuell{' '}
              <strong>HTTP 404</strong> (im AI Studio noch nicht über{' '}
              <strong>Publish / Share</strong> veröffentlicht). Dashboard &amp; Chain zeigen den
              synchronisierten Global-Snapshot; für Cloud-Logins wie{' '}
              <strong>@RFOF-NETWORK</strong> bitte Publish/Share aktivieren oder eine erreichbare
              Backend-URL speichern.
            </p>
            <button
              type="button"
              disabled={authLoading}
              onClick={() => void onWalletRegister({ generateSystemWallet: true })}
              className="px-3 py-1.5 text-xs font-semibold text-amber-950 bg-white border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Sofort mit System-Wallet starten
            </button>
          </div>
        )}

        <div className="p-6 grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT: Parallel Login / Wallet Credentials Card (Auto-Connects on Login) */}
          <div
            id="landing-login-card"
            onFocus={() => onChangeFocus('login')}
            className={`xl:col-span-7 rounded-xl border p-5 space-y-5 transition-colors ${
              centerFocus === 'login'
                ? 'border-blue-300 bg-white ring-2 ring-blue-600/15'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <LogIn className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  <span>1. Anmelden (Login → Auto-Connect)</span>
                </div>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Melde dich klassisch mit <strong>Benutzername &amp; Passwort</strong> oder kryptografisch mit <strong>Wallet &amp; Phrase</strong> an — die Cloud-Session verbindet sich dabei automatisch mit.
                </p>
              </div>
              <div className="min-w-[200px]">
                <label
                  htmlFor="landing-auth-routing"
                  className="block text-[11px] font-medium text-slate-600 mb-1"
                >
                  Cloud-Routing (Full ↔ Less Cloud)
                </label>
                <select
                  id="landing-auth-routing"
                  value={backendPreference}
                  onChange={(e) => onChangeBackendPreference(e.target.value as BackendPreference)}
                  className="w-full px-3 py-1.5 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="auto">Auto-Failover (Full ↔ Less Cloud)</option>
                  <option value="serverfull">Full Cloud (/api/*)</option>
                  <option value="serverless">Less Cloud (/serverless/api/*)</option>
                </select>
              </div>
            </div>

            <form onSubmit={(e) => void handleAuthSubmit(e)} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAuthKind('credentials')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      authKind === 'credentials'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nutzername &amp; Passwort</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthKind('wallet')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      authKind === 'wallet'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Wallet &amp; Phrase</span>
                  </button>
                </div>

                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAuthMode('login')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      authMode === 'login'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Einloggen
                  </button>
                  <button
                    type="button"
                    onClick={() => setAuthMode('register')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      authMode === 'register'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Neu anlegen
                  </button>
                </div>
              </div>

              {authKind === 'credentials' ? (
                recoveryActive && authMode === 'login' ? (
                  <div className="space-y-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold text-slate-900">
                        {recoveryStage === 'request'
                          ? 'Passwort vergessen — Einmal-Code an Zweit-Account senden'
                          : 'Warte auf Einmal-Code aus deinem Zweit-Account'}
                      </h4>
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryActive(false);
                          setRecoveryStage('request');
                          setRecoveryErrorMsg(null);
                          setRecoveryStatusMsg(null);
                        }}
                        className="text-xs font-medium text-blue-700 hover:underline cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Zurück zum normalen Login
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="landing-recovery-username"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Haupt-Account (z. B. RFOF-NETWORK)
                        </label>
                        <input
                          id="landing-recovery-username"
                          type="text"
                          required
                          minLength={3}
                          maxLength={32}
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="RFOF-NETWORK"
                          autoComplete="username"
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>

                      {recoveryStage === 'verify' && (
                        <div>
                          <label
                            htmlFor="landing-recovery-code"
                            className="block text-xs font-medium text-slate-700 mb-1"
                          >
                            Einmal-Code (8 Zeichen)
                          </label>
                          <input
                            id="landing-recovery-code"
                            type="text"
                            required
                            value={recoveryCodeInput}
                            onChange={(e) => setRecoveryCodeInput(e.target.value.toUpperCase())}
                            placeholder="XXXX-XXXX"
                            className="w-full px-3 py-2 text-xs font-mono tracking-wider uppercase bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      )}
                    </div>

                    {recoveryStage === 'verify' && (
                      <div>
                        <label
                          htmlFor="landing-recovery-new-password"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Direkt neues Passwort setzen (optional, mind. 8 Zeichen)
                        </label>
                        <input
                          id="landing-recovery-new-password"
                          type="password"
                          minLength={8}
                          maxLength={128}
                          value={recoveryNewPassword}
                          onChange={(e) => setRecoveryNewPassword(e.target.value)}
                          placeholder="Leer lassen, um es nach dem Login zu ändern"
                          autoComplete="new-password"
                          className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    )}

                    {recoveryStatusMsg && (
                      <p className="text-xs text-slate-700 leading-relaxed bg-white border border-blue-200 rounded-lg px-3 py-2">
                        {recoveryStatusMsg}
                      </p>
                    )}

                    {recoveryErrorMsg && (
                      <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                        {recoveryErrorMsg}
                      </div>
                    )}

                    {recoveryStage === 'verify' && (
                      <p className="text-[11px] text-slate-600 leading-relaxed">
                        Nach dem Absenden wirst du automatisch in die isolierte temporäre Wiederherstellungs-Session weitergeleitet. Dort meldest du dich im Zweit-Account an (für RFOF-NETWORK: <strong>@Satoramy</strong> oder <strong>@Satoramys</strong>), übernimmst den Einmal-Code und kommst dauerhaft in deinen Haupt-Account — ohne andere Tabs auszuloggen.
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label
                          htmlFor="landing-username"
                          className="block text-xs font-medium text-slate-700 mb-1"
                        >
                          Nutzername
                        </label>
                        <input
                          id="landing-username"
                          type="text"
                          required
                          minLength={3}
                          maxLength={32}
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="z. B. RFOF-NETWORK"
                          autoComplete="username"
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>

                      <div>
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <label
                            htmlFor="landing-password"
                            className="block text-xs font-medium text-slate-700"
                          >
                            Passwort (mind. 8 Zeichen)
                          </label>
                          {authMode === 'login' && (
                            <button
                              type="button"
                              onClick={() => {
                                setRecoveryActive(true);
                                setRecoveryStage('request');
                                setRecoveryErrorMsg(null);
                                setRecoveryStatusMsg(null);
                              }}
                              className="text-[11px] font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Passwort vergessen?
                            </button>
                          )}
                        </div>
                        <input
                          id="landing-password"
                          type="password"
                          required
                          minLength={8}
                          maxLength={128}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••"
                          autoComplete={authMode === 'login' ? 'current-password' : 'new-password'}
                          className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>

                    {authMode === 'register' && (
                      <div className="space-y-2.5">
                        {['satoramys', 'satoramy'].includes(username.trim().replace(/^@+/, '').toLowerCase()) && (
                          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950 leading-relaxed">
                            <strong>Geschützter System-Name:</strong>{' '}
                            <strong>@{username.trim().replace(/^@+/, '')}</strong> kann nicht über die öffentliche Registrierung angelegt werden. Melde dich zuerst in <strong>@RFOF-NETWORK</strong> an und erstelle <strong>@Satoramys</strong> dort direkt in den Settings als Dritt-Account.
                          </div>
                        )}
                        <label className="flex items-start gap-2 text-xs text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={createSystemWalletOnReg}
                            onChange={(e) => setCreateSystemWalletOnReg(e.target.checked)}
                            className="mt-0.5 rounded border-slate-300 text-blue-700 focus:ring-blue-600"
                          />
                          <span>
                            Systemseitige PQC-Krypto-Wallet &amp; 12-Wort-Recovery-Phrase automatisch miterstellen und sicher in den Settings ablegen
                          </span>
                        </label>
                      </div>
                    )}
                  </>
                )
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="landing-wallet-address"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        {authMode === 'login'
                          ? 'Krypto-Wallet-Adresse (ct1...)'
                          : 'Krypto-Wallet-Adresse (optional — leer für Neu-Anlage)'}
                      </label>
                      <input
                        id="landing-wallet-address"
                        type="text"
                        required={authMode === 'login'}
                        value={walletAddressInput}
                        onChange={(e) => setWalletAddressInput(e.target.value)}
                        placeholder="ct1... oder leer lassen"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="landing-wallet-phrase"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        {authMode === 'login'
                          ? 'Recovery-Phrase (12 Wörter)'
                          : 'Eigene Phrase (oder leer lassen)'}
                      </label>
                      <input
                        id="landing-wallet-phrase"
                        type="password"
                        required={authMode === 'login'}
                        value={walletPhraseInput}
                        onChange={(e) => setWalletPhraseInput(e.target.value)}
                        placeholder="wort1 wort2 ... wort12"
                        className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                      />
                    </div>
                  </div>
                </div>
              )}

              {authError && !recoveryActive && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 space-y-2">
                  <div className="leading-relaxed">{authError}</div>
                  {/(404|\?api=|Live Backend-URL|Browser-Mirror|Publish\/Share)/i.test(authError) && (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        disabled={authLoading}
                        onClick={() => void onWalletRegister({ generateSystemWallet: true })}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold text-white bg-blue-700 rounded-md hover:bg-blue-800 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        <Wallet className="w-3 h-3" aria-hidden="true" />
                        <span>System-Wallet sofort verbinden &amp; eintreten</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onChangeFocus('connect');
                          document.getElementById('landing-custom-backend-url')?.focus();
                        }}
                        className="text-[11px] font-semibold text-blue-700 underline hover:text-blue-900 cursor-pointer whitespace-nowrap"
                      >
                        Backend-URL rechts eintragen →
                      </button>
                    </div>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={authLoading || recoveryBusy}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {authMode === 'login' ? (
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {recoveryActive && authKind === 'credentials' && authMode === 'login'
                      ? recoveryBusy
                        ? 'Bitte warten...'
                        : recoveryStage === 'request'
                        ? 'Einmal-Code an Zweit-Account senden'
                        : 'Mit Einmal-Code einloggen'
                      : authLoading
                      ? 'Authentifiziere & verbinde...'
                      : authMode === 'login'
                      ? 'Anmelden & verbinden'
                      : 'Konto anlegen & verbinden'}
                  </span>
                </button>
              </div>
            </form>
          </div>

          {/* RIGHT: Parallel Connect / System-Wallet & Cloud-Bridge Card (Auto-Logins on Connect) */}
          <div
            id="landing-connect-card"
            onFocus={() => onChangeFocus('connect')}
            className={`xl:col-span-5 rounded-xl border p-5 space-y-4 transition-colors ${
              centerFocus === 'connect'
                ? 'border-blue-300 bg-slate-50/70 ring-2 ring-blue-600/15'
                : 'border-slate-200 bg-slate-50/40'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Wallet className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>2. Verbinden (Connect → Auto-Login)</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Verbindet die Cloud und loggt dich automatisch ein — über deine links eingegebenen Daten, deine gespeicherte Session oder per neuer System-Wallet.
              </p>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 bg-white space-y-3">
              <div>
                <h3 className="text-xs font-semibold text-slate-900">
                  System-Wallet direkt verbinden &amp; einloggen
                </h3>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  Erzeugt sofort eine Post-Quantum-Wallet inkl. Recovery-Phrase, verbindet die Cloud und loggt dich direkt ein.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void onWalletRegister({ generateSystemWallet: true })}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {authLoading
                      ? 'Erzeuge System-Wallet...'
                      : 'System-Wallet verbinden & eintreten'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setAuthKind('wallet');
                    setAuthMode('login');
                    onChangeFocus('login');
                    window.setTimeout(() => {
                      document.getElementById('landing-wallet-address')?.focus();
                    }, 30);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Wallet-Phrase nutzen</span>
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 bg-white space-y-3">
              <div className="space-y-1">
                <h3 className="text-xs font-semibold text-slate-900">
                  Cloud verbinden &amp; automatisch anmelden
                </h3>
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  Nutzt automatisch links eingegebene Login-Daten oder eine gespeicherte Session beim Verbinden.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="landing-custom-backend-url"
                  className="block text-[11px] font-medium text-slate-600"
                >
                  Live Backend-URL (optional für GitHub Pages)
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    id="landing-custom-backend-url"
                    type="url"
                    value={customBackendUrl}
                    onChange={(e) => {
                      setCustomBackendUrl(e.target.value);
                      setBackendUrlSavedNotice(null);
                    }}
                    placeholder="https://...run.app"
                    className="flex-1 min-w-[170px] px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    disabled={checkingBackendUrl}
                    onClick={() => void handleSaveCustomBackendUrl()}
                    className="px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {checkingBackendUrl ? 'Prüfe...' : 'URL speichern & prüfen'}
                  </button>
                </div>
                {backendUrlSavedNotice && (
                  <p
                    className={`text-[11px] leading-relaxed ${
                      backendUrlCheckOk === true
                        ? 'text-emerald-700 font-medium'
                        : backendUrlCheckOk === false
                        ? 'text-amber-800'
                        : 'text-blue-700'
                    }`}
                  >
                    {backendUrlSavedNotice}
                  </p>
                )}

                <div className="pt-2 border-t border-slate-100 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-800">
                      <Link2 className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                      <span>Aktive Session-Backend-URL</span>
                    </span>
                    <button
                      type="button"
                      disabled={generatingSessionUrl}
                      onClick={() => void handleRotateSessionUrl()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`w-3 h-3 ${generatingSessionUrl ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{generatingSessionUrl ? 'Generiere...' : 'Neue Session-URL'}</span>
                    </button>
                  </div>

                  {activeSessionBackendUrl ? (
                    <div className="flex items-center gap-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-mono text-slate-100">
                      <span className="flex-1 truncate" title={activeSessionBackendUrl}>
                        {activeSessionBackendUrl}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopySessionUrl('active-session-url', activeSessionBackendUrl)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-sans font-medium text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded cursor-pointer shrink-0"
                        title="Session-URL kopieren"
                      >
                        {copiedEntryId === 'active-session-url' ? (
                          <Check className="w-3 h-3 text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{copiedEntryId === 'active-session-url' ? 'Kopiert' : 'Copy'}</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Noch keine Session-URL generiert — wird beim Start oder per Klick erstellt.
                    </p>
                  )}

                  {backendUrlHistory.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-600">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <History className="w-3 h-3 text-slate-500" aria-hidden="true" />
                          <span>Backend-URL History ({backendUrlHistory.length})</span>
                        </span>
                        <span className="text-[10px] text-slate-400">Alte Links bleiben abrufbar</span>
                      </div>
                      <ul className="max-h-36 overflow-y-auto divide-y divide-slate-100 rounded-lg border border-slate-200 bg-slate-50/70">
                        {backendUrlHistory.map((entry) => {
                          const isCurrent =
                            entry.active || entry.backendUrl === activeSessionBackendUrl;
                          const copyKey = `hist-${entry.sessionId}`;
                          return (
                            <li
                              key={`${entry.sessionId}-${entry.backendUrl}`}
                              className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                            >
                              <div className="min-w-0 flex-1 space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono font-semibold text-slate-800">
                                    {entry.sessionId.slice(0, 8)}
                                  </span>
                                  <span className="text-[10px] uppercase tracking-wide text-slate-500">
                                    {entry.runtime}
                                  </span>
                                  {entry.createdAt && (
                                    <span className="text-[10px] text-slate-400">
                                      {formatHistoryTime(entry.createdAt)}
                                    </span>
                                  )}
                                  {isCurrent && (
                                    <span className="text-[10px] font-semibold text-emerald-700">
                                      Aktiv
                                    </span>
                                  )}
                                </div>
                                <p
                                  className="truncate font-mono text-[10px] text-slate-600"
                                  title={entry.backendUrl}
                                >
                                  {entry.backendUrl}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => void handleCopySessionUrl(copyKey, entry.backendUrl)}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-100 cursor-pointer"
                                  title="Link kopieren"
                                >
                                  {copiedEntryId === copyKey ? (
                                    <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                                  ) : (
                                    <Copy className="w-3 h-3" aria-hidden="true" />
                                  )}
                                  <span>{copiedEntryId === copyKey ? 'OK' : 'Copy'}</span>
                                </button>
                                {!isCurrent && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      onSelectHistoryBackendUrl(entry);
                                      setCustomBackendUrl(entry.backendUrl);
                                      setBackendUrlCheckOk(true);
                                      setBackendUrlSavedNotice(
                                        `Vorherige Session-URL ${entry.sessionId.slice(0, 8)} aktiviert.`
                                      );
                                    }}
                                    className="px-2 py-0.5 text-[10px] font-medium text-blue-700 bg-white border border-blue-200 rounded hover:bg-blue-50 cursor-pointer"
                                  >
                                    Nutzen
                                  </button>
                                )}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isTestingConnect || authLoading}
                  onClick={() => void handleRunConnectCheck('serverfull')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Server className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                  <span>Full Cloud verbinden</span>
                </button>
                <button
                  type="button"
                  disabled={isTestingConnect || authLoading}
                  onClick={() => void handleRunConnectCheck('serverless')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Cloud className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                  <span>Less Cloud verbinden</span>
                </button>
              </div>

              {connectMessage && (
                <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{connectMessage}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 3: Parallel & Permanently Linked Entry Gateways (Web + Serverless + GitHub Pages + Repo) */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Parallele Zugangswege &amp; GitHub Pages Gateway
            </h2>
            <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
              Alle Eingänge nutzen dauerhaft dasselbe Kontosystem. Einmal eingeloggt bleibst du beim Neuladen und in neuen Tabs angemeldet, bis du aktiv auf Logout klickst.
            </p>
          </div>
          {onOpenTempRecovery && (
            <button
              type="button"
              onClick={onOpenTempRecovery}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-blue-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Temporäre Recovery-Session öffnen</span>
            </button>
          )}
        </div>

        <div className="p-6 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
          {[
            {
              id: 'primary-web',
              title: 'Web-Hauptportal',
              desc: 'Full-Cloud-Zugang mit direktem Login, Wallet & Settings.',
              query: '?entry=web',
              externalUrl: '',
              icon: Globe,
            },
            {
              id: 'github-pages',
              title: 'GitHub Pages (Parallel)',
              desc: 'Statischer Pages-Einstieg, analog & dauerhaft verknüpft.',
              query: '?entry=github-pages',
              externalUrl: 'https://rfof-network.github.io/aAgents-are-eAIs/?entry=github-pages',
              icon: Server,
            },
            {
              id: 'github-repo',
              title: 'Entwickler Repo → System',
              desc: 'Direkt vom GitHub-Repo / Page ins eigene System.',
              query: '?entry=github-repo',
              externalUrl: 'https://github.com/RFOF-NETWORK/aAgents-are-eAIs',
              icon: GitBranch,
            },
            {
              id: 'serverless',
              title: 'Less Cloud (Spiegel)',
              desc: 'Paralleler Serverless-Endpunkt über /serverless/api/*.',
              query: '?entry=serverless',
              externalUrl: '',
              icon: Cloud,
            },
          ].map((item) => {
            const Icon = item.icon;
            const href =
              item.externalUrl ||
              (typeof window !== 'undefined'
                ? `${window.location.origin}${window.location.pathname}${item.query}`
                : `/${item.query}`);
            return (
              <div
                key={item.id}
                className="border border-slate-200 rounded-lg p-4 bg-slate-50/40 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                    <Icon className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                    <span>{item.title}</span>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                  <div className="flex items-center gap-3">
                    <a
                      href={item.query}
                      className="text-[11px] font-semibold text-blue-700 hover:underline whitespace-nowrap"
                    >
                      Zugang öffnen
                    </a>
                    {item.externalUrl && (
                      <a
                        href={item.externalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[11px] font-medium text-slate-600 hover:text-slate-900 hover:underline whitespace-nowrap"
                      >
                        GitHub
                      </a>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(href);
                        setCopiedEntryId(item.id);
                        window.setTimeout(() => setCopiedEntryId(null), 1600);
                      } catch {
                        // Clipboard optional
                      }
                    }}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-600 hover:text-slate-900 cursor-pointer whitespace-nowrap"
                  >
                    {copiedEntryId === item.id ? (
                      <Check className="w-3 h-3 text-emerald-700" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedEntryId === item.id ? 'Kopiert' : 'Link kopieren'}</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* SECTION 4: Global Block-History Fusion & Sealed Masked System Vault */}
      <ChainFusionPanel
        selectedNetwork={selectedNetwork}
        dualBackendConfig={dualBackendConfig}
      />

      {/* SECTION 5: Non-Invasive Full-Stack Multi-Repo Federation Bridge */}
      <FederationBridgePanel config={dualBackendConfig} />
    </div>
  );
}
