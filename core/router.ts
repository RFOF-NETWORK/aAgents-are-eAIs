import {
  runAAgentGeneralChat,
  runAgentFollowUp,
  runAgentPlagiarismScan,
  runDocsExpansionAnalysis,
} from '../server/agent.ts';
import { runPlagiarismScan, verifyGithubToken } from '../server/scanner.ts';
import { searchTargetsLive } from '../server/targetResolver.ts';
import { CANONICAL_SITE_MODULES } from '../shared/aAppRegistry.ts';
import {
  buildDeterministicMultiLinkTopology,
  normalizeChainNetwork,
  PQC_STRATEGIES,
  SYSTEM_AGENT_DOMAIN,
  toAiAgentDomain,
  toNetworkDomain,
} from '../shared/pqcBlockchain.ts';
import {
  computeCoherentEpochPlan,
  GITHUB_PAGES_ORIGIN_URL,
  PUBLISHED_SHARED_BACKEND_URL,
} from '../shared/epochSync.ts';
import {
  AAGENT_SYSTEM_GATEWAY_EXTENSION,
  buildAAgentGatewayAuditSummary,
  mergeGatewayHistories,
  SEEDED_GATEWAY_ARCHIVE,
} from '../shared/sessionGatewayArchive.ts';
import { getFederatedRepoById } from '../shared/repoFederation.ts';
import {
  fetchFederationOverview,
  inspectFederatedRepo,
} from './federationBridge.ts';
import type {
  AgentChatMessage,
  AgentEntityType,
  AgentSseEvent,
  ChainActionType,
  CustomAgentProfile,
  EcosystemPublicStats,
  FolderFileItem,
  HardcodedModuleEntry,
  LanguageOption,
  PqcStrategyId,
  ScanMatch,
  ScanSourceMode,
  ScanTargetType,
  SystemEvolutionPillar,
} from '../src/types/scanner.ts';
import { getEnv } from './env.ts';
import {
  appendBlockchainBlock,
  deployAgentToStore,
  dismissRecoveryInboxMessage,
  getAccountVault,
  getAuthPersistenceMode,
  getChainLedgerStatus,
  getPublicStoreCatalog,
  getRecoveryInboxMessages,
  getUserWorkspace,
  issueAuthBearerToken,
  linkAccountIdentity,
  loginUserAccount,
  loginWalletAccount,
  reconcileLocalMirrorSync,
  registerUserAccount,
  registerWalletAccount,
  removeAgentFromStore,
  requestPasswordRecoveryCode,
  revokeAuthToken,
  saveUserWorkspace,
  setupRecoveryAccount,
  updateAccountPassword,
  updateAccountPqcStrategy,
  verifyAuthBearerToken,
  verifyPasswordRecoveryCode,
} from './authStore.ts';
import {
  appendDocumentationRevision,
  getDocsLedgerStatus,
} from './docsStore.ts';
import {
  getSystemEvolutionState,
  runSystemSelfUpgradeCycle,
  updateSystemEvolutionSettings,
} from './evolutionStore.ts';
import {
  createButtonSiteOrProposal,
  decideProposalAsAdmin,
  getGovernanceCatalog,
  isAdminAccount,
  updateAdminButtonSite,
  voteOnProposal,
} from './governanceStore.ts';
import {
  buildSessionGatewayUrls,
  createOrResumeSession,
  getSessionBackendUrlHistory,
  getStoreMode,
  recordSessionBackendUrl,
  saveSessionData,
} from './sessionStore.ts';
import {
  getChainFusionStatus,
  getFusedTimelineBlocks,
  getFusionHeights,
  importExternalBlocksIntoFusionArchive,
} from './chainFusion.ts';
import {
  getChainBackupGuaranteeStatus,
  runChainBackupCycle,
} from './chainBackupScheduler.ts';
import {
  getEcoLinkHubStatus,
  registerEcoLinkExtension,
} from './ecoLinkHub.ts';
import {
  getGatewayArchiveIndex,
  readGatewayArchivePage,
} from './gatewayArchive.ts';
import { getMaskedRuntimeIdentity } from './systemSealedVault.ts';

const ALLOWED_LANGUAGES = new Set<LanguageOption>([
  'auto',
  'python',
  'javascript',
  'typescript',
  'java',
  'cpp',
  'go',
  'rust',
  'sql',
]);

const ALLOWED_MODES = new Set<ScanSourceMode>(['all', 'github', 'web']);
const ALLOWED_TARGET_TYPES = new Set<ScanTargetType>([
  'code',
  'folder',
  'repository',
  'account',
  'tag',
]);

function sanitizeFolderFiles(raw: unknown): FolderFileItem[] {
  if (!Array.isArray(raw)) return [];
  const clean: FolderFileItem[] = [];
  let totalBytes = 0;
  for (const item of raw.slice(0, 25)) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { path?: unknown; content?: unknown };
    if (typeof obj.path !== 'string' || typeof obj.content !== 'string') continue;
    const path = obj.path.trim().slice(0, 260);
    const content = obj.content.slice(0, 25_000);
    if (!path || content.trim().length < 10) continue;
    if (totalBytes + content.length > 120_000) break;
    totalBytes += content.length;
    clean.push({ path, content });
  }
  return clean;
}

let sharedBackendProbeCache: {
  reachable: boolean;
  status: number | null;
  checkedAt: string;
  checkedAtMs: number;
} | null = null;

