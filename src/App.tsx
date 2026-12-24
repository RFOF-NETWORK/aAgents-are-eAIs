import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Eraser,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FolderOpen,
  GitBranch,
  Globe,
  Hash,
  KeyRound,
  Link2,
  LogIn,
  Menu,
  MessageSquarePlus,
  Search,
  Server,
  Upload,
  UserSearch,
} from 'lucide-react';
import { buildAAppSiteManifest } from '../shared/aAppRegistry';
import { SYSTEM_AGENT_DOMAIN, toAiAgentDomain } from '../shared/pqcBlockchain';
import { createStarterAAgentWorkspace, maskSecretValue } from '../shared/secretVault';
import { AAgentChatView } from './components/AAgentChatView';
import { AAgentSiteView } from './components/AAgentSiteView';
import { AgentCenterView } from './components/AgentCenterView';
import { AgentChatPanel } from './components/AgentChatPanel';
import { AgentLaunchpadView } from './components/AgentLaunchpadView';
import { AgentTimeline } from './components/AgentTimeline';
import { DiffViewer } from './components/DiffViewer';
import {
  DocumentationHubView,
  type DocsMainPageId,
} from './components/DocumentationHubView';
import { DynamicButtonSitePanel } from './components/DynamicButtonSitePanel';
import { HistoryView, type HistoryEntry } from './components/HistoryView';
import { LandingGateView } from './components/LandingGateView';
import { MiniTutorialPopup, type MiniTutorialState } from './components/MiniTutorialPopup';
import { RecoveryAccountModal } from './components/RecoveryAccountModal';
import { RecoveryInboxBanner } from './components/RecoveryInboxBanner';
import { SettingsView } from './components/SettingsView';
import { TempRecoverySessionView } from './components/TempRecoverySessionView';
import { BUILTIN_AGENTS } from './lib/agentTemplates';
import {
  anchorBlockchainBlock,
  createButtonSiteOrProposalRemote,
  decideProposalAsAdminRemote,
  deleteStoreAgent,
  deployStoreAgent,
  dismissRecoveryInboxMessageRemote,
  fetchAuthMe,
  fetchBlockchainLedger,
  fetchEcosystemStats,
  fetchGovernanceCatalog,
  fetchRecoveryInboxRemote,
  fetchStoreAgents,
  fetchSystemEvolutionState,
  fetchUserVault,
  fetchUserWorkspace,
  fetchWithDualFailover,
  CLOUD_BACKEND_ORIGIN,
  initOrSyncSession,
  isStaticDeploymentHost,
  issueOAuthClientToken,
  linkAccountCredentials,
  loginAccount,
  loginWithWallet,
  logoutAccount,
  parseJsonSafe,
  registerAccount,
  registerWithWallet,
  requestPasswordRecoveryRemote,
  runDualAgentScan,
  sanitizeBaseUrl,
  saveUserWorkspaceRemote,
  searchScanTargets,
  setupRecoveryAccountRemote,
  triggerSystemEvolutionCycleRemote,
  triggerTestnetFaucet,
  updateAccountPasswordRemote,
  updateAdminButtonSiteRemote,
  updatePqcStrategyRemote,
  updateSystemEvolutionSettingsRemote,
  verifyPasswordRecoveryRemote,
  voteOnProposalRemote,
  activateHistoryBackendUrl,
  readSessionBackendUrlHistory,
  type BackendPreference,
  type DualBackendConfig,
  type RuntimeTarget,
  type SessionBackendUrlEntry,
} from './lib/dualClient';
import { SAMPLE_SNIPPETS } from './lib/sampleSnippets';
import type {
  AAgentChatFocusMode,
  AAgentChatThread,
  AAgentWorkspaceState,
  AccountVaultInfo,
  AgentStepEvent,
  AuthUser,
  ChainActionType,
  ChainLedgerStatus,
  ChainNetworkId,
  CustomAgentProfile,
  EcosystemPublicStats,
  FolderFileItem,
  GovernanceCatalogState,
  LanguageOption,
  OAuthAppClient,
  PqcStrategyId,
  RecoveryInboxMessage,
  SavedSettingSecret,
  ScanMatch,
  ScanResponse,
  ScanSourceMode,
  ScanTargetType,
  SimilarityVerdict,
  StoreAgentApp,
  SystemEvolutionCycle,
  SystemEvolutionPillar,
  SystemEvolutionState,
  TargetSearchHit,
  UserWorkspaceData,
} from './types/scanner';

type ActiveTab =
  | 'scanner'
  | 'aagent'
  | 'aagent-chat'
  | 'settings'
  | 'center'
  | 'launchpad'
  | 'history'
  | 'resources'
  | 'button-site';
type ResultFilter = 'all' | 'verified' | 'github' | 'web';

const LANGUAGE_OPTIONS: Array<{ value: LanguageOption; label: string }> = [
  { value: 'auto', label: 'Auto-Erkennung' },
  { value: 'python', label: 'Python' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'java', label: 'Java' },
  { value: 'cpp', label: 'C++' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'sql', label: 'SQL' },
];

function verdictTextColor(verdict: SimilarityVerdict): string {
  switch (verdict) {
    case 'Identisch':
      return 'text-red-700 font-semibold';
    case 'Sehr ähnlich':
      return 'text-amber-700 font-semibold';
    case 'Teilweise ähnlich':
      return 'text-blue-700 font-medium';
    default:
      return 'text-emerald-700 font-medium';
  }
}

function sourceLabel(source: ScanMatch['source']): string {
  if (source === 'github-api') return 'GitHub API';
  if (source === 'github-web') return 'GitHub';
  return 'Web-Suche';
}

