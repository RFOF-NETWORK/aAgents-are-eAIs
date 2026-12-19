import { buildAAppSiteManifest } from '../shared/aAppRegistry.ts';
import {
  ADMIN_AGENT_DOMAIN,
  ADMIN_AGENT_WALLET,
  buildPqcChainBlock,
  CHAIN_NETWORKS,
  computeChainWalletAnalytics,
  deriveSystemWalletAddress,
  enrichChainBlockMetadata,
  generateRecoveryPhrase,
  isValidWalletAddressFormat,
  normalizeChainNetwork,
  normalizeWalletAddress,
  normalizeWalletPhrase,
  PQC_STRATEGIES,
  SYSTEM_AGENT_DOMAIN,
  SYSTEM_AGENT_WALLET,
  toAiAgentDomain,
  toNetworkDomain,
  toNetworkWalletAddress,
  verifyBlockchainLedger,
} from '../shared/pqcBlockchain.ts';
import { createStarterAAgentWorkspace, maskSecretValue } from '../shared/secretVault.ts';
import type {
  AAgentChatEntry,
  AAgentChatFocusMode,
  AAgentChatThread,
  AAgentWorkspaceState,
  AccountVaultInfo,
  AgentEntityType,
  AuthUser,
  ChainActionType,
  ChainBlock,
  ChainLedgerStatus,
  ChainNetworkId,
  ChainNetworkStatusOverview,
  CustomAgentProfile,
  OAuthAppClient,
  PasswordCodeKind,
  PasswordHistoryEntryView,
  PqcStrategyId,
  RecoveryInboxMessage,
  SavedSettingSecret,
  StoreAgentApp,
  StoredHistorySummary,
  UserWorkspaceData,
} from '../src/types/scanner.ts';
import { getEnv } from './env.ts';
import {
  fromBase64Url,
  getSessionSecret,
  toBase64Url,
} from './sessionStore.ts';

export const RFOF_NETWORK_USER_KEY = 'rfof-network';
export const RFOF_RESERVED_RECOVERY_USERNAME = 'Satoramys';
export const RFOF_RESERVED_RECOVERY_KEY = 'satoramys';
export const RFOF_RESERVED_RECOVERY_KEYS = new Set<string>(['satoramys', 'satoramy']);

export function isRfofReservedRecoveryKey(userKey?: string | null): boolean {
  return Boolean(userKey && RFOF_RESERVED_RECOVERY_KEYS.has(userKey.trim().toLowerCase()));
}

interface EncryptedBlob {
  iv: string;
  ct: string;
}

interface StoredRecoveryMessage {
  id: string;
  fromUserKey: string;
  fromDisplayName: string;
  encryptedCode?: EncryptedBlob;
  createdAt: string;
  expiresAt: string;
  used: boolean;
  usedAt?: string;
}

interface StoredRecoveryCode {
  id: string;
  targetRecoveryKey: string;
  codeHash: string;
  createdAt: string;
  expiresAt: number;
  used: boolean;
  usedAt?: string;
  attempts: number;
}

interface StoredPasswordHistoryEntry {
  id: string;
  encryptedPassword: EncryptedBlob;
  codeKind?: PasswordCodeKind;
  usedFrom: string;
  usedUntil?: string;
  status: 'active' | 'retired';
  source: PasswordHistoryEntryView['source'];
}

interface StoredAccount {
  userKey: string;
  username: string;
  displayName: string;
  role: 'owner' | 'member';
  isRfofNetwork: boolean;
  passwordHash?: string;
  encryptedPassword?: EncryptedBlob;
  passwordHistory?: StoredPasswordHistoryEntry[];
  walletAddress?: string;
  walletPhraseHash?: string;
  encryptedPhrase?: EncryptedBlob;
  pqcStrategy: PqcStrategyId;
  createdAt: string;
  recoveryAccountKey?: string;
  recoveryUsername?: string;
  recoveryDisplayName?: string;
  recoverySetupCompleted?: boolean;
  isRecoveryAccount?: boolean;
  recoveryForUserKey?: string;
  recoveryForUsername?: string;
  secondaryAccounts?: Array<{
    userKey: string;
    username: string;
    displayName: string;
    role: 'recovery' | 'third';
    linkedAt: string;
  }>;
  needsPasswordReset?: boolean;
}

interface PersistedDatabase {
  users: Record<string, StoredAccount>;
  usernameIndex: Record<string, string>;
  walletIndex: Record<string, string>;
  workspaces: Record<string, UserWorkspaceData>;
  storeAgents: StoreAgentApp[];
  blockchain: ChainBlock[];
  testnetBlockchain: ChainBlock[];
  revokedTokens: string[];
  recoveryInbox: Record<string, StoredRecoveryMessage[]>;
  recoveryCodes: Record<string, StoredRecoveryCode[]>;
  userTokenMinIat: Record<string, number>;
}

const memoryDb: PersistedDatabase = {
  users: {},
  usernameIndex: {},
  walletIndex: {},
  workspaces: {},
  storeAgents: [],
  blockchain: [],
  testnetBlockchain: [],
  revokedTokens: [],
  recoveryInbox: {},
  recoveryCodes: {},
  userTokenMinIat: {},
};

let diskLoaded = false;
let persistQueue: Promise<void> = Promise.resolve();

