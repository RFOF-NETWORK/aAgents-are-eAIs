import {
  ADMIN_AGENT_DOMAIN,
  ADMIN_AGENT_WALLET,
  buildCanonicalFoundationBlocks,
  buildDeterministicMultiLinkTopology,
  buildPqcChainBlock,
  CHAIN_NETWORKS,
  computeChainWalletAnalytics,
  deriveSystemWalletAddress,
  type DeterministicMultiLinkTopology,
  generateRecoveryPhrase,
  normalizeChainNetwork,
  normalizeWalletPhrase,
  PQC_STRATEGIES,
  sha512Hex,
  SYSTEM_AGENT_DOMAIN,
  SYSTEM_AGENT_WALLET,
  toAiAgentDomain,
  verifyBlockchainLedger,
} from '../../shared/pqcBlockchain';
import { createStarterAAgentWorkspace } from '../../shared/secretVault';
import { PUBLIC_GLOBAL_SNAPSHOT } from '../data/publicGlobalSnapshot';
import type {
  AccountVaultInfo,
  AgentEntityType,
  AuthUser,
  ChainActionType,
  ChainBlock,
  ChainLedgerStatus,
  ChainNetworkId,
  CustomAgentProfile,
  DocsLedgerState,
  EcosystemPublicStats,
  GovernanceCatalogState,
  PqcStrategyId,
  StoreAgentApp,
  SystemEvolutionState,
  UserWorkspaceData,
} from '../types/scanner';

const MIRROR_STORAGE_KEY = 'codetrace_browser_mirror_db_v1';

interface MirrorStoredAccount {
  userKey: string;
  username: string;
  displayName: string;
  role: 'owner' | 'member';
  isRfofNetwork: boolean;
  passwordHash?: string;
  walletAddress?: string;
  walletPhraseHash?: string;
  recoveryPhrase?: string;
  pqcStrategy: PqcStrategyId;
  createdAt: string;
}

interface MirrorCachedGlobalState {
  chains: Partial<Record<ChainNetworkId, ChainLedgerStatus>>;
  stats: Partial<Record<ChainNetworkId, EcosystemPublicStats>>;
  governance?: GovernanceCatalogState;
  storeAgents?: StoreAgentApp[];
  docs?: DocsLedgerState;
  evolution?: SystemEvolutionState;
  topology?: Partial<Record<ChainNetworkId, DeterministicMultiLinkTopology>>;
  syncedAt?: string;
}

interface MirrorDbState {
  accounts: Record<string, MirrorStoredAccount>;
  workspaces: Record<string, UserWorkspaceData>;
  storeAgents: StoreAgentApp[];
  mainnetBlocks: ChainBlock[];
  testnetBlocks: ChainBlock[];
  pendingSyncBlocks: Record<ChainNetworkId, ChainBlock[]>;
  cachedGlobal: MirrorCachedGlobalState;
  governance: GovernanceCatalogState;
}

function defaultGovernance(): GovernanceCatalogState {
  const now = new Date().toISOString();
  return {
    items: [
      {
        id: 'gov-mirror-pqc-bridge',
        buttonLabel: 'Mirror Sync Monitor',
        insightTitle: 'Paralleler GitHub Pages & Dual-Cloud Bridge Status',
        insightBody:
          'Überwacht Serverfull (/api/*), Serverless (/serverless/api/*) und den automatischen Browser-Mirror-Failover für statische GitHub Pages Endpunkte.',
        authorKey: 'rfof-network',
        authorDisplayName: '@RFOF-NETWORK',
        authorDomain: ADMIN_AGENT_DOMAIN,
        isAdminOrigin: true,
        status: 'live-admin',
        votesUp: 12,
        votesDown: 0,
        voterKeys: ['rfof-network'],
        quorumTarget: 5,
        xpAwarded: 120,
        editsHistory: [],
        createdAt: now,
        updatedAt: now,
      },
    ],
    liveButtonSites: [],
    votingProposals: [],
    voterStats: {
      voterXp: 120,
      level: 2,
      rankTitle: 'Guardian',
      votesCastCount: 1,
      proposalsSubmittedCount: 1,
      nextLevelXp: 250,
    },
  };
}

function defaultStoreAgents(): StoreAgentApp[] {
  const now = '2026-01-01T00:00:00.000Z';
  return [
    {
      id: 'store-core-rfof-aagent',
      authorKey: 'rfof-network',
      authorDisplayName: '@RFOF-NETWORK',
      isRfofNetwork: true,
      cloudGuarantee: 'serverfull+serverless',
      authReady: true,
      deployedAt: now,
      agent: {
        id: 'system-aagent',
        name: 'aAgent',
        description:
          'Offizieller System-Agent von CodeTrace für Schreiben, Codieren, Deployen, Pushen, Pullen, Mergen & Verbinden.',
        systemPrompt: 'Du bist aAgent, der System-Agent von CodeTrace.',
        defaultSourceMode: 'all',
        thinkingDepth: 'MEDIUM',
        maxTurns: 5,
        tools: {
          googleSearch: true,
          githubCodeSearch: true,
          githubRepoExplorer: true,
          rawSourceInspect: true,
        },
        isBuiltin: true,
        authorUsername: '@RFOF-NETWORK',
        visibility: 'store',
        category: 'cloud-auth',
        deployedAt: now,
        createdAt: now,
      },
    },
  ];
}