async function probePublishedSharedBackend(): Promise<{
  reachable: boolean;
  status: number | null;
  checkedAt: string;
}> {
  const nowMs = Date.now();
  if (sharedBackendProbeCache && nowMs - sharedBackendProbeCache.checkedAtMs < 60_000) {
    return {
      reachable: sharedBackendProbeCache.reachable,
      status: sharedBackendProbeCache.status,
      checkedAt: sharedBackendProbeCache.checkedAt,
    };
  }
  const checkedAt = new Date(nowMs).toISOString();
  try {
    const res = await fetch(`${PUBLISHED_SHARED_BACKEND_URL}/api/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(3000),
    });
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const reachable = res.ok && !ct.includes('text/html');
    sharedBackendProbeCache = { reachable, status: res.status, checkedAt, checkedAtMs: nowMs };
  } catch {
    sharedBackendProbeCache = { reachable: false, status: null, checkedAt, checkedAtMs: nowMs };
  }
  return {
    reachable: sharedBackendProbeCache.reachable,
    status: sharedBackendProbeCache.status,
    checkedAt: sharedBackendProbeCache.checkedAt,
  };
}

export interface RouterContext {
  runtime: 'serverfull' | 'serverless';
  runtimeEnv?: Record<string, unknown>;
}

function buildCorsHeaders(
  request: Request,
  runtimeEnv?: Record<string, unknown>
): Record<string, string> {
  const origin = request.headers.get('origin');
  const headers: Record<string, string> = {
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, Authorization, X-GitHub-Token, X-Session-Token, X-Auth-Token, X-Manual-Generate',
    'Access-Control-Expose-Headers':
      'X-Session-Token, X-Session-Id, X-Runtime-Mode, X-Session-Store, X-Session-Gateway-Id',
  };

  if (!origin) return headers;

  // Always reflect the requesting origin for CORS so GitHub Pages, preview domains, and decentralized mirrors can communicate freely
  headers['Access-Control-Allow-Origin'] = origin;
  headers['Vary'] = 'Origin';

  return headers;
}

function jsonResponse(
  data: unknown,
  status: number,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  });
}

function extractSessionToken(request: Request): string | undefined {
  const explicit = request.headers.get('x-session-token');
  if (explicit) return explicit.trim();
  return undefined;
}

function extractAuthBearerToken(request: Request): string | undefined {
  const explicit = request.headers.get('x-auth-token');
  if (explicit) return explicit.trim();
  const auth = request.headers.get('authorization');
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    return auth.slice(7).trim();
  }
  return undefined;
}

function sanitizeAgentProfile(raw: unknown): CustomAgentProfile | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return undefined;
  }
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 80) : '';
  if (!name) return undefined;

  const rawMode = obj.defaultSourceMode;
  const defaultSourceMode: ScanSourceMode =
    typeof rawMode === 'string' && ALLOWED_MODES.has(rawMode as ScanSourceMode)
      ? (rawMode as ScanSourceMode)
      : 'all';

  const rawDepth = obj.thinkingDepth;
  const thinkingDepth: CustomAgentProfile['thinkingDepth'] =
    rawDepth === 'HIGH' || rawDepth === 'MEDIUM' || rawDepth === 'LOW' ? rawDepth : 'LOW';

  const maxTurnsNum = Number(obj.maxTurns);
  const maxTurns = Number.isFinite(maxTurnsNum)
    ? Math.max(2, Math.min(6, Math.round(maxTurnsNum)))
    : 5;

  const rawTools =
    obj.tools && typeof obj.tools === 'object' && !Array.isArray(obj.tools)
      ? (obj.tools as Record<string, unknown>)
      : {};

  const rawCat = obj.category;
  const category: CustomAgentProfile['category'] =
    rawCat === 'plagiarism' ||
    rawCat === 'cloud-auth' ||
    rawCat === 'license' ||
    rawCat === 'security'
      ? rawCat
      : undefined;

  return {
    id: typeof obj.id === 'string' ? obj.id.slice(0, 64) : 'custom-agent',
    name,
    description: typeof obj.description === 'string' ? obj.description.trim().slice(0, 280) : '',
    systemPrompt: typeof obj.systemPrompt === 'string' ? obj.systemPrompt.trim().slice(0, 2000) : '',
    defaultSourceMode,
    thinkingDepth,
    maxTurns,
    tools: {
      googleSearch: rawTools.googleSearch !== false,
      githubCodeSearch: rawTools.githubCodeSearch !== false,
      githubRepoExplorer: rawTools.githubRepoExplorer !== false,
      rawSourceInspect: rawTools.rawSourceInspect !== false,
    },
    isBuiltin: Boolean(obj.isBuiltin),
    category,
    createdAt: typeof obj.createdAt === 'string' ? obj.createdAt.slice(0, 40) : new Date().toISOString(),
  };
}

/**
 * Single universal Web-Standard Request/Response handler powering BOTH
 * Serverfull (Express) and Serverless (Vercel/Workers/Functions) identically.
 */
export async function handleApiRequest(
  request: Request,
  context: RouterContext
): Promise<Response> {
  const url = new URL(request.url);
  const rawPathname = url.pathname.replace(/\/+$/, '') || '/';
  const strippedServerlessPath = rawPathname.replace(/^\/serverless(?=\/api(?:\/|$))/, '') || '/';
  const gatewayMatch = strippedServerlessPath.match(
    /^\/api\/session-gateway\/([a-zA-Z0-9_-]{8,80})(\/.*)?$/
  );
  const sessionGatewayId = gatewayMatch ? gatewayMatch[1] : undefined;
  const pathname = gatewayMatch
    ? `/api${gatewayMatch[2] && gatewayMatch[2] !== '/' ? gatewayMatch[2] : '/health'}`
    : strippedServerlessPath;

  const corsHeaders = buildCorsHeaders(request, context.runtimeEnv);
  const baseHeaders: Record<string, string> = {
    ...corsHeaders,
    'X-Runtime-Mode': context.runtime,
    'X-Session-Store': getStoreMode(context.runtimeEnv),
    ...(sessionGatewayId ? { 'X-Session-Gateway-Id': sessionGatewayId } : {}),
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: baseHeaders });
  }

  if (request.method === 'GET' && pathname === '/api/health') {
    return jsonResponse(
      {
        ok: true,
        runtime: context.runtime,
        sessionStore: getStoreMode(context.runtimeEnv),
        authStoreMode: getAuthPersistenceMode(context.runtimeEnv),
        geminiConfigured: Boolean(getEnv('GEMINI_API_KEY', context.runtimeEnv)),
        redisConfigured: getStoreMode(context.runtimeEnv) === 'shared-redis',
        serverGithubTokenConfigured: Boolean(getEnv('GITHUB_TOKEN', context.runtimeEnv)),
        capabilities: [
          'scan-agent',
          'scan',
          'agent-chat',
          'github-verify',
          'sessions',
          'auth',
          'oauth',
          'workspace',
          'agent-store',
          'aapps-full-site',
          'targets-search',
          'federation',
        ],
        timestamp: new Date().toISOString(),
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'GET' && pathname === '/api/targets/search') {
    const rawType = url.searchParams.get('type') || 'repository';
    const searchType: 'repository' | 'account' | 'tag' =
      rawType === 'account' || rawType === 'tag' ? rawType : 'repository';
    const q = (url.searchParams.get('q') || '').trim().slice(0, 90);
    if (!q) {
      return jsonResponse({ type: searchType, q: '', hits: [], runtime: context.runtime }, 200, baseHeaders);
    }
    try {
      const storeCatalog = await getPublicStoreCatalog(context.runtimeEnv);
      const hits = await searchTargetsLive({
        type: searchType,
        q,
        githubToken: request.headers.get('x-github-token') || undefined,
        storeCatalog,
      });
      return jsonResponse(
        {
          type: searchType,
          q,
          hits,
          runtime: context.runtime,
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const e = err as { message?: string };
      return jsonResponse(
        { error: e?.message || 'Ziel-Suche fehlgeschlagen.' },
        500,
        baseHeaders
      );
    }
  }

  if (request.method === 'GET' && pathname === '/api/aapps') {
    const storeCatalog = await getPublicStoreCatalog(context.runtimeEnv);
    return jsonResponse(
      {
        siteScope: 'full-site',
        manualGenerationPolicy: 'authenticated-only',
        canonicalModules: CANONICAL_SITE_MODULES,
        aApps: storeCatalog.map((entry) => ({
          id: entry.id,
          name: entry.agent.name,
          ownerDisplayName: entry.authorDisplayName,
          isRfofNetwork: entry.isRfofNetwork,
          aAppManifest: entry.aAppManifest,
        })),
        runtime: context.runtime,
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'GET' && pathname === '/api/ecosystem/stats') {
    const requestedNetwork = normalizeChainNetwork(url.searchParams.get('network'));
    const [chain, evolution, docs, governance, storeCatalog] = await Promise.all([
      getChainLedgerStatus(context.runtimeEnv, requestedNetwork),
      getSystemEvolutionState(context.runtimeEnv),
      getDocsLedgerStatus(context.runtimeEnv),
      getGovernanceCatalog(undefined, context.runtimeEnv),
      getPublicStoreCatalog(context.runtimeEnv),
    ]);

    const categoryMeta: Record<HardcodedModuleEntry['category'], string> = {
      frontend: 'Frontend UI & Charts',
      backend: 'Core Router & Engine',
      'blockchain-pqc': 'PQC-Blockchain & Ledger',
      'security-vault': 'Auth & Secret Vault',
      'serverless-edge': 'Serverless Edge API',
    };

    const catAgg: Record<
      HardcodedModuleEntry['category'],
      { filesCount: number; linesCount: number }
    > = {
      frontend: { filesCount: 0, linesCount: 0 },
      backend: { filesCount: 0, linesCount: 0 },
      'blockchain-pqc': { filesCount: 0, linesCount: 0 },
      'security-vault': { filesCount: 0, linesCount: 0 },
      'serverless-edge': { filesCount: 0, linesCount: 0 },
    };

    for (const mod of docs.inventory.modules) {
      const bucket = catAgg[mod.category];
      if (bucket) {
        bucket.filesCount += 1;
        bucket.linesCount += mod.linesCount;
      }
    }

    const totalLinesSafe = Math.max(1, docs.inventory.totalLines);
    const categoryBreakdown = (
      Object.keys(catAgg) as HardcodedModuleEntry['category'][]
    ).map((category) => ({
      category,
      label: categoryMeta[category],
      filesCount: catAgg[category].filesCount,
      linesCount: catAgg[category].linesCount,
      sharePercent: Math.round((catAgg[category].linesCount / totalLinesSafe) * 1000) / 10,
    }));

    const fusedTimelineSource = await getFusedTimelineBlocks(requestedNetwork, chain.blocks);
    const chainTimeline = fusedTimelineSource.map((b) => ({
      index: b.index,
      timestamp: b.timestamp,
      actionType: b.actionType,
      entityType: b.entityType || 'system-agent',
      pqcStrategy: b.pqcStrategy,
      autonomous: b.actionType === 'SYSTEM_HEARTBEAT' || b.entityType === 'system-agent',
    }));

    const fusionHeights = await getFusionHeights({
      mainnet: chain.peerNetworkSummary?.mainnet.blockHeight ?? chain.blockHeight,
      testnet: chain.peerNetworkSummary?.testnet.blockHeight ?? chain.blockHeight,
    });
    const fusedNetworks = chain.peerNetworkSummary
      ? {
          mainnet: {
            ...chain.peerNetworkSummary.mainnet,
            blockHeight: fusionHeights.mainnet.unifiedGlobalHeight,
          },
          testnet: {
            ...chain.peerNetworkSummary.testnet,
            blockHeight: fusionHeights.testnet.unifiedGlobalHeight,
          },
        }
      : undefined;
    const fusedActiveHeight =
      requestedNetwork === 'testnet'
        ? fusionHeights.testnet.unifiedGlobalHeight
        : fusionHeights.mainnet.unifiedGlobalHeight;

    const pillarLabels: Record<SystemEvolutionPillar, string> = {
      'scanner-forensics': 'Scanner & Forensik',
      'aagent-intelligence': 'aAgent & Chat',
      'pqc-chain-wallet': 'PQC-Chain & Wallet',
      'vault-auth-security': 'Vault & Auth',
      'docs-community-ux': 'Doku & Voting',
    };

    const totalVotesUp = governance.items.reduce((acc, item) => acc + item.votesUp, 0);
    const totalVotesDown = governance.items.reduce((acc, item) => acc + item.votesDown, 0);
    const rfofStoreAgentsCount = storeCatalog.filter((s) => s.isRfofNetwork).length;

    const stats: EcosystemPublicStats = {
      generatedAt: new Date().toISOString(),
      chain: {
        network: chain.network,
        chainId: chain.chainId,
        blockHeight: fusedActiveHeight,
        verified: chain.verified,
        autonomousBlocksCount: chain.analytics?.autonomousBlocksCount ?? 0,
        uniqueWalletsCount: chain.analytics?.uniqueWalletsCount ?? 1,
        uniqueDomainsCount: chain.analytics?.uniqueDomainsCount ?? 1,
        meanHashEntropyBits: chain.analytics?.meanHashEntropyBits ?? 255,
        merkleIntegrityPercent: chain.analytics?.merkleIntegrityPercent ?? 100,
        networks: fusedNetworks,
        byEntity: chain.analytics?.byEntity ?? {
          'system-agent': chain.blockHeight,
          'admin-agent': 0,
          'user-agent': 0,
        },
        byAction: chain.analytics?.byAction ?? {},
        byStrategy: chain.analytics?.byStrategy ?? {
          'hybrid-ml-dsa-87': chain.blockHeight,
          'slh-dsa-sha512': 0,
          'lattice-kyber-seal': 0,
        },
        timeline: chainTimeline,
      },
      evolution: {
        autoEnabled: evolution.autoEnabled,
        intervalSeconds: evolution.intervalSeconds,
        totalCycles: evolution.totalCycles,
        verified: evolution.verified,
        pillarLevels: evolution.pillarLevels,
        pillarLabels,
        recentCycles: evolution.cycles.slice(0, 14).reverse().map((c) => ({
          cycleNumber: c.cycleNumber,
          pillar: c.pillar,
          pillarLabel: c.pillarLabel,
          trigger: c.trigger,
          title: c.title,
          timestamp: c.timestamp,
          linkedChainBlockIndex: c.linkedChainBlockIndex,
          linkedDocsRevision: c.linkedDocsRevision,
          reinforcedCount: c.reinforcedCapabilities.length,
        })),
      },
      docs: {
        verified: docs.verified,
        revisionsCount: docs.revisionsCount,
        totalFiles: docs.inventory.totalFiles,
        totalLines: docs.inventory.totalLines,
        apiRoutesCount: docs.inventory.apiRoutesCount,
        rulesCount: docs.writingMethodology.length,
        categoryBreakdown,
        revisionSeries: docs.history.slice(-14).map((h) => ({
          revision: h.revision,
          timestamp: h.timestamp,
          changedFilesCount: h.changedFiles.length,
          title: h.title,
        })),
      },
      insights: {
        liveCount: governance.liveButtonSites.length,
        votingCount: governance.votingProposals.length,
        rejectedCount: governance.items.filter((i) => i.status === 'rejected').length,
        totalVotesUp,
        totalVotesDown,
        storeAgentsCount: storeCatalog.length,
        rfofStoreAgentsCount,
        communityStoreAgentsCount: storeCatalog.length - rfofStoreAgentsCount,
        topInsights: governance.items.slice(0, 6).map((item) => ({
          id: item.id,
          buttonLabel: item.buttonLabel,
          insightTitle: item.insightTitle,
          status: item.status,
          votesUp: item.votesUp,
          votesDown: item.votesDown,
          quorumTarget: item.quorumTarget,
          editsCount: item.editsHistory.length,
          isAdminOrigin: item.isAdminOrigin,
        })),
      },
    };

    return jsonResponse({ stats, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/auth/register') {
    try {
      const body = (await request.json()) as {
        username?: unknown;
        password?: unknown;
        createSystemWallet?: unknown;
        pqcStrategy?: unknown;
      };
      if (typeof body?.username !== 'string' || typeof body?.password !== 'string') {
        return jsonResponse(
          { error: 'Nutzername und Passwort erforderlich.' },
          400,
          baseHeaders
        );
      }
      const pqcStrategy =
        typeof body.pqcStrategy === 'string' && PQC_STRATEGIES[body.pqcStrategy as PqcStrategyId]
          ? (body.pqcStrategy as PqcStrategyId)
          : undefined;
      const res = await registerUserAccount(body.username, body.password, context.runtimeEnv, {
        createSystemWallet: Boolean(body.createSystemWallet),
        pqcStrategy,
      });
      return jsonResponse(
        {
          user: res.user,
          authToken: res.token,
          expiresAt: res.expiresAt,
          walletAddress: res.walletAddress,
          recoveryPhrase: res.recoveryPhrase,
          runtime: context.runtime,
          authStoreMode: getAuthPersistenceMode(context.runtimeEnv),
        },
        201,
        baseHeaders
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Registrierung fehlgeschlagen.' },
        e?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/auth/wallet/register') {
    try {
      const body = (await request.json().catch(() => ({}))) as {
        walletAddress?: unknown;
        phrase?: unknown;
        generateSystemWallet?: unknown;
        pqcStrategy?: unknown;
      };
      const pqcStrategy =
        typeof body.pqcStrategy === 'string' && PQC_STRATEGIES[body.pqcStrategy as PqcStrategyId]
          ? (body.pqcStrategy as PqcStrategyId)
          : undefined;
      const res = await registerWalletAccount(
        {
          walletAddress: typeof body.walletAddress === 'string' ? body.walletAddress : undefined,
          phrase: typeof body.phrase === 'string' ? body.phrase : undefined,
          generateSystemWallet: Boolean(body.generateSystemWallet),
          pqcStrategy,
        },
        context.runtimeEnv
      );
      return jsonResponse(
        {
          user: res.user,
          authToken: res.token,
          expiresAt: res.expiresAt,
          walletAddress: res.walletAddress,
          recoveryPhrase: res.recoveryPhrase,
          runtime: context.runtime,
          authStoreMode: getAuthPersistenceMode(context.runtimeEnv),
        },
        201,
        baseHeaders
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Wallet-Registrierung fehlgeschlagen.' },
        e?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/auth/wallet/login') {
    try {
      const body = (await request.json()) as { walletAddress?: unknown; phrase?: unknown };
      if (typeof body?.phrase !== 'string' || !body.phrase.trim()) {
        return jsonResponse(
          { error: 'Recovery-Phrase erforderlich.' },
          400,
          baseHeaders
        );
      }
      const res = await loginWalletAccount(
        typeof body.walletAddress === 'string' ? body.walletAddress : '',
        body.phrase,
        context.runtimeEnv
      );
      return jsonResponse(
        {
          user: res.user,
          authToken: res.token,
          expiresAt: res.expiresAt,
          runtime: context.runtime,
          authStoreMode: getAuthPersistenceMode(context.runtimeEnv),
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Wallet-Anmeldung fehlgeschlagen.' },
        e?.statusCode || 401,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/auth/link') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich zum Verknüpfen von Konto & Wallet.' },
        401,
        baseHeaders
      );
    }
    try {
      const body = (await request.json()) as {
        mode?: unknown;
        username?: unknown;
        password?: unknown;
        walletAddress?: unknown;
        phrase?: unknown;
        generateSystemWallet?: unknown;
        pqcStrategy?: unknown;
      };
      const mode = body?.mode === 'wallet' ? 'wallet' : 'credentials';
      const pqcStrategy =
        typeof body.pqcStrategy === 'string' && PQC_STRATEGIES[body.pqcStrategy as PqcStrategyId]
          ? (body.pqcStrategy as PqcStrategyId)
          : undefined;
      const linked = await linkAccountIdentity(
        verified.user.userKey,
        {
          mode,
          username: typeof body.username === 'string' ? body.username : undefined,
          password: typeof body.password === 'string' ? body.password : undefined,
          otherAccountPassword:
            typeof (body as { otherAccountPassword?: unknown }).otherAccountPassword === 'string'
              ? (body as { otherAccountPassword: string }).otherAccountPassword
              : undefined,
          walletAddress: typeof body.walletAddress === 'string' ? body.walletAddress : undefined,
          phrase: typeof body.phrase === 'string' ? body.phrase : undefined,
          generateSystemWallet: Boolean(body.generateSystemWallet),
          pqcStrategy,
        },
        context.runtimeEnv
      );
      return jsonResponse(
        {
          user: linked.user,
          authToken: linked.token,
          expiresAt: linked.expiresAt,
          vault: linked.vault,
          runtime: context.runtime,
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Identitäts-Verknüpfung fehlgeschlagen.' },
        e?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/auth/login') {
    try {
      const body = (await request.json()) as { username?: unknown; password?: unknown };
      if (typeof body?.username !== 'string' || typeof body?.password !== 'string') {
        return jsonResponse(
          { error: 'Nutzername und Passwort erforderlich.' },
          400,
          baseHeaders
        );
      }
      const res = await loginUserAccount(body.username, body.password, context.runtimeEnv);
      return jsonResponse(
        {
          user: res.user,
          authToken: res.token,
          expiresAt: res.expiresAt,
          runtime: context.runtime,
          authStoreMode: getAuthPersistenceMode(context.runtimeEnv),
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Anmeldung fehlgeschlagen.' },
        e?.statusCode || 401,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/auth/logout') {
    await revokeAuthToken(extractAuthBearerToken(request), context.runtimeEnv);
    return jsonResponse({ ok: true, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'GET' && pathname === '/api/auth/me') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        {
          authenticated: false,
          code: verified.reason,
          error:
            verified.reason === 'RECOVERY_AUTO_LOGOUT'
              ? 'Dein Zweit-Account wurde automatisch abgemeldet, da dein Haupt-Account mit dem Einmal-Code angemeldet wurde.'
              : 'Nicht angemeldet.',
        },
        401,
        baseHeaders
      );
    }
    return jsonResponse(
      {
        authenticated: true,
        user: verified.user,
        scope: verified.scope,
        runtime: context.runtime,
        authStoreMode: getAuthPersistenceMode(context.runtimeEnv),
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'POST' && pathname === '/api/auth/recovery/setup') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        {
          error: 'Anmeldung erforderlich zum Einrichten des Zweit-Accounts.',
          code: verified.reason,
        },
        401,
        baseHeaders
      );
    }
    try {
      const body = (await request.json().catch(() => ({}))) as {
        mode?: unknown;
        username?: unknown;
        password?: unknown;
      };
      const mode = body.mode === 'link' ? 'link' : 'create';
      const username = typeof body.username === 'string' ? body.username : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const res = await setupRecoveryAccount(
        verified.user.userKey,
        { mode, username, password },
        context.runtimeEnv
      );
      return jsonResponse(
        {
          user: res.user,
          recoveryAccount: res.recoveryAccount,
          runtime: context.runtime,
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Zweit-Account konnte nicht eingerichtet werden.' },
        e?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/auth/recovery/request') {
    try {
      const body = (await request.json().catch(() => ({}))) as { username?: unknown };
      if (typeof body.username !== 'string' || !body.username.trim()) {
        return jsonResponse(
          { error: 'Bitte gib den Nutzernamen deines Hauptkontos ein.' },
          400,
          baseHeaders
        );
      }
      const res = await requestPasswordRecoveryCode(body.username, context.runtimeEnv);
      return jsonResponse({ ...res, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Einmal-Code konnte nicht angefordert werden.' },
        e?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/auth/recovery/verify') {
    try {
      const body = (await request.json().catch(() => ({}))) as {
        username?: unknown;
        code?: unknown;
        newPassword?: unknown;
      };
      if (typeof body.username !== 'string' || typeof body.code !== 'string') {
        return jsonResponse(
          { error: 'Nutzername und Einmal-Code sind erforderlich.' },
          400,
          baseHeaders
        );
      }
      const res = await verifyPasswordRecoveryCode(
        {
          username: body.username,
          code: body.code,
          newPassword: typeof body.newPassword === 'string' ? body.newPassword : undefined,
        },
        context.runtimeEnv
      );
      return jsonResponse(
        {
          user: res.user,
          authToken: res.token,
          expiresAt: res.expiresAt,
          revokedSecondaryUserKey: res.revokedSecondaryUserKey,
          runtime: context.runtime,
          authStoreMode: getAuthPersistenceMode(context.runtimeEnv),
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Einmal-Code ungültig oder abgelaufen.' },
        e?.statusCode || 401,
        baseHeaders
      );
    }
  }

  if (request.method === 'GET' && pathname === '/api/auth/recovery/inbox') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        {
          code: verified.reason,
          error:
            verified.reason === 'RECOVERY_AUTO_LOGOUT'
              ? 'Dein Zweit-Account wurde automatisch abgemeldet, da dein Haupt-Account mit dem Einmal-Code angemeldet wurde.'
              : 'Anmeldung erforderlich.',
        },
        401,
        baseHeaders
      );
    }
    const messages = await getRecoveryInboxMessages(verified.user.userKey, context.runtimeEnv);
    return jsonResponse({ messages, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/auth/recovery/inbox/dismiss') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse({ code: verified.reason, error: 'Anmeldung erforderlich.' }, 401, baseHeaders);
    }
    const body = (await request.json().catch(() => ({}))) as { messageId?: unknown };
    if (typeof body.messageId !== 'string' || !body.messageId.trim()) {
      return jsonResponse({ error: 'messageId erforderlich.' }, 400, baseHeaders);
    }
    await dismissRecoveryInboxMessage(verified.user.userKey, body.messageId, context.runtimeEnv);
    const messages = await getRecoveryInboxMessages(verified.user.userKey, context.runtimeEnv);
    return jsonResponse({ messages, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/auth/password/update') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse({ code: verified.reason, error: 'Anmeldung erforderlich.' }, 401, baseHeaders);
    }
    try {
      const body = (await request.json().catch(() => ({}))) as {
        target?: unknown;
        targetUserKey?: unknown;
        newPassword?: unknown;
        otherAccountPassword?: unknown;
      };
      if (typeof body.newPassword !== 'string') {
        return jsonResponse({ error: 'Neues Passwort erforderlich.' }, 400, baseHeaders);
      }
      const target = body.target === 'partner' ? 'partner' : 'self';
      const res = await updateAccountPassword(
        verified.user.userKey,
        {
          target,
          targetUserKey: typeof body.targetUserKey === 'string' ? body.targetUserKey : undefined,
          newPassword: body.newPassword,
          otherAccountPassword:
            typeof body.otherAccountPassword === 'string' ? body.otherAccountPassword : undefined,
        },
        context.runtimeEnv
      );
      return jsonResponse(
        { user: res.user, vault: res.vault, runtime: context.runtime },
        200,
        { ...baseHeaders, 'Cache-Control': 'no-store' }
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Passwort konnte nicht aktualisiert werden.' },
        e?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/oauth/token') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Gültiger Benutzer-Login erforderlich für OAuth-Token.' },
        401,
        baseHeaders
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      clientId?: unknown;
      scope?: unknown;
    };
    const requestedClientId =
      typeof body?.clientId === 'string' && body.clientId.trim()
        ? body.clientId.trim().slice(0, 80)
        : 'codetrace-agent-center';
    const workspace = await getUserWorkspace(verified.user.userKey, context.runtimeEnv);
    const ownsClient =
      requestedClientId === 'codetrace-agent-center' ||
      workspace.oauthClients.some((c) => c.clientId === requestedClientId);
    if (!ownsClient) {
      return jsonResponse(
        { error: 'OAuth Client ID gehört nicht zu deinem Konto.' },
        403,
        baseHeaders
      );
    }
    const scope =
      typeof body?.scope === 'string' && body.scope.trim()
        ? body.scope.trim().slice(0, 120)
        : 'agent:run store:publish';
    const issued = await issueAuthBearerToken(
      verified.user,
      { clientId: requestedClientId, scope, ttlSeconds: 3600 },
      context.runtimeEnv
    );
    return jsonResponse(
      {
        token_type: 'Bearer',
        access_token: issued.token,
        expires_in: 3600,
        expiresAt: issued.expiresAt,
        scope,
        clientId: requestedClientId,
        runtime: context.runtime,
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'GET' && pathname === '/api/user/vault') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich für Settings-Tresor.' },
        401,
        baseHeaders
      );
    }
    try {
      const vault = await getAccountVault(verified.user.userKey, context.runtimeEnv);
      return jsonResponse(
        {
          vault,
          runtime: context.runtime,
        },
        200,
        { ...baseHeaders, 'Cache-Control': 'no-store' }
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Tresor konnte nicht entschlüsselt werden.' },
        e?.statusCode || 500,
        baseHeaders
      );
    }
  }

  if (request.method === 'GET' && pathname === '/api/chain') {
    const network = normalizeChainNetwork(url.searchParams.get('network'));
    const status = await getChainLedgerStatus(context.runtimeEnv, network);
    return jsonResponse(
      {
        ...status,
        runtime: context.runtime,
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'POST' && pathname === '/api/chain/strategy') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich zum Ändern der PQC-Strategie.' },
        401,
        baseHeaders
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      pqcStrategy?: unknown;
      network?: unknown;
    };
    if (
      typeof body.pqcStrategy !== 'string' ||
      !PQC_STRATEGIES[body.pqcStrategy as PqcStrategyId]
    ) {
      return jsonResponse({ error: 'Ungültige Post-Quantum-Strategie.' }, 400, baseHeaders);
    }
    const network = normalizeChainNetwork(body.network ?? url.searchParams.get('network'));
    const user = await updateAccountPqcStrategy(
      verified.user.userKey,
      body.pqcStrategy as PqcStrategyId,
      context.runtimeEnv
    );
    const chain = await getChainLedgerStatus(context.runtimeEnv, network);
    return jsonResponse({ user, chain, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/chain/anchor') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich zum Verankern eines Blocks.' },
        401,
        baseHeaders
      );
    }
    const body = (await request.json().catch(() => ({}))) as {
      network?: unknown;
      actionType?: unknown;
      summary?: unknown;
      payload?: unknown;
      pqcStrategy?: unknown;
    };
    const network = normalizeChainNetwork(body.network ?? url.searchParams.get('network'));
    const allowedAction: ChainActionType =
      body.actionType === 'CODETRACE_AUDIT' ||
      body.actionType === 'STORE_DEPLOY' ||
      body.actionType === 'WALLET_EXT_SYNC' ||
      body.actionType === 'CHAT_AUDIT'
        ? body.actionType
        : 'SETTINGS_ANCHOR';
    const strategy: PqcStrategyId =
      typeof body.pqcStrategy === 'string' && PQC_STRATEGIES[body.pqcStrategy as PqcStrategyId]
        ? (body.pqcStrategy as PqcStrategyId)
        : verified.user.pqcStrategy || 'hybrid-ml-dsa-87';

    const entityType: AgentEntityType =
      verified.user.isRfofNetwork || verified.user.role === 'owner'
        ? 'admin-agent'
        : 'user-agent';
    const baseDomain =
      verified.user.agentDomain ||
      toAiAgentDomain(verified.user.username || verified.user.displayName, verified.user.walletAddress, entityType);
    const agentDomain = toNetworkDomain(baseDomain, network);

    const block = await appendBlockchainBlock(
      {
        network,
        actionType: allowedAction,
        actorDisplayName: verified.user.displayName,
        walletAddress: verified.user.walletAddress,
        entityType,
        agentDomain,
        pqcStrategy: strategy,
        payload: {
          ...(typeof body.payload === 'object' && body.payload !== null ? body.payload : {}),
          network,
          anchoredAt: new Date().toISOString(),
        },
        summary:
          typeof body.summary === 'string' && body.summary.trim()
            ? body.summary.trim().slice(0, 180)
            : `${network === 'testnet' ? 'Testnet Sandbox' : 'Mainnet'} PQC-Check durch ${agentDomain}`,
      },
      context.runtimeEnv
    );
    const chain = await getChainLedgerStatus(context.runtimeEnv, network);
    return jsonResponse({ block, chain, runtime: context.runtime }, 201, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/chain/testnet/faucet') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich für den Testnet Sandbox-Faucet.' },
        401,
        baseHeaders
      );
    }
    const entityType: AgentEntityType =
      verified.user.isRfofNetwork || verified.user.role === 'owner'
        ? 'admin-agent'
        : 'user-agent';
    const baseDomain =
      verified.user.agentDomain ||
      toAiAgentDomain(verified.user.username || verified.user.displayName, verified.user.walletAddress, entityType);
    const testDomain = toNetworkDomain(baseDomain, 'testnet');
    const strategy: PqcStrategyId = verified.user.pqcStrategy || 'hybrid-ml-dsa-87';

    const block = await appendBlockchainBlock(
      {
        network: 'testnet',
        actionType: 'WALLET_EXT_SYNC',
        actorDisplayName: verified.user.displayName,
        walletAddress: verified.user.walletAddress,
        entityType,
        agentDomain: testDomain,
        pqcStrategy: strategy,
        payload: {
          network: 'testnet',
          faucetRun: true,
          sandboxCredit: '1000 tCT',
          isolatedFromMainnet: true,
        },
        summary: `Testnet Faucet & Sandbox-Sync für ${testDomain} (1000 tCT Test-Einheiten · isoliert vom Mainnet)`,
      },
      context.runtimeEnv
    );
    const chain = await getChainLedgerStatus(context.runtimeEnv, 'testnet');
    return jsonResponse({ block, chain, runtime: context.runtime }, 201, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/aagent/chat') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    let body: {
      message?: unknown;
      focusMode?: unknown;
      history?: unknown;
      workspaceSummary?: unknown;
    };
    try {
      body = (await request.json()) as {
        message?: unknown;
        focusMode?: unknown;
        history?: unknown;
        workspaceSummary?: unknown;
      };
    } catch {
      return jsonResponse({ error: 'Ungültiger JSON-Body.' }, 400, baseHeaders);
    }
    const msg = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!msg) {
      return jsonResponse({ error: 'Nachricht darf nicht leer sein.' }, 400, baseHeaders);
    }

    const authUser = verified.valid && verified.user ? verified.user : null;
    const entityType: AgentEntityType = authUser
      ? authUser.isRfofNetwork || authUser.role === 'owner'
        ? 'admin-agent'
        : 'user-agent'
      : 'system-agent';
    const actorDisplayName = authUser ? authUser.displayName : 'CodeTrace Gast';
    const actorDomain = authUser
      ? authUser.agentDomain ||
        toAiAgentDomain(authUser.username || authUser.displayName, authUser.walletAddress, entityType)
      : 'gast.ai.agent';

    const [chain, testnetChain, gwIndex, gwPage] = await Promise.all([
      getChainLedgerStatus(context.runtimeEnv, 'mainnet'),
      getChainLedgerStatus(context.runtimeEnv, 'testnet'),
      getGatewayArchiveIndex(),
      readGatewayArchivePage({ offset: 0, limit: 25 }),
    ]);
    const fusionHeights = await getFusionHeights({
      mainnet: chain.blockHeight,
      testnet: testnetChain.blockHeight,
    });
    const unifiedHeight = fusionHeights.mainnet.unifiedGlobalHeight;
    const allGateways = gwPage.items;
    const gatewayRegistrySummary = [
      buildAAgentGatewayAuditSummary(allGateways, unifiedHeight),
      `Unbegrenztes Endlos-Archiv: ${gwIndex.totalCount} Links gesamt in ${gwIndex.segmentsCount} Monats-Segmenten (kein Limit).`,
      gwIndex.oldestEntry
        ? `Allerältester gespeicherter Link: ${gwIndex.oldestEntry.sessionId} (${gwIndex.oldestEntry.createdAt})`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    const cleanHistory = Array.isArray(body?.history)
      ? body.history.slice(-12).flatMap((h) => {
          if (!h || typeof h !== 'object') return [];
          const hObj = h as Record<string, unknown>;
          if (typeof hObj.text !== 'string' || !hObj.text.trim()) return [];
          return [
            {
              role: hObj.role === 'aagent' ? ('aagent' as const) : ('user' as const),
              text: hObj.text.slice(0, 2500),
            },
          ];
        })
      : [];

    const reply = await runAAgentGeneralChat({
      message: msg,
      focusMode: typeof body?.focusMode === 'string' ? body.focusMode : 'general',
      history: cleanHistory,
      actorDisplayName,
      actorDomain,
      entityType,
      walletAddress: authUser?.walletAddress,
      blockHeight: unifiedHeight,
      pqcStrategy: authUser?.pqcStrategy || 'hybrid-ml-dsa-87',
      workspaceSummary:
        typeof body?.workspaceSummary === 'string' ? body.workspaceSummary : undefined,
      gatewayRegistrySummary,
      gatewayCount: gwIndex.totalCount,
    });

    return jsonResponse(
      {
        answer: reply.answer,
        usedGemini: reply.usedGemini,
        entityType,
        actorDomain,
        blockHeight: unifiedHeight,
        gatewayCount: gwIndex.totalCount,
        unlimitedArchive: true,
        gatewaySegmentsCount: gwIndex.segmentsCount,
        gatewayExtensionDomain: AAGENT_SYSTEM_GATEWAY_EXTENSION.extensionDomain,
        runtime: context.runtime,
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'GET' && pathname === '/api/aagent/gateways') {
    try {
      const offsetParam = Number(url.searchParams.get('offset') ?? '0');
      const limitParam = Number(url.searchParams.get('limit') ?? '50');
      const segmentParam = url.searchParams.get('segment')?.trim() || undefined;
      const [page, maskedIdentity, mainChain, testChain] = await Promise.all([
        readGatewayArchivePage({
          offset: Number.isFinite(offsetParam) ? offsetParam : 0,
          limit: Number.isFinite(limitParam) ? limitParam : 50,
          segmentKey: segmentParam,
        }),
        getMaskedRuntimeIdentity(context.runtimeEnv),
        getChainLedgerStatus(context.runtimeEnv, 'mainnet'),
        getChainLedgerStatus(context.runtimeEnv, 'testnet'),
      ]);
      const fusionHeights = await getFusionHeights({
        mainnet: mainChain.blockHeight,
        testnet: testChain.blockHeight,
      });
      return jsonResponse(
        {
          extension: AAGENT_SYSTEM_GATEWAY_EXTENSION,
          unlimited: true,
          totalCount: page.totalCount,
          offset: page.offset,
          limit: page.limit,
          hasMore: page.hasMore,
          segmentsCount: page.segmentsCount,
          segments: page.segments,
          gateways: page.items,
          maskedVaultId: maskedIdentity.vaultId,
          rawSecretsExposed: false,
          accountBindings: maskedIdentity.accountBindings,
          chainHeights: {
            mainnetUnified: fusionHeights.mainnet.unifiedGlobalHeight,
            testnetUnified: fusionHeights.testnet.unifiedGlobalHeight,
            mainnetLive: mainChain.blockHeight,
            testnetLive: testChain.blockHeight,
          },
          runtime: context.runtime,
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'aAgent Gateway-History konnte nicht geladen werden.';
      return jsonResponse({ error: msg }, 500, baseHeaders);
    }
  }

  if (request.method === 'GET' && pathname === '/api/docs/ledger') {
    const docs = await getDocsLedgerStatus(context.runtimeEnv);
    return jsonResponse({ docs, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/docs/expand') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    let body: { focusTopic?: unknown } = {};
    try {
      body = (await request.json()) as { focusTopic?: unknown };
    } catch {
      body = {};
    }
    const focusTopic =
      typeof body?.focusTopic === 'string' ? body.focusTopic.trim().slice(0, 240) : undefined;

    const current = await getDocsLedgerStatus(context.runtimeEnv);
    const nextRevision = current.history.length;
    const authUser = verified.valid && verified.user ? verified.user : null;
    const authorDomain = authUser
      ? authUser.agentDomain || toAiAgentDomain(authUser.username || authUser.displayName, authUser.walletAddress)
      : SYSTEM_AGENT_DOMAIN;

    const topModulesSummary = current.inventory.modules
      .slice(0, 14)
      .map((m) => `- ${m.path} (${m.linesCount} Z., ${m.category}): ${m.purpose}`)
      .join('\n');

    const existingRulesSummary = current.writingMethodology
      .map((r) => `- ${r.title}: ${r.principle}`)
      .join('\n');

    const analysis = await runDocsExpansionAnalysis({
      nextRevision,
      codebaseFingerprint: current.inventory.codebaseFingerprint,
      totalFiles: current.inventory.totalFiles,
      totalLines: current.inventory.totalLines,
      apiRoutesCount: current.inventory.apiRoutesCount,
      changedFiles: current.pendingChangedFiles,
      topModulesSummary,
      existingRulesSummary,
      focusTopic,
      authorDomain,
    });

    const docs = await appendDocumentationRevision(
      {
        title: analysis.title,
        summary: analysis.summary,
        methodologyNote: analysis.methodologyNote,
        authorAgent: authorDomain,
        changedFiles:
          current.pendingChangedFiles.length > 0
            ? current.pendingChangedFiles
            : current.inventory.modules.slice(0, 6).map((m) => m.path),
        inventory: current.inventory,
        newWritingRule: analysis.newWritingRule,
      },
      context.runtimeEnv
    );

    return jsonResponse(
      {
        docs,
        usedGemini: analysis.usedGemini,
        runtime: context.runtime,
      },
      201,
      baseHeaders
    );
  }

  if (request.method === 'GET' && pathname === '/api/community/governance') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    const catalog = await getGovernanceCatalog(
      verified.valid && verified.user ? verified.user.userKey : undefined,
      context.runtimeEnv
    );
    return jsonResponse({ catalog, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/community/proposals') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Bitte melde dich an, um eine Button-Site oder einen Voting-Vorschlag einzureichen.' },
        401,
        baseHeaders
      );
    }
    let body: {
      buttonLabel?: unknown;
      insightTitle?: unknown;
      insightBody?: unknown;
      createdFromChatMessage?: unknown;
    };
    try {
      body = (await request.json()) as {
        buttonLabel?: unknown;
        insightTitle?: unknown;
        insightBody?: unknown;
        createdFromChatMessage?: unknown;
      };
    } catch {
      return jsonResponse({ error: 'Ungültiger JSON-Body.' }, 400, baseHeaders);
    }
    try {
      const res = await createButtonSiteOrProposal(
        {
          user: verified.user,
          buttonLabel: typeof body.buttonLabel === 'string' ? body.buttonLabel : '',
          insightTitle: typeof body.insightTitle === 'string' ? body.insightTitle : '',
          insightBody: typeof body.insightBody === 'string' ? body.insightBody : '',
          createdFromChatMessage:
            typeof body.createdFromChatMessage === 'string' ? body.createdFromChatMessage : undefined,
        },
        context.runtimeEnv
      );
      return jsonResponse({ ...res, runtime: context.runtime }, 201, baseHeaders);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse({ error: e.message || 'Vorschlag fehlgeschlagen.' }, e.statusCode || 400, baseHeaders);
    }
  }

  const proposalEditMatch = /^\/api\/community\/proposals\/([^/]+)$/.exec(pathname);
  if (request.method === 'PATCH' && proposalEditMatch) {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse({ error: 'Anmeldung erforderlich.' }, 401, baseHeaders);
    }
    let body: {
      buttonLabel?: unknown;
      insightTitle?: unknown;
      insightBody?: unknown;
      editNote?: unknown;
    };
    try {
      body = (await request.json()) as {
        buttonLabel?: unknown;
        insightTitle?: unknown;
        insightBody?: unknown;
        editNote?: unknown;
      };
    } catch {
      return jsonResponse({ error: 'Ungültiger JSON-Body.' }, 400, baseHeaders);
    }
    try {
      const res = await updateAdminButtonSite(
        {
          user: verified.user,
          itemId: decodeURIComponent(proposalEditMatch[1]),
          buttonLabel: typeof body.buttonLabel === 'string' ? body.buttonLabel : '',
          insightTitle: typeof body.insightTitle === 'string' ? body.insightTitle : '',
          insightBody: typeof body.insightBody === 'string' ? body.insightBody : '',
          editNote: typeof body.editNote === 'string' ? body.editNote : undefined,
        },
        context.runtimeEnv
      );
      return jsonResponse({ ...res, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse({ error: e.message || 'Aktualisierung fehlgeschlagen.' }, e.statusCode || 403, baseHeaders);
    }
  }

  const proposalVoteMatch = /^\/api\/community\/proposals\/([^/]+)\/vote$/.exec(pathname);
  if (request.method === 'POST' && proposalVoteMatch) {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Zum Abstimmen und XP-Sammeln bitte oben anmelden.' },
        401,
        baseHeaders
      );
    }
    let body: { direction?: unknown };
    try {
      body = (await request.json()) as { direction?: unknown };
    } catch {
      body = {};
    }
    const direction = body.direction === 'down' ? 'down' : 'up';
    try {
      const res = await voteOnProposal(
        {
          user: verified.user,
          itemId: decodeURIComponent(proposalVoteMatch[1]),
          direction,
        },
        context.runtimeEnv
      );
      return jsonResponse({ ...res, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse({ error: e.message || 'Abstimmung fehlgeschlagen.' }, e.statusCode || 400, baseHeaders);
    }
  }

  const proposalDecideMatch = /^\/api\/community\/proposals\/([^/]+)\/decide$/.exec(pathname);
  if (request.method === 'POST' && proposalDecideMatch) {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse({ error: 'Anmeldung erforderlich.' }, 401, baseHeaders);
    }
    let body: { decision?: unknown };
    try {
      body = (await request.json()) as { decision?: unknown };
    } catch {
      return jsonResponse({ error: 'Ungültiger JSON-Body.' }, 400, baseHeaders);
    }
    const decision = body.decision === 'rejected' ? 'rejected' : 'approved';
    try {
      const res = await decideProposalAsAdmin(
        {
          user: verified.user,
          itemId: decodeURIComponent(proposalDecideMatch[1]),
          decision,
        },
        context.runtimeEnv
      );
      return jsonResponse({ ...res, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse({ error: e.message || 'Entscheidung fehlgeschlagen.' }, e.statusCode || 403, baseHeaders);
    }
  }

  if (request.method === 'GET' && pathname === '/api/system/evolution') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich, um den 24/7 Evolutions-Status einzusehen.' },
        401,
        baseHeaders
      );
    }
    const evolution = await getSystemEvolutionState(context.runtimeEnv);
    return jsonResponse({ evolution, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/system/evolution/tick') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich, um ein Selbst-Upgrade anzustoßen.' },
        401,
        baseHeaders
      );
    }
    let body: { focusOverride?: unknown };
    try {
      body = (await request.json()) as { focusOverride?: unknown };
    } catch {
      body = {};
    }
    const allowedFocus = new Set([
      'all',
      'scanner-forensics',
      'aagent-intelligence',
      'pqc-chain-wallet',
      'vault-auth-security',
      'docs-community-ux',
    ]);
    const focusOverride =
      typeof body.focusOverride === 'string' && allowedFocus.has(body.focusOverride)
        ? (body.focusOverride as
            | 'all'
            | 'scanner-forensics'
            | 'aagent-intelligence'
            | 'pqc-chain-wallet'
            | 'vault-auth-security'
            | 'docs-community-ux')
        : undefined;

    const result = await runSystemSelfUpgradeCycle(
      {
        trigger: 'manual-upgrade',
        focusOverride,
        force: true,
      },
      context.runtimeEnv
    );
    return jsonResponse(
      {
        evolution: result.state,
        createdCycle: result.createdCycle,
        runtime: context.runtime,
      },
      201,
      baseHeaders
    );
  }

  if (request.method === 'PATCH' && pathname === '/api/system/evolution/settings') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse({ error: 'Anmeldung erforderlich.' }, 401, baseHeaders);
    }
    if (!isAdminAccount(verified.user)) {
      return jsonResponse(
        { error: 'Nur der Admin (@RFOF-NETWORK) darf den 24/7 Auto-Upgrade-Modus global umstellen.' },
        403,
        baseHeaders
      );
    }
    let body: { autoEnabled?: unknown; focusPreference?: unknown };
    try {
      body = (await request.json()) as { autoEnabled?: unknown; focusPreference?: unknown };
    } catch {
      return jsonResponse({ error: 'Ungültiger JSON-Body.' }, 400, baseHeaders);
    }
    const allowedFocus = new Set([
      'all',
      'scanner-forensics',
      'aagent-intelligence',
      'pqc-chain-wallet',
      'vault-auth-security',
      'docs-community-ux',
    ]);
    const evolution = await updateSystemEvolutionSettings(
      {
        autoEnabled: typeof body.autoEnabled === 'boolean' ? body.autoEnabled : undefined,
        focusPreference:
          typeof body.focusPreference === 'string' && allowedFocus.has(body.focusPreference)
            ? (body.focusPreference as
                | 'all'
                | 'scanner-forensics'
                | 'aagent-intelligence'
                | 'pqc-chain-wallet'
                | 'vault-auth-security'
                | 'docs-community-ux')
            : undefined,
      },
      context.runtimeEnv
    );
    return jsonResponse({ evolution, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'GET' && pathname === '/api/user/workspace') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich für persönlichen Bereich.' },
        401,
        baseHeaders
      );
    }
    const workspace = await getUserWorkspace(verified.user.userKey, context.runtimeEnv);
    return jsonResponse(
      {
        workspace,
        user: verified.user,
        runtime: context.runtime,
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'PUT' && pathname === '/api/user/workspace') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich zum Speichern.' },
        401,
        baseHeaders
      );
    }
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Ungültiger JSON-Body.' }, 400, baseHeaders);
    }
    const workspace = await saveUserWorkspace(
      verified.user,
      body,
      sanitizeAgentProfile,
      context.runtimeEnv
    );
    return jsonResponse(
      {
        workspace,
        runtime: context.runtime,
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'GET' && pathname === '/api/store/agents') {
    const items = await getPublicStoreCatalog(context.runtimeEnv);
    return jsonResponse(
      {
        items,
        runtime: context.runtime,
      },
      200,
      baseHeaders
    );
  }

  if (request.method === 'POST' && pathname === '/api/store/agents') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Bitte melde dich zuerst an, um Agenten im Store zu deployen.' },
        401,
        baseHeaders
      );
    }
    let body: { agent?: unknown };
    try {
      body = (await request.json()) as { agent?: unknown };
    } catch {
      return jsonResponse({ error: 'Ungültiger JSON-Body.' }, 400, baseHeaders);
    }
    const cleanAgent = sanitizeAgentProfile(body?.agent ?? body);
    if (!cleanAgent) {
      return jsonResponse({ error: 'Ungültige Agent-Konfiguration.' }, 400, baseHeaders);
    }
    try {
      const deployed = await deployAgentToStore(
        verified.user,
        cleanAgent,
        context.runtimeEnv
      );
      return jsonResponse(
        {
          item: deployed,
          runtime: context.runtime,
        },
        201,
        baseHeaders
      );
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Deployment in den Agent Store fehlgeschlagen.' },
        e?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'DELETE' && pathname.startsWith('/api/store/agents/')) {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse({ error: 'Anmeldung erforderlich.' }, 401, baseHeaders);
    }
    const storeId = decodeURIComponent(pathname.slice('/api/store/agents/'.length)).trim();
    if (!storeId) {
      return jsonResponse({ error: 'Store-Agent-ID fehlt.' }, 400, baseHeaders);
    }
    try {
      await removeAgentFromStore(verified.user, storeId, context.runtimeEnv);
      return jsonResponse({ ok: true, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const e = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: e?.message || 'Löschen fehlgeschlagen.' },
        e?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'GET' && pathname === '/api/sessions/urls') {
    const backendUrlHistory = await getSessionBackendUrlHistory(context.runtimeEnv);
    return jsonResponse(
      {
        runtime: context.runtime,
        backendUrlHistory,
        active: backendUrlHistory.find((entry) => entry.active) ?? backendUrlHistory[0] ?? null,
      },
      200,
      baseHeaders
    );
  }

  if (
    (request.method === 'GET' || request.method === 'POST') &&
    pathname === '/api/sessions'
  ) {
    const isManualGenerate =
      request.headers.get('x-manual-generate') === 'true' ||
      url.searchParams.get('manual') === '1';
    if (isManualGenerate) {
      const verified = await verifyAuthBearerToken(
        extractAuthBearerToken(request),
        context.runtimeEnv
      );
      if (!verified.valid || !verified.user) {
        return jsonResponse(
          {
            error:
              'Manuelles Generieren einer neuen API-Session ist nur im eingeloggten Zustand möglich.',
          },
          401,
          baseHeaders
        );
      }
    }

    const existingToken = extractSessionToken(request);
    const { session, issued } = await createOrResumeSession(
      existingToken,
      context.runtime,
      context.runtimeEnv
    );
    const gatewayUrls = buildSessionGatewayUrls(url.origin, issued.sessionId);
    const backendUrlHistory = await recordSessionBackendUrl(
      {
        sessionId: issued.sessionId,
        backendUrl: gatewayUrls.backendUrl,
        serverlessBackendUrl: gatewayUrls.serverlessBackendUrl,
        gatewayPath: gatewayUrls.gatewayPath,
        runtime: context.runtime,
        createdAt: session.createdAt,
      },
      context.runtimeEnv
    );
    void registerEcoLinkExtension(
      {
        origin: request.headers.get('origin') || url.origin,
        gatewayPath: gatewayUrls.gatewayPath,
        runtime: context.runtime,
        entryChannel: 'session-gateway',
        sessionId: issued.sessionId,
      },
      context.runtimeEnv
    ).catch(() => {});

    return jsonResponse(
      {
        ...issued,
        ...gatewayUrls,
        backendUrlHistory,
        runtime: context.runtime,
        session: {
          sessionId: session.sessionId,
          runtimeOrigin: session.runtimeOrigin,
          updatedAt: session.updatedAt,
          hasLastScan: Boolean(session.lastScan),
          lastScan: session.lastScan ?? null,
          chatHistory: session.chatHistory,
        },
      },
      200,
      {
        ...baseHeaders,
        'X-Session-Id': issued.sessionId,
        'X-Session-Token': issued.sessionToken,
        'X-Session-Gateway-Id': issued.sessionId,
      }
    );
  }

  if (request.method === 'POST' && pathname === '/api/github/verify') {
    const tokenHeader = request.headers.get('x-github-token') || '';
    const result = await verifyGithubToken(tokenHeader);
    return jsonResponse(result, result.valid ? 200 : 401, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/scan-agent') {
    let body: {
      code?: unknown;
      language?: unknown;
      sourceMode?: unknown;
      agentProfile?: unknown;
      targetType?: unknown;
      targetQuery?: unknown;
      folderFiles?: unknown;
    };
    try {
      body = (await request.json()) as {
        code?: unknown;
        language?: unknown;
        sourceMode?: unknown;
        agentProfile?: unknown;
        targetType?: unknown;
        targetQuery?: unknown;
        folderFiles?: unknown;
      };
    } catch {
      return jsonResponse({ error: 'Ungültiger JSON-Body.' }, 400, baseHeaders);
    }

    const targetType: ScanTargetType =
      typeof body?.targetType === 'string' && ALLOWED_TARGET_TYPES.has(body.targetType as ScanTargetType)
        ? (body.targetType as ScanTargetType)
        : 'code';
    const targetQuery = typeof body?.targetQuery === 'string' ? body.targetQuery.trim().slice(0, 180) : '';
    const folderFiles = sanitizeFolderFiles(body?.folderFiles);
    const rawCode = typeof body?.code === 'string' ? body.code : '';

    if (targetType === 'code' && rawCode.trim().length < 15) {
      return jsonResponse(
        { error: 'Bitte gib mindestens 15 Zeichen Code ein.' },
        400,
        baseHeaders
      );
    }
    if (targetType === 'folder' && folderFiles.length === 0 && rawCode.trim().length < 15) {
      return jsonResponse(
        { error: 'Bitte wähle einen Ordner mit mindestens einer verwertbaren Quelldatei.' },
        400,
        baseHeaders
      );
    }
    if (
      (targetType === 'repository' || targetType === 'account' || targetType === 'tag') &&
      targetQuery.length < 2
    ) {
      return jsonResponse(
        { error: 'Bitte gib ein gültiges Ziel (Repository, @Username oder Tag-Name) ein.' },
        400,
        baseHeaders
      );
    }
    if (rawCode.trim().length > 15_000) {
      return jsonResponse(
        { error: 'Code-Snippet darf maximal 15.000 Zeichen lang sein.' },
        400,
        baseHeaders
      );
    }

    const language: LanguageOption =
      typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as LanguageOption)
        ? (body.language as LanguageOption)
        : 'auto';

    const sourceMode: ScanSourceMode =
      typeof body.sourceMode === 'string' && ALLOWED_MODES.has(body.sourceMode as ScanSourceMode)
        ? (body.sourceMode as ScanSourceMode)
        : 'all';

    const agentProfile = sanitizeAgentProfile(body.agentProfile);
    const userGithubToken = request.headers.get('x-github-token') || undefined;
    const { session, issued } = await createOrResumeSession(
      extractSessionToken(request),
      context.runtime,
      context.runtimeEnv
    );

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const sendEvent = (event: AgentSseEvent) => {
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          } catch {
            // Stream closed by client
          }
        };

        try {
          const result = await runAgentPlagiarismScan(
            rawCode,
            language,
            sourceMode,
            userGithubToken,
            {
              onStep: (step) => sendEvent({ type: 'step', data: step }),
              onMatch: (match) => sendEvent({ type: 'match', data: match }),
            },
            agentProfile,
            { targetType, targetQuery, folderFiles }
          );

          session.lastCode =
            rawCode.trim() ||
            result.resolvedTargetSummary ||
            result.targetLabel ||
            targetQuery;
          session.lastScan = result;
          session.chatHistory = [];
          session.updatedAt = new Date().toISOString();
          session.runtimeOrigin = context.runtime;
          await saveSessionData(session, context.runtimeEnv);

          sendEvent({ type: 'complete', data: result });
        } catch (err) {
          const errorObj = err as { message?: string };
          sendEvent({
            type: 'error',
            data: { error: errorObj?.message || 'Fehler im Plagiats-Agenten.' },
          });
        } finally {
          controller.close();
        }
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Session-Id': issued.sessionId,
        'X-Session-Token': issued.sessionToken,
      },
    });
  }

  if (request.method === 'POST' && pathname === '/api/scan') {
    try {
      const body = (await request.json()) as {
        code?: unknown;
        language?: unknown;
        sourceMode?: unknown;
        targetType?: unknown;
        targetQuery?: unknown;
        folderFiles?: unknown;
      };

      const targetType: ScanTargetType =
        typeof body?.targetType === 'string' && ALLOWED_TARGET_TYPES.has(body.targetType as ScanTargetType)
          ? (body.targetType as ScanTargetType)
          : 'code';
      const targetQuery = typeof body?.targetQuery === 'string' ? body.targetQuery.trim().slice(0, 180) : '';
      const folderFiles = sanitizeFolderFiles(body?.folderFiles);
      const rawCode = typeof body?.code === 'string' ? body.code : '';

      if (targetType === 'code' && rawCode.trim().length < 15) {
        return jsonResponse(
          { error: 'Bitte gib mindestens 15 Zeichen Code ein.' },
          400,
          baseHeaders
        );
      }
      if (targetType === 'folder' && folderFiles.length === 0 && rawCode.trim().length < 15) {
        return jsonResponse(
          { error: 'Bitte wähle einen Ordner mit mindestens einer verwertbaren Quelldatei.' },
          400,
          baseHeaders
        );
      }
      if (
        (targetType === 'repository' || targetType === 'account' || targetType === 'tag') &&
        targetQuery.length < 2
      ) {
        return jsonResponse(
          { error: 'Bitte gib ein gültiges Ziel (Repository, @Username oder Tag-Name) ein.' },
          400,
          baseHeaders
        );
      }
      if (rawCode.trim().length > 15_000) {
        return jsonResponse(
          { error: 'Code-Snippet darf maximal 15.000 Zeichen lang sein.' },
          400,
          baseHeaders
        );
      }

      const language: LanguageOption =
        typeof body.language === 'string' && ALLOWED_LANGUAGES.has(body.language as LanguageOption)
          ? (body.language as LanguageOption)
          : 'auto';

      const sourceMode: ScanSourceMode =
        typeof body.sourceMode === 'string' && ALLOWED_MODES.has(body.sourceMode as ScanSourceMode)
          ? (body.sourceMode as ScanSourceMode)
          : 'all';

      const userGithubToken = request.headers.get('x-github-token') || undefined;
      const { session, issued } = await createOrResumeSession(
        extractSessionToken(request),
        context.runtime,
        context.runtimeEnv
      );

      const result = await runPlagiarismScan(
        rawCode,
        language,
        sourceMode,
        userGithubToken,
        { targetType, targetQuery, folderFiles }
      );

      session.lastCode =
        rawCode.trim() ||
        result.resolvedTargetSummary ||
        result.targetLabel ||
        targetQuery;
      session.lastScan = result;
      session.chatHistory = [];
      session.updatedAt = new Date().toISOString();
      session.runtimeOrigin = context.runtime;
      await saveSessionData(session, context.runtimeEnv);

      return jsonResponse(result, 200, {
        ...baseHeaders,
        'X-Session-Id': issued.sessionId,
        'X-Session-Token': issued.sessionToken,
      });
    } catch (err) {
      const errorObj = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: errorObj?.message || 'Unerwarteter Fehler bei der Plagiatsprüfung.' },
        typeof errorObj?.statusCode === 'number' ? errorObj.statusCode : 500,
        baseHeaders
      );
    }
  }

  if (request.method === 'POST' && pathname === '/api/agent/chat') {
    try {
      const body = (await request.json()) as {
        code?: unknown;
        scanSummary?: unknown;
        matches?: unknown;
        question?: unknown;
        history?: unknown;
      };

      const { session, issued } = await createOrResumeSession(
        extractSessionToken(request),
        context.runtime,
        context.runtimeEnv
      );

      const effectiveCode =
        typeof body?.code === 'string' && body.code.trim().length > 0
          ? body.code
          : session.lastCode || '';

      if (!effectiveCode || typeof body?.question !== 'string' || !body.question.trim()) {
        return jsonResponse(
          { error: 'Code und Frage dürfen nicht leer sein.' },
          400,
          baseHeaders
        );
      }

      const effectiveSummary =
        typeof body.scanSummary === 'string' && body.scanSummary.trim()
          ? body.scanSummary
          : session.lastScan?.summary || '';

      const matches = Array.isArray(body.matches)
        ? body.matches.slice(0, 8).map((m: Record<string, unknown>) => ({
            title: String(m?.title ?? ''),
            url: String(m?.url ?? ''),
            overallScore: Number(m?.overallScore ?? 0),
            verdict: String(m?.verdict ?? ''),
          }))
        : (session.lastScan?.matches ?? []).slice(0, 8).map((m) => ({
            title: m.title,
            url: m.url,
            overallScore: m.similarity.overallScore,
            verdict: m.similarity.verdict,
          }));

      const history = Array.isArray(body.history)
        ? body.history.slice(-8).map((h: Record<string, unknown>) => ({
            role: h?.role === 'agent' ? ('agent' as const) : ('user' as const),
            text: String(h?.text ?? '').slice(0, 1500),
          }))
        : session.chatHistory.slice(-8).map((h) => ({
            role: h.role,
            text: h.text,
          }));

      const userGithubToken = request.headers.get('x-github-token') || undefined;
      const result = await runAgentFollowUp({
        code: effectiveCode,
        scanSummary: effectiveSummary,
        matches,
        question: body.question.trim(),
        history,
        userGithubToken,
      });

      const now = new Date().toISOString();
      const appended: AgentChatMessage[] = [
        { id: crypto.randomUUID(), role: 'user', text: body.question.trim(), timestamp: now },
        { id: crypto.randomUUID(), role: 'agent', text: result.answer, timestamp: now },
      ];
      session.chatHistory = [...session.chatHistory, ...appended].slice(-24);
      session.updatedAt = now;
      if (session.lastScan && result.extraMatches.length > 0) {
        const existingUrls = new Set(session.lastScan.matches.map((m) => m.url));
        const newMatches: ScanMatch[] = result.extraMatches.filter((m) => !existingUrls.has(m.url));
        if (newMatches.length > 0) {
          session.lastScan = {
            ...session.lastScan,
            matches: [...newMatches, ...session.lastScan.matches],
          };
        }
      }
      await saveSessionData(session, context.runtimeEnv);

      return jsonResponse(
        {
          ...result,
          sessionId: issued.sessionId,
          runtime: context.runtime,
        },
        200,
        {
          ...baseHeaders,
          'X-Session-Id': issued.sessionId,
          'X-Session-Token': issued.sessionToken,
        }
      );
    } catch (err) {
      const errorObj = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: errorObj?.message || 'Fehler bei der Agent-Rückfrage.' },
        errorObj?.statusCode || 500,
        baseHeaders
      );
    }
  }

  if (request.method === 'GET' && pathname === '/api/chain/topology') {
    const requestedNetwork = normalizeChainNetwork(url.searchParams.get('network'));
    const topology = buildDeterministicMultiLinkTopology(requestedNetwork);
    return jsonResponse({ topology, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'POST' && pathname === '/api/sync/reconcile') {
    try {
      const body = (await request.json().catch(() => ({}))) as {
        network?: unknown;
        sourceOrigin?: unknown;
        pendingBlocks?: unknown;
      };
      const verified = await verifyAuthBearerToken(
        extractAuthBearerToken(request),
        context.runtimeEnv
      );
      const pendingRaw = Array.isArray(body.pendingBlocks) ? body.pendingBlocks : [];
      const sanitizedPending = pendingRaw
        .filter((b): b is Record<string, unknown> => Boolean(b && typeof b === 'object'))
        .slice(0, 12)
        .map((b) => ({
          actionType:
            typeof b.actionType === 'string' ? (b.actionType as ChainActionType) : undefined,
          actorDisplayName:
            verified.valid && verified.user
              ? verified.user.displayName
              : typeof b.actorDisplayName === 'string'
              ? b.actorDisplayName
              : undefined,
          walletAddress:
            verified.valid && verified.user?.walletAddress
              ? verified.user.walletAddress
              : typeof b.walletAddress === 'string'
              ? b.walletAddress
              : undefined,
          entityType:
            verified.valid && verified.user?.isRfofNetwork
              ? ('admin-agent' as const)
              : typeof b.entityType === 'string' &&
                (b.entityType === 'admin-agent' ||
                  b.entityType === 'system-agent' ||
                  b.entityType === 'user-agent')
              ? (b.entityType as AgentEntityType)
              : ('user-agent' as const),
          agentDomain:
            verified.valid && verified.user?.agentDomain
              ? verified.user.agentDomain
              : typeof b.agentDomain === 'string'
              ? b.agentDomain
              : undefined,
          pqcStrategy:
            typeof b.pqcStrategy === 'string' && PQC_STRATEGIES[b.pqcStrategy as PqcStrategyId]
              ? (b.pqcStrategy as PqcStrategyId)
              : undefined,
          summary: typeof b.summary === 'string' ? b.summary : undefined,
          payload: b.payload,
        }));

      const res = await reconcileLocalMirrorSync(
        {
          network: normalizeChainNetwork(
            typeof body.network === 'string' ? body.network : 'mainnet'
          ),
          sourceOrigin:
            typeof body.sourceOrigin === 'string' ? body.sourceOrigin.slice(0, 120) : undefined,
          pendingBlocks: sanitizedPending,
        },
        context.runtimeEnv
      );
      return jsonResponse({ ...res, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const errorObj = err as { statusCode?: number; message?: string };
      return jsonResponse(
        { error: errorObj?.message || 'Lokale Mirror-Synchronisation fehlgeschlagen.' },
        errorObj?.statusCode || 400,
        baseHeaders
      );
    }
  }

  if (request.method === 'GET' && pathname === '/api/federation/repos') {
    try {
      const callerGithubToken = request.headers.get('x-github-token') || undefined;
      const forceRefresh = url.searchParams.get('refresh') === 'true';
      const overview = await fetchFederationOverview({
        runtime: context.runtime,
        callerGithubToken,
        runtimeEnv: context.runtimeEnv,
        forceRefresh,
      });
      return jsonResponse(overview, 200, baseHeaders);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Federation-Status konnte nicht geladen werden.';
      return jsonResponse({ error: msg }, 500, baseHeaders);
    }
  }

  if (request.method === 'GET' && pathname.startsWith('/api/federation/repos/')) {
    const rawId = decodeURIComponent(pathname.slice('/api/federation/repos/'.length)).trim();
    const spec = getFederatedRepoById(rawId);
    if (!spec) {
      return jsonResponse(
        { error: `Unbekanntes föderiertes Repository: ${rawId}` },
        404,
        baseHeaders
      );
    }
    try {
      const callerGithubToken = request.headers.get('x-github-token') || undefined;
      const forceRefresh = url.searchParams.get('refresh') === 'true';
      const repoStatus = await inspectFederatedRepo(spec, {
        callerGithubToken,
        runtimeEnv: context.runtimeEnv,
        forceRefresh,
      });
      return jsonResponse(
        {
          hubRepo: 'RFOF-NETWORK/aAgents-are-eAIs',
          sourceReposModified: false,
          runtime: context.runtime,
          repo: repoStatus,
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Repository-Status konnte nicht geprüft werden.';
      return jsonResponse({ error: msg }, 500, baseHeaders);
    }
  }

  if (request.method === 'GET' && pathname === '/api/chain/fusion') {
    const network = normalizeChainNetwork(url.searchParams.get('network'));
    try {
      const fusion = await getChainFusionStatus(network, context.runtime, context.runtimeEnv);
      return jsonResponse(fusion, 200, baseHeaders);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Block-Fusion-Status konnte nicht ermittelt werden.';
      return jsonResponse({ error: msg }, 500, baseHeaders);
    }
  }

  if (request.method === 'POST' && pathname === '/api/chain/fusion/import') {
    try {
      const body = (await request.json().catch(() => ({}))) as {
        network?: unknown;
        blocks?: unknown;
      };
      const network = normalizeChainNetwork(
        typeof body.network === 'string' ? body.network : 'mainnet'
      );
      const blocks = Array.isArray(body.blocks) ? body.blocks : [];
      const result = await importExternalBlocksIntoFusionArchive(
        {
          network,
          blocks,
          runtime: context.runtime,
        },
        context.runtimeEnv
      );
      return jsonResponse(result, 200, baseHeaders);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Block-Fusion-Import fehlgeschlagen.';
      return jsonResponse({ error: msg }, 400, baseHeaders);
    }
  }

  if (request.method === 'POST' && pathname === '/api/chain/fusion/rotate-masks') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich zum Rotieren der versiegelten System-Masken.' },
        401,
        baseHeaders
      );
    }
    const maskedIdentity = await getMaskedRuntimeIdentity(context.runtimeEnv, {
      rotateMasks: true,
    });
    return jsonResponse({ maskedIdentity, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'GET' && pathname === '/api/chain/backups') {
    try {
      const backups = await getChainBackupGuaranteeStatus();
      return jsonResponse({ backups, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Backup-Status konnte nicht gelesen werden.';
      return jsonResponse({ error: msg }, 500, baseHeaders);
    }
  }

  if (request.method === 'POST' && pathname === '/api/chain/backups/run') {
    const verified = await verifyAuthBearerToken(
      extractAuthBearerToken(request),
      context.runtimeEnv
    );
    if (!verified.valid || !verified.user) {
      return jsonResponse(
        { error: 'Anmeldung erforderlich zum manuellen Auslösen einer Sicherung.' },
        401,
        baseHeaders
      );
    }
    const body = (await request.json().catch(() => ({}))) as { tier?: unknown };
    const tier = body.tier === '6h-snapshot' ? '6h-snapshot' : '2m-checkpoint';
    const record = await runChainBackupCycle(tier, context.runtimeEnv);
    const backups = await getChainBackupGuaranteeStatus();
    return jsonResponse({ record, backups, runtime: context.runtime }, 200, baseHeaders);
  }

  if (request.method === 'GET' && pathname === '/api/chain/sync-epoch') {
    try {
      const network = normalizeChainNetwork(url.searchParams.get('network'));
      const [fusion, backups, sharedProbe] = await Promise.all([
        getChainFusionStatus(network, context.runtime, context.runtimeEnv),
        getChainBackupGuaranteeStatus(),
        probePublishedSharedBackend(),
      ]);
      const epochPlan = computeCoherentEpochPlan({
        network,
        verifiedHeight: fusion.report.unifiedGlobalHeight,
        snapshotHeight: fusion.report.snapshotHeight,
        liveHeight: fusion.report.liveHeight,
      });
      return jsonResponse(
        {
          epochPlan,
          publishedSharedUrl: PUBLISHED_SHARED_BACKEND_URL,
          githubPagesUrl: GITHUB_PAGES_ORIGIN_URL,
          sharedBackendReachable: sharedProbe.reachable,
          sharedBackendHttpStatus: sharedProbe.status,
          sharedBackendCheckedAt: sharedProbe.checkedAt,
          liveSaveIntervalSeconds: backups.liveIntervalSeconds,
          lastLiveSaveAt: backups.lastLiveSaveAt,
          runtime: context.runtime,
        },
        200,
        baseHeaders
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Epochen-Synchronisationsstatus konnte nicht geladen werden.';
      return jsonResponse({ error: msg }, 500, baseHeaders);
    }
  }

  if (request.method === 'GET' && pathname === '/api/hub/extensions') {
    try {
      const hub = await getEcoLinkHubStatus(context.runtimeEnv);
      return jsonResponse({ hub, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Eco-Link-Hub-Status konnte nicht geladen werden.';
      return jsonResponse({ error: msg }, 500, baseHeaders);
    }
  }

  if (request.method === 'POST' && pathname === '/api/hub/extensions/register') {
    try {
      const body = (await request.json().catch(() => ({}))) as {
        origin?: unknown;
        gatewayPath?: unknown;
        entryChannel?: unknown;
        sessionId?: unknown;
        label?: unknown;
      };
      const verified = await verifyAuthBearerToken(
        extractAuthBearerToken(request),
        context.runtimeEnv
      );
      const rawOrigin =
        typeof body.origin === 'string' && body.origin.trim()
          ? body.origin.trim()
          : request.headers.get('origin') || url.origin;
      const node = await registerEcoLinkExtension(
        {
          origin: rawOrigin,
          gatewayPath: typeof body.gatewayPath === 'string' ? body.gatewayPath : '/',
          runtime: context.runtime,
          entryChannel: typeof body.entryChannel === 'string' ? body.entryChannel : undefined,
          sessionId: typeof body.sessionId === 'string' ? body.sessionId : undefined,
          accountKey: verified.valid && verified.user ? verified.user.userKey : undefined,
          label: typeof body.label === 'string' ? body.label : undefined,
        },
        context.runtimeEnv
      );
      const hub = await getEcoLinkHubStatus(context.runtimeEnv);
      return jsonResponse({ node, hub, runtime: context.runtime }, 200, baseHeaders);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Extension-Knoten konnte nicht registriert werden.';
      return jsonResponse({ error: msg }, 400, baseHeaders);
    }
  }

  return jsonResponse({ error: `Route nicht gefunden: ${pathname}` }, 404, baseHeaders);
}
