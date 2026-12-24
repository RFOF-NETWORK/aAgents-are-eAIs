import {
  buildLineDiff,
  extractBestMatchingWindow,
} from '../../shared/similarity';
import type { DeterministicMultiLinkTopology } from '../../shared/pqcBlockchain';
import {
  buildStaticFederationOverview,
  type FederationBridgeOverview,
} from '../../shared/repoFederation';
import {
  mergeGatewayHistories,
  SEEDED_GATEWAY_ARCHIVE,
} from '../../shared/sessionGatewayArchive';
import type { HistoryEntry } from '../components/HistoryView';
import type {
  AccountVaultInfo,
  AgentChatMessage,
  AgentSseEvent,
  AgentStepEvent,
  AuthUser,
  ChainActionType,
  ChainBlock,
  ChainLedgerStatus,
  ChainNetworkId,
  CustomAgentProfile,
  DocsLedgerState,
  DynamicButtonSiteItem,
  EcosystemPublicStats,
  EnvironmentReadiness,
  FolderFileItem,
  GovernanceCatalogState,
  LanguageOption,
  PqcStrategyId,
  RecoveryInboxMessage,
  ScanMatch,
  ScanResponse,
  ScanSourceMode,
  ScanTargetType,
  StoreAgentApp,
  SystemEvolutionCycle,
  SystemEvolutionPillar,
  SystemEvolutionState,
  TargetSearchHit,
  UserWorkspaceData,
} from '../types/scanner';
import {
  mirrorAnchorBlock,
  mirrorCacheGlobalChain,
  mirrorCacheGlobalDocs,
  mirrorCacheGlobalEcosystemStats,
  mirrorCacheGlobalEvolution,
  mirrorCacheGlobalGovernance,
  mirrorCacheGlobalStore,
  mirrorClearPendingSyncBlocks,
  mirrorDeployStoreAgent,
  mirrorFetchAuthMe,
  mirrorGetChainLedger,
  mirrorGetDeterministicTopology,
  mirrorGetDocsLedger,
  mirrorGetEcosystemStats,
  mirrorGetEvolutionState,
  mirrorGetGovernanceCatalog,
  mirrorGetPendingSyncBlocks,
  mirrorGetStoreAgents,
  mirrorGetVault,
  mirrorGetWorkspace,
  mirrorLoginAccount,
  mirrorLoginWallet,
  mirrorRegisterAccount,
  mirrorRegisterWallet,
  mirrorSaveWorkspace,
} from './localMirror';

export type BackendPreference = 'auto' | 'serverfull' | 'serverless' | 'offline';
export type RuntimeTarget = 'serverfull' | 'serverless' | 'offline';

export interface DualBackendConfig {
  preference: BackendPreference;
  serverlessUrl: string;
  sessionToken: string;
  sessionId: string;
  githubToken: string;
  authToken?: string;
}

export interface SessionBackendUrlEntry {
  sessionId: string;
  backendUrl: string;
  serverlessBackendUrl: string;
  gatewayPath: string;
  runtime: RuntimeTarget;
  createdAt: string;
  active: boolean;
}

export interface SessionInitResult {
  sessionId: string;
  sessionToken: string;
  runtime: RuntimeTarget;
  storeMode: string;
  backendUrl: string;
  serverlessBackendUrl: string;
  gatewayPath: string;
  backendUrlHistory: SessionBackendUrlEntry[];
}

const BACKEND_URL_HISTORY_STORAGE_KEY = 'codetrace_session_backend_url_history_v1';
const MAX_LOCAL_BACKEND_URL_HISTORY = 100; // Lightweight browser hot window; server archive is unlimited

function stripGatewayAndServerlessSuffix(url: string): string {
  return url
    .replace(/\/+$/, '')
    .replace(/\/serverless(?=\/api\/session-gateway\/|\/?$)/, '')
    .replace(/\/api\/session-gateway\/[a-zA-Z0-9_-]{8,80}(\/.*)?$/, '')
    .replace(/\/serverless$/, '')
    .replace(/\/+$/, '');
}

export function buildSessionBackendUrls(
  sessionId: string,
  originOverride?: string
): {
  gatewayPath: string;
  backendUrl: string;
  serverlessBackendUrl: string;
} {
  const defaultOrigin =
    originOverride ||
    (typeof window !== 'undefined'
      ? isStaticDeploymentHost()
        ? CLOUD_BACKEND_ORIGIN
        : window.location.origin
      : CLOUD_BACKEND_ORIGIN);
  const cleanOrigin = stripGatewayAndServerlessSuffix(defaultOrigin);
  const gatewayPath = `/api/session-gateway/${sessionId}`;
  return {
    gatewayPath,
    backendUrl: `${cleanOrigin}${gatewayPath}`,
    serverlessBackendUrl: `${cleanOrigin}/serverless${gatewayPath}`,
  };
}

export function readSessionBackendUrlHistory(): SessionBackendUrlEntry[] {
  let localEntries: SessionBackendUrlEntry[] = [];
  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(BACKEND_URL_HISTORY_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (Array.isArray(parsed)) {
          localEntries = parsed.filter(
            (e): e is SessionBackendUrlEntry =>
              Boolean(
                e &&
                  typeof e === 'object' &&
                  typeof (e as SessionBackendUrlEntry).sessionId === 'string' &&
                  typeof (e as SessionBackendUrlEntry).backendUrl === 'string'
              )
          );
        }
      }
    } catch {
      localEntries = [];
    }
  }
  return mergeGatewayHistories(localEntries, SEEDED_GATEWAY_ARCHIVE)
    .slice(0, MAX_LOCAL_BACKEND_URL_HISTORY)
    .map((item) => ({
      sessionId: item.sessionId,
      backendUrl: item.backendUrl,
      serverlessBackendUrl: item.serverlessBackendUrl,
      gatewayPath: item.gatewayPath,
      runtime: item.runtime,
      createdAt: item.createdAt,
      active: item.active,
    }));
}

function writeSessionBackendUrlHistory(entries: SessionBackendUrlEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      BACKEND_URL_HISTORY_STORAGE_KEY,
      JSON.stringify(entries.slice(0, MAX_LOCAL_BACKEND_URL_HISTORY))
    );
  } catch {
    // Ignore storage quota errors
  }
}

export function recordSessionBackendUrlLocally(
  entry: Omit<SessionBackendUrlEntry, 'active'>,
  remoteHistory?: SessionBackendUrlEntry[]
): SessionBackendUrlEntry[] {
  const current = readSessionBackendUrlHistory();
  const ordered: SessionBackendUrlEntry[] = mergeGatewayHistories(
    [{ ...entry, active: true }],
    Array.isArray(remoteHistory) ? remoteHistory : [],
    current,
    SEEDED_GATEWAY_ARCHIVE
  )
    .slice(0, MAX_LOCAL_BACKEND_URL_HISTORY)
    .map((item) => ({
      sessionId: item.sessionId,
      backendUrl: item.backendUrl,
      serverlessBackendUrl: item.serverlessBackendUrl,
      gatewayPath: item.gatewayPath,
      runtime: item.runtime,
      createdAt: item.createdAt,
      active: item.sessionId === entry.sessionId,
    }));

  writeSessionBackendUrlHistory(ordered);
  return ordered;
}

export function activateHistoryBackendUrl(sessionId: string): SessionBackendUrlEntry[] {
  const next = readSessionBackendUrlHistory().map((item) => ({
    ...item,
    active: item.sessionId === sessionId,
  }));
  writeSessionBackendUrlHistory(next);
  return next;
}

export function sanitizeBaseUrl(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const isLocal =
      parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1';
    if (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLocal)) {
      return parsed.origin + parsed.pathname.replace(/\/+$/, '');
    }
    return null;
  } catch {
    return null;
  }
}

export const CLOUD_BACKEND_ORIGIN =
  'https://ais-pre-xp3szmlbb7z46ezg5244mi-85045787027.europe-west2.run.app';

export function isStaticDeploymentHost(): boolean {
  if (typeof window === 'undefined') return false;
  const hostname = window.location.hostname.toLowerCase();
  return (
    hostname.endsWith('github.io') ||
    hostname.endsWith('pages.dev') ||
    hostname.endsWith('web.app') ||
    hostname.endsWith('firebaseapp.com') ||
    window.location.protocol === 'file:'
  );
}

export async function parseJsonSafe<T>(
  response: Response,
  fallbackMessage = 'Backend-Antwort konnte nicht als JSON gelesen werden.'
): Promise<T> {
  const rawText = await response.text();
  const trimmed = rawText.trimStart();
  if (!trimmed) {
    return {} as T;
  }
  if (trimmed.startsWith('<')) {
    throw new Error(
      `Backend-Endpunkt gab HTML statt JSON zurück (Status ${response.status}). Falls du über GitHub Pages zugreifst, prüfe bitte die Backend-URL (?api=...) oder aktiviere den Shared-App-Server im AI Studio.`
    );
  }
  try {
    return JSON.parse(rawText) as T;
  } catch {
    throw new Error(`${fallbackMessage} (Status ${response.status})`);
  }
}