function createInitialCachedGlobal(): MirrorCachedGlobalState {
  return {
    chains: {
      mainnet: PUBLIC_GLOBAL_SNAPSHOT.mainnetChain,
      testnet: PUBLIC_GLOBAL_SNAPSHOT.testnetChain,
    },
    stats: {
      mainnet: PUBLIC_GLOBAL_SNAPSHOT.mainnetStats,
      testnet: PUBLIC_GLOBAL_SNAPSHOT.testnetStats,
    },
    governance: PUBLIC_GLOBAL_SNAPSHOT.governance,
    storeAgents: PUBLIC_GLOBAL_SNAPSHOT.storeAgents,
    docs: PUBLIC_GLOBAL_SNAPSHOT.docs,
    evolution: PUBLIC_GLOBAL_SNAPSHOT.evolution,
    topology: {
      mainnet: buildDeterministicMultiLinkTopology('mainnet'),
      testnet: buildDeterministicMultiLinkTopology('testnet'),
    },
    syncedAt: PUBLIC_GLOBAL_SNAPSHOT.capturedAt,
  };
}

function readMirrorDb(): MirrorDbState {
  const baselineCached = createInitialCachedGlobal();
  const gov = PUBLIC_GLOBAL_SNAPSHOT.governance || defaultGovernance();
  const fallback: MirrorDbState = {
    accounts: {},
    workspaces: {},
    storeAgents:
      PUBLIC_GLOBAL_SNAPSHOT.storeAgents.length > 0
        ? PUBLIC_GLOBAL_SNAPSHOT.storeAgents
        : defaultStoreAgents(),
    mainnetBlocks: [],
    testnetBlocks: [],
    pendingSyncBlocks: { mainnet: [], testnet: [] },
    cachedGlobal: baselineCached,
    governance: gov,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(MIRROR_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<MirrorDbState>;
    const pendingRaw = parsed.pendingSyncBlocks as
      | Partial<Record<ChainNetworkId, ChainBlock[]>>
      | undefined;
    const cachedRaw = parsed.cachedGlobal as Partial<MirrorCachedGlobalState> | undefined;

    const pickChain = (net: ChainNetworkId): ChainLedgerStatus => {
      const base =
        net === 'testnet'
          ? PUBLIC_GLOBAL_SNAPSHOT.testnetChain
          : PUBLIC_GLOBAL_SNAPSHOT.mainnetChain;
      const saved = cachedRaw?.chains?.[net];
      return saved && typeof saved.blockHeight === 'number' && saved.blockHeight >= base.blockHeight
        ? saved
        : base;
    };

    const pickStats = (net: ChainNetworkId): EcosystemPublicStats => {
      const base =
        net === 'testnet'
          ? PUBLIC_GLOBAL_SNAPSHOT.testnetStats
          : PUBLIC_GLOBAL_SNAPSHOT.mainnetStats;
      const saved = cachedRaw?.stats?.[net];
      return saved &&
        saved.chain &&
        typeof saved.chain.blockHeight === 'number' &&
        saved.chain.blockHeight >= base.chain.blockHeight
        ? saved
        : base;
    };

    return {
      accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
      workspaces: parsed.workspaces && typeof parsed.workspaces === 'object' ? parsed.workspaces : {},
      storeAgents:
        Array.isArray(parsed.storeAgents) &&
        parsed.storeAgents.length >= fallback.storeAgents.length
          ? parsed.storeAgents
          : fallback.storeAgents,
      mainnetBlocks: Array.isArray(parsed.mainnetBlocks) ? parsed.mainnetBlocks : [],
      testnetBlocks: Array.isArray(parsed.testnetBlocks) ? parsed.testnetBlocks : [],
      pendingSyncBlocks: {
        mainnet: Array.isArray(pendingRaw?.mainnet) ? pendingRaw.mainnet : [],
        testnet: Array.isArray(pendingRaw?.testnet) ? pendingRaw.testnet : [],
      },
      cachedGlobal: {
        chains: {
          mainnet: pickChain('mainnet'),
          testnet: pickChain('testnet'),
        },
        stats: {
          mainnet: pickStats('mainnet'),
          testnet: pickStats('testnet'),
        },
        governance:
          cachedRaw?.governance?.items &&
          cachedRaw.governance.items.length >= PUBLIC_GLOBAL_SNAPSHOT.governance.items.length
            ? cachedRaw.governance
            : PUBLIC_GLOBAL_SNAPSHOT.governance,
        storeAgents:
          Array.isArray(cachedRaw?.storeAgents) &&
          cachedRaw.storeAgents.length >= PUBLIC_GLOBAL_SNAPSHOT.storeAgents.length
            ? cachedRaw.storeAgents
            : PUBLIC_GLOBAL_SNAPSHOT.storeAgents,
        docs:
          cachedRaw?.docs &&
          cachedRaw.docs.revisionsCount >= PUBLIC_GLOBAL_SNAPSHOT.docs.revisionsCount
            ? cachedRaw.docs
            : PUBLIC_GLOBAL_SNAPSHOT.docs,
        evolution:
          cachedRaw?.evolution &&
          cachedRaw.evolution.totalCycles >= PUBLIC_GLOBAL_SNAPSHOT.evolution.totalCycles
            ? cachedRaw.evolution
            : PUBLIC_GLOBAL_SNAPSHOT.evolution,
        topology:
          cachedRaw?.topology && typeof cachedRaw.topology === 'object'
            ? { ...baselineCached.topology, ...cachedRaw.topology }
            : baselineCached.topology,
        syncedAt:
          typeof cachedRaw?.syncedAt === 'string'
            ? cachedRaw.syncedAt
            : PUBLIC_GLOBAL_SNAPSHOT.capturedAt,
      },
      governance: parsed.governance?.items ? parsed.governance : gov,
    };
  } catch {
    return fallback;
  }
}

function writeMirrorDb(db: MirrorDbState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(MIRROR_STORAGE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota errors
  }
}

async function ensureMirrorChainSeeded(
  db: MirrorDbState,
  network: ChainNetworkId
): Promise<ChainBlock[]> {
  const canonical = await buildCanonicalFoundationBlocks(network);
  const existing = network === 'testnet' ? db.testnetBlocks : db.mainnetBlocks;
  const isCanonicalAligned =
    existing.length >= canonical.length &&
    existing[0]?.index === 0 &&
    existing[0]?.blockHash === canonical[0].blockHash &&
    existing[canonical.length - 1]?.blockHash === canonical[canonical.length - 1].blockHash;

  if (isCanonicalAligned) {
    return existing;
  }

  // Upgrade any legacy or empty mirror chain to the exact canonical Foundation Blocks #0..#5
  // and re-chain any pending unsynced local blocks cleanly on top.
  const rebuilt: ChainBlock[] = [...canonical];
  const pending = db.pendingSyncBlocks[network] || [];
  const reChainedPending: ChainBlock[] = [];
  for (const p of pending) {
    const prev = rebuilt[rebuilt.length - 1];
    const blk = await buildPqcChainBlock({
      index: prev.index + 1,
      network,
      prevHash: prev.blockHash,
      pqcStrategy: p.pqcStrategy || 'hybrid-ml-dsa-87',
      actionType: p.actionType || 'WALLET_EXT_SYNC',
      actorDisplayName: p.actorDisplayName || 'Mirror User',
      walletAddress: p.walletAddress || CHAIN_NETWORKS[network].systemWallet,
      entityType: p.entityType || 'user-agent',
      agentDomain: p.agentDomain,
      payload: {
        pendingMirrorSync: true,
        network,
        localIndex: p.index,
        localPayloadHash: p.payloadHash,
      },
      summary: p.summary,
      timestamp: p.timestamp,
    });
    rebuilt.push(blk);
    reChainedPending.push(blk);
  }

  db.pendingSyncBlocks[network] = reChainedPending;
  if (network === 'testnet') {
    db.testnetBlocks = rebuilt;
  } else {
    db.mainnetBlocks = rebuilt;
  }
  writeMirrorDb(db);
  return rebuilt;
}

function toAuthUser(acc: MirrorStoredAccount): AuthUser {
  const hasPassword = Boolean(acc.passwordHash);
  const hasWallet = Boolean(acc.walletAddress && acc.walletPhraseHash);
  return {
    userKey: acc.userKey,
    username: acc.username,
    displayName: acc.displayName,
    role: acc.role,
    isRfofNetwork: acc.isRfofNetwork,
    hasPassword,
    hasWallet,
    walletAddress: acc.walletAddress,
    pqcStrategy: acc.pqcStrategy,
    authMethod: hasPassword && hasWallet ? 'dual' : hasWallet ? 'wallet' : 'password',
    agentDomain: toAiAgentDomain(acc.username, acc.walletAddress, acc.isRfofNetwork ? 'admin-agent' : 'user-agent'),
    createdAt: acc.createdAt,
  };
}

function makeMirrorToken(userKey: string): string {
  return `ct_mirror_${userKey}_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
}

function parseMirrorTokenUserKey(token?: string): string | null {
  if (!token || !token.startsWith('ct_mirror_')) return null;
  const rest = token.slice('ct_mirror_'.length);
  const parts = rest.split('_');
  if (parts.length < 3) return null;
  // Last 2 segments are timestamp + uuid slice
  return parts.slice(0, parts.length - 2).join('_') || null;
}

function readPersistedAuthFromLocalStorage(): { user: AuthUser | null; token: string } {
  if (typeof window === 'undefined') return { user: null, token: '' };
  try {
    const token = window.localStorage.getItem('codetrace_persistent_auth_token') || '';
    const rawUser = window.localStorage.getItem('codetrace_persistent_auth_user');
    const user = rawUser ? (JSON.parse(rawUser) as AuthUser) : null;
    return { user, token };
  } catch {
    return { user: null, token: '' };
  }
}

export async function mirrorRegisterWallet(params: {
  walletAddress?: string;
  phrase?: string;
  generateSystemWallet?: boolean;
  pqcStrategy?: PqcStrategyId;
}): Promise<{
  user: AuthUser;
  authToken: string;
  walletAddress: string;
  recoveryPhrase: string;
}> {
  const db = readMirrorDb();
  const pqcStrategy: PqcStrategyId =
    params.pqcStrategy && PQC_STRATEGIES[params.pqcStrategy]
      ? params.pqcStrategy
      : 'hybrid-ml-dsa-87';

  const recoveryPhrase =
    params.generateSystemWallet || !params.phrase?.trim()
      ? generateRecoveryPhrase(12)
      : normalizeWalletPhrase(params.phrase);
  const walletAddress =
    params.walletAddress?.trim() && !params.generateSystemWallet
      ? params.walletAddress.trim()
      : await deriveSystemWalletAddress(recoveryPhrase, pqcStrategy);
  const phraseHash = await sha512Hex(`mirror-wallet:${normalizeWalletPhrase(recoveryPhrase)}`);
  const shortId = walletAddress.slice(0, 6) + walletAddress.slice(-4);
  const userKey = `wallet_${walletAddress.slice(0, 22).toLowerCase()}`;
  const now = new Date().toISOString();

  const acc: MirrorStoredAccount = {
    userKey,
    username: shortId,
    displayName: `Wallet:${shortId}`,
    role: 'member',
    isRfofNetwork: false,
    walletAddress,
    walletPhraseHash: phraseHash,
    recoveryPhrase,
    pqcStrategy,
    createdAt: now,
  };
  db.accounts[userKey] = acc;

  const blocks = await ensureMirrorChainSeeded(db, 'mainnet');
  const prevHash = blocks[blocks.length - 1]?.blockHash || '0'.repeat(128);
  const newBlk = await buildPqcChainBlock({
    index: (blocks[blocks.length - 1]?.index ?? -1) + 1,
    network: 'mainnet',
    prevHash,
    pqcStrategy,
    actionType: 'WALLET_CREATED',
    actorDisplayName: acc.displayName,
    walletAddress,
    entityType: 'user-agent',
    payload: { userKey, mode: 'browser-mirror' },
    summary: `System-Wallet ${shortId} im Mirror-Modus erstellt & verankert.`,
  });
  db.mainnetBlocks = [...blocks, newBlk];
  db.pendingSyncBlocks.mainnet = [...(db.pendingSyncBlocks.mainnet || []), newBlk].slice(-24);
  writeMirrorDb(db);

  const user = toAuthUser(acc);
  const authToken = makeMirrorToken(userKey);
  return { user, authToken, walletAddress, recoveryPhrase };
}

export async function mirrorLoginWallet(
  walletAddress: string,
  phrase: string
): Promise<{ user: AuthUser; authToken: string }> {
  const db = readMirrorDb();
  const normPhrase = normalizeWalletPhrase(phrase);
  if (!normPhrase || normPhrase.split(' ').length < 6) {
    throw new Error('Recovery-Phrase muss mindestens 6 Wörter umfassen.');
  }
  const phraseHash = await sha512Hex(`mirror-wallet:${normPhrase}`);
  const trimmedAddr = walletAddress.trim().toLowerCase();
  const found = Object.values(db.accounts).find(
    (a) =>
      a.walletPhraseHash === phraseHash &&
      (!trimmedAddr || a.walletAddress?.toLowerCase() === trimmedAddr)
  );
  if (found) {
    return { user: toAuthUser(found), authToken: makeMirrorToken(found.userKey) };
  }
  // Deterministically derive & recreate matching wallet session in browser mirror if phrase is valid
  const derivedAddr = await deriveSystemWalletAddress(normPhrase, 'hybrid-ml-dsa-87');
  if (trimmedAddr && trimmedAddr !== derivedAddr.toLowerCase()) {
    throw new Error('Wallet-Adresse oder Recovery-Phrase stimmt nicht überein.');
  }
  const registered = await mirrorRegisterWallet({
    walletAddress: derivedAddr,
    phrase: normPhrase,
    generateSystemWallet: false,
  });
  return { user: registered.user, authToken: registered.authToken };
}

export async function mirrorRegisterAccount(
  username: string,
  password: string,
  options?: { createSystemWallet?: boolean; pqcStrategy?: PqcStrategyId }
): Promise<{
  user: AuthUser;
  authToken: string;
  walletAddress?: string;
  recoveryPhrase?: string;
}> {
  const cleanName = username.trim().replace(/^@+/, '');
  const userKey = cleanName.toLowerCase();
  if (cleanName.length < 3 || cleanName.length > 32) {
    throw new Error('Nutzername muss zwischen 3 und 32 Zeichen lang sein.');
  }
  if (!password || password.length < 8) {
    throw new Error('Passwort muss mindestens 8 Zeichen lang sein.');
  }
  if (userKey === 'rfof-network' || userKey === 'satoramy' || userKey === 'satoramys') {
    throw new Error(
      'Geschütztes System-Konto: Für den Login in @RFOF-NETWORK bitte Cloud-Backend verbinden (?api=...) oder oben direkt auf „System-Wallet verbinden & eintreten“ klicken.'
    );
  }

  const db = readMirrorDb();
  if (db.accounts[userKey]) {
    throw new Error('Dieser Nutzername existiert im lokalen Browser-Mirror bereits.');
  }

  const pqcStrategy: PqcStrategyId =
    options?.pqcStrategy && PQC_STRATEGIES[options.pqcStrategy]
      ? options.pqcStrategy
      : 'hybrid-ml-dsa-87';

  let walletAddress: string | undefined;
  let recoveryPhrase: string | undefined;
  let walletPhraseHash: string | undefined;
  if (options?.createSystemWallet) {
    recoveryPhrase = generateRecoveryPhrase(12);
    walletAddress = await deriveSystemWalletAddress(recoveryPhrase, pqcStrategy);
    walletPhraseHash = await sha512Hex(`mirror-wallet:${normalizeWalletPhrase(recoveryPhrase)}`);
  }

  const passwordHash = await sha512Hex(`mirror-pass:${userKey}:${password}`);
  const acc: MirrorStoredAccount = {
    userKey,
    username: cleanName,
    displayName: `@${cleanName}`,
    role: 'member',
    isRfofNetwork: false,
    passwordHash,
    walletAddress,
    walletPhraseHash,
    recoveryPhrase,
    pqcStrategy,
    createdAt: new Date().toISOString(),
  };
  db.accounts[userKey] = acc;
  writeMirrorDb(db);

  return {
    user: toAuthUser(acc),
    authToken: makeMirrorToken(userKey),
    walletAddress,
    recoveryPhrase,
  };
}

export async function mirrorLoginAccount(
  username: string,
  password: string
): Promise<{ user: AuthUser; authToken: string }> {
  const cleanName = username.trim().replace(/^@+/, '');
  const userKey = cleanName.toLowerCase();
  const db = readMirrorDb();
  const acc = db.accounts[userKey];
  if (acc && acc.passwordHash) {
    const expectedHash = await sha512Hex(`mirror-pass:${userKey}:${password}`);
    if (expectedHash !== acc.passwordHash) {
      throw new Error('Nutzername oder Passwort falsch.');
    }
    return { user: toAuthUser(acc), authToken: makeMirrorToken(acc.userKey) };
  }

  const isReservedCloudAccount =
    userKey === 'rfof-network' || userKey === 'satoramy' || userKey === 'satoramys';

  throw new Error(
    isReservedCloudAccount
      ? 'Das Cloud-Konto @' +
        cleanName +
        ' wird serverseitig geprüft — die Shared-App-URL liefert aktuell noch HTTP 404 (im AI Studio noch nicht über Publish/Share veröffentlicht). Aktiviere Publish/Share oder trage unter „Live Backend-URL“ (?api=...) eine laufende Cloud-URL ein.'
      : 'Cloud-Backend aktuell noch nicht erreichbar (HTTP 404). Dieses Konto ist noch nicht im lokalen Browser-Mirror gespeichert. Nutze unten „System-Wallet sofort verbinden“, registriere hier ein lokales Konto oder veröffentliche die Cloud-App im AI Studio (Publish/Share).'
  );
}

export async function mirrorFetchAuthMe(token?: string): Promise<{ user: AuthUser }> {
  const db = readMirrorDb();
  const mirrorKey = parseMirrorTokenUserKey(token);
  if (mirrorKey && db.accounts[mirrorKey]) {
    return { user: toAuthUser(db.accounts[mirrorKey]) };
  }
  const persisted = readPersistedAuthFromLocalStorage();
  if (persisted.user && persisted.token && (!token || persisted.token === token)) {
    return { user: persisted.user };
  }
  throw new Error('Nicht angemeldet.');
}

export function mirrorGetWorkspace(userKey: string, displayName: string): UserWorkspaceData {
  const db = readMirrorDb();
  return (
    db.workspaces[userKey] || {
      customAgents: [],
      history: [],
      oauthClients: [],
      settingsSecrets: [],
      aAgentWorkspace: createStarterAAgentWorkspace(displayName),
      chatThreads: [],
      preferences: { backendPreference: 'auto', pqcStrategy: 'hybrid-ml-dsa-87' },
      updatedAt: new Date().toISOString(),
    }
  );
}

export function mirrorSaveWorkspace(
  userKey: string,
  workspace: Omit<UserWorkspaceData, 'updatedAt'>
): UserWorkspaceData {
  const db = readMirrorDb();
  const saved: UserWorkspaceData = {
    ...workspace,
    updatedAt: new Date().toISOString(),
  };
  db.workspaces[userKey] = saved;
  writeMirrorDb(db);
  return saved;
}

export function mirrorGetVault(user: AuthUser): AccountVaultInfo {
  const db = readMirrorDb();
  const acc = db.accounts[user.userKey];
  return {
    userKey: user.userKey,
    username: user.username,
    displayName: user.displayName,
    hasPassword: Boolean(user.hasPassword || acc?.passwordHash),
    hasWallet: Boolean(user.hasWallet || acc?.walletAddress),
    walletAddress: acc?.walletAddress || user.walletAddress,
    walletLocked: false,
    recoveryPhrase: acc?.recoveryPhrase,
    pqcStrategy: acc?.pqcStrategy || user.pqcStrategy || 'hybrid-ml-dsa-87',
    authMethod: user.authMethod || 'wallet',
    agentDomain: user.agentDomain,
  };
}

export function mirrorGetDeterministicTopology(
  network: ChainNetworkId = 'mainnet'
): DeterministicMultiLinkTopology {
  const net = normalizeChainNetwork(network);
  const db = readMirrorDb();
  return db.cachedGlobal.topology?.[net] || buildDeterministicMultiLinkTopology(net);
}

export function mirrorGetPendingSyncBlocks(network: ChainNetworkId = 'mainnet'): ChainBlock[] {
  const net = normalizeChainNetwork(network);
  const db = readMirrorDb();
  return db.pendingSyncBlocks[net] || [];
}

export function mirrorClearPendingSyncBlocks(
  network: ChainNetworkId,
  reconciledChain?: ChainLedgerStatus
): void {
  const net = normalizeChainNetwork(network);
  const db = readMirrorDb();
  db.pendingSyncBlocks[net] = [];
  if (reconciledChain) {
    db.cachedGlobal.chains[net] = reconciledChain;
    db.cachedGlobal.syncedAt = new Date().toISOString();
  }
  writeMirrorDb(db);
}

export function mirrorCacheGlobalChain(chain: ChainLedgerStatus): void {
  const net = normalizeChainNetwork(chain.network);
  const db = readMirrorDb();
  db.cachedGlobal.chains[net] = chain;
  db.cachedGlobal.topology = {
    ...(db.cachedGlobal.topology || {}),
    [net]: buildDeterministicMultiLinkTopology(net),
  };
  db.cachedGlobal.syncedAt = new Date().toISOString();
  writeMirrorDb(db);
}

export function mirrorCacheGlobalEcosystemStats(
  network: ChainNetworkId,
  stats: EcosystemPublicStats
): void {
  const net = normalizeChainNetwork(network);
  const db = readMirrorDb();
  db.cachedGlobal.stats[net] = stats;
  db.cachedGlobal.syncedAt = new Date().toISOString();
  writeMirrorDb(db);
}

export function mirrorCacheGlobalGovernance(catalog: GovernanceCatalogState): void {
  const db = readMirrorDb();
  db.cachedGlobal.governance = catalog;
  db.cachedGlobal.syncedAt = new Date().toISOString();
  writeMirrorDb(db);
}

export function mirrorCacheGlobalStore(items: StoreAgentApp[]): void {
  const db = readMirrorDb();
  db.cachedGlobal.storeAgents = items;
  db.cachedGlobal.syncedAt = new Date().toISOString();
  writeMirrorDb(db);
}

export function mirrorCacheGlobalDocs(docs: DocsLedgerState): void {
  const db = readMirrorDb();
  db.cachedGlobal.docs = docs;
  db.cachedGlobal.syncedAt = new Date().toISOString();
  writeMirrorDb(db);
}

export function mirrorCacheGlobalEvolution(evolution: SystemEvolutionState): void {
  const db = readMirrorDb();
  db.cachedGlobal.evolution = evolution;
  db.cachedGlobal.syncedAt = new Date().toISOString();
  writeMirrorDb(db);
}

export async function mirrorGetChainLedger(
  network: ChainNetworkId = 'mainnet'
): Promise<ChainLedgerStatus> {
  const net = normalizeChainNetwork(network);
  const netMeta = CHAIN_NETWORKS[net];
  const db = readMirrorDb();
  const mainBlocks = await ensureMirrorChainSeeded(db, 'mainnet');
  const testBlocks = await ensureMirrorChainSeeded(db, 'testnet');
  const canonicalFoundation = await buildCanonicalFoundationBlocks(net);
  const pending = db.pendingSyncBlocks[net] || [];
  const cached = db.cachedGlobal.chains[net];

  if (cached && pending.length === 0) {
    return {
      ...cached,
      foundationBlocks: canonicalFoundation,
    };
  }

  if (cached && pending.length > 0) {
    const oldestToNewestTail = [...cached.blocks].reverse().concat(pending);
    const tailCheck = await verifyBlockchainLedger(oldestToNewestTail);
    const lastPending = pending[pending.length - 1];
    const latestHeight = lastPending ? lastPending.index + 1 : cached.blockHeight;
    const basePeerSummary = cached.peerNetworkSummary || {
      mainnet: {
        network: 'mainnet' as const,
        chainId: CHAIN_NETWORKS.mainnet.chainId,
        label: 'Mainnet',
        blockHeight: cached.blockHeight,
        verified: true,
        autonomousBlocksCount: 0,
        intervalSeconds: CHAIN_NETWORKS.mainnet.blockIntervalSeconds,
      },
      testnet: {
        network: 'testnet' as const,
        chainId: CHAIN_NETWORKS.testnet.chainId,
        label: 'Testnet',
        blockHeight: db.cachedGlobal.chains.testnet?.blockHeight ?? 5,
        verified: true,
        autonomousBlocksCount: 0,
        intervalSeconds: CHAIN_NETWORKS.testnet.blockIntervalSeconds,
      },
    };
    return {
      ...cached,
      blockHeight: Math.max(cached.blockHeight, latestHeight),
      verified: cached.verified && tailCheck.verified,
      blocks: [...pending].reverse().concat(cached.blocks).slice(0, 60),
      foundationBlocks: canonicalFoundation,
      peerNetworkSummary: {
        mainnet: {
          ...basePeerSummary.mainnet,
          blockHeight:
            net === 'mainnet'
              ? Math.max(cached.blockHeight, latestHeight)
              : db.cachedGlobal.chains.mainnet?.blockHeight ?? basePeerSummary.mainnet.blockHeight,
        },
        testnet: {
          ...basePeerSummary.testnet,
          blockHeight:
            net === 'testnet'
              ? Math.max(cached.blockHeight, latestHeight)
              : db.cachedGlobal.chains.testnet?.blockHeight ?? basePeerSummary.testnet.blockHeight,
        },
      },
    };
  }

  const activeBlocks = net === 'testnet' ? testBlocks : mainBlocks;
  const check = await verifyBlockchainLedger(activeBlocks);
  const analytics = computeChainWalletAnalytics(activeBlocks);

  return {
    network: net,
    chainId: netMeta.chainId,
    blockHeight: activeBlocks[activeBlocks.length - 1]?.index ?? 5,
    verified: check.verified,
    brokenAtIndex: check.brokenAtIndex,
    blocks: [...activeBlocks].reverse(),
    foundationBlocks: canonicalFoundation,
    analytics,
    autonomousSystemWallet: netMeta.systemWallet,
    autonomousDomain: netMeta.systemDomain,
    peerNetworkSummary: {
      mainnet: {
        network: 'mainnet',
        chainId: CHAIN_NETWORKS.mainnet.chainId,
        label: 'Mainnet',
        blockHeight:
          db.cachedGlobal.chains.mainnet?.blockHeight ??
          mainBlocks[mainBlocks.length - 1]?.index ??
          5,
        verified: true,
        autonomousBlocksCount: mainBlocks.filter((b) => b.entityType === 'system-agent').length,
        intervalSeconds: CHAIN_NETWORKS.mainnet.blockIntervalSeconds,
      },
      testnet: {
        network: 'testnet',
        chainId: CHAIN_NETWORKS.testnet.chainId,
        label: 'Testnet',
        blockHeight:
          db.cachedGlobal.chains.testnet?.blockHeight ??
          testBlocks[testBlocks.length - 1]?.index ??
          5,
        verified: true,
        autonomousBlocksCount: testBlocks.filter((b) => b.entityType === 'system-agent').length,
        intervalSeconds: CHAIN_NETWORKS.testnet.blockIntervalSeconds,
      },
    },
  };
}

export async function mirrorAnchorBlock(params: {
  network?: ChainNetworkId;
  actionType?: ChainActionType;
  summary?: string;
  payload?: unknown;
  pqcStrategy?: PqcStrategyId;
  actorDisplayName?: string;
  walletAddress?: string;
  entityType?: AgentEntityType;
}): Promise<{ block: ChainBlock; chain: ChainLedgerStatus }> {
  const net = normalizeChainNetwork(params.network);
  const db = readMirrorDb();
  const list = await ensureMirrorChainSeeded(db, net);
  const pending = db.pendingSyncBlocks[net] || [];
  const cachedLatest = db.cachedGlobal.chains[net]?.blocks?.[0];
  const tipBlock =
    pending.length > 0
      ? pending[pending.length - 1]
      : cachedLatest && cachedLatest.index >= (list[list.length - 1]?.index ?? 0)
      ? cachedLatest
      : list[list.length - 1];

  const actor = params.actorDisplayName || 'Mirror User';
  const isRfofAdmin =
    actor.trim().toLowerCase() === '@rfof-network' || actor.trim().toLowerCase() === 'rfof-network';
  const resolvedEntity: AgentEntityType =
    params.entityType || (isRfofAdmin ? 'admin-agent' : 'user-agent');
  const prevHash = tipBlock?.blockHash || '0'.repeat(128);
  const block = await buildPqcChainBlock({
    index: (tipBlock?.index ?? -1) + 1,
    network: net,
    prevHash,
    pqcStrategy: params.pqcStrategy || 'hybrid-ml-dsa-87',
    actionType: params.actionType || 'CODETRACE_AUDIT',
    actorDisplayName: actor,
    walletAddress:
      params.walletAddress ||
      (isRfofAdmin ? CHAIN_NETWORKS[net].adminWallet : CHAIN_NETWORKS[net].systemWallet),
    entityType: resolvedEntity,
    payload: params.payload ?? {},
    summary: params.summary || 'Lokaler Mirror PQC-Anker.',
  });
  if (net === 'testnet') {
    db.testnetBlocks = [...list, block];
  } else {
    db.mainnetBlocks = [...list, block];
  }
  db.pendingSyncBlocks[net] = [...pending, block].slice(-24);
  writeMirrorDb(db);
  const chain = await mirrorGetChainLedger(net);
  return { block, chain };
}

export function mirrorGetGovernanceCatalog(): GovernanceCatalogState {
  const db = readMirrorDb();
  return db.cachedGlobal.governance || PUBLIC_GLOBAL_SNAPSHOT.governance || db.governance;
}

export function mirrorGetStoreAgents(): StoreAgentApp[] {
  const db = readMirrorDb();
  const cached = db.cachedGlobal.storeAgents || PUBLIC_GLOBAL_SNAPSHOT.storeAgents || [];
  if (cached.length === 0) return db.storeAgents;
  const seen = new Set(cached.map((s) => s.id));
  const localExtras = db.storeAgents.filter(
    (s) => s.id.startsWith('store-mirror-') && !seen.has(s.id)
  );
  return [...localExtras, ...cached];
}

export function mirrorDeployStoreAgent(
  agent: CustomAgentProfile,
  authorDisplayName: string,
  authorKey: string
): StoreAgentApp {
  const db = readMirrorDb();
  const item: StoreAgentApp = {
    id: `store-mirror-${agent.id}`,
    agent: { ...agent, visibility: 'store', deployedAt: new Date().toISOString() },
    authorKey,
    authorDisplayName,
    isRfofNetwork: authorKey === 'rfof-network',
    cloudGuarantee: 'serverfull+serverless',
    authReady: true,
    deployedAt: new Date().toISOString(),
  };
  db.storeAgents = [item, ...db.storeAgents.filter((s) => s.id !== item.id)];
  writeMirrorDb(db);
  return item;
}

export async function mirrorGetEcosystemStats(
  network: ChainNetworkId = 'mainnet'
): Promise<EcosystemPublicStats> {
  const net = normalizeChainNetwork(network);
  const db = readMirrorDb();
  const pending = db.pendingSyncBlocks[net] || [];
  const baseStats =
    db.cachedGlobal.stats[net] ||
    (net === 'testnet' ? PUBLIC_GLOBAL_SNAPSHOT.testnetStats : PUBLIC_GLOBAL_SNAPSHOT.mainnetStats);

  if (baseStats) {
    if (pending.length === 0) {
      return baseStats;
    }
    const latestPending = pending[pending.length - 1];
    const mergedTimeline = [
      ...baseStats.chain.timeline,
      ...pending.map((b) => ({
        index: b.index,
        timestamp: b.timestamp,
        actionType: b.actionType,
        entityType: b.entityType || ('user-agent' as AgentEntityType),
        pqcStrategy: b.pqcStrategy,
        autonomous: b.entityType === 'system-agent',
      })),
    ].slice(-24);

    return {
      ...baseStats,
      generatedAt: new Date().toISOString(),
      chain: {
        ...baseStats.chain,
        blockHeight: Math.max(baseStats.chain.blockHeight, latestPending.index + 1),
        timeline: mergedTimeline,
      },
    };
  }

  const chain = await mirrorGetChainLedger(net);
  const gov = mirrorGetGovernanceCatalog();
  const store = mirrorGetStoreAgents();
  const blocksAsc = [...chain.blocks].reverse();
  return {
    generatedAt: new Date().toISOString(),
    chain: {
      network: chain.network,
      chainId: chain.chainId,
      blockHeight: chain.blockHeight,
      verified: chain.verified,
      autonomousBlocksCount: chain.analytics?.autonomousBlocksCount ?? 3,
      uniqueWalletsCount: chain.analytics?.uniqueWalletsCount ?? 2,
      uniqueDomainsCount: chain.analytics?.uniqueDomainsCount ?? 2,
      meanHashEntropyBits: chain.analytics?.meanHashEntropyBits ?? 500.8,
      merkleIntegrityPercent: 100,
      networks: chain.peerNetworkSummary,
      byEntity: chain.analytics?.byEntity ?? {
        'system-agent': 3,
        'admin-agent': 3,
        'user-agent': 0,
      },
      byAction: chain.analytics?.byAction ?? { GENESIS: 1, SYSTEM_HEARTBEAT: 1 },
      byStrategy: chain.analytics?.byStrategy ?? {
        'hybrid-ml-dsa-87': chain.blockHeight,
        'slh-dsa-sha512': 0,
        'lattice-kyber-seal': 0,
      },
      timeline: blocksAsc.slice(-24).map((b) => ({
        index: b.index,
        timestamp: b.timestamp,
        actionType: b.actionType,
        entityType: b.entityType || 'system-agent',
        pqcStrategy: b.pqcStrategy,
        autonomous: b.entityType === 'system-agent',
      })),
    },
    evolution: {
      autoEnabled: true,
      intervalSeconds: 45,
      totalCycles: PUBLIC_GLOBAL_SNAPSHOT.evolution.totalCycles,
      verified: true,
      pillarLevels: PUBLIC_GLOBAL_SNAPSHOT.evolution.pillarLevels,
      pillarLabels: {
        'scanner-forensics': 'Scanner & Forensik',
        'aagent-intelligence': 'aAgent & Chat',
        'pqc-chain-wallet': 'PQC-Chain & Wallet',
        'vault-auth-security': 'Vault & Auth',
        'docs-community-ux': 'Doku & Voting',
      },
      recentCycles: [],
    },
    docs: {
      verified: true,
      revisionsCount: PUBLIC_GLOBAL_SNAPSHOT.docs.revisionsCount,
      totalFiles: PUBLIC_GLOBAL_SNAPSHOT.docs.inventory.totalFiles,
      totalLines: PUBLIC_GLOBAL_SNAPSHOT.docs.inventory.totalLines,
      apiRoutesCount: PUBLIC_GLOBAL_SNAPSHOT.docs.inventory.apiRoutesCount,
      rulesCount: 5,
      categoryBreakdown: PUBLIC_GLOBAL_SNAPSHOT.mainnetStats.docs.categoryBreakdown,
      revisionSeries: [],
    },
    insights: {
      liveCount: gov.liveButtonSites.length,
      votingCount: gov.votingProposals.length,
      rejectedCount: 0,
      totalVotesUp: 2,
      totalVotesDown: 0,
      storeAgentsCount: store.length,
      rfofStoreAgentsCount: store.filter((s) => s.isRfofNetwork).length,
      communityStoreAgentsCount: store.filter((s) => !s.isRfofNetwork).length,
      topInsights: gov.items.slice(0, 6).map((i) => ({
        id: i.id,
        buttonLabel: i.buttonLabel,
        insightTitle: i.insightTitle,
        status: i.status,
        votesUp: i.votesUp,
        votesDown: i.votesDown,
        quorumTarget: i.quorumTarget,
        editsCount: i.editsHistory.length,
        isAdminOrigin: i.isAdminOrigin,
      })),
    },
  };
}

export function mirrorGetDocsLedger(): DocsLedgerState {
  const db = readMirrorDb();
  return db.cachedGlobal.docs || PUBLIC_GLOBAL_SNAPSHOT.docs;
}

export function mirrorGetEvolutionState(): SystemEvolutionState {
  const db = readMirrorDb();
  return db.cachedGlobal.evolution || PUBLIC_GLOBAL_SNAPSHOT.evolution;
}