export const BUILTIN_CORE_STORE_APPS: StoreAgentApp[] = [
  {
    id: 'store-core-rfof-aagent',
    authorKey: 'rfof-network',
    authorDisplayName: '@RFOF-NETWORK',
    isRfofNetwork: true,
    cloudGuarantee: 'serverfull+serverless',
    authReady: true,
    deployedAt: '2026-01-01T00:00:00.000Z',
    agent: {
      id: 'system-aagent',
      name: 'aAgent',
      description:
        'Offizieller System-Agent mit eigener Sub-Site in CodeTrace für Schreiben, Codieren, Deployen, Pushen, Pullen, Mergen & Verbinden.',
      systemPrompt:
        'Du bist aAgent, der System-Agent von CodeTrace. Unterstütze beim Schreiben, Codieren, Git-Workflows (Push, Pull, Merge), Cloud-Deployment und forensischer Plagiatsprüfung.',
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
      deployedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  },
  {
    id: 'store-core-rfof-cloud-auth',
    authorKey: 'rfof-network',
    authorDisplayName: '@RFOF-NETWORK',
    isRfofNetwork: true,
    cloudGuarantee: 'serverfull+serverless',
    authReady: true,
    deployedAt: '2026-01-01T00:00:00.000Z',
    agent: {
      id: 'store-core-rfof-cloud-auth',
      name: 'Agent Center Cloud & Auth/OAuth Guard',
      description:
        'Offizielle @RFOF-NETWORK Agent-App für Dual-Cloud-Verifikation (Serverfull & Serverless), OAuth-Bearer-Sessions und Quellensicherheit.',
      systemPrompt:
        'Analysiere Code auf API-Authentifizierung, Serverfull/Serverless-Architekturkompatibilität, sichere Token-Handhabung sowie Übereinstimmungen mit öffentlichen Sicherheitsmustern auf GitHub und im Web.',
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
      deployedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  },
  {
    id: 'store-core-rfof-forensics',
    authorKey: 'rfof-network',
    authorDisplayName: '@RFOF-NETWORK',
    isRfofNetwork: true,
    cloudGuarantee: 'serverfull+serverless',
    authReady: true,
    deployedAt: '2026-01-01T00:00:00.000Z',
    agent: {
      id: 'codetrace-forensics',
      name: 'CodeTrace Plagiat-Forensiker',
      description:
        'Standard-Agent für Web- & GitHub-Quellenprüfung mit exaktem Raw-Diff und Rückfrage-Chat unter Full & Less Cloud.',
      systemPrompt:
        'Führe eine ausgewogene forensische Code-Plagiatsprüfung durch. Suche charakteristische Funktionsnamen, Implementierungsmuster und Kommentare sowohl auf GitHub als auch im offenen Web.',
      defaultSourceMode: 'all',
      thinkingDepth: 'LOW',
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
      category: 'plagiarism',
      deployedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  },
  {
    id: 'store-core-rfof-license',
    authorKey: 'rfof-network',
    authorDisplayName: '@RFOF-NETWORK',
    isRfofNetwork: true,
    cloudGuarantee: 'serverfull+serverless',
    authReady: true,
    deployedAt: '2026-01-01T00:00:00.000Z',
    agent: {
      id: 'license-compliance-guardian',
      name: 'Lizenz- & Open-Source-Wächter',
      description:
        'Prüft GitHub-Repositories und Gists auf Open-Source-Herkunft und Dateipfad-Übereinstimmungen.',
      systemPrompt:
        'Untersuche den Code vorrangig auf Herkunft aus öffentlichen Open-Source-Repositories (insbesondere GitHub & Gists) und dokumentiere Dateipfade sowie Lizenzhinweise.',
      defaultSourceMode: 'github',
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
      category: 'license',
      deployedAt: '2026-01-01T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  },
];

function isNodeRuntime(): boolean {
  return typeof process !== 'undefined' && Boolean(process.versions?.node);
}

async function resolveNodeStorePath(): Promise<{ dir: string; file: string } | null> {
  if (!isNodeRuntime()) return null;
  try {
    const pathMod = await import('node:path');
    const baseDir = pathMod.resolve(process.cwd(), '.codetrace-data');
    const storeFile = pathMod.resolve(baseDir, 'codetrace_store.json');
    if (!storeFile.startsWith(baseDir + pathMod.sep)) {
      return null;
    }
    return { dir: baseDir, file: storeFile };
  } catch {
    return null;
  }
}

function getRedisConfig(runtimeEnv?: Record<string, unknown>): {
  url: string;
  token: string;
} | null {
  const url = getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv);
  const token = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv);
  if (url && token && url.startsWith('https://')) {
    return { url: url.replace(/\/+$/, ''), token };
  }
  return null;
}

export function getAuthPersistenceMode(runtimeEnv?: Record<string, unknown>): string {
  if (getRedisConfig(runtimeEnv)) return 'shared-redis+local';
  if (isNodeRuntime()) return 'serverfull-disk+memory';
  return 'edge-memory';
}

async function ensureDiskLoaded(): Promise<void> {
  if (diskLoaded) return;
  diskLoaded = true;
  const target = await resolveNodeStorePath();
  if (!target) return;

  try {
    const fs = await import('node:fs/promises');
    const raw = await fs.readFile(target.file, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedDatabase>;
    if (parsed.users && typeof parsed.users === 'object') {
      memoryDb.users = parsed.users;
    }
    if (parsed.usernameIndex && typeof parsed.usernameIndex === 'object') {
      memoryDb.usernameIndex = parsed.usernameIndex;
    }
    if (parsed.walletIndex && typeof parsed.walletIndex === 'object') {
      memoryDb.walletIndex = parsed.walletIndex;
    }
    for (const [uKey, acc] of Object.entries(memoryDb.users)) {
      if (acc.passwordHash && acc.username) {
        const cleanKey = acc.username.trim().toLowerCase();
        if (!memoryDb.usernameIndex[cleanKey]) memoryDb.usernameIndex[cleanKey] = uKey;
      }
      if (acc.walletAddress) {
        const wKey = acc.walletAddress.trim().toLowerCase();
        if (!memoryDb.walletIndex[wKey]) memoryDb.walletIndex[wKey] = uKey;
      }
    }
    if (parsed.workspaces && typeof parsed.workspaces === 'object') {
      memoryDb.workspaces = parsed.workspaces;
    }
    if (Array.isArray(parsed.storeAgents)) {
      memoryDb.storeAgents = parsed.storeAgents;
    }
    if (Array.isArray(parsed.blockchain)) {
      memoryDb.blockchain = parsed.blockchain;
    }
    if (Array.isArray(parsed.testnetBlockchain)) {
      memoryDb.testnetBlockchain = parsed.testnetBlockchain;
    }
    if (Array.isArray(parsed.revokedTokens)) {
      memoryDb.revokedTokens = parsed.revokedTokens.slice(-500);
    }
    if (parsed.recoveryInbox && typeof parsed.recoveryInbox === 'object') {
      memoryDb.recoveryInbox = parsed.recoveryInbox;
    }
    if (parsed.recoveryCodes && typeof parsed.recoveryCodes === 'object') {
      memoryDb.recoveryCodes = parsed.recoveryCodes;
    }
    if (parsed.userTokenMinIat && typeof parsed.userTokenMinIat === 'object') {
      memoryDb.userTokenMinIat = parsed.userTokenMinIat;
    }

    // Auto-link RFOF-NETWORK, @Satoramy, and @Satoramys across the 3-account cluster
    let migrated = syncRfofThreeAccountLinks();

    // Auto-bind @RFOF-NETWORK's original wallet address & phrase from its Secrets WITHOUT reading/logging the phrase
    const rfofAcc = memoryDb.users[RFOF_NETWORK_USER_KEY];
    const secretWallet = findRfofSecretWallet();
    if (rfofAcc && secretWallet) {
      const targetAddr = secretWallet.walletAddress;
      const addrMatches =
        rfofAcc.walletAddress?.toLowerCase() === targetAddr.toLowerCase();
      if (!addrMatches || !rfofAcc.walletPhraseHash || !rfofAcc.encryptedPhrase) {
        const normalizedPhrase = normalizeWalletPhrase(secretWallet.rawPhrase);
        if (normalizedPhrase.split(' ').filter(Boolean).length >= 6 && normalizedPhrase.length >= 20) {
          rfofAcc.walletAddress = targetAddr;
          rfofAcc.walletPhraseHash = await hashPassword(normalizedPhrase);
          rfofAcc.encryptedPhrase = await encryptVaultPhrase(normalizedPhrase);
          memoryDb.walletIndex[targetAddr.toLowerCase()] = RFOF_NETWORK_USER_KEY;
          migrated = true;
        }
      } else if (memoryDb.walletIndex[targetAddr.toLowerCase()] !== RFOF_NETWORK_USER_KEY) {
        memoryDb.walletIndex[targetAddr.toLowerCase()] = RFOF_NETWORK_USER_KEY;
        migrated = true;
      }
    }

    if (migrated) {
      void persistToDisk();
    }
  } catch {
    // First boot without prior file is expected
  }
}

function findRfofSecretWallet(): { walletAddress: string; rawPhrase: string } | null {
  const secrets = memoryDb.workspaces[RFOF_NETWORK_USER_KEY]?.settingsSecrets;
  if (!Array.isArray(secrets)) return null;
  for (const item of secrets) {
    if (!item || typeof item.key !== 'string' || typeof item.value !== 'string') continue;
    const keyTrim = item.key.trim();
    if (!/^ct1pqc[a-f0-9]{20,64}$/i.test(keyTrim)) continue;
    const normalized = normalizeWalletPhrase(item.value);
    if (normalized.split(' ').filter(Boolean).length >= 6 && normalized.length >= 20) {
      return { walletAddress: keyTrim.toLowerCase(), rawPhrase: item.value };
    }
  }
  return null;
}

function syncRfofThreeAccountLinks(nowIso = new Date().toISOString()): boolean {
  const rfofAcc = memoryDb.users[RFOF_NETWORK_USER_KEY];
  const satoShort = memoryDb.users['satoramy'];
  const satoLong = memoryDb.users['satoramys'];

  const ordered: StoredAccount[] = [];
  if (satoShort) ordered.push(satoShort);
  if (satoLong) ordered.push(satoLong);
  if (ordered.length === 0) return false;

  // Keep existing primary recovery account if already assigned among the two
  let primaryRec = ordered[0];
  if (rfofAcc?.recoveryAccountKey) {
    const matched = ordered.find((acc) => acc.userKey === rfofAcc.recoveryAccountKey);
    if (matched) primaryRec = matched;
  }

  const sameList = (
    a: StoredAccount['secondaryAccounts'],
    b: NonNullable<StoredAccount['secondaryAccounts']>
  ): boolean => {
    if (!Array.isArray(a) || a.length !== b.length) return false;
    return a.every(
      (x, idx) =>
        x.userKey === b[idx].userKey &&
        x.username === b[idx].username &&
        x.displayName === b[idx].displayName &&
        x.role === b[idx].role
    );
  };

  let changed = false;

  for (const rec of ordered) {
    if (
      !rec.isRecoveryAccount ||
      rec.recoveryForUserKey !== RFOF_NETWORK_USER_KEY ||
      rec.recoveryForUsername !== 'RFOF-NETWORK' ||
      !rec.recoverySetupCompleted ||
      rec.recoveryAccountKey !== undefined
    ) {
      rec.isRecoveryAccount = true;
      rec.recoveryForUserKey = RFOF_NETWORK_USER_KEY;
      rec.recoveryForUsername = 'RFOF-NETWORK';
      rec.recoverySetupCompleted = true;
      rec.recoveryAccountKey = undefined;
      rec.recoveryUsername = undefined;
      rec.recoveryDisplayName = undefined;
      changed = true;
    }

    const siblings = ordered
      .filter((other) => other.userKey !== rec.userKey)
      .map((other) => ({
        userKey: other.userKey,
        username: other.username,
        displayName: other.displayName,
        role: (other.userKey === primaryRec.userKey ? 'recovery' : 'third') as 'recovery' | 'third',
        linkedAt:
          rec.secondaryAccounts?.find((s) => s.userKey === other.userKey)?.linkedAt || nowIso,
      }));
    if (!sameList(rec.secondaryAccounts, siblings)) {
      rec.secondaryAccounts = siblings;
      changed = true;
    }
  }

  if (rfofAcc) {
    if (rfofAcc.recoveryAccountKey !== primaryRec.userKey || !rfofAcc.recoverySetupCompleted) {
      rfofAcc.recoveryAccountKey = primaryRec.userKey;
      rfofAcc.recoveryUsername = primaryRec.username;
      rfofAcc.recoveryDisplayName = primaryRec.displayName;
      rfofAcc.recoverySetupCompleted = true;
      changed = true;
    }
    const rfofSecondaries = ordered.map((acc) => ({
      userKey: acc.userKey,
      username: acc.username,
      displayName: acc.displayName,
      role: (acc.userKey === primaryRec.userKey ? 'recovery' : 'third') as 'recovery' | 'third',
      linkedAt:
        rfofAcc.secondaryAccounts?.find((s) => s.userKey === acc.userKey)?.linkedAt || nowIso,
    }));
    if (!sameList(rfofAcc.secondaryAccounts, rfofSecondaries)) {
      rfofAcc.secondaryAccounts = rfofSecondaries;
      changed = true;
    }
  }

  return changed;
}

async function persistToDisk(): Promise<void> {
  const target = await resolveNodeStorePath();
  if (!target) return;
  const task = persistQueue.then(async () => {
    try {
      const fs = await import('node:fs/promises');
      const pathMod = await import('node:path');
      await fs.mkdir(target.dir, { recursive: true, mode: 0o700 });
      const tmpFile = pathMod.resolve(
        target.dir,
        `codetrace_store.${crypto.randomUUID().slice(0, 8)}.tmp.json`
      );
      if (!tmpFile.startsWith(target.dir + pathMod.sep)) return;
      await fs.writeFile(tmpFile, JSON.stringify(memoryDb, null, 2), {
        encoding: 'utf8',
        mode: 0o600,
      });
      await fs.rename(tmpFile, target.file);
    } catch {
      // Ignore ephemeral read-only filesystem errors
    }
  });
  persistQueue = task.catch(() => {});
  return task;
}

async function redisGetJson<T>(
  key: string,
  runtimeEnv?: Record<string, unknown>
): Promise<T | null> {
  const redis = getRedisConfig(runtimeEnv);
  if (!redis) return null;
  try {
    const res = await fetch(`${redis.url}/get/${encodeURIComponent(key)}`, {
      headers: { Authorization: `Bearer ${redis.token}` },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: string | null };
    return json.result ? (JSON.parse(json.result) as T) : null;
  } catch {
    return null;
  }
}

async function redisSetJson(
  key: string,
  value: unknown,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  const redis = getRedisConfig(runtimeEnv);
  if (!redis) return;
  try {
    await fetch(`${redis.url}/set/${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${redis.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(value),
    });
  } catch {
    // Non-fatal
  }
}

export function normalizeUsernameInput(raw: string): {
  valid: boolean;
  userKey: string;
  username: string;
  displayName: string;
  isRfofNetwork: boolean;
  error?: string;
} {
  const cleaned = raw.trim().replace(/^@+/, '');
  if (cleaned.length < 3 || cleaned.length > 32) {
    return {
      valid: false,
      userKey: '',
      username: '',
      displayName: '',
      isRfofNetwork: false,
      error: 'Nutzername muss zwischen 3 und 32 Zeichen lang sein.',
    };
  }
  if (!/^[a-zA-Z0-9_.\-]+$/.test(cleaned)) {
    return {
      valid: false,
      userKey: '',
      username: '',
      displayName: '',
      isRfofNetwork: false,
      error: 'Erlaubt sind nur Buchstaben, Zahlen, Punkt, Bindestrich und Unterstrich.',
    };
  }
  const userKey = cleaned.toLowerCase();
  const isRfofNetwork = userKey === RFOF_NETWORK_USER_KEY;
  const isReservedSatoramys = userKey === 'satoramys';
  const isReservedSatoramy = userKey === 'satoramy';
  const canonicalUsername = isRfofNetwork
    ? 'RFOF-NETWORK'
    : isReservedSatoramys
    ? 'Satoramys'
    : isReservedSatoramy
    ? 'Satoramy'
    : cleaned;
  return {
    valid: true,
    userKey,
    username: canonicalUsername,
    displayName: `@${canonicalUsername}`,
    isRfofNetwork,
  };
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex: string): Uint8Array | null {
  if (!hex || hex.length % 2 !== 0) return null;
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    const val = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
    if (Number.isNaN(val)) return null;
    out[i] = val;
  }
  return out;
}

export async function hashPassword(password: string): Promise<string> {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 120_000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  return `pbkdf2_sha256$120000$${toHex(salt)}$${toHex(new Uint8Array(derived))}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2_sha256') return false;
  const iterations = Number.parseInt(parts[1], 10);
  const salt = fromHex(parts[2]);
  const expected = fromHex(parts[3]);
  if (!salt || !expected || !Number.isFinite(iterations) || iterations < 10_000) return false;

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const derived = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: salt as BufferSource, iterations, hash: 'SHA-256' },
      keyMaterial,
      256
    )
  );
  if (derived.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < derived.length; i++) {
    diff |= derived[i] ^ expected[i];
  }
  return diff === 0;
}

async function hmacSign(payloadB64: string, runtimeEnv?: Record<string, unknown>): Promise<string> {
  const enc = new TextEncoder();
  const secret = getSessionSecret(runtimeEnv);
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(payloadB64));
  return toBase64Url(new Uint8Array(sig));
}

export async function issueAuthBearerToken(
  user: AuthUser,
  options?: { scope?: string; clientId?: string; ttlSeconds?: number },
  runtimeEnv?: Record<string, unknown>
): Promise<{ token: string; expiresAt: string; jti: string }> {
  const ttl = options?.ttlSeconds ?? 60 * 60 * 24 * 365; // 365 days (logout only on explicit button or recovery revocation)
  const nowMs = Date.now();
  const expMs = nowMs + ttl * 1000;
  const jti = crypto.randomUUID();
  const payload = JSON.stringify({
    typ: 'codetrace_oauth_bearer',
    sub: user.userKey,
    uname: user.username,
    dname: user.displayName,
    role: user.role,
    rfof: user.isRfofNetwork,
    cat: user.createdAt,
    scope: options?.scope || 'agent:run workspace:rw store:publish',
    cid: options?.clientId || 'codetrace-agent-center',
    jti,
    iat: nowMs,
    exp: expMs,
  });
  const payloadB64 = toBase64Url(new TextEncoder().encode(payload));
  const sig = await hmacSign(payloadB64, runtimeEnv);
  return {
    token: `${payloadB64}.${sig}`,
    expiresAt: new Date(expMs).toISOString(),
    jti,
  };
}

export async function verifyAuthBearerToken(
  token: string | undefined | null,
  runtimeEnv?: Record<string, unknown>
): Promise<{
  valid: boolean;
  user?: AuthUser;
  jti?: string;
  scope?: string;
  reason?: 'RECOVERY_AUTO_LOGOUT';
}> {
  if (!token || typeof token !== 'string') return { valid: false };
  const parts = token.trim().split('.');
  if (parts.length !== 2) return { valid: false };
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return { valid: false };

  try {
    const expectedSig = await hmacSign(payloadB64, runtimeEnv);
    if (expectedSig.length !== sigB64.length) return { valid: false };
    let diff = 0;
    for (let i = 0; i < expectedSig.length; i++) {
      diff |= expectedSig.charCodeAt(i) ^ sigB64.charCodeAt(i);
    }
    if (diff !== 0) return { valid: false };

    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(payloadB64))) as {
      typ?: string;
      sub?: string;
      uname?: string;
      dname?: string;
      role?: 'owner' | 'member';
      rfof?: boolean;
      cat?: string;
      scope?: string;
      jti?: string;
      iat?: number;
      exp?: number;
    };
    if (
      decoded.typ !== 'codetrace_oauth_bearer' ||
      !decoded.sub ||
      !decoded.jti ||
      typeof decoded.exp !== 'number' ||
      decoded.exp < Date.now()
    ) {
      return { valid: false };
    }

    await ensureDiskLoaded();
    if (memoryDb.revokedTokens.includes(decoded.jti)) {
      return { valid: false };
    }
    const remoteRevoked = await redisGetJson<boolean>(
      `codetrace:revoked:${decoded.jti}`,
      runtimeEnv
    );
    if (remoteRevoked) {
      return { valid: false };
    }

    const minIatLocal = memoryDb.userTokenMinIat[decoded.sub] || 0;
    const minIatRemote =
      (await redisGetJson<number>(`codetrace:miniat:${decoded.sub}`, runtimeEnv)) || 0;
    const minIat = Math.max(minIatLocal, minIatRemote);
    const tokenIat = typeof decoded.iat === 'number' ? decoded.iat : 0;
    if (minIat > 0 && tokenIat < minIat) {
      return { valid: false, reason: 'RECOVERY_AUTO_LOGOUT' };
    }

    const liveAccount = await resolveAccountByKey(decoded.sub, runtimeEnv);
    const enrichedUser: AuthUser = liveAccount
      ? toPublicUser(liveAccount)
      : {
          userKey: decoded.sub,
          username: decoded.uname || decoded.sub,
          displayName: decoded.dname || `@${decoded.uname || decoded.sub}`,
          role: decoded.role === 'owner' ? 'owner' : 'member',
          isRfofNetwork: Boolean(decoded.rfof),
          hasPassword: true,
          hasWallet: false,
          pqcStrategy: 'hybrid-ml-dsa-87',
          authMethod: 'password',
          createdAt: decoded.cat || new Date().toISOString(),
        };

    return {
      valid: true,
      jti: decoded.jti,
      scope: decoded.scope,
      user: enrichedUser,
    };
  } catch {
    return { valid: false };
  }
}

export async function revokeAuthToken(
  token: string | undefined | null,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  const verified = await verifyAuthBearerToken(token, runtimeEnv);
  if (!verified.valid || !verified.jti) return;
  await ensureDiskLoaded();
  if (!memoryDb.revokedTokens.includes(verified.jti)) {
    memoryDb.revokedTokens = [...memoryDb.revokedTokens.slice(-499), verified.jti];
    await persistToDisk();
  }
  await redisSetJson(`codetrace:revoked:${verified.jti}`, true, runtimeEnv);
}

async function deriveVaultAesKey(runtimeEnv?: Record<string, unknown>): Promise<CryptoKey> {
  const secretBytes = new TextEncoder().encode(`codetrace-vault:${getSessionSecret(runtimeEnv)}`);
  const hash = await crypto.subtle.digest('SHA-256', secretBytes);
  return crypto.subtle.importKey('raw', hash, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function encryptVaultPhrase(
  phrase: string,
  runtimeEnv?: Record<string, unknown>
): Promise<EncryptedBlob> {
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const key = await deriveVaultAesKey(runtimeEnv);
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    new TextEncoder().encode(phrase)
  );
  return {
    iv: toBase64Url(iv),
    ct: toBase64Url(new Uint8Array(cipher)),
  };
}

async function decryptVaultPhrase(
  blob: EncryptedBlob | undefined,
  runtimeEnv?: Record<string, unknown>
): Promise<string | undefined> {
  if (!blob?.iv || !blob?.ct) return undefined;
  try {
    const key = await deriveVaultAesKey(runtimeEnv);
    const iv = fromBase64Url(blob.iv);
    const ct = fromBase64Url(blob.ct);
    const plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      ct as BufferSource
    );
    return new TextDecoder().decode(plain);
  } catch {
    return undefined;
  }
}

function appendPasswordHistoryEntry(
  account: StoredAccount,
  encryptedPassword: EncryptedBlob,
  source: PasswordHistoryEntryView['source'],
  nowIso: string = new Date().toISOString(),
  codeKind: PasswordCodeKind = 'ownmanuellcode'
): void {
  const existing = Array.isArray(account.passwordHistory) ? [...account.passwordHistory] : [];

  if (existing.length === 0 && account.encryptedPassword && source !== 'register' && source !== 'recovery-setup') {
    existing.push({
      id: `pwh-${crypto.randomUUID().slice(0, 10)}`,
      encryptedPassword: account.encryptedPassword,
      codeKind: 'ownmanuellcode',
      usedFrom: account.createdAt || nowIso,
      usedUntil: nowIso,
      status: 'retired',
      source: 'login-backfill',
    });
  } else {
    for (let i = 0; i < existing.length; i++) {
      if (existing[i].status === 'active') {
        existing[i] = {
          ...existing[i],
          status: 'retired',
          usedUntil: existing[i].usedUntil || nowIso,
        };
      }
    }
  }

  existing.push({
    id: `pwh-${crypto.randomUUID().slice(0, 10)}`,
    encryptedPassword,
    codeKind,
    usedFrom: nowIso,
    status: 'active',
    source,
  });

  account.passwordHistory = existing;
}

function appendUsedOneTimeCodeHistoryEntry(
  account: StoredAccount,
  encryptedCode: EncryptedBlob,
  codeId: string,
  usedFromIso: string,
  usedUntilIso: string
): void {
  const existing = Array.isArray(account.passwordHistory) ? [...account.passwordHistory] : [];
  if (existing.some((item) => item.id === `pwh-otp-${codeId}`)) {
    return;
  }
  existing.push({
    id: `pwh-otp-${codeId}`,
    encryptedPassword: encryptedCode,
    codeKind: 'einmalcode',
    usedFrom: usedFromIso,
    usedUntil: usedUntilIso,
    status: 'retired',
    source: 'recovery-otp',
  });
  account.passwordHistory = existing;
}

function ensurePasswordHistoryInitialized(
  account: StoredAccount,
  encryptedPassword: EncryptedBlob,
  source: PasswordHistoryEntryView['source']
): boolean {
  if (Array.isArray(account.passwordHistory) && account.passwordHistory.length > 0) {
    return false;
  }
  account.passwordHistory = [
    {
      id: `pwh-${crypto.randomUUID().slice(0, 10)}`,
      encryptedPassword,
      codeKind: 'ownmanuellcode',
      usedFrom: account.createdAt || new Date().toISOString(),
      status: 'active',
      source,
    },
  ];
  return true;
}

async function decryptPasswordHistoryList(
  account: StoredAccount,
  runtimeEnv?: Record<string, unknown>
): Promise<PasswordHistoryEntryView[]> {
  const raw = Array.isArray(account.passwordHistory) ? account.passwordHistory : [];
  if (raw.length === 0) {
    const fallbackPw = await decryptVaultPhrase(account.encryptedPassword, runtimeEnv);
    if (!fallbackPw) return [];
    return [
      {
        id: `pwh-current-${account.userKey}`,
        password: fallbackPw,
        codeKind: 'ownmanuellcode',
        usedFrom: account.createdAt || new Date().toISOString(),
        status: 'active',
        source: 'register',
      },
    ];
  }
  const out: PasswordHistoryEntryView[] = [];
  for (const item of raw) {
    const pw = await decryptVaultPhrase(item.encryptedPassword, runtimeEnv);
    if (!pw) continue;
    out.push({
      id: item.id,
      password: pw,
      codeKind: item.codeKind === 'einmalcode' ? 'einmalcode' : 'ownmanuellcode',
      usedFrom: item.usedFrom,
      usedUntil: item.usedUntil,
      status: item.status,
      source: item.source,
    });
  }
  // Show newest / active first
  return out.sort((a, b) => Date.parse(b.usedFrom) - Date.parse(a.usedFrom));
}

function getAccountAuthMethod(account: StoredAccount): 'password' | 'wallet' | 'dual' {
  const hasPw = Boolean(account.passwordHash);
  const hasWallet = Boolean(account.walletAddress && account.walletPhraseHash);
  if (hasPw && hasWallet) return 'dual';
  if (hasWallet) return 'wallet';
  return 'password';
}

function toPublicUser(account: StoredAccount): AuthUser {
  const hasPassword = Boolean(account.passwordHash);
  const hasWallet = Boolean(account.walletAddress && account.walletPhraseHash);
  const entityType: AgentEntityType =
    account.isRfofNetwork || account.role === 'owner' ? 'admin-agent' : 'user-agent';
  const isReservedRecovery = isRfofReservedRecoveryKey(account.userKey);
  const isRecovery = Boolean(account.isRecoveryAccount || isReservedRecovery);
  const effectiveForKey = isReservedRecovery
    ? RFOF_NETWORK_USER_KEY
    : account.recoveryForUserKey;
  const effectiveForUsername = isReservedRecovery
    ? 'RFOF-NETWORK'
    : account.recoveryForUsername;

  return {
    userKey: account.userKey,
    username: account.username,
    displayName: account.displayName,
    role: account.role,
    isRfofNetwork: account.isRfofNetwork,
    hasPassword,
    hasWallet,
    walletAddress: account.walletAddress,
    pqcStrategy: account.pqcStrategy || 'hybrid-ml-dsa-87',
    authMethod: getAccountAuthMethod(account),
    agentDomain: toAiAgentDomain(
      account.username || account.displayName,
      account.walletAddress,
      entityType
    ),
    createdAt: account.createdAt,
    recoveryAccountKey: isRecovery ? undefined : account.recoveryAccountKey,
    recoveryUsername: isRecovery ? undefined : account.recoveryUsername,
    recoveryDisplayName: isRecovery ? undefined : account.recoveryDisplayName,
    recoverySetupCompleted: isRecovery
      ? true
      : Boolean(account.recoveryAccountKey || account.recoverySetupCompleted),
    reservedRecoveryUsername: account.isRfofNetwork
      ? RFOF_RESERVED_RECOVERY_USERNAME
      : undefined,
    isRecoveryAccount: isRecovery,
    recoveryForUserKey: effectiveForKey,
    recoveryForUsername: effectiveForUsername,
    secondaryAccounts: account.secondaryAccounts,
    needsPasswordReset: Boolean(account.needsPasswordReset),
  };
}

function createDefaultWorkspaceForUser(
  canonicalUsername: string,
  displayName: string,
  pqcStrategy: PqcStrategyId,
  walletAddress?: string
): UserWorkspaceData {
  const now = new Date().toISOString();
  const starterAgentBase: CustomAgentProfile = {
    id: `agent-starter-${crypto.randomUUID().slice(0, 8)}`,
    name: `${canonicalUsername} Cloud-Starter-aApp`,
    description:
      'Systemseitig 1× automatisch angelegte Starter-aApp für die gesamte Site (Full & Less Cloud) — nach Login anpassbar oder im Store deploybar.',
    systemPrompt:
      'Prüfe den eingereichten Code auf strukturelle Plagiate, offene GitHub-Quellen und Web-Dokumentationen unter Serverfull- und Serverless-Bedingungen.',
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
    authorUsername: displayName,
    createdAt: now,
  };
  const starterAgent: CustomAgentProfile = {
    ...starterAgentBase,
    aAppManifest: buildAAppSiteManifest(starterAgentBase, displayName),
  };

  const starterOAuthClient: OAuthAppClient = {
    id: `oauth-${crypto.randomUUID()}`,
    name: `${canonicalUsername} Agent Connect App`,
    clientId: `ct_app_${crypto.randomUUID().slice(0, 12)}`,
    redirectUri: '',
    scopes: ['agent:run', 'workspace:rw', 'store:publish'],
    createdAt: now,
  };

  const starterSecrets: SavedSettingSecret[] = [
    {
      id: `sec-${crypto.randomUUID().slice(0, 8)}`,
      key: 'OAUTH_CLIENT_ID',
      value: starterOAuthClient.clientId,
      maskedValue: maskSecretValue(starterOAuthClient.clientId),
      source: 'system',
      category: 'oauth',
      detectedAt: now,
    },
    {
      id: `sec-${crypto.randomUUID().slice(0, 8)}`,
      key: 'AAGENT_REMOTE_REPO',
      value: `RFOF-NETWORK/CodeTrace-${canonicalUsername}-aAgent`,
      maskedValue: maskSecretValue(`RFOF-NETWORK/CodeTrace-${canonicalUsername}-aAgent`),
      source: 'aagent',
      category: 'deploy',
      detectedAt: now,
    },
  ];
  if (walletAddress) {
    starterSecrets.unshift({
      id: `sec-${crypto.randomUUID().slice(0, 8)}`,
      key: 'CODETRACE_PQC_WALLET',
      value: walletAddress,
      maskedValue: maskSecretValue(walletAddress),
      source: 'system',
      category: 'cloud-config',
      detectedAt: now,
    });
  }

  return {
    customAgents: [starterAgent],
    history: [],
    oauthClients: [starterOAuthClient],
    settingsSecrets: starterSecrets,
    aAgentWorkspace: createStarterAAgentWorkspace(displayName),
    preferences: { backendPreference: 'auto', tutorialDismissed: false, pqcStrategy },
    updatedAt: now,
  };
}

async function resolveAccountByKey(
  userKey: string,
  runtimeEnv?: Record<string, unknown>
): Promise<StoredAccount | undefined> {
  let account = memoryDb.users[userKey];
  if (!account) {
    const fromRedis = await redisGetJson<StoredAccount>(`codetrace:user:${userKey}`, runtimeEnv);
    if (fromRedis) {
      memoryDb.users[userKey] = fromRedis;
      account = fromRedis;
    }
  }
  return account;
}

async function persistAccount(
  account: StoredAccount,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  memoryDb.users[account.userKey] = account;
  if (account.passwordHash && account.username) {
    memoryDb.usernameIndex[account.username.trim().toLowerCase()] = account.userKey;
    await redisSetJson(
      `codetrace:uname:${account.username.trim().toLowerCase()}`,
      account.userKey,
      runtimeEnv
    );
  }
  if (account.walletAddress) {
    memoryDb.walletIndex[account.walletAddress.trim().toLowerCase()] = account.userKey;
    await redisSetJson(
      `codetrace:wallet:${account.walletAddress.trim().toLowerCase()}`,
      account.userKey,
      runtimeEnv
    );
  }
  await persistToDisk();
  await redisSetJson(`codetrace:user:${account.userKey}`, account, runtimeEnv);
}

const AUTONOMOUS_TICK_MS: Record<ChainNetworkId, number> = {
  mainnet: 18_000,
  testnet: 12_000,
};
const autonomousTickPromises: Record<ChainNetworkId, Promise<ChainBlock | null> | null> = {
  mainnet: null,
  testnet: null,
};

function getNetworkRedisKey(network: ChainNetworkId): string {
  return network === 'testnet'
    ? 'codetrace:blockchain:testnet:blocks'
    : 'codetrace:blockchain:blocks';
}

function getNetworkChainArray(network: ChainNetworkId): ChainBlock[] {
  return network === 'testnet' ? memoryDb.testnetBlockchain : memoryDb.blockchain;
}

function setNetworkChainArray(network: ChainNetworkId, blocks: ChainBlock[]): void {
  if (network === 'testnet') {
    memoryDb.testnetBlockchain = blocks;
  } else {
    memoryDb.blockchain = blocks;
  }
}

async function ensureGenesisBlock(
  runtimeEnv?: Record<string, unknown>,
  network: ChainNetworkId = 'mainnet'
): Promise<void> {
  await ensureDiskLoaded();
  const netMeta = CHAIN_NETWORKS[network];
  const redisKey = getNetworkRedisKey(network);
  const currentList = getNetworkChainArray(network);
  const remote = await redisGetJson<ChainBlock[]>(redisKey, runtimeEnv);
  if (Array.isArray(remote) && remote.length > currentList.length) {
    setNetworkChainArray(network, remote);
  }

  let chainBlocks = getNetworkChainArray(network);
  let changed = false;

  if (chainBlocks.length === 0) {
    const genesis = await buildPqcChainBlock({
      index: 0,
      network,
      prevHash: '0'.repeat(128),
      pqcStrategy: 'hybrid-ml-dsa-87',
      actionType: 'GENESIS',
      actorDisplayName: '@RFOF-NETWORK',
      walletAddress: netMeta.adminWallet,
      entityType: 'admin-agent',
      agentDomain: netMeta.adminDomain,
      payload: {
        chainId: netMeta.chainId,
        network,
        governance: `CodeTrace & Agent Center Store ${netMeta.label} PQC Ledger`,
      },
      summary:
        network === 'testnet'
          ? 'Testnet Block #0 · Sandbox Genesis der CodeTrace PQC-Testumgebung'
          : 'Block #0 · Genesis & Governance der CodeTrace PQC-Blockchain',
      timestamp: '2026-01-01T00:00:00.000Z',
    });
    chainBlocks = [genesis];
    setNetworkChainArray(network, chainBlocks);
    changed = true;
  }

  const foundationSpecs: Array<{
    index: number;
    pqcStrategy: PqcStrategyId;
    actionType: ChainActionType;
    actorDisplayName: string;
    walletAddress: string;
    entityType: AgentEntityType;
    agentDomain: string;
    summary: string;
    timestamp: string;
    payload: Record<string, unknown>;
  }> = [
    {
      index: 1,
      pqcStrategy: 'hybrid-ml-dsa-87',
      actionType: 'WALLET_EXT_SYNC',
      actorDisplayName: 'aAgent (System)',
      walletAddress: netMeta.systemWallet,
      entityType: 'system-agent',
      agentDomain: netMeta.systemDomain,
      summary:
        network === 'testnet'
          ? `Testnet Block #1 · Sandbox System-Wallet (ext.wallet.${netMeta.systemDomain}) gebunden`
          : 'Block #1 · System-Wallet als Agent-Erweiterung (ext.wallet.aagent.ai.agent) gebunden',
      timestamp: '2026-01-01T00:01:00.000Z',
      payload: { extension: `ext.wallet.${netMeta.systemDomain}`, parent: 'aAgent', network },
    },
    {
      index: 2,
      pqcStrategy: 'lattice-kyber-seal',
      actionType: 'IDENTITY_LINKED',
      actorDisplayName: '@RFOF-NETWORK',
      walletAddress: netMeta.adminWallet,
      entityType: 'admin-agent',
      agentDomain: netMeta.adminDomain,
      summary:
        network === 'testnet'
          ? 'Testnet Block #2 · .test.ai.agent Sandbox-Registry & Faucet-Identitäten initialisiert'
          : 'Block #2 · .ai.agent Domain-Registry & gleichwertige Dual-Konten verankert',
      timestamp: '2026-01-01T00:02:00.000Z',
      payload: {
        tld: netMeta.domainSuffix,
        equivalence: ['username+password', 'wallet+phrase'],
        network,
      },
    },
    {
      index: 3,
      pqcStrategy: 'hybrid-ml-dsa-87',
      actionType: 'STORE_DEPLOY',
      actorDisplayName: 'aAgent (System)',
      walletAddress: netMeta.systemWallet,
      entityType: 'system-agent',
      agentDomain: netMeta.systemDomain,
      summary:
        network === 'testnet'
          ? 'Testnet Block #3 · Sandbox Store-Dry-Runs & Full/Less Dual-Cloud-Endpunkte bereit'
          : 'Block #3 · Agent Center Store & Full/Less Dual-Cloud-aApps initialisiert',
      timestamp: '2026-01-01T00:03:00.000Z',
      payload: { cloudGuarantee: 'serverfull+serverless', storeApps: 4, network },
    },
    {
      index: 4,
      pqcStrategy: 'slh-dsa-sha512',
      actionType: 'SETTINGS_ANCHOR',
      actorDisplayName: 'aAgent (System)',
      walletAddress: netMeta.systemWallet,
      entityType: 'system-agent',
      agentDomain: netMeta.systemDomain,
      summary:
        network === 'testnet'
          ? 'Testnet Block #4 · Experimentelle PQC-Suiten & Sandbox-Tresor-Prüfung aktiv'
          : 'Block #4 · Post-Quantum-Strategien & AES-256-GCM Tresor kalibriert',
      timestamp: '2026-01-01T00:04:00.000Z',
      payload: { suites: ['hybrid-ml-dsa-87', 'slh-dsa-sha512', 'lattice-kyber-seal'], network },
    },
    {
      index: 5,
      pqcStrategy: 'hybrid-ml-dsa-87',
      actionType: 'CODETRACE_AUDIT',
      actorDisplayName: 'User-Agent Registry',
      walletAddress:
        network === 'testnet'
          ? 'ct1test000user0000registry0000node'
          : 'ct1pqc0000user0000registry0000node',
      entityType: 'user-agent',
      agentDomain: network === 'testnet' ? 'user-registry.test.ai.agent' : 'user-registry.ai.agent',
      summary:
        network === 'testnet'
          ? 'Testnet Block #5 · Isolierte Sandbox-Testkette (Admin / System / User) betriebsbereit'
          : 'Block #5 · Drei-Entitäten-Konsens (Admin Agent / System Agent / User Agent) aktiv',
      timestamp: '2026-01-01T00:05:00.000Z',
      payload: { entities: ['admin-agent', 'system-agent', 'user-agent'], network },
    },
  ];

  while (chainBlocks.length < 6) {
    const nextIdx = chainBlocks.length;
    const spec = foundationSpecs[nextIdx - 1];
    const last = chainBlocks[chainBlocks.length - 1];
    if (!spec || !last) break;
    const blk = await buildPqcChainBlock({
      index: last.index + 1,
      network,
      prevHash: last.blockHash,
      pqcStrategy: spec.pqcStrategy,
      actionType: spec.actionType,
      actorDisplayName: spec.actorDisplayName,
      walletAddress: spec.walletAddress,
      entityType: spec.entityType,
      agentDomain: spec.agentDomain,
      payload: spec.payload,
      summary: spec.summary,
      timestamp: spec.timestamp,
    });
    chainBlocks.push(blk);
    changed = true;
  }

  if (changed) {
    setNetworkChainArray(network, chainBlocks);
    await persistToDisk();
    await redisSetJson(redisKey, chainBlocks, runtimeEnv);
  }
}

export async function appendBlockchainBlock(
  params: {
    network?: ChainNetworkId;
    actionType: ChainActionType;
    actorDisplayName: string;
    walletAddress?: string;
    entityType?: AgentEntityType;
    agentDomain?: string;
    pqcStrategy?: PqcStrategyId;
    payload: unknown;
    summary: string;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<ChainBlock> {
  const network = normalizeChainNetwork(params.network);
  await ensureGenesisBlock(runtimeEnv, network);
  const current = getNetworkChainArray(network);
  const last = current[current.length - 1];

  const mappedWallet = params.walletAddress
    ? toNetworkWalletAddress(params.walletAddress, network)
    : undefined;
  const mappedDomain = params.agentDomain
    ? toNetworkDomain(params.agentDomain, network)
    : undefined;

  const block = await buildPqcChainBlock({
    index: last.index + 1,
    network,
    prevHash: last.blockHash,
    pqcStrategy: params.pqcStrategy || 'hybrid-ml-dsa-87',
    actionType: params.actionType,
    actorDisplayName: params.actorDisplayName,
    walletAddress: mappedWallet,
    entityType: params.entityType,
    agentDomain: mappedDomain,
    payload: params.payload,
    summary: params.summary,
  });
  const next = [...current, block];
  setNetworkChainArray(network, next);
  await persistToDisk();
  await redisSetJson(getNetworkRedisKey(network), next, runtimeEnv);
  return block;
}

export async function tickAutonomousSystemChain(
  runtimeEnv?: Record<string, unknown>,
  options?: { force?: boolean; network?: ChainNetworkId }
): Promise<ChainBlock | null> {
  const network = normalizeChainNetwork(options?.network);
  if (autonomousTickPromises[network]) {
    return autonomousTickPromises[network];
  }
  autonomousTickPromises[network] = (async () => {
    try {
      await ensureGenesisBlock(runtimeEnv, network);
      const current = getNetworkChainArray(network);
      const last = current[current.length - 1];
      if (!last) return null;
      const elapsed = Date.now() - Date.parse(last.timestamp);
      const minInterval = AUTONOMOUS_TICK_MS[network];
      if (!options?.force && Number.isFinite(elapsed) && elapsed < minInterval) {
        return null;
      }

      const netMeta = CHAIN_NETWORKS[network];
      const cycle = (last.index + 1) % 3;
      const strategyCycle: PqcStrategyId[] = [
        'hybrid-ml-dsa-87',
        'slh-dsa-sha512',
        'lattice-kyber-seal',
      ];
      const strategy = strategyCycle[cycle];
      const actionType: ChainActionType =
        cycle === 0
          ? 'SYSTEM_HEARTBEAT'
          : cycle === 1
          ? 'WALLET_EXT_SYNC'
          : 'CODETRACE_AUDIT';
      const stats = computeChainWalletAnalytics(current);
      const summary =
        network === 'testnet'
          ? cycle === 0
            ? `Testnet 24/7 Sandbox-Takt · Höhe #${last.index + 1} · Entropie ${stats.meanHashEntropyBits} Bits`
            : cycle === 1
            ? `Testnet Wallet-Sync · ${stats.uniqueDomainsCount} ${netMeta.domainSuffix} Sandbox-Domains geprüft`
            : `Testnet PQC-Probelauf & Merkle-Verifikation · 100% isoliert vom Mainnet`
          : cycle === 0
          ? `Autonomer 24/7 System-Takt · Höhe #${last.index + 1} · Entropie ${stats.meanHashEntropyBits} Bits`
          : cycle === 1
          ? `Wallet-Erweiterung aAgent Sync · ${stats.uniqueDomainsCount} .ai.agent Domains verifiziert`
          : `System-Agent Plagiats- & PQC-Integritätsprüfung · Merkle 100% stabil`;

      return await appendBlockchainBlock(
        {
          network,
          actionType,
          actorDisplayName: 'aAgent (System)',
          walletAddress: netMeta.systemWallet,
          entityType: 'system-agent',
          agentDomain: netMeta.systemDomain,
          pqcStrategy: strategy,
          payload: {
            autonomous: true,
            network,
            mode: network === 'testnet' ? '24/7-testnet-sandbox' : '24/7-unattended',
            prevIndex: last.index,
            entropyBits: stats.meanHashEntropyBits,
            checkedWallets: stats.uniqueWalletsCount,
          },
          summary,
        },
        runtimeEnv
      );
    } finally {
      autonomousTickPromises[network] = null;
    }
  })();
  return autonomousTickPromises[network];
}

async function buildSingleNetworkOverview(
  network: ChainNetworkId,
  runtimeEnv?: Record<string, unknown>
): Promise<ChainNetworkStatusOverview> {
  await ensureGenesisBlock(runtimeEnv, network);
  const raw = getNetworkChainArray(network).map((b) => ({
    ...enrichChainBlockMetadata(b),
    network,
  }));
  const [check, analytics] = [await verifyBlockchainLedger(raw), computeChainWalletAnalytics(raw)];
  const meta = CHAIN_NETWORKS[network];
  const lastRawBlock = raw[raw.length - 1];
  const trueBlockHeight = lastRawBlock ? Math.max(lastRawBlock.index + 1, raw.length) : raw.length;
  return {
    network,
    chainId: meta.chainId,
    label: meta.label,
    blockHeight: trueBlockHeight,
    verified: check.verified,
    autonomousBlocksCount: analytics.autonomousBlocksCount,
    intervalSeconds: meta.blockIntervalSeconds,
  };
}

export async function getChainLedgerStatus(
  runtimeEnv?: Record<string, unknown>,
  rawNetwork: ChainNetworkId = 'mainnet'
): Promise<ChainLedgerStatus> {
  const network = normalizeChainNetwork(rawNetwork);
  await Promise.all([
    ensureGenesisBlock(runtimeEnv, 'mainnet'),
    ensureGenesisBlock(runtimeEnv, 'testnet'),
  ]);
  await Promise.all([
    tickAutonomousSystemChain(runtimeEnv, { network: 'mainnet' }).catch(() => null),
    tickAutonomousSystemChain(runtimeEnv, { network: 'testnet' }).catch(() => null),
  ]);

  const enrichedAll = getNetworkChainArray(network).map((b) => ({
    ...enrichChainBlockMetadata(b),
    network,
  }));
  const check = await verifyBlockchainLedger(enrichedAll);
  const foundationBlocks = enrichedAll.slice(0, 6);
  const analytics = computeChainWalletAnalytics(enrichedAll);
  const [mainnetSummary, testnetSummary] = await Promise.all([
    buildSingleNetworkOverview('mainnet', runtimeEnv),
    buildSingleNetworkOverview('testnet', runtimeEnv),
  ]);
  const netMeta = CHAIN_NETWORKS[network];

  const lastEnrichedBlock = enrichedAll[enrichedAll.length - 1];
  const trueHeight = lastEnrichedBlock ? Math.max(lastEnrichedBlock.index + 1, enrichedAll.length) : enrichedAll.length;

  return {
    network,
    chainId: netMeta.chainId,
    blockHeight: trueHeight,
    verified: check.verified,
    brokenAtIndex: check.brokenAtIndex,
    foundationBlocks,
    blocks: [...enrichedAll].reverse().slice(0, 80),
    analytics,
    autonomousSystemWallet: netMeta.systemWallet,
    autonomousDomain: netMeta.systemDomain,
    peerNetworkSummary: {
      mainnet: mainnetSummary,
      testnet: testnetSummary,
    },
  };
}

export async function registerUserAccount(
  rawUsername: string,
  password: string,
  runtimeEnv?: Record<string, unknown>,
  options?: { createSystemWallet?: boolean; pqcStrategy?: PqcStrategyId }
): Promise<{
  user: AuthUser;
  token: string;
  expiresAt: string;
  walletAddress?: string;
  recoveryPhrase?: string;
}> {
  await ensureDiskLoaded();
  const norm = normalizeUsernameInput(rawUsername);
  if (!norm.valid) {
    throw Object.assign(new Error(norm.error || 'Ungültiger Nutzername.'), { statusCode: 400 });
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw Object.assign(new Error('Das Passwort muss mindestens 8 Zeichen lang sein.'), {
      statusCode: 400,
    });
  }

  const indexedKey =
    memoryDb.usernameIndex[norm.userKey] ||
    (await redisGetJson<string>(`codetrace:uname:${norm.userKey}`, runtimeEnv)) ||
    norm.userKey;
  const existing = await resolveAccountByKey(indexedKey, runtimeEnv);
  if (existing) {
    throw Object.assign(new Error(`Der Nutzername ${norm.displayName} ist bereits vergeben.`), {
      statusCode: 409,
    });
  }

  if (isRfofReservedRecoveryKey(norm.userKey)) {
    throw Object.assign(
      new Error(
        `@${RFOF_RESERVED_RECOVERY_USERNAME} / @Satoramy kann ausschließlich direkt innerhalb des Haupt-Accounts @RFOF-NETWORK erstellt werden.`
      ),
      { statusCode: 403 }
    );
  }
  const isDirectSatoramysAdminClaim = false;
  const existingRfof = isDirectSatoramysAdminClaim
    ? await resolveAccountByKey(RFOF_NETWORK_USER_KEY, runtimeEnv)
    : undefined;

  if (
    isDirectSatoramysAdminClaim &&
    existingRfof?.passwordHash &&
    (await verifyPassword(password, existingRfof.passwordHash))
  ) {
    throw Object.assign(
      new Error(
        `Bitte wähle für @${RFOF_RESERVED_RECOVERY_USERNAME} ein anderes Passwort als für @RFOF-NETWORK, damit die Notfall-Wiederherstellung zuverlässig funktioniert.`
      ),
      { statusCode: 400 }
    );
  }

  const pqcStrategy: PqcStrategyId =
    options?.pqcStrategy && PQC_STRATEGIES[options.pqcStrategy]
      ? options.pqcStrategy
      : existingRfof?.pqcStrategy || 'hybrid-ml-dsa-87';

  const passwordHash = await hashPassword(password);
  const encryptedPassword = await encryptVaultPhrase(password, runtimeEnv);
  const now = new Date().toISOString();

  let walletAddress: string | undefined;
  let walletPhraseHash: string | undefined;
  let encryptedPhrase: EncryptedBlob | undefined;
  let recoveryPhrase: string | undefined;

  if (options?.createSystemWallet) {
    recoveryPhrase = generateRecoveryPhrase(12);
    walletAddress = await deriveSystemWalletAddress(recoveryPhrase, pqcStrategy);
    walletPhraseHash = await hashPassword(normalizeWalletPhrase(recoveryPhrase));
    encryptedPhrase = await encryptVaultPhrase(recoveryPhrase, runtimeEnv);
  }

  const account: StoredAccount = {
    userKey: norm.userKey,
    username: norm.username,
    displayName: norm.displayName,
    role: norm.isRfofNetwork ? 'owner' : 'member',
    isRfofNetwork: norm.isRfofNetwork,
    passwordHash,
    encryptedPassword,
    passwordHistory: [
      {
        id: `pwh-${crypto.randomUUID().slice(0, 10)}`,
        encryptedPassword,
        codeKind: 'ownmanuellcode',
        usedFrom: now,
        status: 'active',
        source: isDirectSatoramysAdminClaim ? 'recovery-setup' : 'register',
      },
    ],
    walletAddress,
    walletPhraseHash,
    encryptedPhrase,
    pqcStrategy,
    createdAt: now,
    ...(isDirectSatoramysAdminClaim
      ? {
          isRecoveryAccount: true,
          recoveryForUserKey: RFOF_NETWORK_USER_KEY,
          recoveryForUsername: 'RFOF-NETWORK',
          recoverySetupCompleted: true,
        }
      : {}),
  };

  if (!memoryDb.workspaces[norm.userKey]) {
    memoryDb.workspaces[norm.userKey] = createDefaultWorkspaceForUser(
      norm.username,
      norm.displayName,
      pqcStrategy,
      walletAddress
    );
  }

  await persistAccount(account, runtimeEnv);

  // Sync the entire @RFOF-NETWORK / @Satoramy / @Satoramys 3-account cluster whenever any member joins
  if (isDirectSatoramysAdminClaim || norm.isRfofNetwork) {
    syncRfofThreeAccountLinks(now);
    for (const k of [RFOF_NETWORK_USER_KEY, 'satoramy', 'satoramys']) {
      if (memoryDb.users[k]) {
        await persistAccount(memoryDb.users[k], runtimeEnv);
      }
    }
  }

  await redisSetJson(
    `codetrace:workspace:${norm.userKey}`,
    memoryDb.workspaces[norm.userKey],
    runtimeEnv
  );

  if (isDirectSatoramysAdminClaim) {
    await appendBlockchainBlock(
      {
        actionType: 'IDENTITY_LINKED',
        actorDisplayName: account.displayName,
        walletAddress: existingRfof?.walletAddress,
        pqcStrategy,
        payload: {
          userKey: account.userKey,
          recoveryForUserKey: RFOF_NETWORK_USER_KEY,
          mode: 'admin-direct-claim',
        },
        summary: `Exklusiver Zweit-Account ${account.displayName} direkt erstellt und mit @RFOF-NETWORK verknüpft`,
      },
      runtimeEnv
    );
  }

  if (walletAddress) {
    await appendBlockchainBlock(
      {
        actionType: 'WALLET_CREATED',
        actorDisplayName: account.displayName,
        walletAddress,
        pqcStrategy,
        payload: { userKey: account.userKey, mode: 'credentials+system-wallet' },
        summary: `System-Wallet ${walletAddress.slice(0, 14)}… für ${account.displayName} erzeugt`,
      },
      runtimeEnv
    );
  }

  const user = toPublicUser(account);
  const issued = await issueAuthBearerToken(user, undefined, runtimeEnv);
  return {
    user,
    token: issued.token,
    expiresAt: issued.expiresAt,
    walletAddress,
    recoveryPhrase,
  };
}

export async function loginUserAccount(
  rawUsername: string,
  password: string,
  runtimeEnv?: Record<string, unknown>
): Promise<{ user: AuthUser; token: string; expiresAt: string }> {
  await ensureDiskLoaded();
  const norm = normalizeUsernameInput(rawUsername);
  if (!norm.valid || typeof password !== 'string' || !password) {
    throw Object.assign(new Error('Nutzername oder Passwort ungültig.'), { statusCode: 401 });
  }

  const mappedKey =
    memoryDb.usernameIndex[norm.userKey] ||
    (await redisGetJson<string>(`codetrace:uname:${norm.userKey}`, runtimeEnv)) ||
    norm.userKey;
  const account = await resolveAccountByKey(mappedKey, runtimeEnv);

  if (!account || !account.passwordHash || !(await verifyPassword(password, account.passwordHash))) {
    throw Object.assign(new Error('Nutzername oder Passwort falsch.'), { statusCode: 401 });
  }

  let accountChanged = false;
  if (!account.encryptedPassword) {
    account.encryptedPassword = await encryptVaultPhrase(password, runtimeEnv);
    accountChanged = true;
  }
  if (
    account.encryptedPassword &&
    ensurePasswordHistoryInitialized(account, account.encryptedPassword, 'login-backfill')
  ) {
    accountChanged = true;
  }
  if (accountChanged) {
    await persistAccount(account, runtimeEnv);
  }

  const user = toPublicUser(account);
  const issued = await issueAuthBearerToken(user, undefined, runtimeEnv);
  return { user, token: issued.token, expiresAt: issued.expiresAt };
}

export async function registerWalletAccount(
  params: {
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
    pqcStrategy?: PqcStrategyId;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  user: AuthUser;
  token: string;
  expiresAt: string;
  walletAddress: string;
  recoveryPhrase: string;
}> {
  await ensureDiskLoaded();
  const pqcStrategy: PqcStrategyId =
    params.pqcStrategy && PQC_STRATEGIES[params.pqcStrategy]
      ? params.pqcStrategy
      : 'hybrid-ml-dsa-87';

  let recoveryPhrase = params.phrase ? normalizeWalletPhrase(params.phrase) : '';
  if (params.generateSystemWallet || !recoveryPhrase) {
    recoveryPhrase = generateRecoveryPhrase(12);
  }
  const wordCount = recoveryPhrase.split(' ').filter(Boolean).length;
  if (wordCount < 6 || recoveryPhrase.length < 20) {
    throw Object.assign(
      new Error('Recovery-Phrase muss mindestens 6 Wörter (Standard 12 Wörter) umfassen.'),
      { statusCode: 400 }
    );
  }

  const walletAddress =
    params.walletAddress && params.walletAddress.trim() && !params.generateSystemWallet
      ? normalizeWalletAddress(params.walletAddress)
      : await deriveSystemWalletAddress(recoveryPhrase, pqcStrategy);

  if (!isValidWalletAddressFormat(walletAddress)) {
    throw Object.assign(new Error('Ungültiges Wallet-Adressformat.'), { statusCode: 400 });
  }

  const walletLookup = walletAddress.toLowerCase();
  const reservedRfofWallet = findRfofSecretWallet();
  if (reservedRfofWallet && reservedRfofWallet.walletAddress.toLowerCase() === walletLookup) {
    throw Object.assign(
      new Error('Diese Wallet-Adresse ist fest für @RFOF-NETWORK reserviert.'),
      { statusCode: 409 }
    );
  }
  const existingKey =
    memoryDb.walletIndex[walletLookup] ||
    (await redisGetJson<string>(`codetrace:wallet:${walletLookup}`, runtimeEnv));
  if (existingKey && (await resolveAccountByKey(existingKey, runtimeEnv))) {
    throw Object.assign(new Error('Diese Wallet-Adresse ist bereits mit einem Konto verknüpft.'), {
      statusCode: 409,
    });
  }

  const shortTag = walletAddress.slice(0, 6) + walletAddress.slice(-4);
  const userKey = `wallet_${walletLookup.replace(/[^a-z0-9]/g, '').slice(0, 22)}`;
  const now = new Date().toISOString();

  const account: StoredAccount = {
    userKey,
    username: shortTag,
    displayName: `Wallet:${shortTag}`,
    role: 'member',
    isRfofNetwork: false,
    walletAddress,
    walletPhraseHash: await hashPassword(recoveryPhrase),
    encryptedPhrase: await encryptVaultPhrase(recoveryPhrase, runtimeEnv),
    pqcStrategy,
    createdAt: now,
  };

  if (!memoryDb.workspaces[userKey]) {
    memoryDb.workspaces[userKey] = createDefaultWorkspaceForUser(
      shortTag,
      account.displayName,
      pqcStrategy,
      walletAddress
    );
  }

  await persistAccount(account, runtimeEnv);
  await redisSetJson(
    `codetrace:workspace:${userKey}`,
    memoryDb.workspaces[userKey],
    runtimeEnv
  );

  await appendBlockchainBlock(
    {
      actionType: 'WALLET_CREATED',
      actorDisplayName: account.displayName,
      walletAddress,
      pqcStrategy,
      payload: { userKey, mode: params.generateSystemWallet ? 'system-wallet' : 'imported-wallet' },
      summary: `Wallet-Account ${walletAddress.slice(0, 14)}… auf der CodeTrace-Blockchain registriert`,
    },
    runtimeEnv
  );

  const user = toPublicUser(account);
  const issued = await issueAuthBearerToken(user, undefined, runtimeEnv);
  return {
    user,
    token: issued.token,
    expiresAt: issued.expiresAt,
    walletAddress,
    recoveryPhrase,
  };
}

export async function loginWalletAccount(
  rawWalletAddress: string,
  rawPhrase: string,
  runtimeEnv?: Record<string, unknown>
): Promise<{ user: AuthUser; token: string; expiresAt: string }> {
  await ensureDiskLoaded();
  const normalizedPhrase = normalizeWalletPhrase(rawPhrase);
  if (!normalizedPhrase) {
    throw Object.assign(new Error('Recovery-Phrase erforderlich.'), { statusCode: 401 });
  }

  let candidateAddress = normalizeWalletAddress(rawWalletAddress);
  if (!candidateAddress) {
    // Allow passphrase-only login for system-derived wallets across known PQC strategies
    for (const strat of Object.keys(PQC_STRATEGIES) as PqcStrategyId[]) {
      const derived = await deriveSystemWalletAddress(normalizedPhrase, strat);
      const hit =
        memoryDb.walletIndex[derived.toLowerCase()] ||
        (await redisGetJson<string>(`codetrace:wallet:${derived.toLowerCase()}`, runtimeEnv));
      if (hit) {
        candidateAddress = derived;
        break;
      }
    }
    // Also support phrase-only login for @RFOF-NETWORK's fixed imported original wallet
    if (!candidateAddress) {
      const rfofAcc = await resolveAccountByKey(RFOF_NETWORK_USER_KEY, runtimeEnv);
      if (
        rfofAcc?.walletAddress &&
        rfofAcc.walletPhraseHash &&
        (await verifyPassword(normalizedPhrase, rfofAcc.walletPhraseHash))
      ) {
        candidateAddress = rfofAcc.walletAddress;
      }
    }
  }

  if (!candidateAddress) {
    throw Object.assign(new Error('Wallet-Adresse oder Phrase ungültig.'), { statusCode: 401 });
  }

  const mappedKey =
    memoryDb.walletIndex[candidateAddress.toLowerCase()] ||
    (await redisGetJson<string>(`codetrace:wallet:${candidateAddress.toLowerCase()}`, runtimeEnv));
  const account = mappedKey ? await resolveAccountByKey(mappedKey, runtimeEnv) : undefined;

  if (
    !account ||
    !account.walletPhraseHash ||
    !(await verifyPassword(normalizedPhrase, account.walletPhraseHash))
  ) {
    throw Object.assign(new Error('Wallet-Adresse oder Recovery-Phrase falsch.'), {
      statusCode: 401,
    });
  }

  const user = toPublicUser(account);
  const issued = await issueAuthBearerToken(user, undefined, runtimeEnv);
  return { user, token: issued.token, expiresAt: issued.expiresAt };
}

export async function linkAccountIdentity(
  userKey: string,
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
  runtimeEnv?: Record<string, unknown>
): Promise<{
  user: AuthUser;
  token: string;
  expiresAt: string;
  vault: AccountVaultInfo;
}> {
  await ensureDiskLoaded();
  const account = await resolveAccountByKey(userKey, runtimeEnv);
  if (!account) {
    throw Object.assign(new Error('Konto nicht gefunden.'), { statusCode: 404 });
  }

  const activeStrategy: PqcStrategyId =
    params.pqcStrategy && PQC_STRATEGIES[params.pqcStrategy]
      ? params.pqcStrategy
      : account.pqcStrategy || 'hybrid-ml-dsa-87';

  if (params.mode === 'credentials') {
    const norm = normalizeUsernameInput(params.username || '');
    if (!norm.valid) {
      throw Object.assign(new Error(norm.error || 'Ungültiger Nutzername.'), { statusCode: 400 });
    }
    if (isRfofReservedRecoveryKey(norm.userKey) && !isRfofReservedRecoveryKey(account.userKey)) {
      throw Object.assign(
        new Error(`@${RFOF_RESERVED_RECOVERY_USERNAME} / @Satoramy ist fest für @RFOF-NETWORK reserviert.`),
        { statusCode: 403 }
      );
    }
    if (
      typeof params.password !== 'string' ||
      params.password.length < 8 ||
      params.password.length > 128
    ) {
      throw Object.assign(new Error('Das Passwort muss mindestens 8 Zeichen lang sein.'), {
        statusCode: 400,
      });
    }

    const partnerKey = account.isRecoveryAccount
      ? account.recoveryForUserKey
      : account.recoveryAccountKey;
    if (account.passwordHash && partnerKey) {
      const partner = await resolveAccountByKey(partnerKey, runtimeEnv);
      if (partner?.passwordHash) {
        if (
          typeof params.otherAccountPassword !== 'string' ||
          !params.otherAccountPassword ||
          !(await verifyPassword(params.otherAccountPassword, partner.passwordHash))
        ) {
          throw Object.assign(
            new Error(
              `Zum Ändern des Passworts ist das Passwort deines verknüpften Accounts (${partner.displayName}) erforderlich.`
            ),
            { statusCode: 401 }
          );
        }
        if (await verifyPassword(params.password, partner.passwordHash)) {
          throw Object.assign(
            new Error(
              `Bitte wähle ein anderes Passwort als das von ${partner.displayName}.`
            ),
            { statusCode: 400 }
          );
        }
        let partnerChanged = false;
        if (!partner.encryptedPassword) {
          partner.encryptedPassword = await encryptVaultPhrase(
            params.otherAccountPassword,
            runtimeEnv
          );
          partnerChanged = true;
        }
        if (
          partner.encryptedPassword &&
          ensurePasswordHistoryInitialized(partner, partner.encryptedPassword, 'login-backfill')
        ) {
          partnerChanged = true;
        }
        if (partnerChanged) {
          await persistAccount(partner, runtimeEnv);
        }
      }
    }

    const takenKey =
      memoryDb.usernameIndex[norm.userKey] ||
      (await redisGetJson<string>(`codetrace:uname:${norm.userKey}`, runtimeEnv));
    if (takenKey && takenKey !== account.userKey) {
      throw Object.assign(
        new Error(`Der Nutzername ${norm.displayName} ist bereits vergeben.`),
        { statusCode: 409 }
      );
    }

    if (account.username) {
      delete memoryDb.usernameIndex[account.username.toLowerCase()];
    }
    const newEncryptedPw = await encryptVaultPhrase(params.password, runtimeEnv);
    appendPasswordHistoryEntry(account, newEncryptedPw, 'link');
    account.username = norm.username;
    account.displayName = norm.displayName;
    account.isRfofNetwork = account.isRfofNetwork || norm.isRfofNetwork;
    if (account.isRfofNetwork) account.role = 'owner';
    account.passwordHash = await hashPassword(params.password);
    account.encryptedPassword = newEncryptedPw;
    account.needsPasswordReset = false;
    account.pqcStrategy = activeStrategy;

    await persistAccount(account, runtimeEnv);
    await appendBlockchainBlock(
      {
        actionType: 'IDENTITY_LINKED',
        actorDisplayName: account.displayName,
        walletAddress: account.walletAddress,
        pqcStrategy: activeStrategy,
        payload: { userKey: account.userKey, linked: 'username+password' },
        summary: `Nutzername ${account.displayName} & Passwort mit Wallet-Konto verknüpft`,
      },
      runtimeEnv
    );
  } else {
    if (
      account.isRfofNetwork &&
      ((account.walletAddress && account.walletPhraseHash) || findRfofSecretWallet())
    ) {
      throw Object.assign(
        new Error(
          'Die ursprüngliche System-Wallet von @RFOF-NETWORK ist fest hinterlegt. Es kann keine neue Wallet generiert oder überschrieben werden.'
        ),
        { statusCode: 403 }
      );
    }
    let phrase = params.phrase ? normalizeWalletPhrase(params.phrase) : '';
    if (params.generateSystemWallet || !phrase) {
      phrase = generateRecoveryPhrase(12);
    }
    const words = phrase.split(' ').filter(Boolean).length;
    if (words < 6 || phrase.length < 20) {
      throw Object.assign(
        new Error('Recovery-Phrase muss mindestens 6 Wörter (Standard 12 Wörter) umfassen.'),
        { statusCode: 400 }
      );
    }

    const walletAddress =
      params.walletAddress && params.walletAddress.trim() && !params.generateSystemWallet
        ? normalizeWalletAddress(params.walletAddress)
        : await deriveSystemWalletAddress(phrase, activeStrategy);

    if (!isValidWalletAddressFormat(walletAddress)) {
      throw Object.assign(new Error('Ungültige Wallet-Adresse.'), { statusCode: 400 });
    }

    const takenKey =
      memoryDb.walletIndex[walletAddress.toLowerCase()] ||
      (await redisGetJson<string>(`codetrace:wallet:${walletAddress.toLowerCase()}`, runtimeEnv));
    if (takenKey && takenKey !== account.userKey) {
      throw Object.assign(
        new Error('Diese Wallet-Adresse gehört bereits zu einem anderen Konto.'),
        { statusCode: 409 }
      );
    }

    if (account.walletAddress) {
      delete memoryDb.walletIndex[account.walletAddress.toLowerCase()];
    }
    account.walletAddress = walletAddress;
    account.walletPhraseHash = await hashPassword(phrase);
    account.encryptedPhrase = await encryptVaultPhrase(phrase, runtimeEnv);
    account.pqcStrategy = activeStrategy;

    await persistAccount(account, runtimeEnv);
    await appendBlockchainBlock(
      {
        actionType: 'IDENTITY_LINKED',
        actorDisplayName: account.displayName,
        walletAddress,
        pqcStrategy: activeStrategy,
        payload: { userKey: account.userKey, linked: 'wallet+phrase' },
        summary: `Krypto-Wallet ${walletAddress.slice(0, 14)}… & Phrase für ${account.displayName} verknüpft`,
      },
      runtimeEnv
    );
  }

  const user = toPublicUser(account);
  const issued = await issueAuthBearerToken(user, undefined, runtimeEnv);
  const vault = await getAccountVault(user.userKey, runtimeEnv);
  return { user, token: issued.token, expiresAt: issued.expiresAt, vault };
}

export async function updateAccountPqcStrategy(
  userKey: string,
  strategy: PqcStrategyId,
  runtimeEnv?: Record<string, unknown>
): Promise<AuthUser> {
  await ensureDiskLoaded();
  if (!PQC_STRATEGIES[strategy]) {
    throw Object.assign(new Error('Unbekannte Post-Quantum-Strategie.'), { statusCode: 400 });
  }
  const account = await resolveAccountByKey(userKey, runtimeEnv);
  if (!account) {
    throw Object.assign(new Error('Konto nicht gefunden.'), { statusCode: 404 });
  }
  account.pqcStrategy = strategy;
  await persistAccount(account, runtimeEnv);
  await appendBlockchainBlock(
    {
      actionType: 'SETTINGS_ANCHOR',
      actorDisplayName: account.displayName,
      walletAddress: account.walletAddress,
      pqcStrategy: strategy,
      payload: { strategy },
      summary: `PQC-Coding-Strategie auf ${PQC_STRATEGIES[strategy].name} umgestellt`,
    },
    runtimeEnv
  );
  return toPublicUser(account);
}

export async function getAccountVault(
  userKey: string,
  runtimeEnv?: Record<string, unknown>
): Promise<AccountVaultInfo> {
  await ensureDiskLoaded();
  const account = await resolveAccountByKey(userKey, runtimeEnv);
  if (!account) {
    throw Object.assign(new Error('Konto nicht gefunden.'), { statusCode: 404 });
  }
  const recoveryPhrase = await decryptVaultPhrase(account.encryptedPhrase, runtimeEnv);
  const ownPassword = await decryptVaultPhrase(account.encryptedPassword, runtimeEnv);
  const ownPasswordHistory = await decryptPasswordHistoryList(account, runtimeEnv);
  const entityType: AgentEntityType =
    account.isRfofNetwork || account.role === 'owner' ? 'admin-agent' : 'user-agent';

  const isRecovery = Boolean(account.isRecoveryAccount || isRfofReservedRecoveryKey(account.userKey));
  let partnerAccount: AccountVaultInfo['partnerAccount'];
  const partnerKey = isRecovery
    ? (isRfofReservedRecoveryKey(account.userKey) ? RFOF_NETWORK_USER_KEY : account.recoveryForUserKey)
    : account.recoveryAccountKey;
  if (partnerKey) {
    const partner = await resolveAccountByKey(partnerKey, runtimeEnv);
    if (partner) {
      // Recovery accounts never reveal or manage the primary account's password or history.
      // All settings & password management are centralized inside the primary account.
      if (isRecovery) {
        partnerAccount = {
          userKey: partner.userKey,
          username: partner.username,
          displayName: partner.displayName,
          role: 'primary',
          hasPassword: Boolean(partner.passwordHash),
        };
      } else {
        const partnerPassword = await decryptVaultPhrase(partner.encryptedPassword, runtimeEnv);
        const partnerPasswordHistory = await decryptPasswordHistoryList(partner, runtimeEnv);
        partnerAccount = {
          userKey: partner.userKey,
          username: partner.username,
          displayName: partner.displayName,
          role: 'recovery',
          hasPassword: Boolean(partner.passwordHash),
          password: partnerPassword,
          passwordHistory: partnerPasswordHistory,
        };
      }
    }
  }

  const additionalAccounts: NonNullable<AccountVaultInfo['additionalAccounts']> = [];
  for (const ref of account.secondaryAccounts || []) {
    if (partnerAccount && ref.userKey === partnerAccount.userKey) continue;
    const subAcc = await resolveAccountByKey(ref.userKey, runtimeEnv);
    if (!subAcc) continue;
    if (isRecovery) {
      additionalAccounts.push({
        userKey: subAcc.userKey,
        username: subAcc.username,
        displayName: subAcc.displayName,
        role: ref.role,
        hasPassword: Boolean(subAcc.passwordHash),
      });
    } else {
      const subPassword = await decryptVaultPhrase(subAcc.encryptedPassword, runtimeEnv);
      const subPasswordHistory = await decryptPasswordHistoryList(subAcc, runtimeEnv);
      additionalAccounts.push({
        userKey: subAcc.userKey,
        username: subAcc.username,
        displayName: subAcc.displayName,
        role: ref.role,
        hasPassword: Boolean(subAcc.passwordHash),
        password: subPassword,
        passwordHistory: subPasswordHistory,
      });
    }
  }

  return {
    userKey: account.userKey,
    username: account.username,
    displayName: account.displayName,
    hasPassword: Boolean(account.passwordHash),
    ownPassword: isRecovery ? undefined : ownPassword,
    ownPasswordHistory: isRecovery ? undefined : ownPasswordHistory,
    hasWallet: Boolean(account.walletAddress && account.walletPhraseHash),
    walletAddress: account.walletAddress,
    walletLocked: Boolean(
      account.isRfofNetwork && ((account.walletAddress && account.walletPhraseHash) || findRfofSecretWallet())
    ),
    recoveryPhrase,
    pqcStrategy: account.pqcStrategy || 'hybrid-ml-dsa-87',
    authMethod: getAccountAuthMethod(account),
    agentDomain: toAiAgentDomain(
      account.username || account.displayName,
      account.walletAddress,
      entityType
    ),
    recoveryUsername: isRecovery ? undefined : account.recoveryUsername,
    recoveryDisplayName: isRecovery ? undefined : account.recoveryDisplayName,
    reservedRecoveryUsername: account.isRfofNetwork
      ? RFOF_RESERVED_RECOVERY_USERNAME
      : undefined,
    isRecoveryAccount: isRecovery,
    recoveryForUsername: isRfofReservedRecoveryKey(account.userKey)
      ? 'RFOF-NETWORK'
      : account.recoveryForUsername,
    requiresOtherAccountPassword: Boolean(partnerAccount) && !isRecovery,
    partnerAccount,
    additionalAccounts: additionalAccounts.length > 0 ? additionalAccounts : undefined,
  };
}

function generateRecoveryOneTimeCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = new Uint8Array(8);
  crypto.getRandomValues(buf);
  const chars = Array.from(buf, (b) => alphabet[b % alphabet.length]);
  return `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

function normalizeOtpInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  return toHex(new Uint8Array(digest));
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function setupRecoveryAccount(
  primaryUserKey: string,
  params: {
    mode: 'create' | 'link';
    username: string;
    password: string;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  user: AuthUser;
  recoveryAccount: {
    userKey: string;
    username: string;
    displayName: string;
    mode: 'create' | 'link';
  };
}> {
  await ensureDiskLoaded();
  const primary = await resolveAccountByKey(primaryUserKey, runtimeEnv);
  if (!primary) {
    throw Object.assign(new Error('Hauptkonto nicht gefunden.'), { statusCode: 404 });
  }
  if (primary.isRecoveryAccount) {
    throw Object.assign(
      new Error('Ein Zweit-Account (Recovery-Postfach) benötigt keinen weiteren Zweit-Account.'),
      { statusCode: 400 }
    );
  }

  const desiredRaw =
    primary.isRfofNetwork && !params.username.trim()
      ? RFOF_RESERVED_RECOVERY_USERNAME
      : params.username;
  const norm = normalizeUsernameInput(desiredRaw);
  if (!norm.valid) {
    throw Object.assign(new Error(norm.error || 'Ungültiger Nutzername für den Zweit-Account.'), {
      statusCode: 400,
    });
  }
  if (norm.userKey === primary.userKey) {
    throw Object.assign(
      new Error('Der Zweit-Account muss einen anderen Nutzernamen als dein Hauptkonto haben.'),
      { statusCode: 400 }
    );
  }
  if (primary.isRfofNetwork && !isRfofReservedRecoveryKey(norm.userKey)) {
    throw Object.assign(
      new Error(
        `Für @RFOF-NETWORK ist der Zweit-Account fest auf @${RFOF_RESERVED_RECOVERY_USERNAME} / @Satoramy festgelegt.`
      ),
      { statusCode: 400 }
    );
  }
  if (!primary.isRfofNetwork && isRfofReservedRecoveryKey(norm.userKey)) {
    throw Object.assign(
      new Error(
        `@${RFOF_RESERVED_RECOVERY_USERNAME} / @Satoramy ist fest für @RFOF-NETWORK reserviert.`
      ),
      { statusCode: 403 }
    );
  }

  if (
    typeof params.password !== 'string' ||
    params.password.length < 8 ||
    params.password.length > 128
  ) {
    throw Object.assign(
      new Error('Das Passwort des Zweit-Accounts muss mindestens 8 Zeichen lang sein.'),
      { statusCode: 400 }
    );
  }

  if (primary.passwordHash && (await verifyPassword(params.password, primary.passwordHash))) {
    throw Object.assign(
      new Error(
        'Bitte wähle für den Zweit-Account ein anderes Passwort als für dein Hauptkonto, damit du dich im Notfall immer noch einloggen kannst.'
      ),
      { statusCode: 400 }
    );
  }

  const indexedKey =
    memoryDb.usernameIndex[norm.userKey] ||
    (await redisGetJson<string>(`codetrace:uname:${norm.userKey}`, runtimeEnv)) ||
    norm.userKey;
  const existing = await resolveAccountByKey(indexedKey, runtimeEnv);

  let secondary: StoredAccount;

  if (params.mode === 'create') {
    if (existing) {
      throw Object.assign(
        new Error(
          `Der Zweit-Account ${norm.displayName} existiert bereits und kann nicht erneut erstellt werden.`
        ),
        { statusCode: 409 }
      );
    }
    const now = new Date().toISOString();
    const secEncPw = await encryptVaultPhrase(params.password, runtimeEnv);
    secondary = {
      userKey: norm.userKey,
      username: norm.username,
      displayName: norm.displayName,
      role: 'member',
      isRfofNetwork: false,
      passwordHash: await hashPassword(params.password),
      encryptedPassword: secEncPw,
      passwordHistory: [
        {
          id: `pwh-${crypto.randomUUID().slice(0, 10)}`,
          encryptedPassword: secEncPw,
          codeKind: 'ownmanuellcode',
          usedFrom: now,
          status: 'active',
          source: 'recovery-setup',
        },
      ],
      pqcStrategy: primary.pqcStrategy || 'hybrid-ml-dsa-87',
      createdAt: now,
      isRecoveryAccount: true,
      recoveryForUserKey: primary.userKey,
      recoveryForUsername: primary.username,
      recoverySetupCompleted: true,
    };
    if (!memoryDb.workspaces[norm.userKey]) {
      memoryDb.workspaces[norm.userKey] = createDefaultWorkspaceForUser(
        norm.username,
        norm.displayName,
        secondary.pqcStrategy
      );
    }
    await persistAccount(secondary, runtimeEnv);
    await redisSetJson(
      `codetrace:workspace:${norm.userKey}`,
      memoryDb.workspaces[norm.userKey],
      runtimeEnv
    );
  } else {
    if (
      !existing ||
      !existing.passwordHash ||
      !(await verifyPassword(params.password, existing.passwordHash))
    ) {
      throw Object.assign(
        new Error('Zweit-Account nicht gefunden oder Passwort des Zweit-Accounts falsch.'),
        { statusCode: 401 }
      );
    }
    if (
      existing.recoveryForUserKey &&
      existing.recoveryForUserKey !== primary.userKey
    ) {
      throw Object.assign(
        new Error(
          `${existing.displayName} ist bereits als Zweit-Account mit einem anderen Konto verknüpft.`
        ),
        { statusCode: 409 }
      );
    }
    if (!existing.encryptedPassword) {
      existing.encryptedPassword = await encryptVaultPhrase(params.password, runtimeEnv);
    }
    if (existing.encryptedPassword) {
      ensurePasswordHistoryInitialized(existing, existing.encryptedPassword, 'login-backfill');
    }
    existing.isRecoveryAccount = true;
    existing.recoveryForUserKey = primary.userKey;
    existing.recoveryForUsername = primary.username;
    existing.recoverySetupCompleted = true;
    secondary = existing;
    await persistAccount(secondary, runtimeEnv);
  }

  if (primary.isRfofNetwork) {
    syncRfofThreeAccountLinks(new Date().toISOString());
    for (const k of [RFOF_NETWORK_USER_KEY, 'satoramy', 'satoramys']) {
      if (memoryDb.users[k]) {
        await persistAccount(memoryDb.users[k], runtimeEnv);
      }
    }
  } else {
    primary.recoveryAccountKey = secondary.userKey;
    primary.recoveryUsername = secondary.username;
    primary.recoveryDisplayName = secondary.displayName;
    primary.recoverySetupCompleted = true;
    await persistAccount(primary, runtimeEnv);
  }

  await appendBlockchainBlock(
    {
      actionType: 'IDENTITY_LINKED',
      actorDisplayName: primary.displayName,
      walletAddress: primary.walletAddress,
      pqcStrategy: primary.pqcStrategy || 'hybrid-ml-dsa-87',
      payload: {
        userKey: primary.userKey,
        recoveryLinked: true,
        mode: params.mode,
      },
      summary: `Wiederherstellungs-Zweit-Account für ${primary.displayName} sicher verknüpft`,
    },
    runtimeEnv
  );

  return {
    user: toPublicUser(primary),
    recoveryAccount: {
      userKey: secondary.userKey,
      username: secondary.username,
      displayName: secondary.displayName,
      mode: params.mode,
    },
  };
}

export async function requestPasswordRecoveryCode(
  rawPrimaryUsername: string,
  runtimeEnv?: Record<string, unknown>
): Promise<{
  ok: true;
  message: string;
  expiresInMinutes: number;
  delivered: boolean;
}> {
  await ensureDiskLoaded();
  const norm = normalizeUsernameInput(rawPrimaryUsername || '');
  const genericMsg =
    'Falls für dieses Konto ein Zweit-Account eingerichtet ist, wurde ein Einmal-Code (15 Minuten gültig) dorthin gesendet. Öffne ggf. einen neuen Browser-Tab, melde dich im Zweit-Account an und lies den Code dort ab.';

  if (!norm.valid) {
    return { ok: true, message: genericMsg, expiresInMinutes: 15, delivered: false };
  }

  const mappedKey =
    memoryDb.usernameIndex[norm.userKey] ||
    (await redisGetJson<string>(`codetrace:uname:${norm.userKey}`, runtimeEnv)) ||
    norm.userKey;
  const primary = await resolveAccountByKey(mappedKey, runtimeEnv);
  if (!primary || !primary.recoveryAccountKey) {
    return { ok: true, message: genericMsg, expiresInMinutes: 15, delivered: false };
  }

  const secondary = await resolveAccountByKey(primary.recoveryAccountKey, runtimeEnv);
  if (!secondary) {
    return { ok: true, message: genericMsg, expiresInMinutes: 15, delivered: false };
  }

  const code = generateRecoveryOneTimeCode();
  const normalizedCode = normalizeOtpInput(code);
  const codeHash = await sha256Hex(`codetrace-otp:${primary.userKey}:${normalizedCode}`);
  const nowMs = Date.now();
  const expiresMs = nowMs + 15 * 60 * 1000;
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(expiresMs).toISOString();
  const messageId = `otp-${crypto.randomUUID().slice(0, 10)}`;

  // Invalidate prior unused codes for this primary account
  const prevCodes = (memoryDb.recoveryCodes[primary.userKey] || []).map((c) => ({
    ...c,
    used: true,
  }));
  memoryDb.recoveryCodes[primary.userKey] = [
    ...prevCodes.slice(-4),
    {
      id: messageId,
      targetRecoveryKey: secondary.userKey,
      codeHash,
      createdAt,
      expiresAt: expiresMs,
      used: false,
      attempts: 0,
    },
  ];

  const encryptedCode = await encryptVaultPhrase(code, runtimeEnv);
  const recipientKeys = Array.from(
    new Set([
      secondary.userKey,
      ...(primary.secondaryAccounts || []).map((s) => s.userKey),
    ])
  );
  for (const rKey of recipientKeys) {
    const prevInbox = memoryDb.recoveryInbox[rKey] || [];
    memoryDb.recoveryInbox[rKey] = [
      {
        id: messageId,
        fromUserKey: primary.userKey,
        fromDisplayName: primary.displayName,
        encryptedCode,
        createdAt,
        expiresAt,
        used: false,
      },
      ...prevInbox.slice(0, 9),
    ];
  }

  await persistToDisk();
  await redisSetJson(
    `codetrace:recovery:codes:${primary.userKey}`,
    memoryDb.recoveryCodes[primary.userKey],
    runtimeEnv
  );
  for (const rKey of recipientKeys) {
    await redisSetJson(
      `codetrace:recovery:inbox:${rKey}`,
      memoryDb.recoveryInbox[rKey],
      runtimeEnv
    );
  }

  return { ok: true, message: genericMsg, expiresInMinutes: 15, delivered: true };
}

export async function getRecoveryInboxMessages(
  secondaryUserKey: string,
  runtimeEnv?: Record<string, unknown>
): Promise<RecoveryInboxMessage[]> {
  await ensureDiskLoaded();
  const remote = await redisGetJson<StoredRecoveryMessage[]>(
    `codetrace:recovery:inbox:${secondaryUserKey}`,
    runtimeEnv
  );
  if (Array.isArray(remote)) {
    memoryDb.recoveryInbox[secondaryUserKey] = remote;
  }
  const rawList = memoryDb.recoveryInbox[secondaryUserKey] || [];
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  const activeList = rawList.filter((m) => Date.parse(m.createdAt) >= cutoff);

  const decrypted: RecoveryInboxMessage[] = [];
  for (const item of activeList) {
    const code = item.used
      ? '••••-••••'
      : (await decryptVaultPhrase(item.encryptedCode, runtimeEnv)) || 'Abgelaufen';
    decrypted.push({
      id: item.id,
      fromUserKey: item.fromUserKey,
      fromDisplayName: item.fromDisplayName,
      code,
      createdAt: item.createdAt,
      expiresAt: item.expiresAt,
      used: item.used,
      usedAt: item.usedAt,
    });
  }
  return decrypted;
}

export async function dismissRecoveryInboxMessage(
  secondaryUserKey: string,
  messageId: string,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  await ensureDiskLoaded();
  const list = memoryDb.recoveryInbox[secondaryUserKey] || [];
  memoryDb.recoveryInbox[secondaryUserKey] = list.filter((m) => m.id !== messageId);
  await persistToDisk();
  await redisSetJson(
    `codetrace:recovery:inbox:${secondaryUserKey}`,
    memoryDb.recoveryInbox[secondaryUserKey],
    runtimeEnv
  );
}

export async function verifyPasswordRecoveryCode(
  params: {
    username: string;
    code: string;
    newPassword?: string;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  user: AuthUser;
  token: string;
  expiresAt: string;
  revokedSecondaryUserKey?: string;
}> {
  await ensureDiskLoaded();
  const norm = normalizeUsernameInput(params.username || '');
  const normalizedCode = normalizeOtpInput(params.code || '');
  if (!norm.valid || normalizedCode.length < 6) {
    throw Object.assign(new Error('Nutzername oder Einmal-Code ungültig.'), { statusCode: 401 });
  }

  const mappedKey =
    memoryDb.usernameIndex[norm.userKey] ||
    (await redisGetJson<string>(`codetrace:uname:${norm.userKey}`, runtimeEnv)) ||
    norm.userKey;
  const primary = await resolveAccountByKey(mappedKey, runtimeEnv);
  if (!primary) {
    throw Object.assign(new Error('Einmal-Code ungültig oder abgelaufen.'), { statusCode: 401 });
  }

  const remoteCodes = await redisGetJson<StoredRecoveryCode[]>(
    `codetrace:recovery:codes:${primary.userKey}`,
    runtimeEnv
  );
  if (Array.isArray(remoteCodes)) {
    memoryDb.recoveryCodes[primary.userKey] = remoteCodes;
  }
  const codes = memoryDb.recoveryCodes[primary.userKey] || [];
  const active = codes.find((c) => !c.used && c.expiresAt > Date.now());
  if (!active || active.attempts >= 5) {
    throw Object.assign(
      new Error('Kein gültiger Einmal-Code aktiv oder zu viele Fehlversuche. Fordere einen neuen Code an.'),
      { statusCode: 401 }
    );
  }

  const expectedHash = await sha256Hex(`codetrace-otp:${primary.userKey}:${normalizedCode}`);
  if (!timingSafeEqualHex(expectedHash, active.codeHash)) {
    active.attempts += 1;
    if (active.attempts >= 5) active.used = true;
    await persistToDisk();
    await redisSetJson(
      `codetrace:recovery:codes:${primary.userKey}`,
      memoryDb.recoveryCodes[primary.userKey],
      runtimeEnv
    );
    throw Object.assign(new Error('Einmal-Code ist falsch.'), { statusCode: 401 });
  }

  const hasNewPassword = Boolean(params.newPassword && params.newPassword.trim());
  if (hasNewPassword) {
    const pwCheck = params.newPassword!;
    if (pwCheck.length < 8 || pwCheck.length > 128) {
      throw Object.assign(new Error('Das neue Passwort muss mindestens 8 Zeichen lang sein.'), {
        statusCode: 400,
      });
    }
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  active.used = true;
  active.usedAt = nowIso;

  const secondaryKey = active.targetRecoveryKey || primary.recoveryAccountKey;
  const recipientKeys = Array.from(
    new Set(
      [
        secondaryKey,
        ...(primary.secondaryAccounts || []).map((s) => s.userKey),
      ].filter((k): k is string => Boolean(k))
    )
  );
  let archivedOtpBlob: EncryptedBlob | undefined;
  for (const rKey of recipientKeys) {
    const inbox = memoryDb.recoveryInbox[rKey] || [];
    const matchedMsg = inbox.find((m) => m.id === active.id);
    if (!archivedOtpBlob && matchedMsg?.encryptedCode) {
      archivedOtpBlob = matchedMsg.encryptedCode;
    }
    // Wipe the plaintext-encrypted OTP from the inbox banner and mark as used
    memoryDb.recoveryInbox[rKey] = inbox.map((m) =>
      m.id === active.id
        ? { ...m, used: true, usedAt: nowIso, encryptedCode: undefined }
        : m
    );
    // Immediately revoke all active sessions of the recovery account(s) across all tabs/devices
    memoryDb.userTokenMinIat[rKey] = nowMs + 1;
    await redisSetJson(
      `codetrace:recovery:inbox:${rKey}`,
      memoryDb.recoveryInbox[rKey],
      runtimeEnv
    );
    await redisSetJson(`codetrace:miniat:${rKey}`, nowMs + 1, runtimeEnv);
  }

  // Always archive the used Einmalcode in primary's immutable password history (marked retired & einmalcode)
  if (!archivedOtpBlob) {
    const formattedCode =
      normalizedCode.length === 8
        ? `${normalizedCode.slice(0, 4)}-${normalizedCode.slice(4, 8)}`
        : normalizedCode;
    archivedOtpBlob = await encryptVaultPhrase(formattedCode, runtimeEnv);
  }
  appendUsedOneTimeCodeHistoryEntry(
    primary,
    archivedOtpBlob,
    active.id,
    active.createdAt,
    nowIso
  );

  if (hasNewPassword) {
    const pw = params.newPassword!;
    const newPrimaryEnc = await encryptVaultPhrase(pw, runtimeEnv);
    appendPasswordHistoryEntry(primary, newPrimaryEnc, 'recovery-otp', nowIso, 'ownmanuellcode');
    primary.passwordHash = await hashPassword(pw);
    primary.encryptedPassword = newPrimaryEnc;
    primary.needsPasswordReset = false;
  } else {
    primary.needsPasswordReset = true;
  }

  await persistAccount(primary, runtimeEnv);
  await redisSetJson(
    `codetrace:recovery:codes:${primary.userKey}`,
    memoryDb.recoveryCodes[primary.userKey],
    runtimeEnv
  );

  await appendBlockchainBlock(
    {
      actionType: 'SETTINGS_ANCHOR',
      actorDisplayName: primary.displayName,
      walletAddress: primary.walletAddress,
      pqcStrategy: primary.pqcStrategy || 'hybrid-ml-dsa-87',
      payload: {
        userKey: primary.userKey,
        event: 'recovery-otp-login',
        passwordChanged: Boolean(params.newPassword && params.newPassword.trim()),
      },
      summary: `Passwort-Wiederherstellung per Einmal-Code für ${primary.displayName} abgeschlossen`,
    },
    runtimeEnv
  );

  const user = toPublicUser(primary);
  const issued = await issueAuthBearerToken(user, undefined, runtimeEnv);
  return {
    user,
    token: issued.token,
    expiresAt: issued.expiresAt,
    revokedSecondaryUserKey: secondaryKey,
  };
}

export async function updateAccountPassword(
  userKey: string,
  params: {
    target?: 'self' | 'partner';
    targetUserKey?: string;
    newPassword: string;
    otherAccountPassword?: string;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{ user: AuthUser; vault: AccountVaultInfo }> {
  await ensureDiskLoaded();
  const account = await resolveAccountByKey(userKey, runtimeEnv);
  if (!account) {
    throw Object.assign(new Error('Konto nicht gefunden.'), { statusCode: 404 });
  }
  if (account.isRecoveryAccount || isRfofReservedRecoveryKey(account.userKey)) {
    throw Object.assign(
      new Error(
        `Alle Einstellungen und Passwort-Änderungen dieses Zweit-Accounts werden zentral im Haupt-Account (@${
          isRfofReservedRecoveryKey(account.userKey)
            ? 'RFOF-NETWORK'
            : account.recoveryForUsername || 'Haupt-Account'
        }) verwaltet.`
      ),
      { statusCode: 403 }
    );
  }
  const { newPassword, otherAccountPassword } = params;
  const targetMode: 'self' | 'partner' = params.target === 'partner' ? 'partner' : 'self';

  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    throw Object.assign(new Error('Das neue Passwort muss mindestens 8 Zeichen lang sein.'), {
      statusCode: 400,
    });
  }

  let partnerKey = account.isRecoveryAccount
    ? account.recoveryForUserKey
    : account.recoveryAccountKey;
  if (targetMode === 'partner' && params.targetUserKey) {
    const allowedPartnerKeys = new Set<string>(
      [
        account.recoveryAccountKey,
        ...(account.secondaryAccounts || []).map((s) => s.userKey),
      ].filter((k): k is string => Boolean(k))
    );
    if (!allowedPartnerKeys.has(params.targetUserKey)) {
      throw Object.assign(
        new Error('Dieses Zielkonto ist nicht mit deinem Haupt-Account verknüpft.'),
        { statusCode: 403 }
      );
    }
    partnerKey = params.targetUserKey;
  }
  const partner = partnerKey ? await resolveAccountByKey(partnerKey, runtimeEnv) : undefined;

  if (targetMode === 'partner' && !partner) {
    throw Object.assign(new Error('Kein verknüpfter Zweit-/Dritt-Account vorhanden.'), {
      statusCode: 400,
    });
  }

  const targetAccount = targetMode === 'partner' ? partner! : account;
  const verifierAccount = targetMode === 'partner' ? account : partner;

  if (verifierAccount?.passwordHash) {
    if (
      typeof otherAccountPassword !== 'string' ||
      !otherAccountPassword ||
      !(await verifyPassword(otherAccountPassword, verifierAccount.passwordHash))
    ) {
      throw Object.assign(
        new Error(
          `Zum Ändern des Passworts von ${targetAccount.displayName} musst du das Passwort des anderen Accounts (${verifierAccount.displayName}) korrekt eingeben.`
        ),
        { statusCode: 401 }
      );
    }
    let verifierChanged = false;
    if (!verifierAccount.encryptedPassword) {
      verifierAccount.encryptedPassword = await encryptVaultPhrase(
        otherAccountPassword,
        runtimeEnv
      );
      verifierChanged = true;
    }
    if (
      verifierAccount.encryptedPassword &&
      ensurePasswordHistoryInitialized(
        verifierAccount,
        verifierAccount.encryptedPassword,
        'login-backfill'
      )
    ) {
      verifierChanged = true;
    }
    if (verifierChanged) {
      await persistAccount(verifierAccount, runtimeEnv);
    }
    if (await verifyPassword(newPassword, verifierAccount.passwordHash)) {
      throw Object.assign(
        new Error(
          `Bitte wähle ein anderes Passwort als das von ${verifierAccount.displayName}, damit beide Accounts getrennt bleiben.`
        ),
        { statusCode: 400 }
      );
    }
  } else if (account.passwordHash) {
    // Fallback when no partner account is linked yet: require the account's own current password
    if (
      typeof otherAccountPassword !== 'string' ||
      !otherAccountPassword ||
      !(await verifyPassword(otherAccountPassword, account.passwordHash))
    ) {
      throw Object.assign(
        new Error('Bitte bestätige die Änderung mit deinem aktuellen Passwort.'),
        { statusCode: 401 }
      );
    }
  }

  const newTargetEnc = await encryptVaultPhrase(newPassword, runtimeEnv);
  appendPasswordHistoryEntry(targetAccount, newTargetEnc, 'password-change');
  targetAccount.passwordHash = await hashPassword(newPassword);
  targetAccount.encryptedPassword = newTargetEnc;
  targetAccount.needsPasswordReset = false;
  await persistAccount(targetAccount, runtimeEnv);

  await appendBlockchainBlock(
    {
      actionType: 'SETTINGS_ANCHOR',
      actorDisplayName: account.displayName,
      walletAddress: account.walletAddress,
      pqcStrategy: account.pqcStrategy || 'hybrid-ml-dsa-87',
      payload: {
        userKey: account.userKey,
        event: targetMode === 'partner' ? 'partner-password-updated' : 'password-updated',
        verifiedViaOtherAccount: Boolean(verifierAccount?.passwordHash),
      },
      summary: `Passwort von ${targetAccount.displayName} nach Gegenkonto-Prüfung aktualisiert`,
    },
    runtimeEnv
  );

  const vault = await getAccountVault(account.userKey, runtimeEnv);
  return { user: toPublicUser(account), vault };
}

export async function getUserWorkspace(
  userKey: string,
  runtimeEnv?: Record<string, unknown>
): Promise<UserWorkspaceData> {
  await ensureDiskLoaded();
  const remote = await redisGetJson<UserWorkspaceData>(`codetrace:workspace:${userKey}`, runtimeEnv);
  if (remote) {
    memoryDb.workspaces[userKey] = remote;
    return remote;
  }
  const local = memoryDb.workspaces[userKey];
  if (local) return local;
  return {
    customAgents: [],
    history: [],
    oauthClients: [],
    preferences: { backendPreference: 'auto' },
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeHistoryEntries(raw: unknown): StoredHistorySummary[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 30).flatMap((item): StoredHistorySummary[] => {
    if (!item || typeof item !== 'object') return [];
    const obj = item as Record<string, unknown>;
    if (
      typeof obj.id !== 'string' ||
      typeof obj.fullCode !== 'string' ||
      !obj.result ||
      typeof obj.result !== 'object'
    ) {
      return [];
    }
    return [
      {
        id: obj.id.slice(0, 80),
        codePreview:
          typeof obj.codePreview === 'string'
            ? obj.codePreview.slice(0, 120)
            : obj.fullCode.slice(0, 90),
        fullCode: obj.fullCode.slice(0, 15_000),
        result: obj.result as StoredHistorySummary['result'],
      },
    ];
  });
}

function sanitizeOAuthClients(raw: unknown): OAuthAppClient[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 20).flatMap((item): OAuthAppClient[] => {
    if (!item || typeof item !== 'object') return [];
    const obj = item as Record<string, unknown>;
    if (typeof obj.name !== 'string' || typeof obj.clientId !== 'string') return [];
    return [
      {
        id: typeof obj.id === 'string' ? obj.id.slice(0, 64) : crypto.randomUUID(),
        name: obj.name.trim().slice(0, 80),
        clientId: obj.clientId.trim().slice(0, 80),
        redirectUri: typeof obj.redirectUri === 'string' ? obj.redirectUri.trim().slice(0, 240) : '',
        scopes: Array.isArray(obj.scopes)
          ? obj.scopes.filter((s): s is string => typeof s === 'string').slice(0, 6)
          : ['agent:run'],
        createdAt:
          typeof obj.createdAt === 'string' ? obj.createdAt.slice(0, 40) : new Date().toISOString(),
        lastTokenIssuedAt:
          typeof obj.lastTokenIssuedAt === 'string'
            ? obj.lastTokenIssuedAt.slice(0, 40)
            : undefined,
      },
    ];
  });
}

function sanitizeSettingsSecrets(raw: unknown): SavedSettingSecret[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 60).flatMap((item): SavedSettingSecret[] => {
    if (!item || typeof item !== 'object') return [];
    const obj = item as Record<string, unknown>;
    if (typeof obj.key !== 'string' || typeof obj.value !== 'string') return [];
    const key = obj.key.trim().slice(0, 80);
    const value = obj.value.slice(0, 400);
    if (!key || !value) return [];
    const src = obj.source;
    const cat = obj.category;
    return [
      {
        id: typeof obj.id === 'string' ? obj.id.slice(0, 64) : `sec-${crypto.randomUUID().slice(0, 8)}`,
        key,
        value,
        maskedValue:
          typeof obj.maskedValue === 'string' && obj.maskedValue
            ? obj.maskedValue.slice(0, 80)
            : maskSecretValue(value),
        source:
          src === 'chat' || src === 'generated' || src === 'system' || src === 'aagent'
            ? src
            : 'generated',
        category:
          cat === 'secret' || cat === 'cloud-config' || cat === 'oauth' || cat === 'deploy'
            ? cat
            : 'secret',
        detectedAt:
          typeof obj.detectedAt === 'string' ? obj.detectedAt.slice(0, 40) : new Date().toISOString(),
      },
    ];
  });
}

function sanitizeAAgentWorkspace(raw: unknown, fallbackOwner: string): AAgentWorkspaceState {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createStarterAAgentWorkspace(fallbackOwner);
  }
  const obj = raw as Record<string, unknown>;
  const files = Array.isArray(obj.files)
    ? obj.files.slice(0, 20).flatMap((f) => {
        if (!f || typeof f !== 'object') return [];
        const fileObj = f as Record<string, unknown>;
        if (typeof fileObj.path !== 'string' || typeof fileObj.content !== 'string') return [];
        return [
          {
            path: fileObj.path.trim().slice(0, 140),
            content: fileObj.content.slice(0, 20_000),
            updatedAt:
              typeof fileObj.updatedAt === 'string'
                ? fileObj.updatedAt.slice(0, 40)
                : new Date().toISOString(),
          },
        ];
      })
    : createStarterAAgentWorkspace(fallbackOwner).files;

  const branches = Array.isArray(obj.branches)
    ? obj.branches.filter((b): b is string => typeof b === 'string' && b.trim().length > 0).slice(0, 16)
    : ['main'];
  const activeBranch =
    typeof obj.activeBranch === 'string' && obj.activeBranch.trim()
      ? obj.activeBranch.trim().slice(0, 60)
      : branches[0] || 'main';

  const commits = Array.isArray(obj.commits)
    ? obj.commits.slice(0, 40).flatMap((c) => {
        if (!c || typeof c !== 'object') return [];
        const cObj = c as Record<string, unknown>;
        if (typeof cObj.message !== 'string') return [];
        return [
          {
            id: typeof cObj.id === 'string' ? cObj.id.slice(0, 40) : crypto.randomUUID().slice(0, 8),
            branch: typeof cObj.branch === 'string' ? cObj.branch.slice(0, 60) : activeBranch,
            message: cObj.message.slice(0, 180),
            author: typeof cObj.author === 'string' ? cObj.author.slice(0, 60) : fallbackOwner,
            filesCount: Number(cObj.filesCount) || files.length,
            timestamp:
              typeof cObj.timestamp === 'string'
                ? cObj.timestamp.slice(0, 40)
                : new Date().toISOString(),
          },
        ];
      })
    : [];

  const pullRequests = Array.isArray(obj.pullRequests)
    ? obj.pullRequests.slice(0, 25).flatMap((pr) => {
        if (!pr || typeof pr !== 'object') return [];
        const pObj = pr as Record<string, unknown>;
        if (typeof pObj.title !== 'string') return [];
        return [
          {
            id: typeof pObj.id === 'string' ? pObj.id.slice(0, 40) : crypto.randomUUID().slice(0, 8),
            sourceBranch: typeof pObj.sourceBranch === 'string' ? pObj.sourceBranch.slice(0, 60) : 'feature',
            targetBranch: typeof pObj.targetBranch === 'string' ? pObj.targetBranch.slice(0, 60) : 'main',
            title: pObj.title.slice(0, 160),
            status: (pObj.status === 'merged' ? 'merged' : 'open') as 'open' | 'merged',
            createdAt:
              typeof pObj.createdAt === 'string'
                ? pObj.createdAt.slice(0, 40)
                : new Date().toISOString(),
          },
        ];
      })
    : [];

  return {
    activeBranch,
    branches: branches.length > 0 ? branches : ['main'],
    remoteRepo:
      typeof obj.remoteRepo === 'string' && obj.remoteRepo.trim()
        ? obj.remoteRepo.trim().slice(0, 140)
        : 'RFOF-NETWORK/CodeTrace-aAgent',
    files,
    commits,
    pullRequests,
    lastPushedAt: typeof obj.lastPushedAt === 'string' ? obj.lastPushedAt.slice(0, 40) : undefined,
    lastPulledAt: typeof obj.lastPulledAt === 'string' ? obj.lastPulledAt.slice(0, 40) : undefined,
    lastDeployedAt:
      typeof obj.lastDeployedAt === 'string' ? obj.lastDeployedAt.slice(0, 40) : undefined,
  };
}

function sanitizeChatThreads(raw: unknown, fallbackOwner: string): AAgentChatThread[] {
  if (!Array.isArray(raw)) return [];
  const allowedModes = new Set<AAgentChatFocusMode>([
    'general',
    'coding',
    'plagiarism',
    'git',
    'blockchain',
    'cloud-vault',
  ]);
  return raw.slice(0, 40).flatMap((t): AAgentChatThread[] => {
    if (!t || typeof t !== 'object') return [];
    const obj = t as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.slice(0, 64) : crypto.randomUUID();
    const title =
      typeof obj.title === 'string' && obj.title.trim()
        ? obj.title.trim().slice(0, 90)
        : 'Neuer aAgent Chat';
    const focusMode: AAgentChatFocusMode =
      typeof obj.focusMode === 'string' && allowedModes.has(obj.focusMode as AAgentChatFocusMode)
        ? (obj.focusMode as AAgentChatFocusMode)
        : 'general';
    const messages: AAgentChatEntry[] = Array.isArray(obj.messages)
      ? obj.messages.slice(-80).flatMap((m): AAgentChatEntry[] => {
          if (!m || typeof m !== 'object') return [];
          const mObj = m as Record<string, unknown>;
          if (typeof mObj.text !== 'string' || !mObj.text.trim()) return [];
          return [
            {
              id: typeof mObj.id === 'string' ? mObj.id.slice(0, 64) : crypto.randomUUID(),
              role: mObj.role === 'aagent' ? 'aagent' : 'user',
              text: mObj.text.slice(0, 8000),
              focusMode:
                typeof mObj.focusMode === 'string' &&
                allowedModes.has(mObj.focusMode as AAgentChatFocusMode)
                  ? (mObj.focusMode as AAgentChatFocusMode)
                  : undefined,
              entityType:
                mObj.entityType === 'admin-agent' ||
                mObj.entityType === 'system-agent' ||
                mObj.entityType === 'user-agent'
                  ? mObj.entityType
                  : undefined,
              entityDomain:
                typeof mObj.entityDomain === 'string'
                  ? mObj.entityDomain.slice(0, 80)
                  : undefined,
              timestamp:
                typeof mObj.timestamp === 'string'
                  ? mObj.timestamp.slice(0, 40)
                  : new Date().toISOString(),
            },
          ];
        })
      : [];

    const now = new Date().toISOString();
    return [
      {
        id,
        title,
        focusMode,
        ownerDisplayName:
          typeof obj.ownerDisplayName === 'string'
            ? obj.ownerDisplayName.slice(0, 64)
            : fallbackOwner,
        ownerDomain:
          typeof obj.ownerDomain === 'string'
            ? obj.ownerDomain.slice(0, 80)
            : toAiAgentDomain(fallbackOwner),
        createdAt: typeof obj.createdAt === 'string' ? obj.createdAt.slice(0, 40) : now,
        updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt.slice(0, 40) : now,
        messages,
      },
    ];
  });
}

export async function saveUserWorkspace(
  user: AuthUser,
  rawPayload: unknown,
  sanitizeAgentFn: (raw: unknown) => CustomAgentProfile | undefined,
  runtimeEnv?: Record<string, unknown>
): Promise<UserWorkspaceData> {
  await ensureDiskLoaded();
  const obj =
    rawPayload && typeof rawPayload === 'object' && !Array.isArray(rawPayload)
      ? (rawPayload as Record<string, unknown>)
      : {};

  const customAgents = Array.isArray(obj.customAgents)
    ? obj.customAgents
        .slice(0, 40)
        .map((a) => sanitizeAgentFn(a))
        .filter((a): a is CustomAgentProfile => Boolean(a))
        .map((a) => ({
          ...a,
          isBuiltin: false,
          authorUsername: user.displayName,
          aAppManifest: buildAAppSiteManifest(
            { ...a, authorUsername: user.displayName },
            user.displayName
          ),
        }))
    : [];

  const history = sanitizeHistoryEntries(obj.history);
  const oauthClients = sanitizeOAuthClients(obj.oauthClients);
  const settingsSecrets = sanitizeSettingsSecrets(obj.settingsSecrets);
  const aAgentWorkspace = sanitizeAAgentWorkspace(obj.aAgentWorkspace, user.displayName);
  const chatThreads = sanitizeChatThreads(obj.chatThreads, user.displayName);

  const rawPrefs =
    obj.preferences && typeof obj.preferences === 'object' && !Array.isArray(obj.preferences)
      ? (obj.preferences as Record<string, unknown>)
      : {};

  const prefBackend = rawPrefs.backendPreference;
  const backendPreference =
    prefBackend === 'auto' ||
    prefBackend === 'serverfull' ||
    prefBackend === 'serverless' ||
    prefBackend === 'offline'
      ? prefBackend
      : 'auto';

  const serverlessUrl =
    typeof rawPrefs.serverlessUrl === 'string' ? rawPrefs.serverlessUrl.trim().slice(0, 240) : '';

  const next: UserWorkspaceData = {
    customAgents,
    history,
    oauthClients,
    settingsSecrets,
    aAgentWorkspace,
    chatThreads,
    preferences: {
      backendPreference,
      serverlessUrl,
      tutorialDismissed: Boolean(rawPrefs.tutorialDismissed),
      pqcStrategy:
        typeof rawPrefs.pqcStrategy === 'string' && PQC_STRATEGIES[rawPrefs.pqcStrategy as PqcStrategyId]
          ? (rawPrefs.pqcStrategy as PqcStrategyId)
          : user.pqcStrategy || 'hybrid-ml-dsa-87',
    },
    updatedAt: new Date().toISOString(),
  };

  memoryDb.workspaces[user.userKey] = next;
  await persistToDisk();
  await redisSetJson(`codetrace:workspace:${user.userKey}`, next, runtimeEnv);
  return next;
}

export async function getPublicStoreCatalog(
  runtimeEnv?: Record<string, unknown>
): Promise<StoreAgentApp[]> {
  await ensureDiskLoaded();
  const remote = await redisGetJson<StoreAgentApp[]>('codetrace:store:agents', runtimeEnv);
  if (Array.isArray(remote) && remote.length > 0) {
    memoryDb.storeAgents = remote;
  }
  const byId = new Map<string, StoreAgentApp>();
  for (const app of BUILTIN_CORE_STORE_APPS) {
    const manifest = buildAAppSiteManifest(app.agent, app.authorDisplayName);
    byId.set(app.id, {
      ...app,
      aAppManifest: manifest,
      agent: { ...app.agent, aAppManifest: manifest },
    });
  }
  for (const app of memoryDb.storeAgents) {
    const manifest = app.aAppManifest || buildAAppSiteManifest(app.agent, app.authorDisplayName);
    byId.set(app.id, {
      ...app,
      aAppManifest: manifest,
      agent: { ...app.agent, aAppManifest: manifest },
    });
  }
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.deployedAt) - Date.parse(a.deployedAt)
  );
}

export async function deployAgentToStore(
  user: AuthUser,
  agent: CustomAgentProfile,
  runtimeEnv?: Record<string, unknown>
): Promise<StoreAgentApp> {
  await ensureDiskLoaded();
  const remote = await redisGetJson<StoreAgentApp[]>('codetrace:store:agents', runtimeEnv);
  if (Array.isArray(remote)) {
    memoryDb.storeAgents = remote;
  }

  const now = new Date().toISOString();
  const storeId = `store-${user.userKey}-${agent.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`;

  const existing = memoryDb.storeAgents.find((s) => s.id === storeId);
  if (existing && existing.authorKey !== user.userKey) {
    throw Object.assign(new Error('Keine Berechtigung für dieses Store-Objekt.'), {
      statusCode: 403,
    });
  }

  const manifest = buildAAppSiteManifest(
    { ...agent, id: storeId, authorUsername: user.displayName },
    user.displayName
  );

  const entry: StoreAgentApp = {
    id: storeId,
    authorKey: user.userKey,
    authorDisplayName: user.displayName,
    isRfofNetwork: user.isRfofNetwork,
    cloudGuarantee: 'serverfull+serverless',
    authReady: true,
    aAppManifest: manifest,
    deployedAt: now,
    agent: {
      ...agent,
      id: storeId,
      isBuiltin: false,
      authorUsername: user.displayName,
      visibility: 'store',
      aAppManifest: manifest,
      deployedAt: now,
    },
  };

  memoryDb.storeAgents = [entry, ...memoryDb.storeAgents.filter((s) => s.id !== storeId)].slice(
    0,
    120
  );
  await persistToDisk();
  await redisSetJson('codetrace:store:agents', memoryDb.storeAgents, runtimeEnv);
  await appendBlockchainBlock(
    {
      actionType: 'STORE_DEPLOY',
      actorDisplayName: user.displayName,
      walletAddress: user.walletAddress,
      pqcStrategy: user.pqcStrategy || 'hybrid-ml-dsa-87',
      payload: { storeId, agentName: entry.agent.name, cloudGuarantee: 'serverfull+serverless' },
      summary: `aApp „${entry.agent.name}“ (${storeId}) im Agent Store verankert`,
    },
    runtimeEnv
  );
  return entry;
}

export async function removeAgentFromStore(
  user: AuthUser,
  storeAgentId: string,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  await ensureDiskLoaded();
  const remote = await redisGetJson<StoreAgentApp[]>('codetrace:store:agents', runtimeEnv);
  if (Array.isArray(remote)) {
    memoryDb.storeAgents = remote;
  }
  const target = memoryDb.storeAgents.find((s) => s.id === storeAgentId);
  if (!target) {
    throw Object.assign(new Error('Store-Agent nicht gefunden.'), { statusCode: 404 });
  }
  if (target.authorKey !== user.userKey) {
    throw Object.assign(
      new Error('Nur der eigene Ersteller darf diese Agent-App aus dem Store entfernen.'),
      { statusCode: 403 }
    );
  }
  memoryDb.storeAgents = memoryDb.storeAgents.filter((s) => s.id !== storeAgentId);
  await persistToDisk();
  await redisSetJson('codetrace:store:agents', memoryDb.storeAgents, runtimeEnv);
}