function isIncompatibleDevOrigin(candidateBase: string): boolean {
  if (!candidateBase || typeof window === 'undefined') return false;
  try {
    const targetHost = new URL(candidateBase).hostname.toLowerCase();
    const currentHost = window.location.hostname.toLowerCase();
    // ais-dev-*.run.app always forces Google iframe cookie-check redirects when accessed cross-origin
    if (targetHost.includes('ais-dev-') && currentHost !== targetHost) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function resolveCandidateBases(config: DualBackendConfig): Array<{
  label: 'serverfull' | 'serverless';
  baseUrl: string;
}> {
  const rawServerless = sanitizeBaseUrl(config.serverlessUrl) || '';
  const staticHost = isStaticDeploymentHost();
  const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  const cleanServerless =
    rawServerless &&
    !isIncompatibleDevOrigin(rawServerless) &&
    !(staticHost && currentOrigin && rawServerless.startsWith(currentOrigin))
      ? rawServerless
      : '';

  let userConfiguredRemoteBase = '';
  if (typeof window !== 'undefined') {
    const paramApi = new URLSearchParams(window.location.search).get('api');
    if (paramApi) {
      userConfiguredRemoteBase = sanitizeBaseUrl(paramApi) || '';
    }
  }
  if (!userConfiguredRemoteBase && typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem('codetrace_backend_api_url');
      if (stored) {
        userConfiguredRemoteBase = sanitizeBaseUrl(stored) || '';
      }
    } catch {
      // Ignore localStorage read errors
    }
  }
  userConfiguredRemoteBase = stripGatewayAndServerlessSuffix(userConfiguredRemoteBase);
  if (isIncompatibleDevOrigin(userConfiguredRemoteBase)) {
    userConfiguredRemoteBase = '';
  }

  let envRemoteBase = userConfiguredRemoteBase;
  if (
    !envRemoteBase &&
    typeof import.meta !== 'undefined' &&
    import.meta.env &&
    typeof import.meta.env.VITE_BACKEND_API_URL === 'string'
  ) {
    envRemoteBase = stripGatewayAndServerlessSuffix(
      sanitizeBaseUrl(import.meta.env.VITE_BACKEND_API_URL) || ''
    );
  }

  if (isIncompatibleDevOrigin(envRemoteBase)) {
    envRemoteBase = '';
  }

  // On static hosts (GitHub Pages, etc.) always target a live Cloud Backend instead of empty relative origin
  if (!envRemoteBase && staticHost) {
    envRemoteBase = CLOUD_BACKEND_ORIGIN;
  }

  const serverfullEntry = { label: 'serverfull' as const, baseUrl: envRemoteBase };
  const useCustomServerlessFirst = Boolean(userConfiguredRemoteBase);
  const serverlessEntry = useCustomServerlessFirst
    ? { label: 'serverless' as const, baseUrl: `${userConfiguredRemoteBase}/serverless` }
    : cleanServerless
    ? { label: 'serverless' as const, baseUrl: cleanServerless }
    : envRemoteBase
    ? { label: 'serverless' as const, baseUrl: `${envRemoteBase}/serverless` }
    : null;

  const rawList: Array<{ label: 'serverfull' | 'serverless'; baseUrl: string }> = [];

  if (config.preference === 'serverless') {
    if (serverlessEntry) rawList.push(serverlessEntry);
    rawList.push(serverfullEntry);
  } else {
    rawList.push(serverfullEntry);
    if (serverlessEntry && serverlessEntry.baseUrl !== serverfullEntry.baseUrl) {
      rawList.push(serverlessEntry);
    }
  }

  if (staticHost && envRemoteBase !== CLOUD_BACKEND_ORIGIN) {
    rawList.push({ label: 'serverfull', baseUrl: CLOUD_BACKEND_ORIGIN });
    rawList.push({ label: 'serverless', baseUrl: `${CLOUD_BACKEND_ORIGIN}/serverless` });
  }

  const seen = new Set<string>();
  return rawList.filter((entry) => {
    if (staticHost && !entry.baseUrl) return false;
    if (isIncompatibleDevOrigin(entry.baseUrl)) return false;
    const key = `${entry.label}:${entry.baseUrl}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function probeBackendHealth(rawUrl: string): Promise<{
  ok: boolean;
  normalizedBaseUrl: string;
  status?: number;
  runtime?: 'serverfull' | 'serverless';
  message: string;
}> {
  const sanitized = sanitizeBaseUrl(rawUrl);
  if (sanitized === null || !sanitized) {
    return {
      ok: false,
      normalizedBaseUrl: '',
      message: 'Bitte eine gültige https://-URL (oder http://localhost:3000) angeben.',
    };
  }
  const normalizedBaseUrl = stripGatewayAndServerlessSuffix(sanitized);
  if (isIncompatibleDevOrigin(normalizedBaseUrl)) {
    return {
      ok: false,
      normalizedBaseUrl,
      message:
        'Eine ais-dev-Preview-URL blockiert Fremd-Domains per Google-Cookie-Check. Bitte die veröffentlichte Shared-App-URL (ais-pre-...) oder eine eigene Cloud-URL nutzen.',
    };
  }

  for (const mode of ['serverfull', 'serverless'] as const) {
    const endpoint =
      mode === 'serverless'
        ? `${normalizedBaseUrl}/serverless/api/health`
        : `${normalizedBaseUrl}/api/health`;
    try {
      const res = await fetch(endpoint, { method: 'GET' });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (res.ok && !ct.includes('text/html')) {
        return {
          ok: true,
          normalizedBaseUrl,
          status: res.status,
          runtime: mode,
          message: `Cloud-Backend erreichbar (${mode === 'serverless' ? 'Less Cloud' : 'Full Cloud'} · HTTP ${res.status}). Du kannst dich jetzt normal anmelden.`,
        };
      }
      if (res.status === 404) {
        return {
          ok: false,
          normalizedBaseUrl,
          status: 404,
          message:
            'Server antwortet mit HTTP 404 (noch nicht veröffentlicht). Bitte im AI Studio auf Publish / Share klicken, damit die Shared-App-URL online geht.',
        };
      }
    } catch {
      // Try next mode
    }
  }

  return {
    ok: false,
    normalizedBaseUrl,
    message:
      'Backend derzeit nicht erreichbar (Netzwerk/CORS oder noch nicht veröffentlicht). System-Wallet-Zugang funktioniert weiterhin sofort im Browser-Mirror.',
  };
}

function buildAuthHeaders(config: DualBackendConfig, json = true): Record<string, string> {
  const headers: Record<string, string> = {};
  if (json) headers['Content-Type'] = 'application/json';
  if (config.sessionToken) headers['X-Session-Token'] = config.sessionToken;
  if (config.authToken) headers['Authorization'] = `Bearer ${config.authToken}`;
  if (config.githubToken.trim()) headers['X-GitHub-Token'] = config.githubToken.trim();
  return headers;
}

export async function fetchWithDualFailover(
  path: string,
  init: RequestInit,
  config: DualBackendConfig
): Promise<{
  response: Response;
  runtime: 'serverfull' | 'serverless';
  sessionId?: string;
  sessionToken?: string;
}> {
  const candidates = resolveCandidateBases(config);
  let lastError: unknown = null;

  for (const candidate of candidates) {
    const targetUrl = `${candidate.baseUrl}${path}`;
    try {
      const res = await fetch(targetUrl, init);
      const contentType = (res.headers.get('content-type') || '').toLowerCase();

      if (
        res.redirected &&
        (res.url.includes('__cookie_check') || res.url.includes('accounts.google.com'))
      ) {
        lastError = new Error(
          `Backend (${candidate.label}) erfordert Google-Session-Cookie oder Redirect-Freigabe.`
        );
        continue;
      }

      // If a static host returned HTML or 404 for an /api/ route, skip to next candidate
      if (res.status === 404 || (contentType.includes('text/html') && path.startsWith('/api'))) {
        lastError = new Error(
          `API-Route ${path} auf ${candidate.label} nicht erreichbar (Status ${res.status}).`
        );
        continue;
      }

      // Inspect body on non-streaming routes to prevent HTML proxy pages from crashing JSON.parse
      if (path.startsWith('/api') && !path.includes('/api/scan-agent')) {
        const preview = await res.clone().text().catch(() => '');
        const trimmed = preview.trimStart();
        if (trimmed.startsWith('<')) {
          lastError = new Error(
            `Backend (${candidate.label}) lieferte HTML statt JSON (Status ${res.status}).`
          );
          continue;
        }
      }

      // Failover on 5xx server errors
      if (res.status >= 500) {
        lastError = new Error(`Backend (${candidate.label}) antwortete mit Status ${res.status}`);
        continue;
      }

      const headerMode = res.headers.get('x-runtime-mode');
      const runtime: 'serverfull' | 'serverless' =
        headerMode === 'serverless' || candidate.label === 'serverless'
          ? 'serverless'
          : 'serverfull';

      return {
        response: res,
        runtime,
        sessionId: res.headers.get('x-session-id') || undefined,
        sessionToken: res.headers.get('x-session-token') || undefined,
      };
    } catch (err) {
      lastError = err;
    }
  }

  if (isStaticDeploymentHost()) {
    throw new Error(
      `Das Cloud-Backend für GitHub Pages antwortet aktuell mit HTML/404 (${
        lastError instanceof Error ? lastError.message : 'nicht veröffentlicht'
      }). Bitte im AI Studio auf Share/Publish klicken oder eine erreichbare Backend-URL über ?api=... angeben.`
    );
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Kein Online-Backend erreichbar.');
}

function serverError(
  message: string,
  statusCode?: number,
  code?: string
): Error & { isServerHttpError: true; statusCode?: number; code?: string } {
  return Object.assign(new Error(message), {
    isServerHttpError: true as const,
    statusCode,
    code,
  });
}

function isMirrorToken(token?: string): boolean {
  return Boolean(token && token.startsWith('ct_mirror_'));
}

async function withMirrorFallback<R, M = R>(
  config: DualBackendConfig,
  remoteCall: () => Promise<R>,
  mirrorCall: () => Promise<M> | M
): Promise<R | M> {
  if (
    config.preference === 'offline' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    isMirrorToken(config.authToken)
  ) {
    return await mirrorCall();
  }
  try {
    return await remoteCall();
  } catch (err) {
    const e = err as { isServerHttpError?: boolean };
    if (e?.isServerHttpError) {
      throw err;
    }
    return await mirrorCall();
  }
}

export async function initOrSyncSession(
  config: DualBackendConfig,
  options?: { forceNew?: boolean; rotateNewSession?: boolean }
): Promise<SessionInitResult> {
  if (config.preference === 'offline' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    const newId =
      options?.forceNew || options?.rotateNewSession
        ? crypto.randomUUID()
        : config.sessionId || crypto.randomUUID();
    const urls = buildSessionBackendUrls(newId);
    const history = recordSessionBackendUrlLocally({
      sessionId: newId,
      backendUrl: urls.backendUrl,
      serverlessBackendUrl: urls.serverlessBackendUrl,
      gatewayPath: urls.gatewayPath,
      runtime: 'offline',
      createdAt: new Date().toISOString(),
    });
    return {
      sessionId: newId,
      sessionToken: options?.forceNew || options?.rotateNewSession ? '' : config.sessionToken,
      runtime: 'offline',
      storeMode: 'browser-offline',
      ...urls,
      backendUrlHistory: history,
    };
  }

  const creatingFresh = Boolean(options?.forceNew || options?.rotateNewSession);
  const effectiveConfig: DualBackendConfig = creatingFresh
    ? { ...config, sessionToken: '', sessionId: '' }
    : config;

  const headers = buildAuthHeaders(effectiveConfig, false);
  if (options?.forceNew) {
    headers['X-Manual-Generate'] = 'true';
  }

  try {
    const { response, runtime, sessionId, sessionToken } = await fetchWithDualFailover(
      '/api/sessions',
      {
        method: 'POST',
        headers,
      },
      effectiveConfig
    );

    const data = await parseJsonSafe<{
      sessionId?: string;
      sessionToken?: string;
      storeMode?: string;
      backendUrl?: string;
      serverlessBackendUrl?: string;
      gatewayPath?: string;
      backendUrlHistory?: SessionBackendUrlEntry[];
      error?: string;
    }>(response, 'Session-Antwort ungültig.').catch(() => ({
      sessionId: undefined,
      sessionToken: undefined,
      storeMode: undefined,
      backendUrl: undefined,
      serverlessBackendUrl: undefined,
      gatewayPath: undefined,
      backendUrlHistory: undefined,
      error: undefined,
    }));

    if (!response.ok) {
      throw new Error(data.error || `Session-Anfrage fehlgeschlagen (${response.status}).`);
    }

    const resolvedSessionId =
      data.sessionId || sessionId || effectiveConfig.sessionId || crypto.randomUUID();
    const fallbackUrls = buildSessionBackendUrls(resolvedSessionId);
    const resolvedBackendUrl = data.backendUrl || fallbackUrls.backendUrl;
    const resolvedServerlessUrl =
      data.serverlessBackendUrl || fallbackUrls.serverlessBackendUrl;
    const resolvedGatewayPath = data.gatewayPath || fallbackUrls.gatewayPath;
    const history = recordSessionBackendUrlLocally(
      {
        sessionId: resolvedSessionId,
        backendUrl: resolvedBackendUrl,
        serverlessBackendUrl: resolvedServerlessUrl,
        gatewayPath: resolvedGatewayPath,
        runtime,
        createdAt: new Date().toISOString(),
      },
      data.backendUrlHistory
    );

    return {
      sessionId: resolvedSessionId,
      sessionToken: data.sessionToken || sessionToken || effectiveConfig.sessionToken,
      runtime,
      storeMode: data.storeMode || 'signed-memory',
      backendUrl: resolvedBackendUrl,
      serverlessBackendUrl: resolvedServerlessUrl,
      gatewayPath: resolvedGatewayPath,
      backendUrlHistory: history,
    };
  } catch {
    // Graceful fallback for static mirrors or transient disconnects
    const fallbackId = creatingFresh
      ? crypto.randomUUID()
      : effectiveConfig.sessionId || crypto.randomUUID();
    const fallbackUrls = buildSessionBackendUrls(fallbackId);
    const history = recordSessionBackendUrlLocally({
      sessionId: fallbackId,
      backendUrl: fallbackUrls.backendUrl,
      serverlessBackendUrl: fallbackUrls.serverlessBackendUrl,
      gatewayPath: fallbackUrls.gatewayPath,
      runtime: 'offline',
      createdAt: new Date().toISOString(),
    });
    return {
      sessionId: fallbackId,
      sessionToken: creatingFresh ? '' : effectiveConfig.sessionToken || '',
      runtime: 'offline',
      storeMode: 'browser-mirror',
      ...fallbackUrls,
      backendUrlHistory: history,
    };
  }
}

export async function fetchEnvironmentReadiness(
  config: DualBackendConfig
): Promise<EnvironmentReadiness> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/health',
    {
      method: 'GET',
      headers: buildAuthHeaders(config, false),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as Partial<EnvironmentReadiness>;
  if (!response.ok) {
    throw new Error(`Health-Check fehlgeschlagen (${response.status})`);
  }
  return {
    ok: Boolean(data.ok),
    runtime: data.runtime || runtime,
    sessionStore: data.sessionStore || 'signed-memory',
    geminiConfigured: Boolean(data.geminiConfigured),
    redisConfigured: Boolean(data.redisConfigured),
    serverGithubTokenConfigured: Boolean(data.serverGithubTokenConfigured),
    authStoreMode: data.authStoreMode,
  };
}

const reconcileInFlight = new Map<ChainNetworkId, Promise<void>>();

export async function reconcileMirrorWithCloud(
  config: DualBackendConfig,
  network: ChainNetworkId = 'mainnet'
): Promise<{
  reconciledCount: number;
  topology: DeterministicMultiLinkTopology;
  chain?: ChainLedgerStatus;
  runtime: RuntimeTarget;
}> {
  const pending = mirrorGetPendingSyncBlocks(network);
  if (
    pending.length === 0 ||
    config.preference === 'offline' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false)
  ) {
    return {
      reconciledCount: 0,
      topology: mirrorGetDeterministicTopology(network),
      runtime: pending.length === 0 ? 'serverfull' : 'offline',
    };
  }

  try {
    const { response, runtime } = await fetchWithDualFailover(
      '/api/sync/reconcile',
      {
        method: 'POST',
        headers: buildAuthHeaders(config, true),
        body: JSON.stringify({
          network,
          sourceOrigin: typeof window !== 'undefined' ? window.location.hostname : 'codetrace-client',
          pendingBlocks: pending.map((b) => ({
            actionType: b.actionType,
            actorDisplayName: b.actorDisplayName,
            walletAddress: b.walletAddress,
            entityType: b.entityType,
            agentDomain: b.agentDomain,
            pqcStrategy: b.pqcStrategy,
            summary: b.summary,
            payload: {
              payloadHash: b.payloadHash,
              localIndex: b.index,
              localBlockHash: b.blockHash,
            },
          })),
        }),
      },
      config
    );
    const data = (await parseJsonSafe(response)) as {
      reconciledCount?: number;
      topology?: DeterministicMultiLinkTopology;
      chain?: ChainLedgerStatus;
      error?: string;
    };
    if (!response.ok || !data.chain) {
      throw serverError(
        data.error || `Mirror-Abgleich fehlgeschlagen (${response.status}).`,
        response.status
      );
    }
    mirrorClearPendingSyncBlocks(network, data.chain);
    return {
      reconciledCount: data.reconciledCount ?? pending.length,
      topology: data.topology || mirrorGetDeterministicTopology(network),
      chain: data.chain,
      runtime,
    };
  } catch {
    return {
      reconciledCount: 0,
      topology: mirrorGetDeterministicTopology(network),
      runtime: 'offline',
    };
  }
}

function scheduleReconcileMirrorWithCloud(
  config: DualBackendConfig,
  network: ChainNetworkId = 'mainnet'
): void {
  if (mirrorGetPendingSyncBlocks(network).length === 0) return;
  if (reconcileInFlight.has(network)) return;
  const task = reconcileMirrorWithCloud(config, network)
    .then(() => undefined)
    .catch(() => undefined)
    .finally(() => {
      reconcileInFlight.delete(network);
    });
  reconcileInFlight.set(network, task);
}

export async function fetchDeterministicTopology(
  config: DualBackendConfig,
  network: ChainNetworkId = 'mainnet'
): Promise<{ topology: DeterministicMultiLinkTopology; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        `/api/chain/topology?network=${encodeURIComponent(network)}`,
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        topology?: DeterministicMultiLinkTopology;
        error?: string;
      };
      if (!response.ok || !data.topology) {
        throw serverError(
          data.error || `Topologie konnte nicht geladen werden (${response.status}).`,
          response.status
        );
      }
      return { topology: data.topology, runtime };
    },
    () => ({ topology: mirrorGetDeterministicTopology(network), runtime: 'offline' })
  );
}

export async function fetchFederationOverview(
  config: DualBackendConfig,
  options?: { forceRefresh?: boolean }
): Promise<FederationBridgeOverview> {
  return withMirrorFallback(
    config,
    async () => {
      const query = options?.forceRefresh ? '?refresh=true' : '';
      const { response, runtime } = await fetchWithDualFailover(
        `/api/federation/repos${query}`,
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as FederationBridgeOverview & {
        error?: string;
      };
      if (!response.ok || !Array.isArray(data.repos)) {
        throw serverError(
          data.error || `Federation-Status konnte nicht geladen werden (${response.status}).`,
          response.status
        );
      }
      return { ...data, runtime };
    },
    () => buildStaticFederationOverview('offline')
  );
}

export async function fetchEcosystemStats(
  config: DualBackendConfig,
  network: ChainNetworkId = 'mainnet'
): Promise<{ stats: EcosystemPublicStats; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        `/api/ecosystem/stats?network=${encodeURIComponent(network)}`,
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        stats?: EcosystemPublicStats;
        error?: string;
      };
      if (!response.ok || !data.stats) {
        throw serverError(
          data.error || `Ökosystem-Statistik konnte nicht geladen werden (${response.status}).`,
          response.status
        );
      }
      mirrorCacheGlobalEcosystemStats(network, data.stats);
      scheduleReconcileMirrorWithCloud(config, network);
      return { stats: data.stats, runtime };
    },
    async () => ({
      stats: await mirrorGetEcosystemStats(network),
      runtime: 'offline',
    })
  );
}

export async function registerAccount(
  username: string,
  password: string,
  config: DualBackendConfig,
  options?: { createSystemWallet?: boolean; pqcStrategy?: PqcStrategyId }
): Promise<{
  user: AuthUser;
  authToken: string;
  walletAddress?: string;
  recoveryPhrase?: string;
  runtime: RuntimeTarget;
}> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/auth/register',
        {
          method: 'POST',
          headers: buildAuthHeaders(config, true),
          body: JSON.stringify({
            username,
            password,
            createSystemWallet: Boolean(options?.createSystemWallet),
            pqcStrategy: options?.pqcStrategy,
          }),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        user?: AuthUser;
        authToken?: string;
        walletAddress?: string;
        recoveryPhrase?: string;
        error?: string;
      };
      if (!response.ok || !data.user || !data.authToken) {
        throw serverError(data.error || 'Registrierung fehlgeschlagen.', response.status);
      }
      return {
        user: data.user,
        authToken: data.authToken,
        walletAddress: data.walletAddress,
        recoveryPhrase: data.recoveryPhrase,
        runtime,
      };
    },
    async () => {
      const res = await mirrorRegisterAccount(username, password, options);
      return { ...res, runtime: 'offline' };
    }
  );
}

export async function registerWithWallet(
  params: {
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
    pqcStrategy?: PqcStrategyId;
  },
  config: DualBackendConfig
): Promise<{
  user: AuthUser;
  authToken: string;
  walletAddress: string;
  recoveryPhrase: string;
  runtime: RuntimeTarget;
}> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/auth/wallet/register',
        {
          method: 'POST',
          headers: buildAuthHeaders(config, true),
          body: JSON.stringify(params),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        user?: AuthUser;
        authToken?: string;
        walletAddress?: string;
        recoveryPhrase?: string;
        error?: string;
      };
      if (!response.ok || !data.user || !data.authToken || !data.walletAddress || !data.recoveryPhrase) {
        throw serverError(data.error || 'Wallet-Registrierung fehlgeschlagen.', response.status);
      }
      return {
        user: data.user,
        authToken: data.authToken,
        walletAddress: data.walletAddress,
        recoveryPhrase: data.recoveryPhrase,
        runtime,
      };
    },
    async () => {
      const res = await mirrorRegisterWallet(params);
      return { ...res, runtime: 'offline' };
    }
  );
}

export async function loginWithWallet(
  walletAddress: string,
  phrase: string,
  config: DualBackendConfig
): Promise<{ user: AuthUser; authToken: string; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/auth/wallet/login',
        {
          method: 'POST',
          headers: buildAuthHeaders(config, true),
          body: JSON.stringify({ walletAddress, phrase }),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        user?: AuthUser;
        authToken?: string;
        error?: string;
      };
      if (!response.ok || !data.user || !data.authToken) {
        throw serverError(data.error || 'Wallet-Anmeldung fehlgeschlagen.', response.status);
      }
      return { user: data.user, authToken: data.authToken, runtime };
    },
    async () => {
      const res = await mirrorLoginWallet(walletAddress, phrase);
      return { ...res, runtime: 'offline' };
    }
  );
}

export async function linkAccountCredentials(
  params: {
    mode: 'credentials' | 'wallet';
    username?: string;
    password?: string;
    otherAccountPassword?: string;
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
    pqcStrategy?: PqcStrategyId;
  },
  config: DualBackendConfig
): Promise<{
  user: AuthUser;
  authToken: string;
  vault: AccountVaultInfo;
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/auth/link',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify(params),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    user?: AuthUser;
    authToken?: string;
    vault?: AccountVaultInfo;
    error?: string;
  };
  if (!response.ok || !data.user || !data.authToken || !data.vault) {
    throw new Error(data.error || 'Identitäts-Verknüpfung fehlgeschlagen.');
  }
  return { user: data.user, authToken: data.authToken, vault: data.vault, runtime };
}

export async function fetchUserVault(
  config: DualBackendConfig
): Promise<{ vault: AccountVaultInfo; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/user/vault',
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as { vault?: AccountVaultInfo; error?: string };
      if (!response.ok || !data.vault) {
        throw serverError(data.error || 'Account-Tresor konnte nicht geladen werden.', response.status);
      }
      return { vault: data.vault, runtime };
    },
    async () => {
      const me = await mirrorFetchAuthMe(config.authToken);
      return { vault: mirrorGetVault(me.user), runtime: 'offline' };
    }
  );
}

export async function setupRecoveryAccountRemote(
  params: { mode: 'create' | 'link'; username: string; password: string },
  config: DualBackendConfig
): Promise<{
  user: AuthUser;
  recoveryAccount: { userKey: string; username: string; displayName: string; mode: 'create' | 'link' };
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/auth/recovery/setup',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify(params),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    user?: AuthUser;
    recoveryAccount?: { userKey: string; username: string; displayName: string; mode: 'create' | 'link' };
    error?: string;
  };
  if (!response.ok || !data.user || !data.recoveryAccount) {
    throw new Error(data.error || 'Zweit-Account konnte nicht eingerichtet werden.');
  }
  return { user: data.user, recoveryAccount: data.recoveryAccount, runtime };
}

export async function requestPasswordRecoveryRemote(
  username: string,
  config: DualBackendConfig
): Promise<{ ok: true; message: string; expiresInMinutes: number; delivered: boolean; runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/auth/recovery/request',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify({ username }),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    ok?: boolean;
    message?: string;
    expiresInMinutes?: number;
    delivered?: boolean;
    error?: string;
  };
  if (!response.ok || !data.message) {
    throw new Error(data.error || 'Einmal-Code konnte nicht angefordert werden.');
  }
  return {
    ok: true,
    message: data.message,
    expiresInMinutes: data.expiresInMinutes ?? 15,
    delivered: Boolean(data.delivered),
    runtime,
  };
}

export async function verifyPasswordRecoveryRemote(
  params: { username: string; code: string; newPassword?: string },
  config: DualBackendConfig
): Promise<{
  user: AuthUser;
  authToken: string;
  revokedSecondaryUserKey?: string;
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/auth/recovery/verify',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify(params),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    user?: AuthUser;
    authToken?: string;
    revokedSecondaryUserKey?: string;
    error?: string;
  };
  if (!response.ok || !data.user || !data.authToken) {
    throw new Error(data.error || 'Einmal-Code ungültig oder abgelaufen.');
  }
  return {
    user: data.user,
    authToken: data.authToken,
    revokedSecondaryUserKey: data.revokedSecondaryUserKey,
    runtime,
  };
}

export async function fetchRecoveryInboxRemote(
  config: DualBackendConfig
): Promise<{
  messages: RecoveryInboxMessage[];
  runtime: RuntimeTarget;
  autoLoggedOut?: boolean;
  message?: string;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/auth/recovery/inbox',
    {
      method: 'GET',
      headers: buildAuthHeaders(config, false),
    },
    config
  );
  const data = (await parseJsonSafe(response).catch(() => ({}))) as {
    messages?: RecoveryInboxMessage[];
    code?: string;
    error?: string;
  };
  if (response.status === 401 && data.code === 'RECOVERY_AUTO_LOGOUT') {
    return {
      messages: [],
      runtime,
      autoLoggedOut: true,
      message: data.error,
    };
  }
  if (!response.ok) {
    throw new Error(data.error || 'Recovery-Postfach konnte nicht geladen werden.');
  }
  return {
    messages: Array.isArray(data.messages) ? data.messages : [],
    runtime,
  };
}

export async function dismissRecoveryInboxMessageRemote(
  messageId: string,
  config: DualBackendConfig
): Promise<{ messages: RecoveryInboxMessage[]; runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/auth/recovery/inbox/dismiss',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify({ messageId }),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    messages?: RecoveryInboxMessage[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Nachricht konnte nicht entfernt werden.');
  }
  return {
    messages: Array.isArray(data.messages) ? data.messages : [],
    runtime,
  };
}

export async function updateAccountPasswordRemote(
  params: {
    target?: 'self' | 'partner';
    targetUserKey?: string;
    newPassword: string;
    otherAccountPassword?: string;
  },
  config: DualBackendConfig
): Promise<{ user: AuthUser; vault: AccountVaultInfo; runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/auth/password/update',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify(params),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    user?: AuthUser;
    vault?: AccountVaultInfo;
    error?: string;
  };
  if (!response.ok || !data.user || !data.vault) {
    throw new Error(data.error || 'Passwort konnte nicht geändert werden.');
  }
  return { user: data.user, vault: data.vault, runtime };
}

export async function fetchBlockchainLedger(
  config: DualBackendConfig,
  network: ChainNetworkId = 'mainnet'
): Promise<ChainLedgerStatus & { runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        `/api/chain?network=${encodeURIComponent(network)}`,
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as ChainLedgerStatus & { error?: string };
      if (!response.ok || !Array.isArray(data.blocks)) {
        throw serverError(
          data.error || 'CodeTrace-Blockchain konnte nicht geladen werden.',
          response.status
        );
      }
      mirrorCacheGlobalChain(data);
      scheduleReconcileMirrorWithCloud(config, network);
      return { ...data, runtime };
    },
    async () => {
      const ledger = await mirrorGetChainLedger(network);
      return { ...ledger, runtime: 'offline' };
    }
  );
}

export async function updatePqcStrategyRemote(
  pqcStrategy: PqcStrategyId,
  config: DualBackendConfig,
  network: ChainNetworkId = 'mainnet'
): Promise<{ user: AuthUser; chain: ChainLedgerStatus; runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/chain/strategy',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify({ pqcStrategy, network }),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    user?: AuthUser;
    chain?: ChainLedgerStatus;
    error?: string;
  };
  if (!response.ok || !data.user || !data.chain) {
    throw new Error(data.error || 'PQC-Strategie konnte nicht aktualisiert werden.');
  }
  return { user: data.user, chain: data.chain, runtime };
}

export async function anchorBlockchainBlock(
  params: {
    network?: ChainNetworkId;
    actionType?: ChainActionType;
    summary?: string;
    payload?: unknown;
    pqcStrategy?: PqcStrategyId;
  },
  config: DualBackendConfig
): Promise<{ block: ChainBlock; chain: ChainLedgerStatus; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/chain/anchor',
        {
          method: 'POST',
          headers: buildAuthHeaders(config, true),
          body: JSON.stringify(params),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        block?: ChainBlock;
        chain?: ChainLedgerStatus;
        error?: string;
      };
      if (!response.ok || !data.block || !data.chain) {
        throw serverError(data.error || 'Block konnte nicht verankert werden.', response.status);
      }
      return { block: data.block, chain: data.chain, runtime };
    },
    async () => {
      const me = await mirrorFetchAuthMe(config.authToken).catch(() => ({ user: undefined }));
      const res = await mirrorAnchorBlock({
        ...params,
        actorDisplayName: me.user?.displayName,
        walletAddress: me.user?.walletAddress,
      });
      return { ...res, runtime: 'offline' };
    }
  );
}

export async function triggerTestnetFaucet(
  config: DualBackendConfig
): Promise<{ block: ChainBlock; chain: ChainLedgerStatus; runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/chain/testnet/faucet',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, false),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    block?: ChainBlock;
    chain?: ChainLedgerStatus;
    error?: string;
  };
  if (!response.ok || !data.block || !data.chain) {
    throw new Error(data.error || 'Testnet Faucet konnte nicht ausgeführt werden.');
  }
  return { block: data.block, chain: data.chain, runtime };
}

export async function runAAgentGeneralChatRemote(
  params: {
    message: string;
    focusMode: string;
    history: Array<{ role: 'user' | 'aagent'; text: string }>;
    workspaceSummary?: string;
  },
  config: DualBackendConfig
): Promise<{
  answer: string;
  usedGemini: boolean;
  entityType: string;
  actorDomain: string;
  blockHeight: number;
  runtime: RuntimeTarget;
}> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/aagent/chat',
        {
          method: 'POST',
          headers: buildAuthHeaders(config, true),
          body: JSON.stringify(params),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        answer?: string;
        usedGemini?: boolean;
        entityType?: string;
        actorDomain?: string;
        blockHeight?: number;
        error?: string;
      };
      if (!response.ok || !data.answer) {
        throw serverError(
          data.error || 'aAgent Chat-Antwort konnte nicht geladen werden.',
          response.status
        );
      }
      return {
        answer: data.answer,
        usedGemini: Boolean(data.usedGemini),
        entityType: data.entityType || 'system-agent',
        actorDomain: data.actorDomain || 'aagent.system.ai.agent',
        blockHeight: data.blockHeight ?? 6,
        runtime,
      };
    },
    () => ({
      answer: `aAgent Browser-Mirror (${params.focusMode}): Deine Anfrage "${params.message.slice(0, 120)}" wurde lokal im verknüpften Workspace verarbeitet. Sobald das Cloud-Backend veröffentlicht oder unter ?api=... erreichbar ist, synchronisieren sich alle Aktionen automatisch.`,
      usedGemini: false,
      entityType: 'system-agent',
      actorDomain: 'aagent.system.ai.agent',
      blockHeight: 6,
      runtime: 'offline',
    })
  );
}

export async function fetchDocsLedger(
  config: DualBackendConfig
): Promise<{ docs: DocsLedgerState; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/docs/ledger',
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as { docs?: DocsLedgerState; error?: string };
      if (!response.ok || !data.docs) {
        throw serverError(
          data.error || 'Dokumentations-Ledger konnte nicht geladen werden.',
          response.status
        );
      }
      mirrorCacheGlobalDocs(data.docs);
      return { docs: data.docs, runtime };
    },
    () => ({ docs: mirrorGetDocsLedger(), runtime: 'offline' })
  );
}

export async function expandDocsLedgerRemote(
  focusTopic: string | undefined,
  config: DualBackendConfig
): Promise<{ docs: DocsLedgerState; usedGemini: boolean; runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/docs/expand',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify({ focusTopic: focusTopic?.trim() || undefined }),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    docs?: DocsLedgerState;
    usedGemini?: boolean;
    error?: string;
  };
  if (!response.ok || !data.docs) {
    throw new Error(data.error || 'Dokumentation konnte nicht erweitert werden.');
  }
  return { docs: data.docs, usedGemini: Boolean(data.usedGemini), runtime };
}

export async function fetchGovernanceCatalog(
  config: DualBackendConfig
): Promise<{ catalog: GovernanceCatalogState; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/community/governance',
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        catalog?: GovernanceCatalogState;
        error?: string;
      };
      if (!response.ok || !data.catalog) {
        throw serverError(
          data.error || 'Governance-Katalog konnte nicht geladen werden.',
          response.status
        );
      }
      mirrorCacheGlobalGovernance(data.catalog);
      return { catalog: data.catalog, runtime };
    },
    () => ({ catalog: mirrorGetGovernanceCatalog(), runtime: 'offline' })
  );
}

export async function createButtonSiteOrProposalRemote(
  params: {
    buttonLabel: string;
    insightTitle: string;
    insightBody: string;
    createdFromChatMessage?: string;
  },
  config: DualBackendConfig
): Promise<{
  item: DynamicButtonSiteItem;
  catalog: GovernanceCatalogState;
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/community/proposals',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify(params),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    item?: DynamicButtonSiteItem;
    catalog?: GovernanceCatalogState;
    error?: string;
  };
  if (!response.ok || !data.item || !data.catalog) {
    throw new Error(data.error || 'Button-Site / Vorschlag konnte nicht gespeichert werden.');
  }
  return { item: data.item, catalog: data.catalog, runtime };
}

export async function updateAdminButtonSiteRemote(
  itemId: string,
  params: {
    buttonLabel: string;
    insightTitle: string;
    insightBody: string;
    editNote?: string;
  },
  config: DualBackendConfig
): Promise<{
  item: DynamicButtonSiteItem;
  catalog: GovernanceCatalogState;
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    `/api/community/proposals/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify(params),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    item?: DynamicButtonSiteItem;
    catalog?: GovernanceCatalogState;
    error?: string;
  };
  if (!response.ok || !data.item || !data.catalog) {
    throw new Error(data.error || 'Button-Site konnte nicht bearbeitet werden.');
  }
  return { item: data.item, catalog: data.catalog, runtime };
}

export async function voteOnProposalRemote(
  itemId: string,
  direction: 'up' | 'down',
  config: DualBackendConfig
): Promise<{
  item: DynamicButtonSiteItem;
  justApproved: boolean;
  catalog: GovernanceCatalogState;
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    `/api/community/proposals/${encodeURIComponent(itemId)}/vote`,
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify({ direction }),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    item?: DynamicButtonSiteItem;
    justApproved?: boolean;
    catalog?: GovernanceCatalogState;
    error?: string;
  };
  if (!response.ok || !data.item || !data.catalog) {
    throw new Error(data.error || 'Abstimmung fehlgeschlagen.');
  }
  return {
    item: data.item,
    justApproved: Boolean(data.justApproved),
    catalog: data.catalog,
    runtime,
  };
}

export async function decideProposalAsAdminRemote(
  itemId: string,
  decision: 'approved' | 'rejected',
  config: DualBackendConfig
): Promise<{
  item: DynamicButtonSiteItem;
  catalog: GovernanceCatalogState;
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    `/api/community/proposals/${encodeURIComponent(itemId)}/decide`,
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify({ decision }),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    item?: DynamicButtonSiteItem;
    catalog?: GovernanceCatalogState;
    error?: string;
  };
  if (!response.ok || !data.item || !data.catalog) {
    throw new Error(data.error || 'Admin-Entscheidung fehlgeschlagen.');
  }
  return { item: data.item, catalog: data.catalog, runtime };
}

