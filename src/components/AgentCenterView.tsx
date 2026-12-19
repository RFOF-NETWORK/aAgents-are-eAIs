import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Blocks,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Download,
  Globe,
  KeyRound,
  Link2,
  Lock,
  LogIn,
  LogOut,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  Store,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { PQC_STRATEGIES } from '../../shared/pqcBlockchain';
import { buildPythonAgentScript, slugifyAgentFilename } from '../lib/agentTemplates';
import { BlockExplorerView } from './BlockExplorerView';
import {
  fetchAuthMe,
  type BackendPreference,
  type RuntimeTarget,
} from '../lib/dualClient';
import type {
  AAppSiteManifest,
  AuthUser,
  ChainLedgerStatus,
  ChainNetworkId,
  CustomAgentProfile,
  GovernanceCatalogState,
  OAuthAppClient,
  StoreAgentApp,
} from '../types/scanner';

type StoreFilter = 'all' | 'community' | 'rfof' | 'mine';

interface AgentCenterViewProps {
  centerFocus?: 'login' | 'connect';
  authUser: AuthUser | null;
  authLoading: boolean;
  authError: string | null;
  activeRuntime: RuntimeTarget;
  activeAAppManifest: AAppSiteManifest;
  backendPreference: BackendPreference;
  onChangeBackendPreference: (pref: BackendPreference) => void;
  serverlessUrl: string;
  onLogin: (username: string, password: string) => Promise<void>;
  onRegister: (username: string, password: string, createSystemWallet?: boolean) => Promise<void>;
  onWalletLogin: (walletAddress: string, phrase: string) => Promise<void>;
  onWalletRegister: (params: {
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
  }) => Promise<void>;
  onLinkIdentity: (params: {
    mode: 'credentials' | 'wallet';
    username?: string;
    password?: string;
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
  }) => Promise<void>;
  onLogout: () => Promise<void>;
  onVerifyConnection: (targetMode: 'serverfull' | 'serverless') => Promise<string>;
  customAgents: CustomAgentProfile[];
  storeAgents: StoreAgentApp[];
  storeLoading: boolean;
  onRefreshStore: () => Promise<void>;
  onDeployToStore: (agent: CustomAgentProfile) => Promise<void>;
  onRemoveFromStore: (storeId: string) => Promise<void>;
  onAdoptFromStore: (app: StoreAgentApp) => void;
  onLaunchAgentInScanner: (agent: CustomAgentProfile) => void;
  onDeletePrivateAgent: (id: string) => void;
  oauthClients: OAuthAppClient[];
  onAddOAuthClient: (client: OAuthAppClient) => void;
  onDeleteOAuthClient: (id: string) => void;
  onIssueOAuthToken: (clientId: string, scope: string) => Promise<string>;
  onExportWorkspaceBackup: () => void;
  onImportWorkspaceBackup: (file: File | undefined) => Promise<void>;
  onGoToLaunchpad: () => void;
  onGoToSettings: () => void;
  onOpenAAgentChat: () => void;
  onOpenAAgentChatWindow: () => void;
  chainStatus: ChainLedgerStatus | null;
  chainLoading: boolean;
  selectedChainNetwork: ChainNetworkId;
  onSelectChainNetwork: (network: ChainNetworkId) => void;
  onRefreshChain: () => Promise<void>;
  onAnchorChainBlock: (summary: string) => Promise<void>;
  onTriggerTestnetFaucet: () => Promise<void>;
  githubTokenActive: boolean;
  governanceCatalog?: GovernanceCatalogState | null;
  onVoteProposal?: (itemId: string, direction: 'up' | 'down') => Promise<void>;
  onCreateProposal?: (payload: {
    buttonLabel: string;
    insightTitle: string;
    insightBody: string;
  }) => Promise<void>;
  onAdminDecideProposal?: (itemId: string, decision: 'approved' | 'rejected') => Promise<void>;
  onOpenButtonSite?: (itemId: string) => void;
}