function generateHexSecret(bytesLen = 32): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateUrlSafeToken(bytesLen = 32): string {
  const bytes = new Uint8Array(bytesLen);
  crypto.getRandomValues(bytes);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function getDefaultOrigin(): string {
  return typeof window !== 'undefined' ? window.location.origin : 'https://codetrace.local';
}

function createAutoDeviceStarterAgent(): CustomAgentProfile {
  const base: CustomAgentProfile = {
    id: `device-starter-${crypto.randomUUID().slice(0, 8)}`,
    name: 'Auto-Device Dual-Cloud aApp',
    description:
      'Automatisch 1× beim Website-Einstieg generierte Site-aApp — sofort einsatzbereit; manuelle Bearbeitung erst nach Login.',
    systemPrompt:
      'Analysiere den Code auf strukturelle Plagiate, GitHub-Repositories und Web-Quellen unter Serverfull- und Serverless-Bedingungen.',
    defaultSourceMode: 'all',
    category: 'plagiarism',
    thinkingDepth: 'LOW',
    maxTurns: 5,
    tools: {
      googleSearch: true,
      githubCodeSearch: true,
      githubRepoExplorer: true,
      rawSourceInspect: true,
    },
    isBuiltin: false,
    visibility: 'private',
    createdAt: new Date().toISOString(),
  };
  return {
    ...base,
    aAppManifest: buildAAppSiteManifest(base, '@RFOF-NETWORK'),
  };
}

function createStarterChatThread(
  user?: AuthUser | null,
  focusMode: AAgentChatFocusMode = 'general',
  initialTitle = 'Neuer aAgent Chat'
): AAgentChatThread {
  const now = new Date().toISOString();
  return {
    id: `chat-${crypto.randomUUID().slice(0, 10)}`,
    title: initialTitle,
    focusMode,
    createdAt: now,
    updatedAt: now,
    ownerDisplayName: user?.displayName || 'aAgent System',
    ownerDomain: user ? user.agentDomain || toAiAgentDomain(user.displayName) : SYSTEM_AGENT_DOMAIN,
    messages: [],
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('scanner');
  const [scanTargetType, setScanTargetType] = useState<ScanTargetType>('code');
  const [targetQuery, setTargetQuery] = useState<string>('');
  const [folderFiles, setFolderFiles] = useState<FolderFileItem[]>([]);
  const [targetSearchResults, setTargetSearchResults] = useState<TargetSearchHit[]>([]);
  const [isSearchingTargets, setIsSearchingTargets] = useState(false);
  const [targetSearchError, setTargetSearchError] = useState<string | null>(null);
  const [code, setCode] = useState<string>(SAMPLE_SNIPPETS[0].code);
  const [language, setLanguage] = useState<LanguageOption>('auto');
  const [sourceMode, setSourceMode] = useState<ScanSourceMode>('all');

  const [isScanning, setIsScanning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
  const [liveSteps, setLiveSteps] = useState<AgentStepEvent[]>([]);
  const [liveMatches, setLiveMatches] = useState<ScanMatch[]>([]);
  const [expandedMatchId, setExpandedMatchId] = useState<string | null>(null);
  const [resultFilter, setResultFilter] = useState<ResultFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');

  // GitHub Token strictly held in React memory (never persisted to localStorage)
  const [githubToken, setGithubToken] = useState('');
  const [showGithubTokenPanel, setShowGithubTokenPanel] = useState(false);
  const [showTokenPlain, setShowTokenPlain] = useState(false);
  const [isVerifyingToken, setIsVerifyingToken] = useState(false);
  const [tokenVerifyInfo, setTokenVerifyInfo] = useState<{
    status: 'idle' | 'valid' | 'invalid';
    message?: string;
  }>({ status: 'idle' });

  // Dual Backend (Serverfull <-> Serverless <-> Offline) & Shared API Session (in memory)
  const [backendPreference, setBackendPreference] = useState<BackendPreference>('auto');
  const [serverlessUrl, setServerlessUrl] = useState<string>(() => {
    const envServerless = import.meta.env.VITE_SERVERLESS_API_URL as string | undefined;
    if (envServerless) return envServerless;
    const envBackend = import.meta.env.VITE_BACKEND_API_URL as string | undefined;
    if (envBackend) return `${envBackend.replace(/\/+$/, '')}/serverless`;
    if (isStaticDeploymentHost()) return `${CLOUD_BACKEND_ORIGIN}/serverless`;
    return `${getDefaultOrigin()}/serverless`;
  });
  // Auto-generated 1x on device entry (editable & regeneratable anytime in Launchpad)
  const [sessionSecretDraft, setSessionSecretDraft] = useState<string>(() => generateHexSecret(32));
  const [allowedOriginDraft, setAllowedOriginDraft] = useState<string>(() => getDefaultOrigin());
  const [upstashUrlDraft, setUpstashUrlDraft] = useState<string>('https://codetrace-kv-01.upstash.io');
  const [upstashTokenDraft, setUpstashTokenDraft] = useState<string>(
    () => `ct_kv_${generateUrlSafeToken(32)}`
  );

  const [showBackendPanel, setShowBackendPanel] = useState(false);
  const [sessionId, setSessionId] = useState('');
  const [sessionToken, setSessionToken] = useState('');
  const [backendUrlHistory, setBackendUrlHistory] = useState<SessionBackendUrlEntry[]>(() =>
    readSessionBackendUrlHistory()
  );
  const [activeSessionBackendUrl, setActiveSessionBackendUrl] = useState<string>(() => {
    const history = readSessionBackendUrlHistory();
    return history.find((entry) => entry.active)?.backendUrl || history[0]?.backendUrl || '';
  });
  const [activeRuntime, setActiveRuntime] = useState<RuntimeTarget>('serverfull');
  const [sessionStoreMode, setSessionStoreMode] = useState<string>('signed-memory');
  const [isCheckingSession, setIsCheckingSession] = useState(false);
  const [backendStatusMessage, setBackendStatusMessage] = useState<string | null>(null);
  const [offlineCompareCode, setOfflineCompareCode] = useState('');

  const [docsMainPage, setDocsMainPage] = useState<DocsMainPageId>('chat');
  const [resourceSubTab, setResourceSubTab] = useState<'python' | 'methodology'>('python');
  const [governanceCatalog, setGovernanceCatalog] = useState<GovernanceCatalogState | null>(null);
  const [activeButtonSiteId, setActiveButtonSiteId] = useState<string | null>(null);
  const [evolutionState, setEvolutionState] = useState<SystemEvolutionState | null>(null);
  const [ecosystemStats, setEcosystemStats] = useState<EcosystemPublicStats | null>(null);
  const [ecosystemStatsLoading, setEcosystemStatsLoading] = useState(false);

  // Persistent per-user Authentication & Private Workspace (stays logged in across reloads/tabs until Logout)
  const [centerFocus, setCenterFocus] = useState<'login' | 'connect'>('login');
  const [authUser, setAuthUser] = useState<AuthUser | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const savedToken = window.localStorage.getItem('codetrace_persistent_auth_token');
      const savedUser = window.localStorage.getItem('codetrace_persistent_auth_user');
      if (savedToken && savedUser) {
        return JSON.parse(savedUser) as AuthUser;
      }
    } catch {
      // Ignore storage errors
    }
    return null;
  });
  const [authToken, setAuthToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.localStorage.getItem('codetrace_persistent_auth_token') || '';
    } catch {
      return '';
    }
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceHydrated, setWorkspaceHydrated] = useState(false);
  const [accountVault, setAccountVault] = useState<AccountVaultInfo | null>(null);
  const [chainStatus, setChainStatus] = useState<ChainLedgerStatus | null>(null);
  const [selectedChainNetwork, setSelectedChainNetwork] = useState<ChainNetworkId>('mainnet');
  const [chainLoading, setChainLoading] = useState(false);
  const [pqcStrategyPref, setPqcStrategyPref] = useState<PqcStrategyId>('hybrid-ml-dsa-87');
  const [recoveryMessages, setRecoveryMessages] = useState<RecoveryInboxMessage[]>([]);
  const [recoveryInboxLoading, setRecoveryInboxLoading] = useState(false);
  const [recoveryModalOpenManual, setRecoveryModalOpenManual] = useState(false);
  const [autoLogoutNotice, setAutoLogoutNotice] = useState<string | null>(null);
  const [entryChannel, setEntryChannel] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    return new URLSearchParams(window.location.search).get('entry') || '';
  });
  const [tempRecoveryFlow, setTempRecoveryFlow] = useState<{
    active: boolean;
    primaryUsername: string;
    statusMessage?: string | null;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const entryParam = new URLSearchParams(window.location.search).get('entry');
      if (entryParam === 'recovery') {
        return { active: true, primaryUsername: '', statusMessage: null };
      }
      const raw = window.sessionStorage.getItem('codetrace_temp_recovery_flow');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as {
        active?: boolean;
        primaryUsername?: string;
        statusMessage?: string | null;
      };
      return parsed?.active
        ? {
            active: true,
            primaryUsername: parsed.primaryUsername || '',
            statusMessage: parsed.statusMessage || null,
          }
        : null;
    } catch {
      return null;
    }
  });

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [customAgents, setCustomAgents] = useState<CustomAgentProfile[]>(() => [
    createAutoDeviceStarterAgent(),
  ]);
  const [oauthClients, setOauthClients] = useState<OAuthAppClient[]>([]);
  const [storeAgents, setStoreAgents] = useState<StoreAgentApp[]>([]);
  const [storeLoading, setStoreLoading] = useState(false);

  // Settings vault (secrets/configs only — never raw chats or source code) & aAgent Workspace
  const [settingsSecrets, setSettingsSecrets] = useState<SavedSettingSecret[]>([]);
  const [aAgentWorkspace, setAAgentWorkspace] = useState<AAgentWorkspaceState>(() =>
    createStarterAAgentWorkspace()
  );
  const [chatThreads, setChatThreads] = useState<AAgentChatThread[]>([]);
  const [activeChatThreadId, setActiveChatThreadId] = useState<string>('');
  const [chatWindowOpen, setChatWindowOpen] = useState(false);
  const [aAgentMenuOpen, setAAgentMenuOpen] = useState(false);
  const aAgentMenuRef = useRef<HTMLDivElement | null>(null);
  const [tutorialDismissed, setTutorialDismissed] = useState(false);
  const [tutorialState, setTutorialState] = useState<MiniTutorialState>({
    open: false,
    step: 1,
  });
  const [highlightSecretId, setHighlightSecretId] = useState<string | null>(null);
  const [headerConnectMessage, setHeaderConnectMessage] = useState<string | null>(null);

  const [activeAgentId, setActiveAgentId] = useState<string>(BUILTIN_AGENTS[0].id);

  const allAgents = useMemo(
    () => [...BUILTIN_AGENTS, ...customAgents],
    [customAgents]
  );

  const activeAgent = useMemo(
    () => allAgents.find((a) => a.id === activeAgentId) ?? BUILTIN_AGENTS[0],
    [allAgents, activeAgentId]
  );

  const activeAAppManifest = useMemo(
    () =>
      activeAgent.aAppManifest ||
      buildAAppSiteManifest(
        activeAgent,
        authUser?.displayName || activeAgent.authorUsername || '@RFOF-NETWORK'
      ),
    [activeAgent, authUser]
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  const dualBackendConfig: DualBackendConfig = useMemo(
    () => ({
      preference: backendPreference,
      serverlessUrl,
      sessionToken,
      sessionId,
      githubToken,
      authToken,
    }),
    [backendPreference, serverlessUrl, sessionToken, sessionId, githubToken, authToken]
  );

  useEffect(() => {
    let active = true;
    void initOrSyncSession({
      preference: backendPreference,
      serverlessUrl,
      sessionToken: '',
      sessionId: '',
      githubToken: '',
    })
      .then((res) => {
        if (!active) return;
        setSessionId(res.sessionId);
        setSessionToken(res.sessionToken);
        setActiveRuntime(res.runtime);
        setSessionStoreMode(res.storeMode);
        setActiveSessionBackendUrl(res.backendUrl);
        setBackendUrlHistory(res.backendUrlHistory);
      })
      .catch(() => {
        if (!active) return;
        setActiveRuntime(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'serverfull');
      });

    void fetchStoreAgents({
      preference: backendPreference,
      serverlessUrl,
      sessionToken: '',
      sessionId: '',
      githubToken: '',
    })
      .then((res) => {
        if (active) setStoreAgents(res.items);
      })
      .catch(() => {
        // Store stays empty if strictly offline on boot
      });

    void fetchBlockchainLedger(
      {
        preference: backendPreference,
        serverlessUrl,
        sessionToken: '',
        sessionId: '',
        githubToken: '',
      },
      'mainnet'
    )
      .then((ledger) => {
        if (active) setChainStatus(ledger);
      })
      .catch(() => {
        // Non-blocking boot fetch
      });

    void fetchGovernanceCatalog({
      preference: backendPreference,
      serverlessUrl,
      sessionToken: '',
      sessionId: '',
      githubToken: '',
    })
      .then((res) => {
        if (active) setGovernanceCatalog(res.catalog);
      })
      .catch(() => {
        // Non-blocking boot fetch
      });

    setEcosystemStatsLoading(true);
    void fetchEcosystemStats(
      {
        preference: backendPreference,
        serverlessUrl,
        sessionToken: '',
        sessionId: '',
        githubToken: '',
      },
      selectedChainNetwork
    )
      .then((res) => {
        if (active) setEcosystemStats(res.stats);
      })
      .catch(() => {
        // Non-blocking boot fetch
      })
      .finally(() => {
        if (active) setEcosystemStatsLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authUser) return;
    const timer = setInterval(() => {
      void fetchEcosystemStats(
        {
          preference: backendPreference,
          serverlessUrl,
          sessionToken: '',
          sessionId: '',
          githubToken: '',
        },
        selectedChainNetwork
      )
        .then((res) => {
          setEcosystemStats(res.stats);
        })
        .catch(() => {
          // Best-effort refresh while on landing gate
        });
    }, 20_000);
    return () => clearInterval(timer);
  }, [authUser, backendPreference, serverlessUrl, selectedChainNetwork]);

  // Close unfolded aAgent header dropdown on outside click
  useEffect(() => {
    if (!aAgentMenuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (aAgentMenuRef.current && !aAgentMenuRef.current.contains(event.target as Node)) {
        setAAgentMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handleOutsideClick);
    return () => window.removeEventListener('mousedown', handleOutsideClick);
  }, [aAgentMenuOpen]);

  // Auto-sync authenticated user's private workspace back to server (Serverfull <-> Serverless)
  useEffect(() => {
    if (!authUser || !authToken || !workspaceHydrated) return;
    const timer = setTimeout(() => {
      void saveUserWorkspaceRemote(
        {
          customAgents,
          history: history.slice(0, 20),
          oauthClients,
          settingsSecrets,
          aAgentWorkspace,
          chatThreads,
          preferences: {
            backendPreference,
            serverlessUrl,
            tutorialDismissed,
            pqcStrategy: pqcStrategyPref,
          },
        },
        dualBackendConfig
      ).catch(() => {
        // Best-effort background sync
      });
    }, 650);
    return () => clearTimeout(timer);
  }, [
    authUser,
    authToken,
    workspaceHydrated,
    customAgents,
    history,
    oauthClients,
    settingsSecrets,
    aAgentWorkspace,
    chatThreads,
    backendPreference,
    serverlessUrl,
    tutorialDismissed,
    pqcStrategyPref,
    dualBackendConfig,
  ]);

  const lineCount = useMemo(() => (code ? code.split(/\r?\n/).length : 0), [code]);
  const charCount = code.length;

  const filteredMatches = useMemo(() => {
    if (!scanResult) return [];
    return scanResult.matches.filter((match) => {
      if (resultFilter === 'verified' && !match.hasFullSource) return false;
      if (resultFilter === 'github' && match.source === 'web') return false;
      if (resultFilter === 'web' && match.source !== 'web') return false;
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hay = `${match.title} ${match.repository ?? ''} ${match.url}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scanResult, resultFilter, searchTerm]);

  const handleTargetSearch = async (overrideQuery?: string) => {
    if (
      scanTargetType !== 'repository' &&
      scanTargetType !== 'account' &&
      scanTargetType !== 'tag'
    ) {
      return;
    }
    const q = (overrideQuery ?? targetQuery).trim();
    if (!q) {
      setTargetSearchError('Bitte gib zuerst einen Suchbegriff ein.');
      return;
    }
    setIsSearchingTargets(true);
    setTargetSearchError(null);
    try {
      const res = await searchScanTargets({
        type: scanTargetType,
        q,
        config: dualBackendConfig,
      });
      setActiveRuntime(res.runtime);
      setTargetSearchResults(res.hits);
      if (res.hits.length === 0) {
        setTargetSearchError(`Keine öffentlichen Treffer für "${q}" gefunden.`);
      }
    } catch (err) {
      setTargetSearchError(err instanceof Error ? err.message : 'Ziel-Suche fehlgeschlagen.');
    } finally {
      setIsSearchingTargets(false);
    }
  };

  const handleScan = async (overrideTargetQuery?: string) => {
    const trimmed = code.trim();
    const effectiveQuery = (overrideTargetQuery ?? targetQuery).trim();

    if (scanTargetType === 'code' && trimmed.length < 15) {
      setErrorMessage('Bitte füge mindestens 15 Zeichen Code ein, damit eine zuverlässige Suche möglich ist.');
      return;
    }
    if (scanTargetType === 'folder' && folderFiles.length === 0 && trimmed.length < 15) {
      setErrorMessage('Bitte wähle einen Ordner mit mindestens einer Quelldatei aus.');
      return;
    }
    if (
      (scanTargetType === 'repository' ||
        scanTargetType === 'account' ||
        scanTargetType === 'tag') &&
      effectiveQuery.length < 2
    ) {
      setErrorMessage('Bitte gib ein gültiges Ziel (Repository, @Username oder Tag-Name) ein.');
      return;
    }

    setIsScanning(true);
    setErrorMessage(null);
    setScanResult(null);
    setLiveSteps([]);
    setLiveMatches([]);
    setResultFilter('all');
    setSearchTerm('');

    try {
      const finalResult = await runDualAgentScan({
        code,
        language,
        sourceMode,
        targetType: scanTargetType,
        targetQuery: effectiveQuery || undefined,
        folderFiles: scanTargetType === 'folder' ? folderFiles : undefined,
        agentProfile: activeAgent,
        config: dualBackendConfig,
        history,
        offlineCompareCode,
        onStep: (step) => setLiveSteps((prev) => [...prev, step]),
        onMatch: (match) =>
          setLiveMatches((prev) =>
            prev.some((m) => m.url === match.url) ? prev : [...prev, match]
          ),
        onRuntimeUpdate: (info) => {
          setActiveRuntime(info.runtime);
          if (info.sessionId) setSessionId(info.sessionId);
          if (info.sessionToken) setSessionToken(info.sessionToken);
        },
      });

      setScanResult(finalResult);
      setLiveSteps(finalResult.agentSteps ?? []);
      setExpandedMatchId(finalResult.matches[0]?.id ?? null);

      const preview =
        finalResult.targetLabel && scanTargetType !== 'code'
          ? `[${finalResult.targetLabel}] ${finalResult.resolvedTargetSummary || effectiveQuery}`
          : trimmed.split(/\r?\n/)[0]?.slice(0, 90) || trimmed.slice(0, 90);
      const savedCode =
        trimmed ||
        finalResult.resolvedTargetSummary ||
        finalResult.targetLabel ||
        effectiveQuery;

      setHistory((prev) => [
        { id: finalResult.scanId, codePreview: preview, fullCode: savedCode, result: finalResult },
        ...prev.filter((item) => item.id !== finalResult.scanId).slice(0, 19),
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unbekannter Fehler bei der Plagiatsprüfung.';
      setErrorMessage(msg);
    } finally {
      setIsScanning(false);
    }
  };

  const handleLoadSample = (sampleId: string) => {
    const found = SAMPLE_SNIPPETS.find((s) => s.id === sampleId);
    if (!found) return;
    setScanTargetType('code');
    setCode(found.code);
    setLanguage(found.language);
    setErrorMessage(null);
    setActiveTab('scanner');
  };

  const handleFileUpload = async (fileList: FileList | null | undefined) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);

    if (files.length === 1 && !('webkitRelativePath' in files[0] && files[0].webkitRelativePath)) {
      const file = files[0];
      if (file.size > 120_000) {
        setErrorMessage('Die hochgeladene Datei ist größer als 120 KB.');
        return;
      }
      const text = await file.text();
      setCode(text.slice(0, 15_000));
      setErrorMessage(null);
      return;
    }

    // Multi-file or folder upload
    const ignoredRe = /(^|\/)(node_modules|\.git|dist|build|coverage|\.next|venv|__pycache__|target)\//i;
    const allowedExtRe = /\.(py|ts|tsx|js|jsx|mjs|cjs|java|cpp|cc|c|h|hpp|go|rs|sql|rb|php|cs|kt|swift|md|txt)$/i;
    const loaded: FolderFileItem[] = [];
    let totalBytes = 0;

    for (const file of files) {
      if (loaded.length >= 25) break;
      const relPath =
        (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
      if (ignoredRe.test(relPath) || !allowedExtRe.test(relPath)) continue;
      if (file.size > 60_000 || file.size < 10) continue;
      const content = (await file.text()).slice(0, 25_000);
      if (content.trim().length < 10) continue;
      if (totalBytes + content.length > 120_000) break;
      totalBytes += content.length;
      loaded.push({ path: relPath, content });
    }

    if (loaded.length === 0) {
      setErrorMessage('Keine unterstützten Quelldateien im ausgewählten Ordner gefunden.');
      return;
    }

    setScanTargetType('folder');
    setFolderFiles(loaded);
    const previewDigest = loaded
      .slice(0, 5)
      .map((f) => `// === FILE: ${f.path} ===\n${f.content.slice(0, 1800)}`)
      .join('\n\n')
      .slice(0, 14_000);
    setCode(previewDigest);
    setErrorMessage(null);
  };

  const handleLoadFromHistory = (entry: HistoryEntry) => {
    setCode(entry.fullCode);
    setScanTargetType(entry.result.targetType ?? 'code');
    setScanResult(entry.result);
    setExpandedMatchId(entry.result.matches[0]?.id ?? null);
    setErrorMessage(null);
    setActiveTab('scanner');
  };

  const handleVerifyGithubToken = async () => {
    const trimmed = githubToken.trim();
    if (!trimmed) {
      setTokenVerifyInfo({ status: 'invalid', message: 'Bitte gib zuerst einen Token ein.' });
      return;
    }

    setIsVerifyingToken(true);
    setTokenVerifyInfo({ status: 'idle' });

    try {
      const { response: res, runtime } = await fetchWithDualFailover(
        '/api/github/verify',
        {
          method: 'POST',
          headers: { 'X-GitHub-Token': trimmed },
        },
        dualBackendConfig
      );
      setActiveRuntime(runtime);

      const data = await parseJsonSafe<{
        valid?: boolean;
        login?: string;
        codeSearchRemaining?: number;
        error?: string;
      }>(res, 'GitHub-Token-Antwort konnte nicht gelesen werden.');

      if (!res.ok || !data.valid) {
        setTokenVerifyInfo({
          status: 'invalid',
          message: data.error || 'Token konnte nicht verifiziert werden.',
        });
        return;
      }

      const userPart = data.login ? `@${data.login} · ` : '';
      const quotaPart =
        typeof data.codeSearchRemaining === 'number'
          ? `${data.codeSearchRemaining} Code-Search-Abfragen verbleibend`
          : 'Verbunden';
      setTokenVerifyInfo({
        status: 'valid',
        message: `${userPart}${quotaPart}`,
      });
    } catch {
      setTokenVerifyInfo({
        status: 'invalid',
        message: 'Netzwerkfehler bei der Token-Prüfung.',
      });
    } finally {
      setIsVerifyingToken(false);
    }
  };

  const handleCheckSessionAndBackend = async (forceNew = false) => {
    if (forceNew && !authUser) {
      setBackendStatusMessage(
        'Manuelles Neugenerieren einer API-Session ist erst nach Login im Agent Center möglich.'
      );
      setActiveTab('center');
      return;
    }

    if (serverlessUrl.trim() && sanitizeBaseUrl(serverlessUrl) === null) {
      setBackendStatusMessage('Ungültige Serverless-URL (erlaubt sind https:// oder http://localhost).');
      return;
    }

    setIsCheckingSession(true);
    setBackendStatusMessage(null);
    try {
      const res = await initOrSyncSession(dualBackendConfig, { forceNew });
      setSessionId(res.sessionId);
      setSessionToken(res.sessionToken);
      setActiveRuntime(res.runtime);
      setSessionStoreMode(res.storeMode);
      setActiveSessionBackendUrl(res.backendUrl);
      setBackendUrlHistory(res.backendUrlHistory);
      setBackendStatusMessage(
        `${forceNew ? 'Neue API-Session erstellt' : 'Verbunden'} über ${res.runtime} · Session ${res.sessionId.slice(0, 8)} · Speicher: ${res.storeMode}`
      );
    } catch (err) {
      setBackendStatusMessage(
        err instanceof Error ? err.message : 'Verbindungsprüfung fehlgeschlagen.'
      );
    } finally {
      setIsCheckingSession(false);
    }
  };

  const handleGenerateNewSessionUrl = async (): Promise<string> => {
    setIsCheckingSession(true);
    try {
      const res = await initOrSyncSession(dualBackendConfig, { rotateNewSession: true });
      setSessionId(res.sessionId);
      setSessionToken(res.sessionToken);
      setActiveRuntime(res.runtime);
      setSessionStoreMode(res.storeMode);
      setActiveSessionBackendUrl(res.backendUrl);
      setBackendUrlHistory(res.backendUrlHistory);
      setHeaderConnectMessage(
        `Neue Session-Backend-URL generiert (${res.sessionId.slice(0, 8)} · ${res.runtime}).`
      );
      setTimeout(() => setHeaderConnectMessage(null), 5000);
      return res.backendUrl;
    } finally {
      setIsCheckingSession(false);
    }
  };

  const handleSelectHistoryBackendUrl = (entry: SessionBackendUrlEntry) => {
    const nextHistory = activateHistoryBackendUrl(entry.sessionId);
    setBackendUrlHistory(nextHistory);
    setActiveSessionBackendUrl(entry.backendUrl);
    if (typeof window !== 'undefined') {
      try {
        const parsed = new URL(entry.backendUrl);
        if (parsed.origin === window.location.origin) {
          window.localStorage.removeItem('codetrace_backend_api_url');
        } else {
          window.localStorage.setItem('codetrace_backend_api_url', parsed.origin);
        }
      } catch {
        // Keep current origin setting if URL cannot be parsed
      }
    }
    setHeaderConnectMessage(
      `Session-Backend-URL ${entry.sessionId.slice(0, 8)} aus History aktiviert.`
    );
    setTimeout(() => setHeaderConnectMessage(null), 4000);
  };

  const handleSaveCustomAgent = (agent: CustomAgentProfile) => {
    if (!authUser) {
      setActiveTab('center');
      return;
    }
    const stamped: CustomAgentProfile = {
      ...agent,
      authorUsername: authUser.displayName,
      aAppManifest: buildAAppSiteManifest(
        { ...agent, authorUsername: authUser.displayName },
        authUser.displayName
      ),
    };
    setCustomAgents((prev) => {
      const idx = prev.findIndex((a) => a.id === stamped.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = stamped;
        return next;
      }
      return [stamped, ...prev];
    });
    setActiveAgentId(stamped.id);
  };

  const handleDeleteCustomAgent = (id: string) => {
    if (!authUser) {
      setActiveTab('center');
      return;
    }
    setCustomAgents((prev) => prev.filter((a) => a.id !== id));
    if (activeAgentId === id) {
      setActiveAgentId(BUILTIN_AGENTS[0].id);
    }
  };

  const handleSelectAndLaunchAgent = (agent: CustomAgentProfile) => {
    setActiveAgentId(agent.id);
    setSourceMode(agent.defaultSourceMode);
    setActiveTab('scanner');
  };

  const buildGeneratedConfigSnapshot = (
    oauthList: OAuthAppClient[] = oauthClients
  ): SavedSettingSecret[] => {
    const now = new Date().toISOString();
    const baseEntries: SavedSettingSecret[] = [
      {
        id: 'cfg-vite-serverless-url',
        key: 'VITE_SERVERLESS_API_URL',
        value: serverlessUrl,
        maskedValue: maskSecretValue(serverlessUrl),
        source: 'system',
        category: 'cloud-config',
        detectedAt: now,
      },
      {
        id: 'cfg-session-secret',
        key: 'SESSION_SECRET',
        value: sessionSecretDraft,
        maskedValue: maskSecretValue(sessionSecretDraft),
        source: 'system',
        category: 'secret',
        detectedAt: now,
      },
      {
        id: 'cfg-allowed-origin',
        key: 'ALLOWED_ORIGIN',
        value: allowedOriginDraft,
        maskedValue: maskSecretValue(allowedOriginDraft),
        source: 'system',
        category: 'cloud-config',
        detectedAt: now,
      },
      {
        id: 'cfg-upstash-url',
        key: 'UPSTASH_REDIS_REST_URL',
        value: upstashUrlDraft,
        maskedValue: maskSecretValue(upstashUrlDraft),
        source: 'system',
        category: 'cloud-config',
        detectedAt: now,
      },
      {
        id: 'cfg-upstash-token',
        key: 'UPSTASH_REDIS_REST_TOKEN',
        value: upstashTokenDraft,
        maskedValue: maskSecretValue(upstashTokenDraft),
        source: 'system',
        category: 'secret',
        detectedAt: now,
      },
    ];
    for (const client of oauthList.slice(0, 6)) {
      baseEntries.push({
        id: `cfg-oauth-${client.id}`,
        key: `OAUTH_CLIENT_${client.name.replace(/\s+/g, '_').toUpperCase()}`,
        value: `${client.clientId} (Scope: ${client.scopes.join(', ')})`,
        maskedValue: maskSecretValue(client.clientId),
        source: 'generated',
        category: 'oauth',
        detectedAt: client.createdAt || now,
      });
    }
    return baseEntries;
  };

  const mergeSecretsList = (
    existing: SavedSettingSecret[],
    incoming: SavedSettingSecret[]
  ): { merged: SavedSettingSecret[]; firstId?: string } => {
    const next = [...existing];
    let firstId: string | undefined;
    for (const item of incoming) {
      const matchIdx = next.findIndex(
        (cur) => cur.key.toUpperCase() === item.key.toUpperCase()
      );
      if (matchIdx >= 0) {
        const updatedId = next[matchIdx].id;
        next[matchIdx] = { ...item, id: updatedId };
        if (!firstId) firstId = updatedId;
      } else {
        next.unshift(item);
        if (!firstId) firstId = item.id;
      }
    }
    return { merged: next.slice(0, 60), firstId };
  };

  const handleSecretsDetected = (incoming: SavedSettingSecret[]) => {
    if (incoming.length === 0) return;
    let firstTargetId = incoming[0].id;
    setSettingsSecrets((prev) => {
      const { merged, firstId } = mergeSecretsList(prev, incoming);
      if (firstId) firstTargetId = firstId;
      return merged;
    });
    setHighlightSecretId(firstTargetId);
    if (!tutorialDismissed) {
      setTutorialState({
        open: true,
        step: 1,
        detectedKeyName: incoming[0].key,
        targetSecretId: firstTargetId,
      });
    }
  };

  const handleSnapshotGeneratedConfig = () => {
    const snapshot = buildGeneratedConfigSnapshot();
    let firstId = snapshot[0]?.id;
    setSettingsSecrets((prev) => {
      const res = mergeSecretsList(prev, snapshot);
      firstId = res.firstId || firstId;
      return res.merged;
    });
    if (firstId) {
      setHighlightSecretId(firstId);
    }
  };

  const focusSettingsWithHighlight = (secretId?: string) => {
    setActiveTab('settings');
    if (secretId) {
      setHighlightSecretId(secretId);
    }
    setTimeout(() => {
      const el =
        (secretId ? document.getElementById(`setting-entry-${secretId}`) : null) ||
        document.getElementById('settings-secrets-vault');
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
  };

  const hydrateWorkspaceForAuth = async (user: AuthUser, token: string) => {
    const authedConfig: DualBackendConfig = { ...dualBackendConfig, authToken: token };
    let workspace: UserWorkspaceData = {
      customAgents: [],
      history: [],
      oauthClients: [],
      preferences: { backendPreference: 'auto' },
      updatedAt: new Date().toISOString(),
    };
    try {
      const wsRes = await fetchUserWorkspace(authedConfig);
      workspace = wsRes.workspace;
      setActiveRuntime(wsRes.runtime);
    } catch {
      // Proceed with login hydration even if workspace sync temporarily falls back
    }
    setCustomAgents(workspace.customAgents || []);
    setHistory(workspace.history || []);
    const nextOAuth = workspace.oauthClients || [];
    setOauthClients(nextOAuth);

    let hydratedVault: AccountVaultInfo | null = null;
    try {
      const vaultRes = await fetchUserVault(authedConfig);
      hydratedVault = vaultRes.vault;
      setAccountVault(vaultRes.vault);
    } catch {
      setAccountVault(null);
    }

    try {
      const ledger = await fetchBlockchainLedger(authedConfig, selectedChainNetwork);
      setChainStatus(ledger);
    } catch {
      // Keep current ledger if unreachable
    }

    const baseRemoteSecrets =
      workspace.settingsSecrets && workspace.settingsSecrets.length > 0
        ? workspace.settingsSecrets
        : buildGeneratedConfigSnapshot(nextOAuth);

    const extraVaultEntry: SavedSettingSecret[] = hydratedVault?.walletAddress
      ? [
          {
            id: `wallet-entry-${user.userKey}`,
            key: 'CODETRACE_PQC_WALLET',
            value: `${hydratedVault.walletAddress} (Strategie: ${hydratedVault.pqcStrategy})`,
            maskedValue: maskSecretValue(hydratedVault.walletAddress),
            source: 'system',
            category: 'oauth',
            detectedAt: new Date().toISOString(),
          },
        ]
      : [];

    const { merged: combinedSecrets } = mergeSecretsList(
      baseRemoteSecrets,
      [...extraVaultEntry, ...settingsSecrets]
    );
    setSettingsSecrets(combinedSecrets);

    setAAgentWorkspace(
      workspace.aAgentWorkspace || createStarterAAgentWorkspace(user.displayName)
    );

    const remoteThreads = Array.isArray(workspace.chatThreads) ? workspace.chatThreads : [];
    const guestActiveThreads = chatThreads.filter((thread) => thread.messages.length > 0);
    const seenIds = new Set(remoteThreads.map((t) => t.id));
    const mergedThreads = [
      ...remoteThreads,
      ...guestActiveThreads
        .filter((t) => !seenIds.has(t.id))
        .map((t) => ({
          ...t,
          ownerDisplayName: user.displayName,
          ownerDomain: user.agentDomain || toAiAgentDomain(user.displayName),
        })),
    ];
    setChatThreads(mergedThreads);
    setActiveChatThreadId(mergedThreads[0]?.id || '');

    const dismissed = Boolean(workspace.preferences?.tutorialDismissed);
    setTutorialDismissed(dismissed);
    if (!dismissed && combinedSecrets.length > 0) {
      setTutorialState((prev) =>
        prev.open
          ? prev
          : {
              open: true,
              step: 1,
              detectedKeyName: combinedSecrets[0]?.key,
              targetSecretId: combinedSecrets[0]?.id,
            }
      );
    }

    void fetchGovernanceCatalog(authedConfig)
      .then((res) => setGovernanceCatalog(res.catalog))
      .catch(() => {});

    void fetchSystemEvolutionState(authedConfig)
      .then((res) => setEvolutionState(res.evolution))
      .catch(() => {});

    void fetchRecoveryInboxRemote(authedConfig)
      .then((res) => {
        if (!res.autoLoggedOut) setRecoveryMessages(res.messages);
      })
      .catch(() => {});

    if (workspace.preferences?.backendPreference) {
      setBackendPreference(workspace.preferences.backendPreference);
    }
    if (workspace.preferences?.serverlessUrl) {
      const savedUrl = workspace.preferences.serverlessUrl;
      const currentHost = typeof window !== 'undefined' ? window.location.hostname.toLowerCase() : '';
      const isCrossOriginDevUrl =
        savedUrl.toLowerCase().includes('ais-dev-') &&
        (!currentHost || !savedUrl.toLowerCase().includes(currentHost));
      if (!isCrossOriginDevUrl) {
        setServerlessUrl(savedUrl);
      }
    }
    setPqcStrategyPref(
      workspace.preferences?.pqcStrategy || user.pqcStrategy || 'hybrid-ml-dsa-87'
    );
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem('codetrace_persistent_auth_token', token);
        window.localStorage.setItem('codetrace_persistent_auth_user', JSON.stringify(user));
      } catch {
        // Ignore storage errors
      }
    }
    setAutoLogoutNotice(null);
    setAuthUser(user);
    setAuthToken(token);
    setWorkspaceHydrated(true);

    // Parallel auto-connect: every Login automatically synchronizes the Cloud Session (Serverfull <-> Serverless)
    // and registers the current entry link as a live extension node of the Central Eco-Link Mesh Hub
    void initOrSyncSession(authedConfig, { forceNew: false })
      .then((sess) => {
        setSessionId(sess.sessionId);
        setSessionToken(sess.sessionToken);
        setSessionStoreMode(sess.storeMode);
        setActiveRuntime(sess.runtime);
        setActiveSessionBackendUrl(sess.backendUrl);
        setBackendUrlHistory(sess.backendUrlHistory);
        void fetchWithDualFailover(
          '/api/hub/extensions/register',
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              origin: typeof window !== 'undefined' ? window.location.origin : '',
              gatewayPath: sess.gatewayPath || '/',
              entryChannel: entryChannel || sess.runtime,
              sessionId: sess.sessionId,
            }),
          },
          authedConfig
        ).catch(() => {});
        setHeaderConnectMessage(
          `Verbunden & eingeloggt als ${user.displayName} (${sess.runtime.toUpperCase()} · ${sess.storeMode})`
        );
        setTimeout(() => setHeaderConnectMessage(null), 5000);
      })
      .catch(() => {});
  };

  const handleLogin = async (usernameInput: string, passwordInput: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await loginAccount(usernameInput, passwordInput, dualBackendConfig);
      setActiveRuntime(res.runtime);
      await hydrateWorkspaceForAuth(res.user, res.authToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (
    usernameInput: string,
    passwordInput: string,
    createSystemWallet = true
  ) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await registerAccount(usernameInput, passwordInput, dualBackendConfig, {
        createSystemWallet,
        pqcStrategy: pqcStrategyPref,
      });
      setActiveRuntime(res.runtime);
      await hydrateWorkspaceForAuth(res.user, res.authToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Registrierung fehlgeschlagen.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleWalletLogin = async (walletAddressInput: string, phraseInput: string) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await loginWithWallet(walletAddressInput, phraseInput, dualBackendConfig);
      setActiveRuntime(res.runtime);
      await hydrateWorkspaceForAuth(res.user, res.authToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Wallet-Anmeldung fehlgeschlagen.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleWalletRegister = async (params: {
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await registerWithWallet(
        {
          ...params,
          pqcStrategy: pqcStrategyPref,
        },
        dualBackendConfig
      );
      setActiveRuntime(res.runtime);
      await hydrateWorkspaceForAuth(res.user, res.authToken);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Wallet-Registrierung fehlgeschlagen.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLinkIdentity = async (params: {
    mode: 'credentials' | 'wallet';
    username?: string;
    password?: string;
    otherAccountPassword?: string;
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
  }) => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const res = await linkAccountCredentials(
        {
          ...params,
          pqcStrategy: pqcStrategyPref,
        },
        dualBackendConfig
      );
      setActiveRuntime(res.runtime);
      setAuthUser(res.user);
      setAuthToken(res.authToken);
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem('codetrace_persistent_auth_token', res.authToken);
          window.localStorage.setItem('codetrace_persistent_auth_user', JSON.stringify(res.user));
        } catch {
          // Ignore storage errors
        }
      }
      setAccountVault(res.vault);
      if (res.vault.walletAddress) {
        handleSecretsDetected([
          {
            id: `wallet-entry-${res.user.userKey}`,
            key: 'CODETRACE_PQC_WALLET',
            value: `${res.vault.walletAddress} (Strategie: ${res.vault.pqcStrategy})`,
            maskedValue: maskSecretValue(res.vault.walletAddress),
            source: 'system',
            category: 'oauth',
            detectedAt: new Date().toISOString(),
          },
        ]);
      }
      const ledger = await fetchBlockchainLedger(
        {
          ...dualBackendConfig,
          authToken: res.authToken,
        },
        selectedChainNetwork
      );
      setChainStatus(ledger);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Identitäts-Verknüpfung fehlgeschlagen.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleSelectPqcStrategy = async (strategy: PqcStrategyId) => {
    const res = await updatePqcStrategyRemote(strategy, dualBackendConfig, selectedChainNetwork);
    setActiveRuntime(res.runtime);
    setAuthUser(res.user);
    setPqcStrategyPref(strategy);
    setChainStatus(res.chain);
    setAccountVault((prev) => (prev ? { ...prev, pqcStrategy: strategy } : prev));
  };

  const handleRefreshChain = async (targetNetwork?: ChainNetworkId) => {
    const net = targetNetwork || selectedChainNetwork;
    setChainLoading(true);
    try {
      const ledger = await fetchBlockchainLedger(dualBackendConfig, net);
      setChainStatus(ledger);
      setActiveRuntime(ledger.runtime);
    } finally {
      setChainLoading(false);
    }
  };

  const handleSelectChainNetwork = async (network: ChainNetworkId) => {
    setSelectedChainNetwork(network);
    setChainLoading(true);
    setEcosystemStatsLoading(true);
    try {
      const [ledger, statsRes] = await Promise.all([
        fetchBlockchainLedger(dualBackendConfig, network).catch(() => null),
        fetchEcosystemStats({ ...dualBackendConfig, authToken: '' }, network).catch(() => null),
      ]);
      if (ledger) {
        setChainStatus(ledger);
        setActiveRuntime(ledger.runtime);
      }
      if (statsRes) {
        setEcosystemStats(statsRes.stats);
      }
    } finally {
      setChainLoading(false);
      setEcosystemStatsLoading(false);
    }
  };

  const handleTriggerTestnetFaucet = async () => {
    setChainLoading(true);
    try {
      const res = await triggerTestnetFaucet(dualBackendConfig);
      setSelectedChainNetwork('testnet');
      setChainStatus(res.chain);
      setActiveRuntime(res.runtime);
      void fetchEcosystemStats({ ...dualBackendConfig, authToken: '' }, 'testnet')
        .then((statsRes) => setEcosystemStats(statsRes.stats))
        .catch(() => {});
    } finally {
      setChainLoading(false);
    }
  };

  const handleAnchorChainBlock = async (
    summary: string,
    actionType: ChainActionType = 'SETTINGS_ANCHOR',
    networkOverride?: ChainNetworkId
  ) => {
    const targetNetwork = networkOverride || selectedChainNetwork;
    setChainLoading(true);
    try {
      const res = await anchorBlockchainBlock(
        {
          actionType,
          summary,
          network: targetNetwork,
          pqcStrategy: pqcStrategyPref,
          payload: {
            userKey: authUser?.userKey || 'public',
            settingsCount: settingsSecrets.length,
            agentsCount: customAgents.length,
          },
        },
        dualBackendConfig
      );
      setChainStatus(res.chain);
      setActiveRuntime(res.runtime);
    } finally {
      setChainLoading(false);
    }
  };

  const resetLocalAuthSession = (notice?: string) => {
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.removeItem('codetrace_persistent_auth_token');
        window.localStorage.removeItem('codetrace_persistent_auth_user');
      } catch {
        // Ignore storage errors
      }
    }
    setWorkspaceHydrated(false);
    setAuthUser(null);
    setAuthToken('');
    setAccountVault(null);
    setRecoveryMessages([]);
    setRecoveryModalOpenManual(false);
    setPqcStrategyPref('hybrid-ml-dsa-87');
    setCenterFocus('login');
    setCustomAgents([]);
    setHistory([]);
    setOauthClients([]);
    setSettingsSecrets([]);
    setAAgentWorkspace(createStarterAAgentWorkspace());
    setChatThreads([]);
    setActiveChatThreadId('');
    setChatWindowOpen(false);
    setAAgentMenuOpen(false);
    setTutorialDismissed(false);
    setTutorialState({ open: false, step: 1 });
    if (notice) setAutoLogoutNotice(notice);
  };

  const handleRefreshRecoveryInbox = async () => {
    if (!authToken) return;
    setRecoveryInboxLoading(true);
    try {
      const res = await fetchRecoveryInboxRemote(dualBackendConfig);
      if (res.autoLoggedOut) {
        resetLocalAuthSession(
          res.message ||
            'Dein Zweit-Account wurde automatisch abgemeldet, da dein Haupt-Account über den Einmal-Code entsperrt wurde.'
        );
        return;
      }
      setRecoveryMessages(res.messages);
    } catch {
      // Ignore transient poll hiccup
    } finally {
      setRecoveryInboxLoading(false);
    }
  };

  const handleSetupRecoveryAccount = async (params: {
    mode: 'create' | 'link';
    username: string;
    password: string;
  }) => {
    const res = await setupRecoveryAccountRemote(params, dualBackendConfig);
    setAuthUser(res.user);
    setActiveRuntime(res.runtime);
    setAccountVault((prev) =>
      prev
        ? {
            ...prev,
            recoveryUsername: prev.recoveryUsername || res.recoveryAccount.username,
            recoveryDisplayName: prev.recoveryDisplayName || res.recoveryAccount.displayName,
          }
        : prev
    );
    try {
      const vaultRes = await fetchUserVault(dualBackendConfig);
      setAccountVault(vaultRes.vault);
    } catch {
      // Non-fatal
    }
    void handleRefreshChain(selectedChainNetwork).catch(() => {});
  };

  const openTempRecoveryFlow = (primaryUsername: string, statusMessage?: string | null) => {
    const next = {
      active: true,
      primaryUsername,
      statusMessage: statusMessage || null,
    };
    setTempRecoveryFlow(next);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem('codetrace_temp_recovery_flow', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
    }
  };

  const closeTempRecoveryFlow = () => {
    setTempRecoveryFlow(null);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem('codetrace_temp_recovery_flow');
      } catch {
        // Ignore storage errors
      }
    }
  };

  const handleRequestRecoveryCode = async (usernameInput: string): Promise<string> => {
    const res = await requestPasswordRecoveryRemote(usernameInput, dualBackendConfig);
    setActiveRuntime(res.runtime);
    // Automatically redirect into isolated temporary recovery-session view
    openTempRecoveryFlow(usernameInput.trim(), res.message);
    return res.message;
  };

  const handleVerifyRecoveryCode = async (params: {
    username: string;
    code: string;
    newPassword?: string;
  }) => {
    const res = await verifyPasswordRecoveryRemote(params, dualBackendConfig);
    setActiveRuntime(res.runtime);
    if (res.revokedSecondaryUserKey && typeof BroadcastChannel !== 'undefined') {
      try {
        const bc = new BroadcastChannel('codetrace-auth-sync');
        bc.postMessage({
          type: 'RECOVERY_COMPLETED',
          revokedUserKey: res.revokedSecondaryUserKey,
          primaryDisplayName: res.user.displayName,
        });
        bc.close();
      } catch {
        // Non-fatal if BroadcastChannel unavailable
      }
    }
    closeTempRecoveryFlow();
    await hydrateWorkspaceForAuth(res.user, res.authToken);
  };

  const handleDismissRecoveryMessage = async (messageId: string) => {
    if (!authToken) return;
    try {
      const res = await dismissRecoveryInboxMessageRemote(messageId, dualBackendConfig);
      setRecoveryMessages(res.messages);
    } catch {
      // Ignore
    }
  };

  const handleUpdateAccountPassword = async (params: {
    target?: 'self' | 'partner';
    targetUserKey?: string;
    newPassword: string;
    otherAccountPassword?: string;
  }) => {
    const res = await updateAccountPasswordRemote(params, dualBackendConfig);
    setAuthUser(res.user);
    setAccountVault(res.vault);
    setActiveRuntime(res.runtime);
  };

  useEffect(() => {
    if (!authUser || typeof BroadcastChannel === 'undefined') return;
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel('codetrace-auth-sync');
      bc.onmessage = (event) => {
        const payload = event.data as {
          type?: string;
          revokedUserKey?: string;
          primaryDisplayName?: string;
        };
        if (payload?.type === 'RECOVERY_COMPLETED' && payload.revokedUserKey === authUser.userKey) {
          resetLocalAuthSession(
            `Dein Zweit-Account (${authUser.displayName}) wurde automatisch abgemeldet, da ${payload.primaryDisplayName || 'dein Haupt-Account'} mit dem Einmal-Code angemeldet wurde.`
          );
        }
      };
    } catch {
      return;
    }
    return () => {
      bc?.close();
    };
  }, [authUser]);

  // Keep user permanently logged in across page reloads and new tabs; only clear on explicit Logout or server 401
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (entryChannel === 'serverless') {
      setBackendPreference('serverless');
    }
    const savedToken = window.localStorage.getItem('codetrace_persistent_auth_token');
    if (savedToken && !workspaceHydrated) {
      let active = true;
      const bootConfig: DualBackendConfig = {
        preference: backendPreference,
        serverlessUrl,
        sessionToken: '',
        sessionId: '',
        githubToken: '',
        authToken: savedToken,
      };
      void fetchAuthMe(bootConfig)
        .then(async (res) => {
          if (!active) return;
          setActiveRuntime(res.runtime);
          await hydrateWorkspaceForAuth(res.user, savedToken);
        })
        .catch((err) => {
          if (!active) return;
          const e = err as { statusCode?: number; code?: string };
          if (e?.code === 'RECOVERY_AUTO_LOGOUT') {
            resetLocalAuthSession(
              'Dein Zweit-Account wurde automatisch abgemeldet, da dein Haupt-Account über den Einmal-Code angemeldet wurde.'
            );
          }
          // Do NOT reset session on page reload or background sync hiccups:
          // User remains permanently logged in until the explicit Logout button is clicked!
        });
      return () => {
        active = false;
      };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Synchronize login / explicit Logout cleanly across all open browser tabs
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onStorage = (ev: StorageEvent) => {
      if (ev.key !== 'codetrace_persistent_auth_token') return;
      if (!ev.newValue) {
        if (authToken) {
          resetLocalAuthSession();
        }
        return;
      }
      if (ev.newValue !== authToken) {
        const nextToken = ev.newValue;
        void fetchAuthMe({
          preference: backendPreference,
          serverlessUrl,
          sessionToken,
          sessionId,
          githubToken,
          authToken: nextToken,
        })
          .then((res) => hydrateWorkspaceForAuth(res.user, nextToken))
          .catch(() => {
            // Do not force logout on transient error
          });
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, backendPreference, serverlessUrl, sessionToken, sessionId, githubToken]);

  useEffect(() => {
    if (!authUser || !authToken) return;
    const intervalMs = authUser.isRecoveryAccount ? 4_000 : 12_000;
    const timer = setInterval(() => {
      void fetchRecoveryInboxRemote({
        preference: backendPreference,
        serverlessUrl,
        sessionToken,
        sessionId,
        githubToken,
        authToken,
      })
        .then((res) => {
          if (res.autoLoggedOut) {
            resetLocalAuthSession(
              res.message ||
                'Dein Zweit-Account wurde automatisch abgemeldet, da dein Haupt-Account mit dem Einmal-Code angemeldet wurde.'
            );
            return;
          }
          setRecoveryMessages(res.messages);
        })
        .catch(() => {
          // Non-fatal background poll
        });
    }, intervalMs);
    return () => clearInterval(timer);
  }, [authUser, authToken, backendPreference, serverlessUrl, sessionToken, sessionId, githubToken]);

  const handleLogout = async () => {
    await logoutAccount(dualBackendConfig);
    resetLocalAuthSession();
    setHighlightSecretId(null);
    setScanResult(null);
    setLiveSteps([]);
    setLiveMatches([]);
    setGithubToken('');
    setTokenVerifyInfo({ status: 'idle' });
    setActiveAgentId(BUILTIN_AGENTS[0].id);
    setActiveButtonSiteId(null);
    setEvolutionState(null);
    setAuthError(null);
    setActiveTab('scanner');
    void fetchBlockchainLedger(
      {
        ...dualBackendConfig,
        authToken: '',
      },
      selectedChainNetwork
    )
      .then((ledger) => setChainStatus(ledger))
      .catch(() => {});

    void fetchGovernanceCatalog({
      ...dualBackendConfig,
      authToken: '',
    })
      .then((res) => setGovernanceCatalog(res.catalog))
      .catch(() => {});

    void fetchEcosystemStats(
      {
        ...dualBackendConfig,
        authToken: '',
      },
      selectedChainNetwork
    )
      .then((res) => setEcosystemStats(res.stats))
      .catch(() => {});
  };

  const handleRefreshEcosystemStats = async (targetNetwork?: ChainNetworkId) => {
    const net = targetNetwork || selectedChainNetwork;
    setEcosystemStatsLoading(true);
    try {
      const res = await fetchEcosystemStats(
        {
          ...dualBackendConfig,
          authToken: '',
        },
        net
      );
      setEcosystemStats(res.stats);
      setActiveRuntime(res.runtime);
    } catch {
      // Preserve last loaded stats on temporary offline hiccup
    } finally {
      setEcosystemStatsLoading(false);
    }
  };

  const handleVerifyCloudConnect = async (
    mode: 'serverfull' | 'serverless',
    autoLoginCredentials?: {
      username?: string;
      password?: string;
      walletAddress?: string;
      phrase?: string;
    }
  ): Promise<string> => {
    const resolvedFallbackServerless =
      mode === 'serverless' && !serverlessUrl.trim() && typeof window !== 'undefined'
        ? isStaticDeploymentHost()
          ? `${CLOUD_BACKEND_ORIGIN}/serverless`
          : `${window.location.origin}/serverless`
        : serverlessUrl;

    const testConfig: DualBackendConfig = {
      ...dualBackendConfig,
      preference: mode,
      serverlessUrl: resolvedFallbackServerless,
    };

    setAuthError(null);

    // 1. If Connect is clicked while credentials are entered in the parallel Login card, login + connect together
    if (!authToken && autoLoginCredentials?.username?.trim() && autoLoginCredentials?.password) {
      setAuthLoading(true);
      try {
        const res = await loginAccount(
          autoLoginCredentials.username.trim(),
          autoLoginCredentials.password,
          testConfig
        );
        if (res.runtime !== 'offline') {
          setBackendPreference(mode);
        }
        setActiveRuntime(res.runtime);
        await hydrateWorkspaceForAuth(res.user, res.authToken);
        return `Verbunden & automatisch eingeloggt als ${res.user.displayName} (${res.runtime}).`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Anmeldung beim Verbinden fehlgeschlagen.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    }

    // 2. If Wallet & Recovery-Phrase are entered in the parallel Login card, wallet-login + connect together
    if (!authToken && autoLoginCredentials?.walletAddress?.trim() && autoLoginCredentials?.phrase?.trim()) {
      setAuthLoading(true);
      try {
        const res = await loginWithWallet(
          autoLoginCredentials.walletAddress.trim(),
          autoLoginCredentials.phrase.trim(),
          testConfig
        );
        if (res.runtime !== 'offline') {
          setBackendPreference(mode);
        }
        setActiveRuntime(res.runtime);
        await hydrateWorkspaceForAuth(res.user, res.authToken);
        return `Verbunden & per Wallet eingeloggt als ${res.user.displayName} (${res.runtime}).`;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Wallet-Login beim Verbinden fehlgeschlagen.';
        setAuthError(msg);
        throw err;
      } finally {
        setAuthLoading(false);
      }
    }

    // 3. If an authToken is already active or persisted in localStorage, verify + sync session & hydrate
    const existingToken =
      authToken ||
      (typeof window !== 'undefined'
        ? window.localStorage.getItem('codetrace_persistent_auth_token') || ''
        : '');
    if (existingToken) {
      try {
        const authedTestConfig: DualBackendConfig = { ...testConfig, authToken: existingToken };
        const [res, sess] = await Promise.all([
          fetchAuthMe(authedTestConfig),
          initOrSyncSession(authedTestConfig, { forceNew: false }).catch(() => null),
        ]);
        setActiveRuntime(res.runtime);
        if (sess) {
          setSessionId(sess.sessionId);
          setSessionToken(sess.sessionToken);
          setSessionStoreMode(sess.storeMode);
          setActiveSessionBackendUrl(sess.backendUrl);
          setBackendUrlHistory(sess.backendUrlHistory);
        }
        if (!authUser || !workspaceHydrated) {
          await hydrateWorkspaceForAuth(res.user, existingToken);
        }
        return `Verbunden & eingeloggt als ${res.user.displayName} (${res.runtime} · ${res.authStoreMode || 'aktiv'}).`;
      } catch {
        // Stale/revoked token: clear only the invalid token and seamlessly auto-login below
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.removeItem('codetrace_persistent_auth_token');
            window.localStorage.removeItem('codetrace_persistent_auth_user');
          } catch {
            // Ignore storage errors
          }
        }
      }
    }

    // 4. Logged out with no entered credentials: automatically connect & log in with a System-Wallet
    setAuthLoading(true);
    try {
      const regRes = await registerWithWallet(
        { generateSystemWallet: true, pqcStrategy: pqcStrategyPref },
        testConfig
      );
      if (regRes.runtime !== 'offline') {
        setBackendPreference(mode);
      }
      setActiveRuntime(regRes.runtime);
      await hydrateWorkspaceForAuth(regRes.user, regRes.authToken);
      return `Verbunden & automatisch per System-Wallet eingeloggt als ${regRes.user.displayName} (${regRes.runtime}).`;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Verbindung & System-Wallet-Login fehlgeschlagen.';
      setAuthError(msg);
      throw err;
    } finally {
      setAuthLoading(false);
    }
  };

  const handleHeaderConnect = async () => {
    setIsCheckingSession(true);
    setHeaderConnectMessage(null);
    try {
      const targetMode = backendPreference === 'serverless' ? 'serverless' : 'serverfull';
      const msg = await handleVerifyCloudConnect(targetMode);
      setHeaderConnectMessage(msg);
      setTimeout(() => setHeaderConnectMessage(null), 5000);
    } catch (err) {
      setHeaderConnectMessage(
        err instanceof Error ? err.message : 'Verbindung fehlgeschlagen.'
      );
    } finally {
      setIsCheckingSession(false);
    }
  };

  const handleRefreshStore = async () => {
    setStoreLoading(true);
    try {
      const res = await fetchStoreAgents(dualBackendConfig);
      setStoreAgents(res.items);
      setActiveRuntime(res.runtime);
    } finally {
      setStoreLoading(false);
    }
  };

  const handleDeployToStore = async (agent: CustomAgentProfile) => {
    const res = await deployStoreAgent(agent, dualBackendConfig);
    setActiveRuntime(res.runtime);
    if (authUser) {
      handleSecretsDetected([
        {
          id: `deploy-${agent.id}`,
          key: `AAGENT_DEPLOY_${agent.name.replace(/\s+/g, '_').toUpperCase().slice(0, 32)}`,
          value: `store:${res.item.id} (${res.runtime})`,
          maskedValue: maskSecretValue(`store:${res.item.id}`),
          source: 'aagent',
          category: 'deploy',
          detectedAt: new Date().toISOString(),
        },
      ]);
    }
    await Promise.all([handleRefreshStore(), handleRefreshChain()]);
  };

  const handleRemoveFromStore = async (storeId: string) => {
    const res = await deleteStoreAgent(storeId, dualBackendConfig);
    setActiveRuntime(res.runtime);
    await handleRefreshStore();
  };

  const handleAdoptFromStore = (app: StoreAgentApp) => {
    if (!authUser) {
      setActiveTab('center');
      return;
    }
    const base: CustomAgentProfile = {
      ...app.agent,
      id: `adopted-${crypto.randomUUID().slice(0, 8)}`,
      isBuiltin: false,
      visibility: 'private',
      authorUsername: authUser.displayName,
      createdAt: new Date().toISOString(),
    };
    const adopted: CustomAgentProfile = {
      ...base,
      aAppManifest: buildAAppSiteManifest(base, authUser.displayName),
    };
    setCustomAgents((prev) => [adopted, ...prev]);
    setActiveAgentId(adopted.id);
    setSourceMode(adopted.defaultSourceMode);
  };

  const handleExportWorkspaceBackup = () => {
    if (!authUser) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      owner: authUser.displayName,
      customAgents,
      history,
      oauthClients,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${authUser.userKey}_agent_center_backup.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportWorkspaceBackup = async (file: File | undefined) => {
    if (!file || file.size > 2_000_000) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as {
        customAgents?: CustomAgentProfile[];
        history?: HistoryEntry[];
        oauthClients?: OAuthAppClient[];
      };
      if (Array.isArray(parsed.customAgents)) {
        setCustomAgents(parsed.customAgents.slice(0, 40));
      }
      if (Array.isArray(parsed.history)) {
        setHistory(parsed.history.slice(0, 20));
      }
      if (Array.isArray(parsed.oauthClients)) {
        setOauthClients(parsed.oauthClients.slice(0, 20));
      }
    } catch {
      setAuthError('Backup-Datei konnte nicht eingelesen werden.');
    }
  };

  const handleCreateChatThread = (
    focusMode: AAgentChatFocusMode = 'general',
    initialTitle?: string
  ): string => {
    const next = createStarterChatThread(authUser, focusMode, initialTitle);
    setChatThreads((prev) => [next, ...prev]);
    setActiveChatThreadId(next.id);
    return next.id;
  };

  const handleUpdateChatThread = (
    threadId: string,
    updater: (prev: AAgentChatThread) => AAgentChatThread
  ) => {
    setChatThreads((prev) => {
      const idx = prev.findIndex((t) => t.id === threadId);
      if (idx === -1) return prev;
      const updated = updater(prev[idx]);
      const rest = prev.filter((_, i) => i !== idx);
      return [updated, ...rest];
    });
  };

  const handleDeleteChatThread = (threadId: string) => {
    setChatThreads((prev) => {
      const remaining = prev.filter((t) => t.id !== threadId);
      if (activeChatThreadId === threadId) {
        setActiveChatThreadId(remaining[0]?.id || '');
      }
      return remaining;
    });
  };

  const chatWorkspaceSummary = useMemo(() => {
    const parts = [
      `Repository=${aAgentWorkspace.remoteRepo}`,
      `Branch=${aAgentWorkspace.activeBranch}`,
      `Runtime=${activeRuntime}`,
      `Blockchain-Höhe=${chainStatus?.blockHeight ?? 6}`,
      `Store-aApps=${storeAgents.length}`,
      `Settings-Einträge=${settingsSecrets.length}`,
    ];
    if (authUser) {
      parts.push(`Account=${authUser.displayName} (${authUser.agentDomain || toAiAgentDomain(authUser.displayName)})`);
    }
    return parts.join(' | ');
  }, [
    aAgentWorkspace.remoteRepo,
    aAgentWorkspace.activeBranch,
    activeRuntime,
    chainStatus?.blockHeight,
    storeAgents.length,
    settingsSecrets.length,
    authUser,
  ]);

  const handleOpenButtonSite = (siteId: string) => {
    setActiveButtonSiteId(siteId);
    setChatWindowOpen(false);
    setActiveTab('button-site');
  };

  const handlePublishFromChat = async (payload: {
    buttonLabel: string;
    insightTitle: string;
    insightBody: string;
    createdFromChatMessage?: string;
  }): Promise<'live-admin' | 'voting'> => {
    const res = await createButtonSiteOrProposalRemote(payload, dualBackendConfig);
    setGovernanceCatalog(res.catalog);
    setActiveRuntime(res.runtime);
    if (res.item.status === 'live-admin' || res.item.status === 'approved') {
      setActiveButtonSiteId(res.item.id);
      return 'live-admin';
    }
    return 'voting';
  };

  const handleAdminEditButtonSite = async (
    itemId: string,
    payload: {
      buttonLabel: string;
      insightTitle: string;
      insightBody: string;
      editNote?: string;
    }
  ) => {
    const res = await updateAdminButtonSiteRemote(itemId, payload, dualBackendConfig);
    setGovernanceCatalog(res.catalog);
    setActiveRuntime(res.runtime);
  };

  const handleVoteOnProposal = async (itemId: string, direction: 'up' | 'down') => {
    const res = await voteOnProposalRemote(itemId, direction, dualBackendConfig);
    setGovernanceCatalog(res.catalog);
    setActiveRuntime(res.runtime);
  };

  const handleAdminDecideProposal = async (
    itemId: string,
    decision: 'approved' | 'rejected'
  ) => {
    const res = await decideProposalAsAdminRemote(itemId, decision, dualBackendConfig);
    setGovernanceCatalog(res.catalog);
    setActiveRuntime(res.runtime);
  };

  const handleCreateGovernanceProposal = async (payload: {
    buttonLabel: string;
    insightTitle: string;
    insightBody: string;
  }) => {
    const res = await createButtonSiteOrProposalRemote(payload, dualBackendConfig);
    setGovernanceCatalog(res.catalog);
    setActiveRuntime(res.runtime);
    if (res.item.status === 'live-admin' || res.item.status === 'approved') {
      setActiveButtonSiteId(res.item.id);
    }
  };

  const handleRefreshEvolution = async () => {
    if (!authToken) return;
    const res = await fetchSystemEvolutionState(dualBackendConfig);
    setEvolutionState(res.evolution);
    setActiveRuntime(res.runtime);
  };

  const handleTriggerEvolutionCycle = async (focus?: 'all' | SystemEvolutionPillar) => {
    const res = await triggerSystemEvolutionCycleRemote(focus, dualBackendConfig);
    setEvolutionState(res.evolution);
    setActiveRuntime(res.runtime);
    void handleRefreshChain();
  };

  const handleUpdateEvolutionSettings = async (params: {
    autoEnabled?: boolean;
    focusPreference?: 'all' | SystemEvolutionPillar;
  }) => {
    const res = await updateSystemEvolutionSettingsRemote(params, dualBackendConfig);
    setEvolutionState(res.evolution);
    setActiveRuntime(res.runtime);
  };

  const handlePromoteCycleToButtonSite = async (cycle: SystemEvolutionCycle) => {
    const res = await createButtonSiteOrProposalRemote(
      {
        buttonLabel: `Evo #${cycle.cycleNumber}: ${cycle.pillarLabel}`.slice(0, 48),
        insightTitle: cycle.title,
        insightBody: `${cycle.summary}\n\nVerstärkte Fähigkeiten:\n• ${cycle.reinforcedCapabilities.join('\n• ')}`,
        createdFromChatMessage: `24/7 Evolution Zyklus #${cycle.cycleNumber}`,
      },
      dualBackendConfig
    );
    setGovernanceCatalog(res.catalog);
    setActiveRuntime(res.runtime);
    if (res.item.status === 'live-admin' || res.item.status === 'approved') {
      setActiveButtonSiteId(res.item.id);
    }
  };

  useEffect(() => {
    if (!authUser || !authToken || activeTab !== 'aagent') return;
    void fetchSystemEvolutionState(dualBackendConfig)
      .then((res) => setEvolutionState(res.evolution))
      .catch(() => {});
    const timer = setInterval(() => {
      void fetchSystemEvolutionState(dualBackendConfig)
        .then((res) => setEvolutionState(res.evolution))
        .catch(() => {});
    }, 25_000);
    return () => clearInterval(timer);
  }, [authUser, authToken, activeTab, dualBackendConfig]);

  if (authUser && activeTab === 'aagent-chat') {
    return (
      <AAgentChatView
        variant="a4-fullscreen"
        authUser={authUser}
        threads={chatThreads}
        activeThreadId={activeChatThreadId || chatThreads[0]?.id || ''}
        onSelectThread={setActiveChatThreadId}
        onCreateThread={handleCreateChatThread}
        onUpdateThread={handleUpdateChatThread}
        onDeleteThread={handleDeleteChatThread}
        backendConfig={dualBackendConfig}
        workspaceSummary={chatWorkspaceSummary}
        onSecretsDetected={handleSecretsDetected}
        onRuntimeUpdate={setActiveRuntime}
        onExitFullscreen={() => setActiveTab('aagent')}
        onSwitchToWindow={() => {
          setActiveTab('aagent');
          setChatWindowOpen(true);
        }}
        onRequireLogin={() => {
          setCenterFocus('login');
          setActiveTab('center');
        }}
        onAnchorChatAudit={(summary) => handleAnchorChainBlock(summary, 'CHAT_AUDIT')}
        liveButtonSites={governanceCatalog?.liveButtonSites || []}
        onOpenButtonSite={handleOpenButtonSite}
        onPublishFromChat={handlePublishFromChat}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => {
              if (authUser) {
                setActiveTab('scanner');
              } else {
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            className="text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            CodeTrace
          </button>

          {/* Zone 2: Clean text navigation links (Landing anchors when logged out, workspace tabs when logged in) */}
          {authUser ? (
            <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
              <button
                type="button"
                onClick={() => setActiveTab('scanner')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'scanner'
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Scanner
              </button>
              <div ref={aAgentMenuRef} className="relative inline-flex items-center">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('aagent');
                    setAAgentMenuOpen(false);
                  }}
                  className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'aagent'
                      ? 'border-blue-700 text-slate-900'
                      : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                  }`}
                >
                  aAgent
                </button>
                <button
                  type="button"
                  onClick={() => setAAgentMenuOpen((prev) => !prev)}
                  aria-expanded={aAgentMenuOpen}
                  aria-label="aAgent Menü & erstellte Chats aufklappen"
                  title="Chats & Ansichten über 3 Striche öffnen"
                  className={`ml-1 p-1.5 rounded-md border transition-colors cursor-pointer ${
                    aAgentMenuOpen
                      ? 'bg-slate-900 border-slate-900 text-white'
                      : 'bg-white border-slate-200 text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                  }`}
                >
                  <Menu className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                {aAgentMenuOpen && (
                  <div className="absolute left-0 top-full mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg p-2 z-40 space-y-2">
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('aagent-chat');
                          setChatWindowOpen(false);
                          setAAgentMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-blue-50 transition-colors cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-slate-900">
                          aAgent Chat (DIN-A4 Vollfokus)
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Ruhige Ganzbildschirm-Ansicht ohne Ablenkung
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setChatWindowOpen(true);
                          setAAgentMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-slate-900">Chat als Extra-Fenster</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Schwebendes Chat-Fenster parallel zu Scanner &amp; Explorer
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('aagent');
                          setAAgentMenuOpen(false);
                        }}
                        className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <p className="text-xs font-semibold text-slate-900">aAgent Workspace</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Code-Site, Git Push/Pull/Merge &amp; Store-Deploy
                        </p>
                      </button>
                    </div>

                    <div className="border-t border-slate-200 pt-2">
                      <div className="px-2 pb-1.5 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-700">
                          Erstellte Chats ({chatThreads.length})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            handleCreateChatThread('general');
                            setActiveTab('aagent-chat');
                            setChatWindowOpen(false);
                            setAAgentMenuOpen(false);
                          }}
                          className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold text-white bg-slate-900 rounded hover:bg-slate-800 cursor-pointer"
                        >
                          <MessageSquarePlus className="w-3 h-3" aria-hidden="true" />
                          <span>Neu</span>
                        </button>
                      </div>

                      {chatThreads.length === 0 ? (
                        <div className="mx-1 border border-dashed border-slate-200 rounded-lg px-3 py-5 text-center bg-slate-50/50">
                          <p className="text-[11px] font-medium text-slate-600">
                            Noch keine Chats erstellt
                          </p>
                          <p className="text-[10px] text-slate-500 mt-0.5">
                            Hier erscheinen alle deine Chats.
                          </p>
                        </div>
                      ) : (
                        <div className="max-h-48 overflow-y-auto divide-y divide-slate-100">
                          {chatThreads.map((th) => (
                            <button
                              key={th.id}
                              type="button"
                              onClick={() => {
                                setActiveChatThreadId(th.id);
                                setActiveTab('aagent-chat');
                                setChatWindowOpen(false);
                                setAAgentMenuOpen(false);
                              }}
                              className={`w-full text-left px-2.5 py-2 rounded-lg transition-colors cursor-pointer ${
                                th.id === activeChatThreadId ? 'bg-blue-50/80' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="text-xs font-medium text-slate-900 truncate">
                                {th.title}
                              </div>
                              <div className="text-[10px] text-slate-500 tabular-nums">
                                {th.messages.length} Nachr. ·{' '}
                                {new Date(th.updatedAt).toLocaleDateString('de-DE')}
                              </div>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('center')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'center'
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Agent Center
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('launchpad')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'launchpad'
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Launchpad
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'history'
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Verlauf ({history.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'settings'
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Settings ({settingsSecrets.length})
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('resources')}
                className={`py-1 border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'resources'
                    ? 'border-blue-700 text-slate-900'
                    : 'border-transparent text-slate-600 hover:text-slate-900 hover:border-slate-300'
                }`}
              >
                Dokumentation
              </button>
            </nav>
          ) : (
            <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
              <a
                href="#landing-overview"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Plattform
              </a>
              <a
                href="#landing-architecture"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Architektur
              </a>
              <a
                href="#landing-access-panel"
                className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
              >
                Zugang
              </a>
            </nav>
          )}

          {/* Zone 3: Only Login & Connect when logged out; plus Zum Scanner once authenticated */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCenterFocus('login');
                if (authUser) {
                  setActiveTab('center');
                } else {
                  document
                    .getElementById('landing-access-panel')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                authUser
                  ? 'bg-emerald-50/80 border-emerald-200 text-emerald-800 hover:bg-emerald-50'
                  : 'bg-blue-700 border-blue-700 text-white hover:bg-blue-800'
              }`}
            >
              <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{authUser ? authUser.displayName : 'Anmelden'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setCenterFocus('connect');
                if (authUser) {
                  setActiveTab('center');
                } else {
                  document
                    .getElementById('landing-access-panel')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }
                void handleHeaderConnect();
              }}
              disabled={isCheckingSession}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isCheckingSession ? 'Verbindet...' : 'Verbinden'}</span>
            </button>

            {authUser && (
              <button
                type="button"
                onClick={() => {
                  if (activeTab !== 'scanner') {
                    setActiveTab('scanner');
                  } else {
                    void handleScan();
                  }
                }}
                disabled={activeTab === 'scanner' && isScanning}
                className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {activeTab !== 'scanner'
                  ? 'Zum Scanner'
                  : isScanning
                  ? 'Prüfe Code...'
                  : 'Code prüfen'}
              </button>
            )}
          </div>
        </div>

        {headerConnectMessage && (
          <div className="border-t border-slate-200 bg-slate-50 px-4 py-1.5 text-center text-xs text-slate-700">
            {headerConnectMessage}
          </div>
        )}

        {/* Mobile Secondary Navigation — exclusively after login */}
        {authUser && (
          <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
            <button
              type="button"
              onClick={() => setActiveTab('scanner')}
              className={`whitespace-nowrap shrink-0 py-1 ${activeTab === 'scanner' ? 'text-blue-700 font-semibold' : 'text-slate-600'}`}
            >
              Scanner
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('aagent')}
              className={`whitespace-nowrap shrink-0 py-1 ${activeTab === 'aagent' ? 'text-blue-700 font-semibold' : 'text-slate-600'}`}
            >
              aAgent
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('aagent-chat');
                setChatWindowOpen(false);
              }}
              className="whitespace-nowrap shrink-0 py-1 text-blue-700 font-medium"
            >
              aAgent Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('center')}
              className={`whitespace-nowrap shrink-0 py-1 ${activeTab === 'center' ? 'text-blue-700 font-semibold' : 'text-slate-600'}`}
            >
              Agent Center
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('launchpad')}
              className={`whitespace-nowrap shrink-0 py-1 ${activeTab === 'launchpad' ? 'text-blue-700 font-semibold' : 'text-slate-600'}`}
            >
              Launchpad
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`whitespace-nowrap shrink-0 py-1 ${activeTab === 'history' ? 'text-blue-700 font-semibold' : 'text-slate-600'}`}
            >
              Verlauf ({history.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('settings')}
              className={`whitespace-nowrap shrink-0 py-1 ${activeTab === 'settings' ? 'text-blue-700 font-semibold' : 'text-slate-600'}`}
            >
              Settings ({settingsSecrets.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('resources')}
              className={`whitespace-nowrap shrink-0 py-1 ${activeTab === 'resources' ? 'text-blue-700 font-semibold' : 'text-slate-600'}`}
            >
              Dokumentation
            </button>
          </div>
        )}
      </header>

      <main className="flex-1 w-full max-w-[1380px] mx-auto px-4 sm:px-6 py-8">
        {tempRecoveryFlow?.active ? (
          <TempRecoverySessionView
            primaryUsername={tempRecoveryFlow.primaryUsername}
            initialStatusMessage={tempRecoveryFlow.statusMessage}
            backendConfig={dualBackendConfig}
            onVerifyRecoveryCode={handleVerifyRecoveryCode}
            onCancel={closeTempRecoveryFlow}
          />
        ) : !authUser ? (
          <LandingGateView
            centerFocus={centerFocus}
            onChangeFocus={setCenterFocus}
            authLoading={authLoading}
            authError={authError}
            activeRuntime={activeRuntime}
            backendPreference={backendPreference}
            onChangeBackendPreference={setBackendPreference}
            onLogin={handleLogin}
            onRegister={handleRegister}
            onWalletLogin={handleWalletLogin}
            onWalletRegister={handleWalletRegister}
            onRequestRecoveryCode={handleRequestRecoveryCode}
            onVerifyRecoveryCode={handleVerifyRecoveryCode}
            onOpenTempRecovery={() => openTempRecoveryFlow('')}
            entryChannel={entryChannel}
            onDismissEntryChannel={() => setEntryChannel('')}
            onVerifyConnection={handleVerifyCloudConnect}
            liveChainHeight={chainStatus?.blockHeight ?? 6}
            headerConnectMessage={headerConnectMessage}
            autoLogoutNotice={autoLogoutNotice}
            onDismissAutoLogoutNotice={() => setAutoLogoutNotice(null)}
            ecosystemStats={ecosystemStats}
            ecosystemLoading={ecosystemStatsLoading}
            onRefreshEcosystemStats={() => void handleRefreshEcosystemStats(selectedChainNetwork)}
            selectedNetwork={selectedChainNetwork}
            onSelectNetwork={(net) => void handleSelectChainNetwork(net)}
            dualBackendConfig={dualBackendConfig}
            activeSessionBackendUrl={activeSessionBackendUrl}
            backendUrlHistory={backendUrlHistory}
            onGenerateNewSessionUrl={handleGenerateNewSessionUrl}
            onSelectHistoryBackendUrl={handleSelectHistoryBackendUrl}
          />
        ) : (
          <>
        <RecoveryInboxBanner
          authUser={authUser}
          partnerDisplayName={accountVault?.partnerAccount?.displayName}
          messages={recoveryMessages}
          loading={recoveryInboxLoading}
          onRefresh={() => void handleRefreshRecoveryInbox()}
          onDismissMessage={(id) => void handleDismissRecoveryMessage(id)}
          onUpdatePassword={handleUpdateAccountPassword}
        />
        {governanceCatalog && governanceCatalog.liveButtonSites.length > 0 && (
          <div className="mb-5 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2.5">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Live Button-Sites &amp; Insights:
            </span>
            {governanceCatalog.liveButtonSites.map((site) => {
              const selected = activeTab === 'button-site' && activeButtonSiteId === site.id;
              return (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => handleOpenButtonSite(site.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-medium transition-colors cursor-pointer ${
                    selected
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-slate-100'
                  }`}
                >
                  <span>{site.buttonLabel}</span>
                  {site.editsHistory.length > 0 && (
                    <span className={`text-[10px] font-mono ${selected ? 'text-blue-100' : 'text-slate-400'}`}>
                      v{site.editsHistory.length + 1}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {activeTab === 'button-site' && (() => {
          const activeSite =
            governanceCatalog?.liveButtonSites.find((item) => item.id === activeButtonSiteId) ||
            governanceCatalog?.liveButtonSites[0] ||
            null;
          if (!activeSite) {
            return (
              <div className="rounded-lg border border-slate-200 bg-white p-6 text-sm text-slate-600">
                Keine veröffentlichte Button-Site ausgewählt. Öffne den aAgent Chat oder das Community-Voting im Agent Center.
              </div>
            );
          }
          return (
            <DynamicButtonSitePanel
              item={activeSite}
              isAdmin={Boolean(authUser && (authUser.isRfofNetwork || authUser.role === 'owner'))}
              onSaveAdminEdit={handleAdminEditButtonSite}
              onClose={() => setActiveTab('scanner')}
              onOpenChat={() => setActiveTab('aagent-chat')}
            />
          );
        })()}

        {activeTab === 'scanner' && (
          <div className="space-y-6">
            {/* Workspace Intro & Controls */}
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5 border-b border-slate-200">
              <div>
                <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
                  Code-Plagiat-Scanner für Web & GitHub
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                  <span>Dual-Architektur (Serverfull ↔ Serverless ↔ Offline)</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-slate-700 capitalize">
                    Aktiv: {activeRuntime}
                  </span>
                  {sessionId && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        Session {sessionId.slice(0, 8)}
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('center')}
                    className={`font-medium hover:underline cursor-pointer ${
                      authUser ? 'text-emerald-700' : 'text-blue-700'
                    }`}
                  >
                    {authUser ? `Konto: ${authUser.displayName}` : 'Anmelden / Connect'}
                  </button>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setActiveTab('launchpad')}
                    className="font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    Agent: {activeAgent.name}
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <label className="sr-only" htmlFor="active-agent-select">
                  Aktiver Launchpad-Agent
                </label>
                <select
                  id="active-agent-select"
                  value={activeAgent.id}
                  onChange={(e) => {
                    const next = allAgents.find((a) => a.id === e.target.value);
                    if (next) {
                      setActiveAgentId(next.id);
                      setSourceMode(next.defaultSourceMode);
                    }
                  }}
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600 max-w-[210px]"
                >
                  {allAgents.map((agent) => (
                    <option key={agent.id} value={agent.id}>
                      {agent.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowBackendPanel((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Server className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Backend & Session</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowGithubTokenPanel((prev) => !prev)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    githubToken.trim()
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-800 hover:bg-emerald-50'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {githubToken.trim() ? 'GitHub-Token aktiv' : 'GitHub-Token'}
                  </span>
                </button>

                <label className="sr-only" htmlFor="language-select">
                  Programmiersprache
                </label>
                <select
                  id="language-select"
                  value={language}
                  onChange={(e) => setLanguage(e.target.value as LanguageOption)}
                  className="px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
                >
                  {LANGUAGE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                {/* Interactive Segmented Control */}
                <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                  {(
                    [
                      { id: 'all', label: 'Web & GitHub' },
                      { id: 'github', label: 'Nur GitHub' },
                      { id: 'web', label: 'Nur Web' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => setSourceMode(mode.id)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        sourceMode === mode.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {showBackendPanel && (
              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="max-w-xl">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Dual-Backend Failover & geteilte API-Session
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Serverfull und Serverless führen exakt denselben API-Kern aus und teilen signierte Sessions (<span className="font-mono">{sessionStoreMode}</span>). Bei Ausfall eines Ziels greift sofort der automatische Fallback – inklusive lokalem Offline-Vergleich.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={backendPreference}
                      onChange={(e) => setBackendPreference(e.target.value as BackendPreference)}
                      aria-label="Backend-Routing-Modus"
                      className="px-3 py-2 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    >
                      <option value="auto">Auto-Failover (Serverfull ↔ Serverless)</option>
                      <option value="serverfull">Serverfull bevorzugen</option>
                      <option value="serverless">Serverless bevorzugen</option>
                      <option value="offline">Offline (nur lokal im Browser)</option>
                    </select>

                    <input
                      type="url"
                      value={serverlessUrl}
                      disabled={!authUser}
                      readOnly={!authUser}
                      onChange={(e) => setServerlessUrl(e.target.value)}
                      placeholder="Serverless-URL (/serverless oder https://...)"
                      aria-label="Dedizierte Serverless API URL"
                      className="w-60 sm:w-68 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 disabled:opacity-75 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />

                    <button
                      type="button"
                      disabled={!authUser}
                      onClick={() => {
                        if (typeof window !== 'undefined') {
                          setServerlessUrl(`${window.location.origin}/serverless`);
                        }
                      }}
                      className="px-3 py-2 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-blue-50 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
                    >
                      Auto-URL
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleCheckSessionAndBackend(false)}
                      disabled={isCheckingSession}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isCheckingSession ? 'Prüfe...' : 'Session synchronisieren'}
                    </button>
                  </div>
                </div>

                {(backendPreference === 'offline' || offlineCompareCode.length > 0) && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <label
                      htmlFor="offline-compare-code"
                      className="block text-xs font-medium text-slate-700"
                    >
                      Lokaler Vergleichscode für Offline-Prüfung (optional – wird zusätzlich zum Verlauf lokal geprüft)
                    </label>
                    <textarea
                      id="offline-compare-code"
                      value={offlineCompareCode}
                      onChange={(e) => setOfflineCompareCode(e.target.value)}
                      spellCheck={false}
                      placeholder="Füge hier optional eine zweite lokale Datei zum direkten Offline-Vergleich ein..."
                      className="w-full h-24 p-3 text-xs font-mono bg-slate-950 text-slate-100 placeholder:text-slate-500 rounded-lg resize-y focus:outline-none"
                    />
                  </div>
                )}

                {backendStatusMessage && (
                  <div className="text-xs font-medium text-slate-700">
                    {backendStatusMessage}
                  </div>
                )}
              </section>
            )}

            {showGithubTokenPanel && (
              <section className="bg-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="max-w-xl">
                    <h2 className="text-sm font-semibold text-slate-900">
                      Persönlicher GitHub Access Token (optional für /search/code)
                    </h2>
                    <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                      Der Token bleibt ausschließlich im Arbeitsspeicher deiner aktuellen Browser-Sitzung (keine Speicherung im localStorage oder auf dem Server) und wird nur per Header für deine Suchanfragen genutzt.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex items-center">
                      <input
                        type={showTokenPlain ? 'text' : 'password'}
                        value={githubToken}
                        onChange={(e) => {
                          setGithubToken(e.target.value);
                          setTokenVerifyInfo({ status: 'idle' });
                        }}
                        placeholder="ghp_... oder github_pat_..."
                        autoComplete="off"
                        spellCheck={false}
                        aria-label="GitHub Personal Access Token"
                        className="w-64 sm:w-72 pl-3 pr-9 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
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
                      onClick={() => void handleVerifyGithubToken()}
                      disabled={isVerifyingToken || !githubToken.trim()}
                      className="px-3.5 py-2 text-xs font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isVerifyingToken ? 'Prüfe...' : 'Verbindung testen'}
                    </button>

                    {githubToken && (
                      <button
                        type="button"
                        onClick={() => {
                          setGithubToken('');
                          setTokenVerifyInfo({ status: 'idle' });
                        }}
                        className="px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-slate-200 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Entfernen
                      </button>
                    )}
                  </div>
                </div>

                {tokenVerifyInfo.status !== 'idle' && (
                  <div
                    className={`mt-3 text-xs font-medium ${
                      tokenVerifyInfo.status === 'valid' ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {tokenVerifyInfo.status === 'valid' ? 'Gültig · ' : 'Fehler · '}
                    {tokenVerifyInfo.message}
                  </div>
                )}
              </section>
            )}

            {/* Primary Split Workbench */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Multi-Target Workbench (Code / Ordner / Repo / Account / Tag) */}
              <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl overflow-hidden">
                {/* 5-Mode Scan-Ziel Switcher */}
                <div className="px-4 pt-3 pb-2.5 border-b border-slate-200 bg-white space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                    Scan-Ziel wählen
                  </div>
                  <div className="grid grid-cols-5 gap-1 p-1 bg-slate-100 rounded-lg">
                    {(
                      [
                        { id: 'code', label: 'Datei', Icon: FileCode2 },
                        { id: 'folder', label: 'Ordner', Icon: FolderOpen },
                        { id: 'repository', label: 'Repo', Icon: GitBranch },
                        { id: 'account', label: 'Account', Icon: UserSearch },
                        { id: 'tag', label: 'Tag', Icon: Hash },
                      ] as const
                    ).map(({ id, label, Icon }) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => {
                          setScanTargetType(id);
                          setErrorMessage(null);
                          setTargetSearchError(null);
                          setTargetSearchResults([]);
                        }}
                        className={`inline-flex items-center justify-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                          scanTargetType === id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Folder Picker Panel */}
                {scanTargetType === 'folder' && (
                  <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-semibold text-slate-900">
                          Lokalen Ordner scannen
                        </div>
                        <div className="text-[11px] text-slate-600">
                          Lädt bis zu 25 Quelldateien, erkennt ordner-interne Duplikate &amp; prüft Web/GitHub.
                        </div>
                      </div>

                      <input
                        ref={(el) => {
                          folderInputRef.current = el;
                          if (el) {
                            el.setAttribute('webkitdirectory', '');
                            el.setAttribute('directory', '');
                          }
                        }}
                        type="file"
                        multiple
                        className="hidden"
                        onChange={(e) => {
                          void handleFileUpload(e.target.files);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => folderInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Ordner wählen</span>
                      </button>
                    </div>

                    {folderFiles.length > 0 && (
                      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-100 max-h-36 overflow-y-auto">
                        {folderFiles.map((f) => (
                          <div
                            key={f.path}
                            className="px-3 py-1.5 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="font-mono text-slate-800 truncate">{f.path}</span>
                            <span className="font-mono text-slate-500 tabular-nums shrink-0">
                              {(f.content.length / 1024).toFixed(1)} KB
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Searchable Repository / Account / Tag Panel */}
                {(scanTargetType === 'repository' ||
                  scanTargetType === 'account' ||
                  scanTargetType === 'tag') && (
                  <div className="p-4 border-b border-slate-200 bg-slate-50/70 space-y-3">
                    <div>
                      <label
                        htmlFor="target-query-input"
                        className="block text-xs font-semibold text-slate-900"
                      >
                        {scanTargetType === 'repository'
                          ? 'Repository suchen & auf Plagiate prüfen'
                          : scanTargetType === 'account'
                          ? 'Account / Nutzernamen suchen & prüfen'
                          : 'Tag-Namen / Release-Tag suchen & prüfen'}
                      </label>
                      <div className="mt-1.5 flex items-center gap-2">
                        <input
                          id="target-query-input"
                          type="text"
                          value={targetQuery}
                          onChange={(e) => setTargetQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              void handleTargetSearch();
                            }
                          }}
                          placeholder={
                            scanTargetType === 'repository'
                              ? 'owner/repo, owner/repo@branch oder GitHub-URL...'
                              : scanTargetType === 'account'
                              ? '@username, GitHub-Handle oder Profil-URL...'
                              : '#quicksort, topic-name oder owner/repo@v1.0.0...'
                          }
                          className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => void handleTargetSearch()}
                          disabled={isSearchingTargets || !targetQuery.trim()}
                          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Search className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isSearchingTargets ? 'Suche...' : 'Suchen'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Quick Examples */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                      <span>Schnellwahl:</span>
                      {(scanTargetType === 'repository'
                        ? ['TheAlgorithms/Python', 'lodash/lodash']
                        : scanTargetType === 'account'
                        ? ['@torvalds', '@RFOF-NETWORK']
                        : ['#quicksort', 'facebook/react@v18.2.0']
                      ).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setTargetQuery(preset);
                            void handleTargetSearch(preset);
                          }}
                          className="text-blue-700 hover:underline font-mono font-medium cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>

                    {targetSearchError && (
                      <div className="text-xs text-rose-700 font-medium">{targetSearchError}</div>
                    )}

                    {targetSearchResults.length > 0 && (
                      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200 max-h-56 overflow-y-auto">
                        {targetSearchResults.map((hit) => (
                          <div
                            key={hit.id}
                            className="p-2.5 flex items-center justify-between gap-2 hover:bg-slate-50 transition-colors"
                          >
                            <button
                              type="button"
                              onClick={() => setTargetQuery(hit.queryValue)}
                              className="min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 truncate">
                                <span className="truncate">{hit.label}</span>
                                {hit.badge && (
                                  <span className="text-[10px] font-mono text-slate-500 border border-slate-200 px-1.5 py-0.5 rounded">
                                    {hit.badge}
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-600 truncate">
                                {hit.subtitle}
                              </div>
                              <div className="mt-0.5 flex items-center gap-2 text-[10px] font-mono text-slate-400">
                                {hit.language && <span>{hit.language}</span>}
                                {typeof hit.stars === 'number' && (
                                  <span>★ {hit.stars.toLocaleString('de-DE')}</span>
                                )}
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => {
                                setTargetQuery(hit.queryValue);
                                void handleScan(hit.queryValue);
                              }}
                              disabled={isScanning}
                              className="px-2.5 py-1.5 text-[11px] font-semibold text-blue-700 bg-blue-50/70 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap shrink-0 cursor-pointer"
                            >
                              Scannen
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="px-4 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
                  <div className="flex items-center gap-2 text-xs text-slate-600">
                    <FileCode2 className="w-4 h-4 text-slate-500" aria-hidden="true" />
                    <span className="font-medium text-slate-800">
                      {scanTargetType === 'folder'
                        ? `Ordner-Vorschau (${folderFiles.length})`
                        : scanTargetType === 'code'
                        ? 'Code-Eingabe'
                        : 'Optionaler Zusatz-Code'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{lineCount} Zeilen</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{charCount.toLocaleString('de-DE')} Zeichen</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      ref={fileInputRef}
                      type="file"
                      multiple
                      accept=".py,.js,.ts,.tsx,.jsx,.java,.cpp,.c,.go,.rs,.sql,.txt"
                      className="hidden"
                      onChange={(e) => {
                        void handleFileUpload(e.target.files);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Datei(en) laden</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCode('');
                        setFolderFiles([]);
                        setErrorMessage(null);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Leeren</span>
                    </button>
                  </div>
                </div>

                <div
                  className="bg-slate-950 p-4"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    void handleFileUpload(e.dataTransfer.files);
                  }}
                >
                  <textarea
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    spellCheck={false}
                    aria-label="Code-Snippet für Plagiatsprüfung"
                    placeholder={
                      scanTargetType === 'code'
                        ? 'Füge hier dein Code-Snippet ein oder ziehe Dateien per Drag & Drop hinein...'
                        : 'Optional: zusätzliches Code-Snippet oder Vorschau der geladenen Ordner-Dateien...'
                    }
                    className={`w-full ${
                      scanTargetType === 'code' ? 'h-[350px]' : 'h-[200px]'
                    } bg-transparent text-slate-100 placeholder:text-slate-500 font-mono text-xs leading-relaxed resize-y focus:outline-none`}
                  />
                </div>

                {/* Sample loaders & Scan CTA */}
                <div className="p-4 border-t border-slate-200 space-y-3 bg-white">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-slate-500">
                    <span>Beispiele:</span>
                    {SAMPLE_SNIPPETS.map((sample) => (
                      <button
                        key={sample.id}
                        type="button"
                        onClick={() => handleLoadSample(sample.id)}
                        className="text-blue-700 hover:underline font-medium whitespace-nowrap cursor-pointer"
                      >
                        {sample.label}
                      </button>
                    ))}
                  </div>

                  {errorMessage && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
                    >
                      {errorMessage}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleScan()}
                    disabled={isScanning}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Search className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {isScanning
                        ? 'Durchsuche Web & GitHub...'
                        : scanTargetType === 'folder'
                        ? `Ordner auf Plagiate prüfen (${folderFiles.length})`
                        : scanTargetType === 'repository'
                        ? 'Repository auf Plagiate prüfen'
                        : scanTargetType === 'account'
                        ? 'Account / @User auf Plagiate prüfen'
                        : scanTargetType === 'tag'
                        ? 'Tag-Name auf Plagiate prüfen'
                        : 'Code auf Plagiate prüfen'}
                    </span>
                  </button>
                </div>
              </section>

              {/* Right Column: Results & Diff Workbench */}
              <section className="lg:col-span-7 space-y-5">
                {/* Live Streaming Agent Activity */}
                {isScanning && (
                  <div className="space-y-4">
                    <AgentTimeline steps={liveSteps} isRunning={true} defaultExpanded={true} />

                    {liveMatches.length > 0 && (
                      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
                        <div className="px-5 py-3 bg-slate-50/70 text-xs font-medium text-slate-700">
                          Zwischenstand: {liveMatches.length} gefundene Quelle(n)
                        </div>
                        {liveMatches.map((m) => (
                          <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-4">
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-slate-900 truncate">{m.title}</div>
                              <div className="text-[11px] font-mono text-slate-500 truncate">{m.url}</div>
                            </div>
                            <span className="text-xs font-mono font-semibold text-slate-900 tabular-nums shrink-0">
                              {m.similarity.overallScore}%
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                        {[1, 2, 3, 4].map((item) => (
                          <div key={item} className="space-y-2 animate-pulse">
                            <div className="h-3 w-20 bg-slate-200 rounded" />
                            <div className="h-6 w-14 bg-slate-200 rounded" />
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* Empty Initial State */}
                {!isScanning && !scanResult && (
                  <div className="bg-white border border-slate-200 rounded-xl p-8">
                    <h2 className="text-lg font-semibold text-slate-900">
                      Autonomer KI-Plagiats-Agent bereit
                    </h2>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl">
                      Der KI-Agent plant selbstständig Suchstrategien, kombiniert Google Search Grounding mit GitHub-Tool-Aufrufen, lädt gefundene Quelldateien zur exakten Prüfung herunter und beantwortet anschließend deine Rückfragen.
                    </p>

                    <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 pt-6 border-t border-slate-200">
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <Globe className="w-4 h-4 text-blue-700" aria-hidden="true" />
                          <span>Google Search Grounding</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                          Der Agent durchsucht eigenständig Web, Foren, Gists und indizierte Repos.
                        </p>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <GitBranch className="w-4 h-4 text-blue-700" aria-hidden="true" />
                          <span>GitHub Tool-Calling</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                          Inspiziert Repositories, Dateibäume und Raw-Dateien in mehreren Suchschleifen.
                        </p>
                      </div>
                      <div>
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                          <FileCode2 className="w-4 h-4 text-blue-700" aria-hidden="true" />
                          <span>Gutachten & Rückfragen</span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                          Liefert zeilenweisen Diff plus direkten Agent-Chat für weiterführende Analysen.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Populated Scan Results */}
                {!isScanning && scanResult && (
                  <div className="space-y-5">
                    {scanResult.agentSteps && scanResult.agentSteps.length > 0 && (
                      <AgentTimeline
                        steps={scanResult.agentSteps}
                        isRunning={false}
                        defaultExpanded={false}
                      />
                    )}

                    {/* Metrics Summary Bar (single elevation, clean hairline dividers) */}
                    <div className="bg-white border border-slate-200 rounded-xl p-5">
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pb-4 border-b border-slate-200">
                        <div>
                          <div className="text-xs text-slate-500">Höchste Ähnlichkeit</div>
                          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                            {scanResult.overallMaxSimilarity}%
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Gefundene Quellen</div>
                          <div className="mt-1 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                            {scanResult.matches.length}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Sprache</div>
                          <div className="mt-1 text-xl font-semibold text-slate-900 capitalize">
                            {scanResult.detectedLanguage === 'unknown'
                              ? 'Unbekannt'
                              : scanResult.detectedLanguage}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-500">Prüfdauer</div>
                          <div className="mt-1 text-xl font-semibold text-slate-900 font-mono tabular-nums">
                            {(scanResult.durationMs / 1000).toFixed(2)}s
                          </div>
                        </div>
                      </div>

                      {/* Extracted queries, resolved target info & summary */}
                      <div className="pt-4 space-y-2.5">
                        {scanResult.targetLabel && scanResult.targetType && scanResult.targetType !== 'code' && (
                          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-slate-900">
                                {scanResult.targetLabel}
                              </span>
                              {scanResult.resolvedTargetSummary && (
                                <span className="text-slate-600">{scanResult.resolvedTargetSummary}</span>
                              )}
                            </div>
                            {scanResult.inspectedFiles && scanResult.inspectedFiles.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                                {scanResult.inspectedFiles.slice(0, 8).map((file, idx) =>
                                  file.url ? (
                                    <a
                                      key={`${file.path}-${idx}`}
                                      href={file.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-mono bg-white border border-slate-200 rounded text-blue-700 hover:underline"
                                    >
                                      <span className="truncate max-w-[180px]">{file.path}</span>
                                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <span
                                      key={`${file.path}-${idx}`}
                                      className="px-2 py-0.5 text-[11px] font-mono bg-white border border-slate-200 rounded text-slate-700 truncate max-w-[180px]"
                                    >
                                      {file.path}
                                    </span>
                                  )
                                )}
                              </div>
                            )}
                          </div>
                        )}
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                          <span className="font-medium text-slate-700">Such-Signaturen:</span>
                          {scanResult.extractedQueries.map((q, idx) => (
                            <span key={q} className="font-mono text-slate-700">
                              {idx > 0 && <span className="mr-2 text-slate-300">/</span>}
                              {q}
                            </span>
                          ))}
                        </div>
                        <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line max-h-36 overflow-y-auto">
                          {scanResult.summary}
                        </p>
                        {scanResult.sourcesStatus.note && (
                          <p className="text-xs text-slate-500 pt-1">
                            Hinweis: {scanResult.sourcesStatus.note}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Filter & Search Bar */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                        {(
                          [
                            { id: 'all', label: 'Alle Treffer' },
                            { id: 'verified', label: 'Quelltext verifiziert' },
                            { id: 'github', label: 'GitHub' },
                            { id: 'web', label: 'Web' },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setResultFilter(tab.id)}
                            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                              resultFilter === tab.id
                                ? 'bg-white text-slate-900 shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>

                      <input
                        type="search"
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                        placeholder="Treffer filtern..."
                        aria-label="Treffer filtern"
                        className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 w-full sm:w-56"
                      />
                    </div>

                    {/* Matches List */}
                    {filteredMatches.length === 0 ? (
                      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
                        <p className="text-sm font-medium text-slate-800">
                          Keine passenden Treffer in dieser Filteransicht.
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          Wähle „Alle Treffer“ oder passe den Filterbegriff an.
                        </p>
                      </div>
                    ) : (
                      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
                        {filteredMatches.map((match) => {
                          const isExpanded = expandedMatchId === match.id;
                          return (
                            <div key={match.id}>
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedMatchId(isExpanded ? null : match.id)
                                }
                                className="w-full text-left px-5 py-4 hover:bg-slate-50/80 transition-colors flex items-center justify-between gap-4 cursor-pointer"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                                    <span className="font-medium text-slate-700">
                                      {sourceLabel(match.source)}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className={verdictTextColor(match.similarity.verdict)}>
                                      {match.similarity.verdict}
                                    </span>
                                    {match.hasFullSource && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span>Raw-Diff verfügbar</span>
                                      </>
                                    )}
                                  </div>
                                  <div className="mt-1 text-sm font-semibold text-slate-900 truncate">
                                    {match.title}
                                  </div>
                                  <div className="mt-0.5 text-xs text-slate-500 truncate font-mono">
                                    {match.url}
                                  </div>
                                </div>

                                <div className="flex items-center gap-3 shrink-0">
                                  <div className="text-right">
                                    <div className="text-base font-semibold text-slate-900 font-mono tabular-nums">
                                      {match.similarity.overallScore}%
                                    </div>
                                    <div className="text-[11px] text-slate-500">Score</div>
                                  </div>
                                  {isExpanded ? (
                                    <ChevronDown className="w-4 h-4 text-slate-500" aria-hidden="true" />
                                  ) : (
                                    <ChevronRight className="w-4 h-4 text-slate-500" aria-hidden="true" />
                                  )}
                                </div>
                              </button>

                              {isExpanded && <DiffViewer match={match} />}
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Interactive Follow-Up Chat with the Plagiarism Agent */}
                    <AgentChatPanel
                      code={code.trim() || scanResult.resolvedTargetSummary || scanResult.targetLabel || targetQuery}
                      scanSummary={scanResult.summary}
                      matches={scanResult.matches}
                      backendConfig={dualBackendConfig}
                      onRuntimeUpdate={(info) => {
                        setActiveRuntime(info.runtime);
                        if (info.sessionId) setSessionId(info.sessionId);
                        if (info.sessionToken) setSessionToken(info.sessionToken);
                      }}
                      onNewMatches={(extraMatches) => {
                        setScanResult((prev) => {
                          if (!prev) return prev;
                          const existing = new Set(prev.matches.map((m) => m.url));
                          const added = extraMatches.filter((m) => !existing.has(m.url));
                          if (added.length === 0) return prev;
                          const merged = [...added, ...prev.matches].sort(
                            (a, b) => b.similarity.overallScore - a.similarity.overallScore
                          );
                          return {
                            ...prev,
                            matches: merged,
                            overallMaxSimilarity: Math.max(
                              prev.overallMaxSimilarity,
                              ...merged.map((m) => m.similarity.overallScore)
                            ),
                          };
                        });
                      }}
                      onSecretsDetected={handleSecretsDetected}
                    />
                  </div>
                )}
              </section>
            </div>
          </div>
        )}

        {activeTab === 'aagent' && (
          <AAgentSiteView
            authUser={authUser}
            activeRuntime={activeRuntime}
            workspace={aAgentWorkspace}
            onChangeWorkspace={setAAgentWorkspace}
            aAppManifest={activeAAppManifest}
            onRequireLogin={() => setActiveTab('center')}
            onVerifyConnection={handleVerifyCloudConnect}
            onDeployAgentToStore={handleDeployToStore}
            onSecretsDetected={handleSecretsDetected}
            onOpenAAgentChat={() => {
              setActiveTab('aagent-chat');
              setChatWindowOpen(false);
            }}
            onOpenAAgentChatWindow={() => setChatWindowOpen(true)}
            onScanActiveFile={(snippet) => {
              setScanTargetType('code');
              setCode(snippet.slice(0, 15_000));
              setActiveTab('scanner');
            }}
            evolutionState={evolutionState}
            onRefreshEvolution={handleRefreshEvolution}
            onTriggerEvolutionCycle={handleTriggerEvolutionCycle}
            onUpdateEvolutionSettings={handleUpdateEvolutionSettings}
            onPromoteCycleToButtonSite={handlePromoteCycleToButtonSite}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            authUser={authUser}
            accountVault={accountVault}
            chainStatus={chainStatus}
            secrets={settingsSecrets}
            highlightSecretId={highlightSecretId}
            onAddSecret={(sec) => handleSecretsDetected([sec])}
            onDeleteSecret={(id) =>
              setSettingsSecrets((prev) => prev.filter((item) => item.id !== id))
            }
            onSnapshotGeneratedConfig={handleSnapshotGeneratedConfig}
            onLinkIdentity={handleLinkIdentity}
            onUpdatePassword={handleUpdateAccountPassword}
            onSelectPqcStrategy={handleSelectPqcStrategy}
            onAnchorSettingsToChain={() =>
              handleAnchorChainBlock(
                `Settings Checkpoint (${settingsSecrets.length} Einträge, Strategie ${pqcStrategyPref})`,
                'SETTINGS_ANCHOR'
              )
            }
            onStartTutorial={() => {
              setTutorialDismissed(false);
              setTutorialState({
                open: true,
                step: 1,
                detectedKeyName: settingsSecrets[0]?.key,
                targetSecretId: settingsSecrets[0]?.id,
              });
            }}
            onOpenRecoverySetup={() => setRecoveryModalOpenManual(true)}
            onRequireLogin={() => {
              setCenterFocus('login');
              setActiveTab('center');
            }}
          />
        )}

        {activeTab === 'center' && (
          <AgentCenterView
            centerFocus={centerFocus}
            authUser={authUser}
            authLoading={authLoading}
            authError={authError}
            activeRuntime={activeRuntime}
            activeAAppManifest={activeAAppManifest}
            backendPreference={backendPreference}
            onChangeBackendPreference={setBackendPreference}
            serverlessUrl={serverlessUrl}
            onLogin={handleLogin}
            onRegister={handleRegister}
            onWalletLogin={handleWalletLogin}
            onWalletRegister={handleWalletRegister}
            onLinkIdentity={handleLinkIdentity}
            onLogout={handleLogout}
            onVerifyConnection={handleVerifyCloudConnect}
            customAgents={customAgents}
            storeAgents={storeAgents}
            storeLoading={storeLoading}
            onRefreshStore={handleRefreshStore}
            onDeployToStore={handleDeployToStore}
            onRemoveFromStore={handleRemoveFromStore}
            onAdoptFromStore={handleAdoptFromStore}
            onLaunchAgentInScanner={handleSelectAndLaunchAgent}
            onDeletePrivateAgent={handleDeleteCustomAgent}
            oauthClients={oauthClients}
            onAddOAuthClient={(c) => {
              setOauthClients((prev) => [c, ...prev]);
              if (authUser) {
                handleSecretsDetected([
                  {
                    id: `cfg-oauth-${c.id}`,
                    key: `OAUTH_CLIENT_${c.name.replace(/\s+/g, '_').toUpperCase()}`,
                    value: `${c.clientId} (Scope: ${c.scopes.join(', ')})`,
                    maskedValue: maskSecretValue(c.clientId),
                    source: 'generated',
                    category: 'oauth',
                    detectedAt: c.createdAt,
                  },
                ]);
              }
            }}
            onDeleteOAuthClient={(id) =>
              setOauthClients((prev) => prev.filter((c) => c.id !== id))
            }
            onIssueOAuthToken={async (clientId, scope) => {
              const res = await issueOAuthClientToken({ clientId, scope }, dualBackendConfig);
              setActiveRuntime(res.runtime);
              return res.access_token;
            }}
            onExportWorkspaceBackup={handleExportWorkspaceBackup}
            onImportWorkspaceBackup={handleImportWorkspaceBackup}
            onGoToLaunchpad={() => setActiveTab('launchpad')}
            onGoToSettings={() => setActiveTab('settings')}
            chainStatus={chainStatus}
            chainLoading={chainLoading}
            selectedChainNetwork={selectedChainNetwork}
            onSelectChainNetwork={(net) => void handleSelectChainNetwork(net)}
            onRefreshChain={() => handleRefreshChain(selectedChainNetwork)}
            onAnchorChainBlock={(summary) =>
              handleAnchorChainBlock(summary, 'SETTINGS_ANCHOR', selectedChainNetwork)
            }
            onTriggerTestnetFaucet={handleTriggerTestnetFaucet}
            onOpenAAgentChat={() => {
              setActiveTab('aagent-chat');
              setChatWindowOpen(false);
            }}
            onOpenAAgentChatWindow={() => setChatWindowOpen(true)}
            githubTokenActive={Boolean(githubToken.trim())}
            governanceCatalog={governanceCatalog}
            onVoteProposal={handleVoteOnProposal}
            onCreateProposal={handleCreateGovernanceProposal}
            onAdminDecideProposal={handleAdminDecideProposal}
            onOpenButtonSite={handleOpenButtonSite}
          />
        )}

        {activeTab === 'launchpad' && (
          <AgentLaunchpadView
            agents={allAgents}
            activeAgentId={activeAgent.id}
            activeAAppManifest={activeAAppManifest}
            onSelectAndLaunchAgent={handleSelectAndLaunchAgent}
            onSaveAgent={handleSaveCustomAgent}
            onDeleteAgent={handleDeleteCustomAgent}
            authUser={authUser}
            onGoToCenter={() => setActiveTab('center')}
            onDeployToStore={handleDeployToStore}
            backendPreference={backendPreference}
            onChangeBackendPreference={setBackendPreference}
            serverlessUrl={serverlessUrl}
            onChangeServerlessUrl={setServerlessUrl}
            activeRuntime={activeRuntime}
            sessionId={sessionId}
            sessionToken={sessionToken}
            sessionStoreMode={sessionStoreMode}
            isCheckingSession={isCheckingSession}
            backendStatusMessage={backendStatusMessage}
            onSyncSession={handleCheckSessionAndBackend}
            githubToken={githubToken}
            onChangeGithubToken={(val) => {
              setGithubToken(val);
              setTokenVerifyInfo({ status: 'idle' });
            }}
            isVerifyingToken={isVerifyingToken}
            tokenVerifyInfo={tokenVerifyInfo}
            onVerifyGithubToken={handleVerifyGithubToken}
            dualBackendConfig={dualBackendConfig}
            sessionSecretDraft={sessionSecretDraft}
            onChangeSessionSecretDraft={setSessionSecretDraft}
            allowedOriginDraft={allowedOriginDraft}
            onChangeAllowedOriginDraft={setAllowedOriginDraft}
            upstashUrlDraft={upstashUrlDraft}
            onChangeUpstashUrlDraft={setUpstashUrlDraft}
            upstashTokenDraft={upstashTokenDraft}
            onChangeUpstashTokenDraft={setUpstashTokenDraft}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            entries={history}
            authDisplayName={authUser?.displayName}
            onLoadEntry={handleLoadFromHistory}
            onDeleteEntry={(id) => setHistory((prev) => prev.filter((item) => item.id !== id))}
            onClearAll={() => setHistory([])}
            onGoToScanner={() => setActiveTab('scanner')}
            onGoToCenter={() => setActiveTab('center')}
          />
        )}

        {activeTab === 'resources' && (
          <DocumentationHubView
            initialMainPage={docsMainPage}
            pythonSubTab={resourceSubTab}
            onChangePythonSubTab={setResourceSubTab}
            backendConfig={dualBackendConfig}
            onRuntimeUpdate={setActiveRuntime}
            onOpenAAgentChat={() => {
              setActiveTab('aagent-chat');
              setChatWindowOpen(false);
            }}
            onOpenAAgentChatWindow={() => setChatWindowOpen(true)}
            onAnchorDocsAudit={(summary) => handleAnchorChainBlock(summary, 'CODETRACE_AUDIT')}
          />
        )}
          </>
        )}
      </main>

      {authUser && (
        <MiniTutorialPopup
          state={tutorialState}
          isAuthenticated={Boolean(authUser)}
          onNextStep={() =>
            setTutorialState((prev) => ({
              ...prev,
              step: prev.step === 1 ? 2 : 3,
            }))
          }
          onGoToSettings={() => {
            focusSettingsWithHighlight(tutorialState.targetSecretId);
            setTutorialState((prev) => ({ ...prev, step: 3 }));
          }}
          onGoToLogin={() => {
            setActiveTab('center');
            setTutorialState((prev) => ({ ...prev, open: false }));
          }}
          onDismiss={() => {
            setTutorialState((prev) => ({ ...prev, open: false }));
            setTutorialDismissed(true);
          }}
        />
      )}

      {authUser && !authUser.isRecoveryAccount && (
        <RecoveryAccountModal
          open={Boolean(!authUser.recoverySetupCompleted || recoveryModalOpenManual)}
          mandatory={!authUser.recoverySetupCompleted}
          authUser={authUser}
          onSetup={handleSetupRecoveryAccount}
          onLogout={() => void handleLogout()}
          onClose={() => setRecoveryModalOpenManual(false)}
        />
      )}

      <footer className="border-t border-slate-200 bg-white py-5 mt-10">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>© 2026 @RFOF-NETEORK · CodeTrace — Agent Center, aAgent, Settings &amp; Launchpad</span>
          {authUser ? (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => setActiveTab('aagent')}
                className="hover:text-slate-900 transition-colors cursor-pointer"
              >
                aAgent Site
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('center')}
                className="hover:text-slate-900 transition-colors cursor-pointer"
              >
                Agent Center &amp; Store
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocsMainPage('chat');
                  setActiveTab('resources');
                }}
                className="hover:text-slate-900 transition-colors cursor-pointer"
              >
                Dokumentation
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocsMainPage('python-methodology');
                  setResourceSubTab('python');
                  setActiveTab('resources');
                }}
                className="hover:text-slate-900 transition-colors cursor-pointer"
              >
                Python-Skript herunterladen
              </button>
              <button
                type="button"
                onClick={() => {
                  setDocsMainPage('python-methodology');
                  setResourceSubTab('methodology');
                  setActiveTab('resources');
                }}
                className="hover:text-slate-900 transition-colors cursor-pointer"
              >
                Algorithmus &amp; Methodik
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={() => {
                  setCenterFocus('login');
                  document
                    .getElementById('landing-access-panel')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="hover:text-slate-900 transition-colors cursor-pointer"
              >
                Anmelden
              </button>
              <button
                type="button"
                onClick={() => {
                  setCenterFocus('connect');
                  document
                    .getElementById('landing-access-panel')
                    ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                }}
                className="hover:text-slate-900 transition-colors cursor-pointer"
              >
                Verbinden
              </button>
            </div>
          )}
        </div>
      </footer>
      {authUser && chatWindowOpen && (
        <AAgentChatView
          variant="floating-window"
          authUser={authUser}
          threads={chatThreads}
          activeThreadId={activeChatThreadId || chatThreads[0]?.id || ''}
          onSelectThread={setActiveChatThreadId}
          onCreateThread={handleCreateChatThread}
          onUpdateThread={handleUpdateChatThread}
          onDeleteThread={handleDeleteChatThread}
          backendConfig={dualBackendConfig}
          workspaceSummary={chatWorkspaceSummary}
          onSecretsDetected={handleSecretsDetected}
          onRuntimeUpdate={setActiveRuntime}
          onExpandFullscreen={() => {
            setChatWindowOpen(false);
            setActiveTab('aagent-chat');
          }}
          onCloseWindow={() => setChatWindowOpen(false)}
          onRequireLogin={() => {
            setChatWindowOpen(false);
            setCenterFocus('login');
            setActiveTab('center');
          }}
          onAnchorChatAudit={(summary) => handleAnchorChainBlock(summary, 'CHAT_AUDIT')}
          liveButtonSites={governanceCatalog?.liveButtonSites || []}
          onOpenButtonSite={handleOpenButtonSite}
          onPublishFromChat={handlePublishFromChat}
        />
      )}
    </div>
  );
}