export async function fetchSystemEvolutionState(
  config: DualBackendConfig
): Promise<{ evolution: SystemEvolutionState; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/system/evolution',
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        evolution?: SystemEvolutionState;
        error?: string;
      };
      if (!response.ok || !data.evolution) {
        throw serverError(
          data.error || 'System-Evolutions-Ledger konnte nicht geladen werden.',
          response.status
        );
      }
      mirrorCacheGlobalEvolution(data.evolution);
      return { evolution: data.evolution, runtime };
    },
    () => ({ evolution: mirrorGetEvolutionState(), runtime: 'offline' })
  );
}

export async function triggerSystemEvolutionCycleRemote(
  focusOverride: 'all' | SystemEvolutionPillar | undefined,
  config: DualBackendConfig
): Promise<{
  evolution: SystemEvolutionState;
  createdCycle: SystemEvolutionCycle | null;
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/system/evolution/tick',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify({ focusOverride }),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    evolution?: SystemEvolutionState;
    createdCycle?: SystemEvolutionCycle | null;
    error?: string;
  };
  if (!response.ok || !data.evolution) {
    throw new Error(data.error || 'Selbst-Upgrade-Zyklus konnte nicht gestartet werden.');
  }
  return {
    evolution: data.evolution,
    createdCycle: data.createdCycle ?? null,
    runtime,
  };
}