export function AgentCenterView({
  centerFocus = 'login',
  authUser,
  authLoading,
  authError,
  activeRuntime,
  activeAAppManifest,
  backendPreference,
  onChangeBackendPreference,
  serverlessUrl,
  onLogin,
  onRegister,
  onWalletLogin,
  onWalletRegister,
  onLinkIdentity,
  onLogout,
  onVerifyConnection,
  customAgents,
  storeAgents,
  storeLoading,
  onRefreshStore,
  onDeployToStore,
  onRemoveFromStore,
  onAdoptFromStore,
  onLaunchAgentInScanner,
  onDeletePrivateAgent,
  oauthClients,
  onAddOAuthClient,
  onDeleteOAuthClient,
  onIssueOAuthToken,
  onExportWorkspaceBackup,
  onImportWorkspaceBackup,
  onGoToLaunchpad,
  onGoToSettings,
  onOpenAAgentChat,
  onOpenAAgentChatWindow,
  chainStatus,
  chainLoading,
  selectedChainNetwork,
  onSelectChainNetwork,
  onRefreshChain,
  onAnchorChainBlock,
  onTriggerTestnetFaucet,
  githubTokenActive,
  governanceCatalog,
  onVoteProposal,
  onCreateProposal,
  onAdminDecideProposal,
  onOpenButtonSite,
}: AgentCenterViewProps) {
  const [authKind, setAuthKind] = useState<'credentials' | 'wallet'>('credentials');
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [createSystemWalletOnReg, setCreateSystemWalletOnReg] = useState(true);

  const [walletAddressInput, setWalletAddressInput] = useState('');
  const [walletPhraseInput, setWalletPhraseInput] = useState('');

  // Account equivalence linking when logged in
  const [linkModePanel, setLinkModePanel] = useState<'none' | 'credentials' | 'wallet'>('none');
  const [linkUsername, setLinkUsername] = useState('');
  const [linkPassword, setLinkPassword] = useState('');
  const [linkWalletAddr, setLinkWalletAddr] = useState('');
  const [linkPhrase, setLinkPhrase] = useState('');
  const [linkMessage, setLinkMessage] = useState<string | null>(null);
  const [isLinking, setIsLinking] = useState(false);

  const [connectMessage, setConnectMessage] = useState<string | null>(null);
  const [isTestingConnect, setIsTestingConnect] = useState(false);

  const [storeFilter, setStoreFilter] = useState<StoreFilter>('all');
  const [storeSearch, setStoreSearch] = useState('');
  const [storeFeedback, setStoreFeedback] = useState<string | null>(null);
  const [busyStoreId, setBusyStoreId] = useState<string | null>(null);

  // Gamified Community Voting local composer & feedback
  const [voteComposerOpen, setVoteComposerOpen] = useState(false);
  const [voteLabel, setVoteLabel] = useState('');
  const [voteTitle, setVoteTitle] = useState('');
  const [voteBody, setVoteBody] = useState('');
  const [voteBusyId, setVoteBusyId] = useState<string | null>(null);
  const [voteMessage, setVoteMessage] = useState<string | null>(null);

  // OAuth Client Builder state
  const [oauthAppName, setOauthAppName] = useState('');
  const [oauthRedirectUri, setOauthRedirectUri] = useState(() =>
    typeof window !== 'undefined' ? `${window.location.origin}/oauth/callback` : ''
  );
  const [oauthScope, setOauthScope] = useState('agent:run workspace:rw store:publish');
  const [mintedOAuthToken, setMintedOAuthToken] = useState<string | null>(null);
  const [copiedOAuthToken, setCopiedOAuthToken] = useState(false);
  const [oauthVerifyStatus, setOauthVerifyStatus] = useState<string | null>(null);
  const [verifyingOAuthToken, setVerifyingOAuthToken] = useState(false);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const autoMintedForUserRef = useRef<string | null>(null);

  useEffect(() => {
    if (centerFocus === 'connect') {
      const el = document.getElementById('center-connect-section');
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [centerFocus]);

  useEffect(() => {
    if (!authUser) {
      autoMintedForUserRef.current = null;
      setMintedOAuthToken(null);
      setOauthVerifyStatus(null);
      return;
    }
    if (autoMintedForUserRef.current === authUser.userKey) return;
    autoMintedForUserRef.current = authUser.userKey;
    const targetClient = oauthClients[0];
    void onIssueOAuthToken(
      targetClient?.clientId || 'codetrace-agent-center',
      targetClient?.scopes.join(' ') || 'agent:run workspace:rw store:publish'
    )
      .then((token) => {
        setMintedOAuthToken(token);
        setOauthVerifyStatus(null);
      })
      .catch(() => {
        // Non-blocking auto-bootstrap
      });
  }, [authUser, oauthClients, onIssueOAuthToken]);

  const filteredStoreApps = useMemo(() => {
    return storeAgents.filter((app) => {
      if (storeFilter === 'community' && app.isRfofNetwork) return false;
      if (storeFilter === 'rfof' && !app.isRfofNetwork) return false;
      if (storeFilter === 'mine' && (!authUser || app.authorKey !== authUser.userKey)) {
        return false;
      }
      if (storeSearch.trim()) {
        const q = storeSearch.trim().toLowerCase();
        const hay = `${app.agent.name} ${app.agent.description} ${app.authorDisplayName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [storeAgents, storeFilter, storeSearch, authUser]);

  const communityCount = useMemo(
    () => storeAgents.filter((a) => !a.isRfofNetwork).length,
    [storeAgents]
  );

  const rfofCount = useMemo(
    () => storeAgents.filter((a) => a.isRfofNetwork).length,
    [storeAgents]
  );

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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

  const handleGenerateSystemWalletAccount = async () => {
    await onWalletRegister({ generateSystemWallet: true });
  };

  const handleRunLinkIdentity = async (opts: {
    mode: 'credentials' | 'wallet';
    generateSystemWallet?: boolean;
  }) => {
    setIsLinking(true);
    setLinkMessage(null);
    try {
      if (opts.mode === 'credentials') {
        await onLinkIdentity({
          mode: 'credentials',
          username: linkUsername,
          password: linkPassword,
        });
        setLinkMessage('Benutzername & Passwort wurden dauerhaft mit deinem Wallet-Konto verknüpft.');
        setLinkUsername('');
        setLinkPassword('');
      } else {
        await onLinkIdentity({
          mode: 'wallet',
          walletAddress: opts.generateSystemWallet ? undefined : linkWalletAddr.trim() || undefined,
          phrase: opts.generateSystemWallet ? undefined : linkPhrase.trim() || undefined,
          generateSystemWallet: Boolean(opts.generateSystemWallet || !linkPhrase.trim()),
        });
        setLinkMessage(
          'Krypto-Wallet & Recovery-Phrase wurden erstellt, verknüpft und in deinen Settings gesichert.'
        );
        setLinkWalletAddr('');
        setLinkPhrase('');
      }
      setLinkModePanel('none');
    } catch (err) {
      setLinkMessage(err instanceof Error ? err.message : 'Verknüpfung fehlgeschlagen.');
    } finally {
      setIsLinking(false);
    }
  };

  const handleTestCloudConnect = async (mode: 'serverfull' | 'serverless') => {
    setIsTestingConnect(true);
    setConnectMessage(null);
    try {
      const msg = await onVerifyConnection(mode);
      setConnectMessage(msg);
    } catch (err) {
      setConnectMessage(
        err instanceof Error ? err.message : 'Verbindungstest fehlgeschlagen.'
      );
    } finally {
      setIsTestingConnect(false);
    }
  };

  const handleDeployPrivateAgent = async (agent: CustomAgentProfile) => {
    setBusyStoreId(agent.id);
    setStoreFeedback(null);
    try {
      await onDeployToStore(agent);
      setStoreFeedback(`„${agent.name}“ wurde im Agent Store unter ${authUser?.displayName} veröffentlicht.`);
    } catch (err) {
      setStoreFeedback(
        err instanceof Error ? err.message : 'Deployment fehlgeschlagen.'
      );
    } finally {
      setBusyStoreId(null);
    }
  };

  const handleRemoveStore = async (app: StoreAgentApp) => {
    setBusyStoreId(app.id);
    setStoreFeedback(null);
    try {
      await onRemoveFromStore(app.id);
      setStoreFeedback(`„${app.agent.name}“ wurde aus dem Agent Store entfernt.`);
    } catch (err) {
      setStoreFeedback(err instanceof Error ? err.message : 'Entfernen fehlgeschlagen.');
    } finally {
      setBusyStoreId(null);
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

  const handleCreateOAuthClient = () => {
    const trimmed = oauthAppName.trim();
    if (trimmed.length < 2) return;
    const client: OAuthAppClient = {
      id: `oauth-${crypto.randomUUID()}`,
      name: trimmed.slice(0, 80),
      clientId: `ct_app_${crypto.randomUUID().slice(0, 12)}`,
      redirectUri: oauthRedirectUri.trim(),
      scopes: oauthScope
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6),
      createdAt: new Date().toISOString(),
    };
    onAddOAuthClient(client);
    setOauthAppName('');
  };

  const handleMintOAuthToken = async (clientId: string, scopes: string[]) => {
    try {
      const token = await onIssueOAuthToken(clientId, scopes.join(' ') || 'agent:run');
      setMintedOAuthToken(token);
      setCopiedOAuthToken(false);
      setOauthVerifyStatus(null);
    } catch (err) {
      setConnectMessage(
        err instanceof Error ? err.message : 'OAuth-Token konnte nicht erzeugt werden.'
      );
    }
  };

  const handleVerifyMintedOAuthToken = async () => {
    if (!mintedOAuthToken) return;
    setVerifyingOAuthToken(true);
    setOauthVerifyStatus(null);
    try {
      const slBase =
        serverlessUrl.trim() ||
        (typeof window !== 'undefined' ? `${window.location.origin}/serverless` : '');
      const fullRes = await fetchAuthMe({
        preference: 'serverfull',
        serverlessUrl: slBase,
        sessionToken: '',
        sessionId: '',
        githubToken: '',
        authToken: mintedOAuthToken,
      });
      const lessRes = await fetchAuthMe({
        preference: 'serverless',
        serverlessUrl: slBase,
        sessionToken: '',
        sessionId: '',
        githubToken: '',
        authToken: mintedOAuthToken,
      });
      setOauthVerifyStatus(
        `Verifiziert als ${fullRes.user.displayName} auf ${fullRes.runtime} & ${lessRes.runtime}`
      );
    } catch (err) {
      setOauthVerifyStatus(
        err instanceof Error ? err.message : 'OAuth-Token-Prüfung fehlgeschlagen.'
      );
    } finally {
      setVerifyingOAuthToken(false);
    }
  };

  const handleCopyOAuthToken = async () => {
    if (!mintedOAuthToken) return;
    await navigator.clipboard.writeText(mintedOAuthToken);
    setCopiedOAuthToken(true);
    setTimeout(() => setCopiedOAuthToken(false), 1800);
  };

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="border-b border-slate-200 pb-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Agent Center — Login, Connect &amp; Agent Store
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Melde dich unter deinem Nutzernamen (z. B. <span className="font-mono font-medium">@RFOF-NETWORK</span>) an, verbinde Serverfull- &amp; Serverless-Cloud per Auth/OAuth und entdecke oder deploye Agent-Apps im Agent Store.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0 text-xs">
          <div className="flex items-center gap-1.5 text-slate-700 font-medium">
            <Server className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span className="capitalize">Cloud aktiv: {activeRuntime}</span>
          </div>
          {authUser && (
            <button
              type="button"
              onClick={() => void onLogout()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-rose-700 bg-white border border-slate-200 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Logout ({authUser.displayName})</span>
            </button>
          )}
        </div>
      </div>

      {/* SECTION 1: LOGIN (Benutzername/Passwort <-> Krypto-Wallet & Phrase) */}
      <section
        id="center-login-section"
        className={`bg-white border rounded-xl overflow-hidden ${
          centerFocus === 'login' ? 'border-blue-300' : 'border-slate-200'
        }`}
      >
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <LogIn className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>1. Login — Zwei gleichwertige Konto-Arten</span>
          </div>
          <span className="text-slate-500">
            Benutzername &amp; Passwort ↔ System-Wallet &amp; Phrase beliebig kombinierbar
          </span>
        </div>

        {!authUser ? (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-5 space-y-3">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <Lock className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>Login vs. Connect (Konto vs. Store &amp; Chain)</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                <strong>Login</strong> identifiziert dein privates Konto — wahlweise klassisch mit <strong>Benutzername &amp; Passwort</strong> oder direkt mit <strong>Krypto-Wallet-Adresse &amp; Phrase</strong>. Hast du nur eines von beiden, legst du das Gegenstück danach mit einem Klick (oder ohne Adresse über Phrasen) in Settings/Center an.
              </p>

              <div className="pt-2 space-y-2">
                <label
                  htmlFor="center-auth-routing"
                  className="block text-xs font-medium text-slate-700"
                >
                  Login- &amp; Cloud-Routing (Full ↔ Less Cloud)
                </label>
                <select
                  id="center-auth-routing"
                  value={backendPreference}
                  onChange={(e) => onChangeBackendPreference(e.target.value as BackendPreference)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  <option value="auto">Auto-Failover (Full ↔ Less Cloud)</option>
                  <option value="serverfull">Full Cloud (/api/*)</option>
                  <option value="serverless">Less Cloud (/serverless/api/*)</option>
                </select>
              </div>
            </div>

            <form onSubmit={(e) => void handleAuthSubmit(e)} className="lg:col-span-7 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {/* Account Kind Switcher */}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAuthKind('credentials')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      authKind === 'wallet'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Wallet &amp; Phrase</span>
                  </button>
                </div>

                {/* Action Mode Switcher */}
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setAuthMode('login')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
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
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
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
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label
                        htmlFor="center-username"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Nutzername
                      </label>
                      <input
                        id="center-username"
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
                      <label
                        htmlFor="center-password"
                        className="block text-xs font-medium text-slate-700 mb-1"
                      >
                        Passwort (mind. 8 Zeichen)
                      </label>
                      <input
                        id="center-password"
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
                    <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={createSystemWalletOnReg}
                        onChange={(e) => setCreateSystemWalletOnReg(e.target.checked)}
                        className="rounded border-slate-300 text-blue-700"
                      />
                      <span>
                        Systemseitige Krypto-Wallet &amp; 12-Wort-Phrase direkt auf der CodeTrace-Blockchain mit anlegen
                      </span>
                    </label>
                  )}
                </>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label
                      htmlFor="center-wallet-addr"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Wallet-Adresse ({authMode === 'login' ? 'optional bei System-Phrase' : 'leer lassen für automatische ct1pqc...-Adresse'})
                    </label>
                    <input
                      id="center-wallet-addr"
                      type="text"
                      value={walletAddressInput}
                      onChange={(e) => setWalletAddressInput(e.target.value)}
                      placeholder="ct1pqc... oder 0x... (optional bei System-Wallet)"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="center-wallet-phrase"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Recovery-Phrase (12 Wörter{authMode === 'register' ? ' — leer lassen zum automatischen Generieren' : ''})
                    </label>
                    <input
                      id="center-wallet-phrase"
                      type="password"
                      required={authMode === 'login'}
                      value={walletPhraseInput}
                      onChange={(e) => setWalletPhraseInput(e.target.value)}
                      placeholder="alpha anchor ... (mind. 6 / Standard 12 Wörter)"
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
              )}

              {authError && (
                <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                  {authError}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={authLoading}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {authMode === 'login' ? (
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {authLoading
                      ? 'Verbinde...'
                      : authKind === 'wallet'
                      ? authMode === 'login'
                        ? 'Mit Wallet & Phrase einloggen'
                        : 'Wallet-Konto anlegen'
                      : authMode === 'login'
                      ? 'Einloggen & Tresor laden'
                      : 'Konto anlegen & verbinden'}
                  </span>
                </button>

                {authKind === 'wallet' && (
                  <button
                    type="button"
                    disabled={authLoading}
                    onClick={() => void handleGenerateSystemWalletAccount()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 disabled:opacity-60 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
                    <span>Neue System-Wallet + Phrase generieren</span>
                  </button>
                )}
              </div>
            </form>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            <div className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                  <span>Eingeloggt als {authUser.displayName}</span>
                  <span className="text-xs font-normal text-slate-500">
                    · {authUser.authMethod === 'dual' ? 'Dual-Konto (Passwort + Wallet)' : authUser.hasWallet ? 'Wallet-Konto' : 'Passwort-Konto'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                  <span>
                    Passwort: <strong>{authUser.hasPassword ? 'Aktiv' : 'Fehlt noch'}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Wallet:{' '}
                    <strong className="font-mono">
                      {authUser.walletAddress ? authUser.walletAddress : 'Noch nicht angelegt'}
                    </strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    PQC: <strong>{PQC_STRATEGIES[authUser.pqcStrategy || 'hybrid-ml-dsa-87'].name}</strong>
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!authUser.hasWallet && !authUser.isRfofNetwork && (
                  <button
                    type="button"
                    disabled={isLinking}
                    onClick={() => void handleRunLinkIdentity({ mode: 'wallet', generateSystemWallet: true })}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                  >
                    <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>System-Wallet &amp; Phrase anlegen</span>
                  </button>
                )}

                {!authUser.hasWallet && !authUser.isRfofNetwork && (
                  <button
                    type="button"
                    onClick={() => setLinkModePanel((p) => (p === 'wallet' ? 'none' : 'wallet'))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Bestehende Wallet verknüpfen</span>
                  </button>
                )}

                {!authUser.hasPassword && (
                  <button
                    type="button"
                    onClick={() => setLinkModePanel((p) => (p === 'credentials' ? 'none' : 'credentials'))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nutzername &amp; Passwort anlegen</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={onGoToSettings}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Phrase &amp; Zugangsdaten in Settings</span>
                </button>
              </div>
            </div>

            {linkModePanel !== 'none' && (
              <div className="p-5 bg-slate-50/70 space-y-3">
                {linkModePanel === 'credentials' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Neuer Nutzername
                      </label>
                      <input
                        type="text"
                        value={linkUsername}
                        onChange={(e) => setLinkUsername(e.target.value)}
                        placeholder="z. B. RFOF-NETWORK"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Passwort (mind. 8 Zeichen)
                      </label>
                      <input
                        type="password"
                        value={linkPassword}
                        onChange={(e) => setLinkPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isLinking || !linkUsername.trim() || linkPassword.length < 8}
                      onClick={() => void handleRunLinkIdentity({ mode: 'credentials' })}
                      className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      {isLinking ? 'Verknüpfe...' : 'Nutzername & Passwort verbinden'}
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Bestehende Wallet-Adresse (optional)
                      </label>
                      <input
                        type="text"
                        value={linkWalletAddr}
                        onChange={(e) => setLinkWalletAddr(e.target.value)}
                        placeholder="ct1pqc... oder 0x..."
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        Recovery-Phrase
                      </label>
                      <input
                        type="password"
                        value={linkPhrase}
                        onChange={(e) => setLinkPhrase(e.target.value)}
                        placeholder="12-Wort-Phrase..."
                        className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={isLinking || !linkPhrase.trim()}
                      onClick={() => void handleRunLinkIdentity({ mode: 'wallet', generateSystemWallet: false })}
                      className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                    >
                      {isLinking ? 'Verknüpfe...' : 'Wallet verknüpfen'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {linkMessage && (
              <div className="px-5 py-2.5 bg-emerald-50 text-xs font-medium text-emerald-800">
                {linkMessage}
              </div>
            )}

            <div className="px-5 py-3 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleTestCloudConnect('serverfull')}
                  disabled={isTestingConnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Server className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Full Cloud Connect</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleTestCloudConnect('serverless')}
                  disabled={isTestingConnect}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Less Cloud Connect</span>
                </button>

                <button
                  type="button"
                  onClick={onExportWorkspaceBackup}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Backup (.json)</span>
                </button>

                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".json"
                  className="hidden"
                  onChange={(e) => {
                    void onImportWorkspaceBackup(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  onClick={() => backupInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Import</span>
                </button>
              </div>

              {connectMessage && (
                <span className="font-medium text-blue-700">{connectMessage}</span>
              )}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: CONNECT HUB — Agent Center Store & Dual Cloud Connect */}
      <section
        id="center-connect-section"
        className={`bg-white border rounded-xl overflow-hidden ${
          centerFocus === 'connect' ? 'border-blue-400 ring-1 ring-blue-200' : 'border-slate-200'
        }`}
      >
        <div className="p-5 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4 bg-slate-50/70">
          <div>
            <div className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Store className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>2. Connect &amp; Agent Store — System-Wallet &amp; Veröffentlichte Apps ({storeAgents.length})</span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Alle öffentlich deployten Agent-Apps: Sowohl Community-Apps anderer Nutzer ({communityCount}) als auch offizielle @RFOF-NETWORK Apps ({rfofCount}) mit Full- &amp; Less-Cloud- und Auth/OAuth-Garantie.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenAAgentChat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>aAgent Chat (DIN-A4)</span>
            </button>
            <button
              type="button"
              onClick={onOpenAAgentChatWindow}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              <span>Extra-Fenster</span>
            </button>
            <input
              type="search"
              value={storeSearch}
              onChange={(e) => setStoreSearch(e.target.value)}
              placeholder="Store durchsuchen..."
              aria-label="Agent Store durchsuchen"
              className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 w-44 sm:w-52"
            />
            <button
              type="button"
              onClick={() => void onRefreshStore()}
              disabled={storeLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${storeLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Aktualisieren</span>
            </button>
          </div>
        </div>

        <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'all', label: `Alle (${storeAgents.length})` },
                { id: 'community', label: `Fremde / Community (${communityCount})` },
                { id: 'rfof', label: `@RFOF-NETWORK (${rfofCount})` },
                ...(authUser ? [{ id: 'mine' as const, label: 'Meine Deployments' }] : []),
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStoreFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  storeFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {storeFeedback && (
            <span className="text-xs font-medium text-blue-700">{storeFeedback}</span>
          )}
        </div>

        {filteredStoreApps.length === 0 ? (
          <div className="p-8 text-center space-y-2 border-b border-slate-200">
            <p className="text-sm font-medium text-slate-800">
              {storeFilter === 'community'
                ? 'Noch keine externen Community-Agenten von anderen Nutzern im Store deployed.'
                : 'Keine Agent-Apps in dieser Ansicht gefunden.'}
            </p>
            <p className="text-xs text-slate-500">
              Sobald ein anderer Nutzer sich anmeldet und einen Agenten im Store veröffentlicht, erscheint er automatisch hier unter „Fremde / Community“.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {filteredStoreApps.map((app) => {
              const isMine = Boolean(authUser && app.authorKey === authUser.userKey);
              const enabledTools = Object.values(app.agent.tools).filter(Boolean).length;
              return (
                <div
                  key={app.id}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/50 transition-colors"
                >
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                      <span
                        className={`font-semibold ${
                          app.isRfofNetwork ? 'text-blue-700' : 'text-emerald-700'
                        }`}
                      >
                        {app.authorDisplayName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {app.isRfofNetwork
                          ? 'Agent Center Core App'
                          : 'Fremd-Deployment (Community)'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 text-slate-700">
                        <Globe className="w-3 h-3" aria-hidden="true" />
                        Full &amp; Less Cloud · Auth/OAuth Ready
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-slate-900">
                      {app.agent.name}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                      {app.agent.description}
                    </p>
                      <div className="text-[11px] text-slate-500 flex flex-wrap items-center gap-x-2 tabular-nums">
                        <span>Scope: Gesamte Site (aApp · {app.aAppManifest?.assignedModules.length || activeAAppManifest.assignedModules.length} Module)</span>
                        <span aria-hidden="true">·</span>
                        <span>Thinking: {app.agent.thinkingDepth}</span>
                        <span aria-hidden="true">·</span>
                        <span>{app.agent.maxTurns} Zyklen</span>
                        <span aria-hidden="true">·</span>
                        <span>{enabledTools}/4 Werkzeuge</span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onLaunchAgentInScanner(app.agent)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                        <span>Starten</span>
                      </button>

                      {(app.agent.name.toLowerCase() === 'aagent' || app.isRfofNetwork) && (
                        <button
                          type="button"
                          onClick={onOpenAAgentChat}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-slate-100 border border-slate-200 rounded-lg hover:bg-slate-200/70 transition-colors cursor-pointer"
                        >
                          <MessageSquare className="w-3 h-3" aria-hidden="true" />
                          <span>Chat öffnen</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => {
                          if (!authUser) {
                            setStoreFeedback(
                              'Für Übernahme & manuelles Anpassen bitte oben unter deinem Nutzernamen einloggen.'
                            );
                            return;
                          }
                          onAdoptFromStore(app);
                          setStoreFeedback(
                            `„${app.agent.name}“ wurde als komplette Site-aApp in dein Center übernommen.`
                          );
                        }}
                        className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        {authUser ? 'In mein Center übernehmen' : 'Login zum Übernehmen'}
                      </button>

                    <button
                      type="button"
                      onClick={() => handleDownloadPython(app.agent)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      <span>.py</span>
                    </button>

                    {isMine && !app.agent.isBuiltin && (
                      <button
                        type="button"
                        onClick={() => void handleRemoveStore(app)}
                        disabled={busyStoreId === app.id}
                        aria-label={`${app.agent.name} aus Store entfernen`}
                        className="p-1.5 text-slate-400 hover:text-rose-700 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Gamified Community Voting Arena directly under Fremde / Community */}
        {storeFilter === 'community' && governanceCatalog && (
          <div className="border-t border-slate-200 bg-slate-50/70 p-6 space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Award className="w-4 h-4 text-blue-700" aria-hidden="true" />
                  <span>
                    Community-Voting &amp; Button-Site Arena ({governanceCatalog.votingProposals.length} offen)
                  </span>
                </div>
                <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">
                  Nur der Admin darf aus dem aAgent Chat oder Interface sofort neue Button-Sites live schalten. Alle anderen Ideen durchlaufen dieses gamifizierte Voting: Jede Stimme bringt +25 XP, Vorschläge +60 XP und bei 5 Netto-Stimmen wird die Button-Site automatisch live geschaltet (+150 XP Bonus).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <div className="bg-white border border-slate-200 rounded-xl px-4 py-2.5 min-w-[240px] space-y-1.5">
                  <div className="flex items-center justify-between text-xs tabular-nums">
                    <span className="font-semibold text-slate-900">
                      Level {governanceCatalog.voterStats.level} · {governanceCatalog.voterStats.rankTitle}
                    </span>
                    <span className="font-mono text-blue-700 font-semibold">
                      {governanceCatalog.voterStats.voterXp} / {governanceCatalog.voterStats.nextLevelXp} XP
                    </span>
                  </div>
                  <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-blue-700 transition-all"
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (governanceCatalog.voterStats.voterXp /
                              Math.max(1, governanceCatalog.voterStats.nextLevelXp)) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 tabular-nums">
                    <span>{governanceCatalog.voterStats.votesCastCount} Stimmen abgegeben</span>
                    <span>{governanceCatalog.voterStats.proposalsSubmittedCount} Vorschläge</span>
                  </div>
                </div>

                {onCreateProposal && (
                  <button
                    type="button"
                    onClick={() => {
                      if (!authUser) {
                        setVoteMessage('Bitte melde dich oben an, um einen Vorschlag ins Voting einzureichen.');
                        return;
                      }
                      setVoteComposerOpen((o) => !o);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Vorschlag einreichen (+60 XP)</span>
                  </button>
                )}
              </div>
            </div>

            {voteMessage && (
              <div className="px-4 py-2.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-700">
                {voteMessage}
              </div>
            )}

            {voteComposerOpen && authUser && onCreateProposal && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setVoteBusyId('new');
                  setVoteMessage(null);
                  try {
                    await onCreateProposal({
                      buttonLabel: voteLabel,
                      insightTitle: voteTitle,
                      insightBody: voteBody,
                    });
                    setVoteLabel('');
                    setVoteTitle('');
                    setVoteBody('');
                    setVoteComposerOpen(false);
                    setVoteMessage(
                      authUser.isRfofNetwork || authUser.role === 'owner'
                        ? 'Als Admin direkt live als Button-Site & in der Dokumentation veröffentlicht.'
                        : 'Dein Vorschlag steht jetzt im Community-Voting (+60 XP)!'
                    );
                  } catch (err) {
                    setVoteMessage(
                      err instanceof Error ? err.message : 'Vorschlag konnte nicht erstellt werden.'
                    );
                  } finally {
                    setVoteBusyId(null);
                  }
                }}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
              >
                <div className="text-xs font-semibold text-slate-900">
                  Neue Button-Site / Insight für Community-Voting vorschlagen
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    maxLength={48}
                    value={voteLabel}
                    onChange={(e) => setVoteLabel(e.target.value)}
                    placeholder="Button-Name (z. B. Repo-Trend)"
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                  />
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={voteTitle}
                    onChange={(e) => setVoteTitle(e.target.value)}
                    placeholder="Titel des Insights"
                    className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                  />
                </div>
                <textarea
                  required
                  rows={3}
                  value={voteBody}
                  onChange={(e) => setVoteBody(e.target.value)}
                  placeholder="Was soll diese neue Button-Site bzw. dieser Insight erklären oder anzeigen?"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setVoteComposerOpen(false)}
                    className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-600 cursor-pointer"
                  >
                    Abbrechen
                  </button>
                  <button
                    type="submit"
                    disabled={voteBusyId === 'new'}
                    className="px-4 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                  >
                    {voteBusyId === 'new' ? 'Sendet…' : 'Absenden'}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-3">
              {governanceCatalog.items
                .filter((it) => it.status !== 'rejected')
                .map((prop) => {
                  const netScore = Math.max(0, prop.votesUp - prop.votesDown);
                  const pct = Math.min(100, Math.round((netScore / Math.max(1, prop.quorumTarget)) * 100));
                  const alreadyVoted = Boolean(authUser && prop.voterKeys.includes(authUser.userKey));
                  const isAdminUser = Boolean(
                    authUser && (authUser.isRfofNetwork || authUser.role === 'owner')
                  );
                  const isOpenVoting = prop.status === 'voting';

                  return (
                    <div
                      key={prop.id}
                      className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono text-slate-700">{prop.authorDomain}</span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold ${
                              prop.status === 'voting'
                                ? 'text-amber-700'
                                : prop.status === 'approved'
                                ? 'text-emerald-700'
                                : 'text-blue-700'
                            }`}
                          >
                            {prop.status === 'voting'
                              ? `Im Voting (${netScore}/${prop.quorumTarget} Stimmen)`
                              : prop.status === 'approved'
                              ? 'Quorum erreicht · Live freigeschaltet'
                              : 'Admin Live Button-Site'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-slate-500">Button: „{prop.buttonLabel}“</span>
                        </div>

                        <div className="text-sm font-semibold text-slate-900">
                          {prop.insightTitle}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed max-w-3xl">
                          {prop.insightBody}
                        </p>

                        {isOpenVoting && (
                          <div className="max-w-md space-y-1 pt-1">
                            <div className="h-1.5 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-emerald-600 transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              Noch {Math.max(0, prop.quorumTarget - netScore)} Netto-Stimme(n) bis zur automatischen Freischaltung
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {isOpenVoting && onVoteProposal && (
                          <>
                            <button
                              type="button"
                              disabled={alreadyVoted || voteBusyId === prop.id}
                              onClick={async () => {
                                if (!authUser) {
                                  setVoteMessage('Bitte melde dich oben an, um abzustimmen und XP zu sammeln.');
                                  return;
                                }
                                setVoteBusyId(prop.id);
                                setVoteMessage(null);
                                try {
                                  await onVoteProposal(prop.id, 'up');
                                  setVoteMessage(`+1 Stimme für „${prop.buttonLabel}“ gezählt (+25 XP)!`);
                                } catch (err) {
                                  setVoteMessage(
                                    err instanceof Error ? err.message : 'Abstimmung fehlgeschlagen.'
                                  );
                                } finally {
                                  setVoteBusyId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg hover:bg-emerald-100 disabled:opacity-50 cursor-pointer tabular-nums"
                            >
                              <ThumbsUp className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Pro ({prop.votesUp})</span>
                            </button>

                            <button
                              type="button"
                              disabled={alreadyVoted || voteBusyId === prop.id}
                              onClick={async () => {
                                if (!authUser) {
                                  setVoteMessage('Bitte melde dich oben an, um abzustimmen.');
                                  return;
                                }
                                setVoteBusyId(prop.id);
                                setVoteMessage(null);
                                try {
                                  await onVoteProposal(prop.id, 'down');
                                  setVoteMessage(`Contra-Stimme für „${prop.buttonLabel}“ gezählt (+25 XP).`);
                                } catch (err) {
                                  setVoteMessage(
                                    err instanceof Error ? err.message : 'Abstimmung fehlgeschlagen.'
                                  );
                                } finally {
                                  setVoteBusyId(null);
                                }
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer tabular-nums"
                            >
                              <ThumbsDown className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>({prop.votesDown})</span>
                            </button>
                          </>
                        )}

                        {(prop.status === 'approved' || prop.status === 'live-admin') && onOpenButtonSite && (
                          <button
                            type="button"
                            onClick={() => onOpenButtonSite(prop.id)}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                          >
                            Button-Site öffnen
                          </button>
                        )}

                        {isOpenVoting && isAdminUser && onAdminDecideProposal && (
                          <button
                            type="button"
                            disabled={voteBusyId === prop.id}
                            onClick={async () => {
                              setVoteBusyId(prop.id);
                              try {
                                await onAdminDecideProposal(prop.id, 'approved');
                                setVoteMessage(`Admin-Freigabe: „${prop.buttonLabel}“ ist jetzt live.`);
                              } finally {
                                setVoteBusyId(null);
                              }
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
                          >
                            Admin-Freigabe
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}
      </section>

      {/* SECTION 3: Private User Vault & OAuth/Connect Clients (ONLY visible when authenticated!) */}
      {authUser && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Private User Agents */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Mein privater Agent-Tresor ({customAgents.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Nur sichtbar für {authUser.displayName}. Optional per Klick im Store deployen.
                </p>
              </div>
              <button
                type="button"
                onClick={onGoToLaunchpad}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-blue-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Neuer Agent</span>
              </button>
            </div>

            {customAgents.length === 0 ? (
              <div className="p-6 text-xs text-slate-500 space-y-2">
                <p>Du hast unter {authUser.displayName} noch keine eigenen privaten Agenten gespeichert.</p>
                <button
                  type="button"
                  onClick={onGoToLaunchpad}
                  className="text-blue-700 font-medium hover:underline cursor-pointer"
                >
                  Jetzt im Launchpad einen Agenten erstellen →
                </button>
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {customAgents.map((agent) => (
                  <div key={agent.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">{agent.name}</div>
                        <div className="text-xs text-slate-500">
                          Privat unter {authUser.displayName} · Thinking {agent.thinkingDepth} · {agent.maxTurns} Zyklen
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeletePrivateAgent(agent.id)}
                        aria-label={`Privaten Agent ${agent.name} löschen`}
                        className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <p className="text-xs text-slate-600">{agent.description}</p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onLaunchAgentInScanner(agent)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
                      >
                        <Play className="w-3 h-3" aria-hidden="true" />
                        <span>Im Scanner starten</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeployPrivateAgent(agent)}
                        disabled={busyStoreId === agent.id}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                      >
                        <Store className="w-3 h-3" aria-hidden="true" />
                        <span>
                          {busyStoreId === agent.id ? 'Deploye...' : 'Im Agent Store deployen'}
                        </span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* OAuth / Connect Clients for Agent Apps */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="pb-3 border-b border-slate-200">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
                <span>Auth &amp; OAuth Connect Clients (Full &amp; Less Cloud)</span>
              </div>
              <p className="mt-1 text-xs text-slate-600">
                Erzeuge OAuth-kompatible Bearer-Clients für deine eigenen Agent-Apps, um sie über <span className="font-mono">/api/oauth/token</span> und <span className="font-mono">/serverless/api/oauth/token</span> zu verbinden.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label htmlFor="oauth-app-name" className="block font-medium text-slate-700 mb-1">
                  Agent-App Name
                </label>
                <input
                  id="oauth-app-name"
                  type="text"
                  value={oauthAppName}
                  onChange={(e) => setOauthAppName(e.target.value)}
                  placeholder="z. B. Meine Scanner-App"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label htmlFor="oauth-redirect" className="block font-medium text-slate-700 mb-1">
                  Callback / Redirect URI
                </label>
                <input
                  id="oauth-redirect"
                  type="url"
                  value={oauthRedirectUri}
                  onChange={(e) => setOauthRedirectUri(e.target.value)}
                  className="w-full px-3 py-2 font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <input
                type="text"
                value={oauthScope}
                onChange={(e) => setOauthScope(e.target.value)}
                aria-label="OAuth Scopes"
                className="flex-1 min-w-[200px] px-3 py-2 font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleCreateOAuthClient}
                disabled={oauthAppName.trim().length < 2}
                className="px-3.5 py-2 font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                OAuth-Client anlegen
              </button>
            </div>

            {oauthClients.length > 0 && (
              <div className="border border-slate-200 rounded-lg divide-y divide-slate-200">
                {oauthClients.map((client) => (
                  <div key={client.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900">{client.name}</div>
                      <div className="font-mono text-[11px] text-slate-500">
                        {client.clientId} · {client.scopes.join(' ')}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleMintOAuthToken(client.clientId, client.scopes)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-blue-700 bg-blue-50 rounded hover:bg-blue-100 cursor-pointer"
                      >
                        <KeyRound className="w-3 h-3" aria-hidden="true" />
                        <span>Bearer-Token</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteOAuthClient(client.id)}
                        aria-label={`OAuth Client ${client.name} löschen`}
                        className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {mintedOAuthToken && (
              <div className="p-3 bg-slate-950 text-slate-100 rounded-lg space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium text-slate-300">
                    Signiertes Bearer-OAuth-Token (1h gültig über Full &amp; Less Cloud)
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => void handleVerifyMintedOAuthToken()}
                      disabled={verifyingOAuthToken}
                      className="text-emerald-300 hover:text-white font-medium cursor-pointer"
                    >
                      {verifyingOAuthToken ? 'Teste...' : 'Full & Less testen'}
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopyOAuthToken()}
                      className="inline-flex items-center gap-1 text-blue-300 hover:text-white cursor-pointer"
                    >
                      {copiedOAuthToken ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedOAuthToken ? 'Kopiert' : 'Kopieren'}</span>
                    </button>
                  </div>
                </div>
                <div className="font-mono text-[11px] break-all text-emerald-300">
                  {mintedOAuthToken}
                </div>
                {oauthVerifyStatus && (
                  <div className="pt-1 border-t border-slate-800 text-[11px] text-blue-200">
                    {oauthVerifyStatus}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}

      {/* SECTION 4: CodeTrace Block Explorer & Wallet Agent Extension */}
      <BlockExplorerView
        authUser={authUser}
        chainStatus={chainStatus}
        chainLoading={chainLoading}
        selectedNetwork={selectedChainNetwork}
        onSelectNetwork={onSelectChainNetwork}
        activeRuntime={activeRuntime}
        onRefreshChain={onRefreshChain}
        onAnchorChainBlock={onAnchorChainBlock}
        onTriggerTestnetFaucet={onTriggerTestnetFaucet}
        onOpenLogin={() => {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onOpenSettings={onGoToSettings}
      />
    </div>
  );
}