export async function updateSystemEvolutionSettingsRemote(
  params: {
    autoEnabled?: boolean;
    focusPreference?: 'all' | SystemEvolutionPillar;
  },
  config: DualBackendConfig
): Promise<{ evolution: SystemEvolutionState; runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/system/evolution/settings',
    {
      method: 'PATCH',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify(params),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    evolution?: SystemEvolutionState;
    error?: string;
  };
  if (!response.ok || !data.evolution) {
    throw new Error(data.error || 'Evolutions-Einstellungen konnten nicht aktualisiert werden.');
  }
  return { evolution: data.evolution, runtime };
}

export async function loginAccount(
  username: string,
  password: string,
  config: DualBackendConfig
): Promise<{ user: AuthUser; authToken: string; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/auth/login',
        {
          method: 'POST',
          headers: buildAuthHeaders(config, true),
          body: JSON.stringify({ username, password }),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        user?: AuthUser;
        authToken?: string;
        error?: string;
      };
      if (!response.ok || !data.user || !data.authToken) {
        throw serverError(data.error || 'Anmeldung fehlgeschlagen.', response.status);
      }
      return { user: data.user, authToken: data.authToken, runtime };
    },
    async () => {
      const res = await mirrorLoginAccount(username, password);
      return { ...res, runtime: 'offline' };
    }
  );
}

export async function logoutAccount(config: DualBackendConfig): Promise<void> {
  if (!config.authToken || isMirrorToken(config.authToken)) return;
  try {
    await fetchWithDualFailover(
      '/api/auth/logout',
      {
        method: 'POST',
        headers: buildAuthHeaders(config, false),
      },
      config
    );
  } catch {
    // Best-effort revocation even if offline
  }
}

export async function fetchAuthMe(
  config: DualBackendConfig
): Promise<{ user: AuthUser; runtime: RuntimeTarget; authStoreMode?: string }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/auth/me',
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response).catch(() => ({}))) as {
        user?: AuthUser;
        authStoreMode?: string;
        code?: string;
        error?: string;
      };
      if (!response.ok || !data.user) {
        throw serverError(data.error || 'Sitzung nicht autorisiert.', response.status, data.code);
      }
      return { user: data.user, runtime, authStoreMode: data.authStoreMode };
    },
    async () => {
      const res = await mirrorFetchAuthMe(config.authToken);
      return { user: res.user, runtime: 'offline', authStoreMode: 'browser-mirror' };
    }
  );
}

export async function fetchUserWorkspace(
  config: DualBackendConfig
): Promise<{ workspace: UserWorkspaceData; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/user/workspace',
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        workspace?: UserWorkspaceData;
        error?: string;
      };
      if (!response.ok || !data.workspace) {
        throw serverError(
          data.error || 'Privater Arbeitsbereich konnte nicht geladen werden.',
          response.status
        );
      }
      return { workspace: data.workspace, runtime };
    },
    async () => {
      const me = await mirrorFetchAuthMe(config.authToken);
      return {
        workspace: mirrorGetWorkspace(me.user.userKey, me.user.displayName),
        runtime: 'offline',
      };
    }
  );
}

export async function saveUserWorkspaceRemote(
  workspace: Omit<UserWorkspaceData, 'updatedAt'>,
  config: DualBackendConfig
): Promise<{ workspace: UserWorkspaceData; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/user/workspace',
        {
          method: 'PUT',
          headers: buildAuthHeaders(config, true),
          body: JSON.stringify(workspace),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        workspace?: UserWorkspaceData;
        error?: string;
      };
      if (!response.ok || !data.workspace) {
        throw serverError(
          data.error || 'Privater Arbeitsbereich konnte nicht gespeichert werden.',
          response.status
        );
      }
      return { workspace: data.workspace, runtime };
    },
    async () => {
      const me = await mirrorFetchAuthMe(config.authToken);
      return {
        workspace: mirrorSaveWorkspace(me.user.userKey, workspace),
        runtime: 'offline',
      };
    }
  );
}

export async function fetchStoreAgents(
  config: DualBackendConfig
): Promise<{ items: StoreAgentApp[]; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/store/agents',
        {
          method: 'GET',
          headers: buildAuthHeaders(config, false),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        items?: StoreAgentApp[];
        error?: string;
      };
      if (!response.ok) {
        throw serverError(data.error || 'Agent Store konnte nicht geladen werden.', response.status);
      }
      const items = Array.isArray(data.items) ? data.items : [];
      mirrorCacheGlobalStore(items);
      return { items, runtime };
    },
    () => ({ items: mirrorGetStoreAgents(), runtime: 'offline' })
  );
}

export async function deployStoreAgent(
  agent: CustomAgentProfile,
  config: DualBackendConfig
): Promise<{ item: StoreAgentApp; runtime: RuntimeTarget }> {
  return withMirrorFallback(
    config,
    async () => {
      const { response, runtime } = await fetchWithDualFailover(
        '/api/store/agents',
        {
          method: 'POST',
          headers: buildAuthHeaders(config, true),
          body: JSON.stringify({ agent }),
        },
        config
      );
      const data = (await parseJsonSafe(response)) as {
        item?: StoreAgentApp;
        error?: string;
      };
      if (!response.ok || !data.item) {
        throw serverError(data.error || 'Deployment in den Agent Store fehlgeschlagen.', response.status);
      }
      return { item: data.item, runtime };
    },
    async () => {
      const me = await mirrorFetchAuthMe(config.authToken).catch(() => ({
        user: { userKey: 'mirror-user', displayName: '@MirrorUser' },
      }));
      return {
        item: mirrorDeployStoreAgent(agent, me.user.displayName, me.user.userKey),
        runtime: 'offline',
      };
    }
  );
}

export async function deleteStoreAgent(
  storeAgentId: string,
  config: DualBackendConfig
): Promise<{ runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    `/api/store/agents/${encodeURIComponent(storeAgentId)}`,
    {
      method: 'DELETE',
      headers: buildAuthHeaders(config, false),
    },
    config
  );
  const data = (await parseJsonSafe(response).catch(() => ({}))) as { error?: string };
  if (!response.ok) {
    throw new Error(data.error || 'Entfernen aus dem Store fehlgeschlagen.');
  }
  return { runtime };
}

export async function issueOAuthClientToken(
  params: { clientId: string; scope: string },
  config: DualBackendConfig
): Promise<{
  access_token: string;
  expires_in: number;
  scope: string;
  runtime: RuntimeTarget;
}> {
  const { response, runtime } = await fetchWithDualFailover(
    '/api/oauth/token',
    {
      method: 'POST',
      headers: buildAuthHeaders(config, true),
      body: JSON.stringify(params),
    },
    config
  );
  const data = (await parseJsonSafe(response)) as {
    access_token?: string;
    expires_in?: number;
    scope?: string;
    error?: string;
  };
  if (!response.ok || !data.access_token) {
    throw new Error(data.error || 'OAuth-Token konnte nicht ausgestellt werden.');
  }
  return {
    access_token: data.access_token,
    expires_in: data.expires_in || 3600,
    scope: data.scope || params.scope,
    runtime,
  };
}

export async function searchScanTargets(params: {
  type: 'repository' | 'account' | 'tag';
  q: string;
  config: DualBackendConfig;
}): Promise<{ hits: TargetSearchHit[]; runtime: RuntimeTarget }> {
  const { response, runtime } = await fetchWithDualFailover(
    `/api/targets/search?type=${encodeURIComponent(params.type)}&q=${encodeURIComponent(params.q)}`,
    {
      method: 'GET',
      headers: buildAuthHeaders(params.config, false),
    },
    params.config
  );
  const data = (await parseJsonSafe(response)) as {
    hits?: TargetSearchHit[];
    error?: string;
  };
  if (!response.ok) {
    throw new Error(data.error || 'Ziel-Suche fehlgeschlagen.');
  }
  return {
    hits: Array.isArray(data.hits) ? data.hits : [],
    runtime,
  };
}

/**
 * Pure local browser scan (no server or internet required) comparing the snippet
 * or folder files against an optional local reference snippet and saved local history entries.
 */
export function runOfflineLocalScan(params: {
  code: string;
  targetType?: ScanTargetType;
  targetQuery?: string;
  folderFiles?: FolderFileItem[];
  compareReferenceCode?: string;
  history: HistoryEntry[];
  reason?: string;
}): ScanResponse {
  const started = Date.now();
  const matches: ScanMatch[] = [];
  const folderFiles = params.folderFiles ?? [];
  const effectiveCode =
    params.code.trim().length >= 15
      ? params.code
      : folderFiles.map((f) => `// === ${f.path} ===\n${f.content}`).join('\n\n').slice(0, 12_000);

  if (folderFiles.length >= 2) {
    for (let i = 0; i < Math.min(folderFiles.length, 8); i++) {
      for (let j = i + 1; j < Math.min(folderFiles.length, 8); j++) {
        const fileA = folderFiles[i];
        const fileB = folderFiles[j];
        if (fileA.content.length < 30 || fileB.content.length < 30) continue;
        const aligned = extractBestMatchingWindow(fileA.content.slice(0, 4500), fileB.content.slice(0, 6000));
        if (aligned.similarity.overallScore >= 40) {
          matches.push({
            id: crypto.randomUUID(),
            source: 'web',
            title: `Ordner-Duplikat (Offline): ${fileA.path} ↔ ${fileB.path}`,
            url: `local://folder/${encodeURIComponent(fileB.path)}`,
            repository: 'Lokaler Ordner (Offline)',
            filePath: fileB.path,
            matchedSnippet: aligned.windowCode.slice(0, 3500),
            hasFullSource: true,
            similarity: aligned.similarity,
            explanation: `Offline-Ordnervergleich zwischen "${fileA.path}" und "${fileB.path}" (${aligned.similarity.overallScore}% Ähnlichkeit).`,
            diffLines: buildLineDiff(fileA.content.slice(0, 4500), aligned.windowCode, aligned.startLine),
          });
        }
      }
    }
  }

  if (params.compareReferenceCode && params.compareReferenceCode.trim().length >= 10 && effectiveCode) {
    const aligned = extractBestMatchingWindow(effectiveCode, params.compareReferenceCode);
    matches.push({
      id: crypto.randomUUID(),
      source: 'web',
      title: 'Lokale Vergleichsdatei / Zweit-Snippet',
      url: 'local://reference-snippet',
      repository: 'Lokal (Offline)',
      matchedSnippet: aligned.windowCode.slice(0, 3500),
      hasFullSource: true,
      similarity: aligned.similarity,
      explanation: `Offline-Abgleich direkt im Browser (${aligned.similarity.exactLineRatio}% identische Zeilen, ${aligned.similarity.kgramOverlap}% 4-Gram-Struktur).`,
      diffLines: buildLineDiff(effectiveCode, aligned.windowCode, aligned.startLine),
    });
  }

  for (const entry of params.history.slice(0, 12)) {
    if (!entry.fullCode || !effectiveCode || entry.fullCode.trim() === effectiveCode.trim()) continue;
    const aligned = extractBestMatchingWindow(effectiveCode, entry.fullCode);
    if (aligned.similarity.overallScore >= 20) {
      matches.push({
        id: crypto.randomUUID(),
        source: 'web',
        title: `Verlauf: ${entry.codePreview}`,
        url: `local://history/${entry.id}`,
        repository: 'Lokaler Verlauf',
        language: entry.result.detectedLanguage,
        matchedSnippet: aligned.windowCode.slice(0, 3500),
        hasFullSource: true,
        similarity: aligned.similarity,
        explanation: `Offline-Treffer aus deinem lokalen Prüfverlauf (${aligned.similarity.overallScore}% Gesamt-Score).`,
        diffLines: buildLineDiff(effectiveCode, aligned.windowCode, aligned.startLine),
      });
    }
  }

  matches.sort((a, b) => b.similarity.overallScore - a.similarity.overallScore);
  const maxScore =
    matches.length > 0 ? Math.max(...matches.map((m) => m.similarity.overallScore)) : 0;

  const steps: AgentStepEvent[] = [
    {
      id: crypto.randomUUID(),
      step: 1,
      kind: 'thought',
      title: 'Offline-Vergleichsmodus aktiv',
      detail:
        params.reason ||
        'Prüfe lokal im Browser gegen Referenz-Code und gespeicherten Verlauf.',
      timestamp: new Date().toISOString(),
    },
    {
      id: crypto.randomUUID(),
      step: 2,
      kind: 'final',
      title: `Lokale Prüfung abgeschlossen (${matches.length} Treffer)`,
      detail: `Höchste gemessene Ähnlichkeit: ${maxScore}%`,
      timestamp: new Date().toISOString(),
    },
  ];

  return {
    scanId: crypto.randomUUID(),
    detectedLanguage: 'lokal',
    extractedQueries: ['Offline 4-Gram + LCS Diff'],
    sourcesStatus: {
      googleSearch: 'skipped',
      githubCodeApi: 'token-missing',
      githubPublicApi: 'skipped',
      note:
        params.reason ||
        'Offline-Modus: Es wurden lokale Vergleichsdaten und der Browser-Verlauf geprüft. Für Web- & GitHub-Suchen verbinde ein Serverfull- oder Serverless-Backend.',
    },
    overallMaxSimilarity: maxScore,
    summary:
      matches.length > 0
        ? `Im Offline-Modus wurden ${matches.length} lokale Übereinstimmung(en) mit bis zu ${maxScore}% Ähnlichkeit ermittelt.`
        : 'Im Offline-Modus wurden keine Übereinstimmungen im lokalen Verlauf gefunden. Füge optional rechts/oben eine lokale Vergleichsdatei ein oder wechsle auf Online-Failover.',
    matches,
    agentSteps: steps,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
  };
}

export async function runDualAgentScan(params: {
  code: string;
  language: LanguageOption;
  sourceMode: ScanSourceMode;
  targetType?: ScanTargetType;
  targetQuery?: string;
  folderFiles?: FolderFileItem[];
  agentProfile?: CustomAgentProfile;
  config: DualBackendConfig;
  history: HistoryEntry[];
  offlineCompareCode?: string;
  onStep: (step: AgentStepEvent) => void;
  onMatch: (match: ScanMatch) => void;
  onRuntimeUpdate: (info: {
    runtime: RuntimeTarget;
    sessionId?: string;
    sessionToken?: string;
  }) => void;
}): Promise<ScanResponse> {
  const { code, language, sourceMode, targetType = 'code', targetQuery, folderFiles, agentProfile, config } = params;

  const isOffline =
    config.preference === 'offline' ||
    (typeof navigator !== 'undefined' && navigator.onLine === false);

  if (isOffline) {
    params.onRuntimeUpdate({ runtime: 'offline' });
    const offlineRes = runOfflineLocalScan({
      code,
      targetType,
      targetQuery,
      folderFiles,
      compareReferenceCode: params.offlineCompareCode,
      history: params.history,
      reason: agentProfile
        ? `Offline-Modus (${agentProfile.name}): Prüfe lokal gegen Ordner-Dateien, Referenz-Code und Verlauf.`
        : undefined,
    });
    offlineRes.agentSteps?.forEach(params.onStep);
    offlineRes.matches.forEach(params.onMatch);
    return offlineRes;
  }

  const candidates = resolveCandidateBases(config);
  let lastError: Error | null = null;

  // 1. Try SSE streaming /api/scan-agent across Serverfull <-> Serverless candidates
  for (const candidate of candidates) {
    try {
      const response = await fetch(`${candidate.baseUrl}/api/scan-agent`, {
        method: 'POST',
        headers: buildAuthHeaders(config, true),
        body: JSON.stringify({
          code,
          language,
          sourceMode,
          targetType,
          targetQuery,
          folderFiles,
          agentProfile,
        }),
      });

      const respCt = (response.headers.get('content-type') || '').toLowerCase();
      if (
        response.status >= 500 ||
        response.status === 404 ||
        respCt.includes('text/html') ||
        (response.redirected &&
          (response.url.includes('__cookie_check') || response.url.includes('accounts.google.com')))
      ) {
        lastError = new Error(
          `${candidate.label} nicht verfügbar (${response.status}), wechsle auf Fallback...`
        );
        continue;
      }

      if (!response.ok) {
        const errData = (await parseJsonSafe(response).catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `Anfrage fehlgeschlagen (${response.status}).`);
      }

      const runtimeHeader = response.headers.get('x-runtime-mode');
      const runtime: 'serverfull' | 'serverless' =
        runtimeHeader === 'serverless' || candidate.label === 'serverless'
          ? 'serverless'
          : 'serverfull';

      params.onRuntimeUpdate({
        runtime,
        sessionId: response.headers.get('x-session-id') || undefined,
        sessionToken: response.headers.get('x-session-token') || undefined,
      });

      if (!response.body) {
        throw new Error('Streaming-Body nicht verfügbar.');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalResult: ScanResponse | null = null;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() || '';

        for (const block of parts) {
          const line = block.split('\n').find((l) => l.startsWith('data: '));
          if (!line) continue;
          const parsed = JSON.parse(line.slice(6)) as AgentSseEvent;
          if (parsed.type === 'step') {
            params.onStep(parsed.data);
          } else if (parsed.type === 'match') {
            params.onMatch(parsed.data);
          } else if (parsed.type === 'error') {
            throw new Error(parsed.data.error);
          } else if (parsed.type === 'complete') {
            finalResult = parsed.data;
          }
        }
      }

      if (finalResult) {
        return finalResult;
      }
      lastError = new Error('Stream ohne Abschlussbericht beendet.');
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  // 2. Buffered JSON Fallback (/api/scan) if SSE stream was interrupted or blocked
  try {
    const { response, runtime, sessionId, sessionToken } = await fetchWithDualFailover(
      '/api/scan',
      {
        method: 'POST',
        headers: buildAuthHeaders(config, true),
        body: JSON.stringify({ code, language, sourceMode, targetType, targetQuery, folderFiles }),
      },
      config
    );

    const data = (await parseJsonSafe(response)) as ScanResponse & { error?: string };
    if (!response.ok) {
      throw new Error(data.error || `Fallback-Scan fehlgeschlagen (${response.status}).`);
    }

    params.onRuntimeUpdate({ runtime, sessionId, sessionToken });
    return data;
  } catch (fallbackErr) {
    // 3. Final Offline Fallback if all remote backends are down
    if (params.offlineCompareCode || params.history.length > 0 || (folderFiles && folderFiles.length > 0)) {
      params.onRuntimeUpdate({ runtime: 'offline' });
      return runOfflineLocalScan({
        code,
        targetType,
        targetQuery,
        folderFiles,
        compareReferenceCode: params.offlineCompareCode,
        history: params.history,
        reason: `Online-Backends nicht erreichbar (${
          (fallbackErr instanceof Error ? fallbackErr.message : lastError?.message) || 'Netzwerkfehler'
        }) — automatischer Offline-Abgleich ausgeführt.`,
      });
    }
    throw fallbackErr instanceof Error ? fallbackErr : lastError || new Error('Scan fehlgeschlagen.');
  }
}

export async function runDualAgentChat(params: {
  code: string;
  scanSummary: string;
  matches: ScanMatch[];
  question: string;
  history: AgentChatMessage[];
  config: DualBackendConfig;
  onRuntimeUpdate: (info: {
    runtime: RuntimeTarget;
    sessionId?: string;
    sessionToken?: string;
  }) => void;
}): Promise<{ answer: string; extraMatches: ScanMatch[] }> {
  const { response, runtime, sessionId, sessionToken } = await fetchWithDualFailover(
    '/api/agent/chat',
    {
      method: 'POST',
      headers: buildAuthHeaders(params.config, true),
      body: JSON.stringify({
        code: params.code,
        scanSummary: params.scanSummary,
        matches: params.matches.slice(0, 6).map((m) => ({
          title: m.title,
          url: m.url,
          overallScore: m.similarity.overallScore,
          verdict: m.similarity.verdict,
        })),
        question: params.question,
        history: params.history.map((m) => ({ role: m.role, text: m.text })),
      }),
    },
    params.config
  );

  const data = (await parseJsonSafe(response)) as {
    answer?: string;
    extraMatches?: ScanMatch[];
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || 'Agent-Rückfrage fehlgeschlagen.');
  }

  params.onRuntimeUpdate({ runtime, sessionId, sessionToken });
  return {
    answer: data.answer || 'Keine Antwort erhalten.',
    extraMatches: Array.isArray(data.extraMatches) ? data.extraMatches : [],
  };
}
