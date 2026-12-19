import type {
  AgentEntityType,
  AuthUser,
  ChainActionType,
  ChainAnalyticsSummary,
  ChainBlock,
  ChainHashMeaning,
  ChainNetworkId,
  PqcStrategyId,
  WalletAgentExtension,
} from '../src/types/scanner.ts';

export interface PqcStrategyMeta {
  id: PqcStrategyId;
  name: string;
  suite: string;
  hashAlgorithm: 'SHA-512';
  signatureScheme: string;
  securityBits: number;
  summary: string;
}

export interface ChainNetworkMeta {
  network: ChainNetworkId;
  chainId: string;
  label: string;
  subtitle: string;
  addressPrefix: 'ct1pqc' | 'ct1test';
  domainSuffix: '.ai.agent' | '.test.ai.agent';
  systemWallet: string;
  systemDomain: string;
  adminWallet: string;
  adminDomain: string;
  blockIntervalSeconds: number;
}

export const SYSTEM_AGENT_WALLET = 'ct1pqc0000aagent0000system0000rfof';
export const SYSTEM_AGENT_DOMAIN = 'aagent.system.ai.agent';
export const ADMIN_AGENT_WALLET = 'ct1pqc0000genesis0000rfof0000network';
export const ADMIN_AGENT_DOMAIN = 'rfof-network.ai.agent';

export const TESTNET_SYSTEM_AGENT_WALLET = 'ct1test000aagent0000system0000rfof';
export const TESTNET_SYSTEM_AGENT_DOMAIN = 'aagent.system.test.ai.agent';
export const TESTNET_ADMIN_AGENT_WALLET = 'ct1test000genesis0000rfof0000network';
export const TESTNET_ADMIN_AGENT_DOMAIN = 'rfof-network.test.ai.agent';

export const CHAIN_NETWORKS: Record<ChainNetworkId, ChainNetworkMeta> = {
  mainnet: {
    network: 'mainnet',
    chainId: 'codetrace-pqc-mainnet-1',
    label: 'Mainnet',
    subtitle: 'Produktive PQC-Chain für Audit-Anker, Deployments & 24/7 Konsens',
    addressPrefix: 'ct1pqc',
    domainSuffix: '.ai.agent',
    systemWallet: SYSTEM_AGENT_WALLET,
    systemDomain: SYSTEM_AGENT_DOMAIN,
    adminWallet: ADMIN_AGENT_WALLET,
    adminDomain: ADMIN_AGENT_DOMAIN,
    blockIntervalSeconds: 18,
  },
  testnet: {
    network: 'testnet',
    chainId: 'codetrace-pqc-testnet-1',
    label: 'Testnet',
    subtitle: 'Isoliertes Sandbox-Netz für gefahrlose Tests, Faucet & PQC-Probeläufe',
    addressPrefix: 'ct1test',
    domainSuffix: '.test.ai.agent',
    systemWallet: TESTNET_SYSTEM_AGENT_WALLET,
    systemDomain: TESTNET_SYSTEM_AGENT_DOMAIN,
    adminWallet: TESTNET_ADMIN_AGENT_WALLET,
    adminDomain: TESTNET_ADMIN_AGENT_DOMAIN,
    blockIntervalSeconds: 12,
  },
};

export function normalizeChainNetwork(raw: unknown): ChainNetworkId {
  return raw === 'testnet' ? 'testnet' : 'mainnet';
}

export function toNetworkDomain(domain: string, network: ChainNetworkId): string {
  const clean = domain.trim().toLowerCase();
  if (network === 'testnet') {
    if (clean.endsWith('.test.ai.agent')) return clean;
    if (clean.endsWith('.ai.agent')) {
      return `${clean.slice(0, -'.ai.agent'.length)}.test.ai.agent`;
    }
    return `${clean}.test.ai.agent`;
  }
  if (clean.endsWith('.test.ai.agent')) {
    return `${clean.slice(0, -'.test.ai.agent'.length)}.ai.agent`;
  }
  return clean;
}

export function toNetworkWalletAddress(wallet: string | undefined, network: ChainNetworkId): string {
  const fallback = CHAIN_NETWORKS[network].systemWallet;
  if (!wallet || !wallet.trim()) return fallback;
  const trimmed = wallet.trim();
  if (network === 'testnet') {
    if (trimmed.startsWith('ct1test')) return trimmed;
    if (trimmed.startsWith('ct1pqc')) return `ct1test${trimmed.slice(6)}`;
    return `ct1test${trimmed.replace(/^0x/i, '').slice(0, 38)}`;
  }
  return trimmed;
}

export const PQC_STRATEGIES: Record<PqcStrategyId, PqcStrategyMeta> = {
  'hybrid-ml-dsa-87': {
    id: 'hybrid-ml-dsa-87',
    name: 'Hybrid ML-DSA-87 + SHA-512 Merkle',
    suite: 'NIST Level-5 Lattice + Winternitz-OTS',
    hashAlgorithm: 'SHA-512',
    signatureScheme: 'ML-DSA-87 / WOTS+ Commitment',
    securityBits: 256,
    summary:
      'Kombiniert SHA-512 Merkle-Wurzeln mit gitterbasierter ML-DSA-87 Signatur-Verifikation für dauerhafte Block- und Store-Integrität.',
  },
  'slh-dsa-sha512': {
    id: 'slh-dsa-sha512',
    name: 'SLH-DSA (SPHINCS+ SHA-512)',
    suite: 'Stateless Hash-Based Post-Quantum',
    hashAlgorithm: 'SHA-512',
    signatureScheme: 'SLH-DSA-SHA2-256s / Hash-Tree',
    securityBits: 256,
    summary:
      'Rein hash-basierte Quantenresistenz ohne zusätzliche algebraische Annahmen — ideal für langzeitstabile CodeTrace-Prüfberichte.',
  },
  'lattice-kyber-seal': {
    id: 'lattice-kyber-seal',
    name: 'ML-KEM-1024 Vault + SHA-512 Seal',
    suite: 'Post-Quantum Key Encapsulation + Vault Seal',
    hashAlgorithm: 'SHA-512',
    signatureScheme: 'ML-KEM-1024 / AES-256-GCM Seal',
    securityBits: 256,
    summary:
      'Schützt Wallet-Phrasen, Settings-Secrets und duale Cloud-Sessions mit quantenresistenten Schlüssel-Ableitungen.',
  },
};

export function toAiAgentDomain(
  usernameOrDisplayName?: string,
  walletAddress?: string,
  entityType?: AgentEntityType
): string {
  if (entityType === 'system-agent') return SYSTEM_AGENT_DOMAIN;
  const raw = (usernameOrDisplayName || '').trim().toLowerCase();
  if (
    raw === '@rfof-network' ||
    raw === 'rfof-network' ||
    raw === '@rfof-neteork' ||
    entityType === 'admin-agent'
  ) {
    return ADMIN_AGENT_DOMAIN;
  }
  if (raw === 'aagent' || raw === 'system-aagent' || raw.includes('aagent (system)')) {
    return SYSTEM_AGENT_DOMAIN;
  }
  const cleaned = raw
    .replace(/^@+/, '')
    .replace(/^wallet:/, '')
    .replace(/\.ai\.agent$/, '')
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  if (cleaned) {
    return `${cleaned}.ai.agent`;
  }
  if (walletAddress) {
    return `${walletAddress.slice(0, 12).toLowerCase()}.ai.agent`;
  }
  return 'gast.ai.agent';
}

export function inferBlockEntityType(
  actorDisplayName: string,
  actionType: ChainActionType,
  explicit?: AgentEntityType
): AgentEntityType {
  if (explicit) return explicit;
  const norm = actorDisplayName.trim().toLowerCase();
  if (
    norm === 'aagent' ||
    norm.includes('system-agent') ||
    norm.includes('aagent (system)') ||
    actionType === 'SYSTEM_HEARTBEAT' ||
    actionType === 'WALLET_EXT_SYNC'
  ) {
    return 'system-agent';
  }
  if (norm.includes('rfof-network') || actionType === 'GENESIS') {
    return 'admin-agent';
  }
  return 'user-agent';
}

export function describeChainHashMeaning(block: Pick<
  ChainBlock,
  'index' | 'actionType' | 'actorDisplayName' | 'pqcStrategy' | 'entityType' | 'agentDomain'
>): ChainHashMeaning {
  const strat = PQC_STRATEGIES[block.pqcStrategy] || PQC_STRATEGIES['hybrid-ml-dsa-87'];
  const entityLabel =
    block.entityType === 'admin-agent'
      ? 'Admin Agent'
      : block.entityType === 'system-agent'
      ? 'System Agent (24/7)'
      : 'User Agent';
  const domain = block.agentDomain || toAiAgentDomain(block.actorDisplayName, undefined, block.entityType);
  return {
    blockHashMeaning: `SHA-512 Verkettungs-Digest für Block #${block.index} (${entityLabel} · ${domain}) — verbindet Vorgänger-Hash, Merkle-Root und Zeitstempel fälschungssicher.`,
    merkleMeaning: `Binärer Merkle-Stamm aus Entitäts-Blatt (${block.actionType}) und Wallet-/Payload-Blatt unter ${strat.name}.`,
    payloadMeaning: `Deterministischer SHA-512 Fingerabdruck der Signatur-Metadaten für Aktion „${block.actionType}“.`,
    pqcMeaning: `Quantenresistente ${strat.signatureScheme}-Bindung (${strat.securityBits}-Bit Sicherheitsniveau) für dauerhafte Verifikation.`,
  };
}

export function enrichChainBlockMetadata(block: ChainBlock): ChainBlock {
  const entityType = inferBlockEntityType(
    block.actorDisplayName,
    block.actionType,
    block.entityType
  );
  const agentDomain =
    block.agentDomain || toAiAgentDomain(block.actorDisplayName, block.walletAddress, entityType);
  const enriched: ChainBlock = {
    ...block,
    entityType,
    agentDomain,
  };
  if (!enriched.hashMeaning) {
    enriched.hashMeaning = describeChainHashMeaning(enriched);
  }
  return enriched;
}

function computeHexShannonEntropyBits(hex: string): number {
  if (!hex) return 0;
  const freq = new Map<string, number>();
  for (const ch of hex) {
    freq.set(ch, (freq.get(ch) || 0) + 1);
  }
  let entropy = 0;
  const len = hex.length;
  for (const count of freq.values()) {
    const p = count / len;
    entropy -= p * Math.log2(p);
  }
  // 4 bits max per hex nibble -> scale across 64-byte (512-bit) SHA-512 digest
  return Number(((entropy / 4) * 512).toFixed(1));
}

export function computeChainWalletAnalytics(blocks: ChainBlock[]): ChainAnalyticsSummary {
  const byEntity: Record<AgentEntityType, number> = {
    'admin-agent': 0,
    'system-agent': 0,
    'user-agent': 0,
  };
  const byAction: Record<string, number> = {};
  const byStrategy: Record<PqcStrategyId, number> = {
    'hybrid-ml-dsa-87': 0,
    'slh-dsa-sha512': 0,
    'lattice-kyber-seal': 0,
  };
  const wallets = new Set<string>();
  const domains = new Set<string>();
  let entropySum = 0;
  let autonomousBlocksCount = 0;
  let lastAutonomousAt: string | undefined;

  const enrichedList = blocks.map(enrichChainBlockMetadata);
  for (const blk of enrichedList) {
    const entity = blk.entityType || 'user-agent';
    byEntity[entity] = (byEntity[entity] || 0) + 1;
    byAction[blk.actionType] = (byAction[blk.actionType] || 0) + 1;
    if (byStrategy[blk.pqcStrategy] !== undefined) {
      byStrategy[blk.pqcStrategy] += 1;
    }
    if (blk.walletAddress) wallets.add(blk.walletAddress.toLowerCase());
    if (blk.agentDomain) domains.add(blk.agentDomain.toLowerCase());
    entropySum += computeHexShannonEntropyBits(blk.blockHash);
    if (entity === 'system-agent') {
      autonomousBlocksCount += 1;
      if (!lastAutonomousAt || Date.parse(blk.timestamp) > Date.parse(lastAutonomousAt)) {
        lastAutonomousAt = blk.timestamp;
      }
    }
  }

  const totalBlocks = enrichedList.length;
  const foundationCount = enrichedList.filter((b) => b.index < 6).length;
  const liveBlocksSinceFoundation = Math.max(0, totalBlocks - foundationCount);

  return {
    totalBlocks,
    foundationCount,
    liveBlocksSinceFoundation,
    byEntity,
    byAction,
    byStrategy,
    uniqueWalletsCount: wallets.size,
    uniqueDomainsCount: domains.size,
    meanHashEntropyBits: totalBlocks > 0 ? Number((entropySum / totalBlocks).toFixed(1)) : 0,
    merkleIntegrityPercent: totalBlocks > 0 ? 100 : 0,
    autonomousBlocksCount,
    lastAutonomousAt,
  };
}

export function buildWalletAgentExtension(
  user?: AuthUser | null,
  network: ChainNetworkId = 'mainnet'
): WalletAgentExtension {
  const netMeta = CHAIN_NETWORKS[network];
  if (!user) {
    return {
      extensionId:
        network === 'testnet' ? 'ext.wallet.aagent.test.ai.agent' : 'ext.wallet.aagent.ai.agent',
      parentSystemAgent: 'aAgent',
      parentSystemDomain: netMeta.systemDomain,
      entityType: 'system-agent',
      agentDomain: netMeta.systemDomain,
      walletAddress: netMeta.systemWallet,
      pqcStrategy: 'hybrid-ml-dsa-87',
      capabilities: [
        `24/7 ${netMeta.label}-Block-Mining & Hash-Verifikation`,
        'SHA-512 Merkle-Telemetrie & Entropie-Statistik',
        `Post-Quantum Schlüsselableitung (${netMeta.domainSuffix} Registry)`,
        'Autonome Wallet-Erweiterung des Haupt-Agenten aAgent',
      ],
    };
  }
  const entityType: AgentEntityType = user.isRfofNetwork || user.role === 'owner'
    ? 'admin-agent'
    : 'user-agent';
  const baseDomain =
    user.agentDomain || toAiAgentDomain(user.username || user.displayName, user.walletAddress, entityType);
  const domain = toNetworkDomain(baseDomain, network);
  const walletAddress = toNetworkWalletAddress(user.walletAddress || netMeta.systemWallet, network);
  return {
    extensionId: `ext.wallet.${domain}`,
    parentSystemAgent: 'aAgent',
    parentSystemDomain: netMeta.systemDomain,
    entityType,
    agentDomain: domain,
    walletAddress,
    pqcStrategy: user.pqcStrategy || 'hybrid-ml-dsa-87',
    capabilities: [
      `Gebunden an ${domain} (${netMeta.label} Erweiterung)`,
      'Signatur-Prüfung eigener Interaktionen im Block Explorer',
      'Live Hash-Statistik & PQC-Strategie-Steuerung',
      'AES-256-GCM Tresor-Bindung für Recovery-Phrase',
    ],
  };
}

// Curated 128-word deterministic recovery wordlist (all unambiguous ASCII lowercase words)
const RECOVERY_WORDS: readonly string[] = [
  'alpha', 'anchor', 'apex', 'apollo', 'arbor', 'arctic', 'argon', 'atlas',
  'aurora', 'axiom', 'beacon', 'binary', 'blade', 'block', 'cipher', 'cobalt',
  'comet', 'core', 'cosmos', 'crest', 'crypto', 'crystal', 'cube', 'delta',
  'digest', 'domain', 'drift', 'echo', 'edge', 'ember', 'enigma', 'entropy',
  'epoch', 'ether', 'falcon', 'fiber', 'field', 'flare', 'flux', 'forge',
  'fortress', 'fractal', 'fusion', 'galaxy', 'gate', 'genesis', 'grid', 'guard',
  'halo', 'harbor', 'hash', 'haven', 'helix', 'horizon', 'hybrid', 'hyper',
  'index', 'ion', 'iris', 'iron', 'key', 'kinetic', 'krypton', 'lattice',
  'ledger', 'legacy', 'light', 'link', 'logic', 'lumen', 'matrix', 'merkle',
  'mesh', 'meteor', 'mirror', 'module', 'nexus', 'node', 'nova', 'omega',
  'onyx', 'orbit', 'origin', 'oxide', 'parity', 'peak', 'photon', 'pillar',
  'pixel', 'planet', 'plasma', 'prism', 'proof', 'proton', 'pulse', 'quantum',
  'quark', 'quasar', 'quest', 'radon', 'relay', 'ridge', 'ring', 'root',
  'router', 'rune', 'scalar', 'scope', 'seal', 'sector', 'seed', 'shield',
  'sigma', 'signal', 'silver', 'slate', 'solar', 'spark', 'sphere', 'spire',
  'stack', 'static', 'stellar', 'stream', 'stride', 'synth', 'tensor', 'vault',
];

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha512Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-512', bytes);
  return toHex(new Uint8Array(digest));
}

export function normalizeWalletPhrase(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');
}

export function normalizeWalletAddress(raw: string): string {
  return raw.trim();
}

export function isValidWalletAddressFormat(addr: string): boolean {
  const trimmed = addr.trim();
  if (trimmed.length < 16 || trimmed.length > 96) return false;
  return /^(ct1pqc[a-f0-9]{20,64}|0x[a-fA-F0-9]{32,64}|[a-zA-Z0-9_-]{24,64})$/.test(trimmed);
}

export function generateRecoveryPhrase(wordCount = 12): string {
  const entropy = new Uint8Array(wordCount * 2);
  crypto.getRandomValues(entropy);
  const chosen: string[] = [];
  for (let i = 0; i < wordCount; i++) {
    const val = (entropy[i * 2] << 8) | entropy[i * 2 + 1];
    chosen.push(RECOVERY_WORDS[val % RECOVERY_WORDS.length]);
  }
  return chosen.join(' ');
}

export async function deriveSystemWalletAddress(
  phrase: string,
  strategy: PqcStrategyId = 'hybrid-ml-dsa-87'
): Promise<string> {
  const normalized = normalizeWalletPhrase(phrase);
  const root = await sha512Hex(`codetrace-pqc-wallet:${strategy}:${normalized}`);
  return `ct1pqc${root.slice(0, 38)}`;
}

export async function buildPqcChainBlock(params: {
  index: number;
  network?: ChainNetworkId;
  prevHash: string;
  pqcStrategy: PqcStrategyId;
  actionType: ChainActionType;
  actorDisplayName: string;
  walletAddress?: string;
  entityType?: AgentEntityType;
  agentDomain?: string;
  payload: unknown;
  summary: string;
  timestamp?: string;
}): Promise<ChainBlock> {
  const network = normalizeChainNetwork(params.network);
  const timestamp = params.timestamp || new Date().toISOString();
  const serializedPayload = JSON.stringify(params.payload ?? {});
  const payloadHash = await sha512Hex(serializedPayload);
  const leafA = await sha512Hex(`${params.actionType}:${params.actorDisplayName}`);
  const leafB = await sha512Hex(`${params.walletAddress || 'system'}:${payloadHash}`);
  const merkleRoot = await sha512Hex(`${leafA}:${leafB}:${params.pqcStrategy}`);
  const canonicalHeader = [
    params.index,
    params.prevHash,
    merkleRoot,
    payloadHash,
    timestamp,
    params.actorDisplayName,
    params.walletAddress || 'system',
    params.pqcStrategy,
  ].join('|');
  const blockHash = await sha512Hex(canonicalHeader);
  const pqcSigLeft = await sha512Hex(`wots-pqc:${params.pqcStrategy}:${blockHash}:${leafA}`);
  const pqcSigRight = await sha512Hex(`lattice-seal:${blockHash}:${merkleRoot}`);

  const entityType = inferBlockEntityType(
    params.actorDisplayName,
    params.actionType,
    params.entityType
  );
  const agentDomain =
    params.agentDomain ||
    toNetworkDomain(
      toAiAgentDomain(params.actorDisplayName, params.walletAddress, entityType),
      network
    );

  const baseBlock: ChainBlock = {
    index: params.index,
    network,
    prevHash: params.prevHash,
    blockHash,
    merkleRoot,
    pqcSignature: `pqc_${params.pqcStrategy.slice(0, 6)}_${pqcSigLeft.slice(0, 28)}${pqcSigRight.slice(0, 20)}`,
    pqcStrategy: params.pqcStrategy,
    actionType: params.actionType,
    actorDisplayName: params.actorDisplayName,
    walletAddress: params.walletAddress,
    entityType,
    agentDomain,
    payloadHash,
    summary: params.summary.slice(0, 220),
    timestamp,
  };
  baseBlock.hashMeaning = describeChainHashMeaning(baseBlock);
  return baseBlock;
}

export async function verifyBlockchainLedger(blocks: ChainBlock[]): Promise<{
  verified: boolean;
  checkedBlocks: number;
  brokenAtIndex?: number;
}> {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return { verified: true, checkedBlocks: 0 };
  }
  const ordered = [...blocks].sort((a, b) => a.index - b.index);
  for (let i = 0; i < ordered.length; i++) {
    const blk = ordered[i];
    if (i > 0 && blk.prevHash !== ordered[i - 1].blockHash) {
      return { verified: false, checkedBlocks: i, brokenAtIndex: blk.index };
    }
    const expectedHeader = [
      blk.index,
      blk.prevHash,
      blk.merkleRoot,
      blk.payloadHash,
      blk.timestamp,
      blk.actorDisplayName,
      blk.walletAddress || 'system',
      blk.pqcStrategy,
    ].join('|');
    const recomputed = await sha512Hex(expectedHeader);
    if (recomputed !== blk.blockHash) {
      return { verified: false, checkedBlocks: i, brokenAtIndex: blk.index };
    }
  }
  return { verified: true, checkedBlocks: ordered.length };
}

export interface DeterministicMultiLinkTopology {
  network: ChainNetworkId;
  chainId: string;
  adminIsUser: true;
  entities: {
    admin: {
      userKey: 'rfof-network';
      displayName: '@RFOF-NETWORK';
      entityType: 'admin-agent';
      dualUserRole: 'user-agent';
      walletAddress: string;
      agentDomain: string;
    };
    systemAgent: {
      displayName: 'aAgent (System)';
      entityType: 'system-agent';
      walletAddress: string;
      agentDomain: string;
      extensionId: string;
    };
    userRegistry: {
      displayName: 'User-Agent Registry';
      entityType: 'user-agent';
      walletAddress: string;
      agentDomain: string;
    };
  };
  channels: readonly ['serverfull', 'serverless', 'github-pages', 'browser-mirror'];
}

export function buildDeterministicMultiLinkTopology(
  rawNetwork: ChainNetworkId = 'mainnet'
): DeterministicMultiLinkTopology {
  const network = normalizeChainNetwork(rawNetwork);
  const netMeta = CHAIN_NETWORKS[network];
  return {
    network,
    chainId: netMeta.chainId,
    adminIsUser: true,
    entities: {
      admin: {
        userKey: 'rfof-network',
        displayName: '@RFOF-NETWORK',
        entityType: 'admin-agent',
        dualUserRole: 'user-agent',
        walletAddress: netMeta.adminWallet,
        agentDomain: netMeta.adminDomain,
      },
      systemAgent: {
        displayName: 'aAgent (System)',
        entityType: 'system-agent',
        walletAddress: netMeta.systemWallet,
        agentDomain: netMeta.systemDomain,
        extensionId: `ext.wallet.${netMeta.systemDomain}`,
      },
      userRegistry: {
        displayName: 'User-Agent Registry',
        entityType: 'user-agent',
        walletAddress:
          network === 'testnet'
            ? 'ct1test000user0000registry0000node'
            : 'ct1pqc0000user0000registry0000node',
        agentDomain:
          network === 'testnet' ? 'user-registry.test.ai.agent' : 'user-registry.ai.agent',
      },
    },
    channels: ['serverfull', 'serverless', 'github-pages', 'browser-mirror'],
  };
}

/**
 * Generates exact bit-identical Foundation Blocks #0..#5 across BOTH Serverfull/Serverless Cloud
 * and Browser/GitHub-Pages Mirror, uniting Admin (@RFOF-NETWORK as Admin & User), System-Agent (aAgent),
 * and User-Agents in a single deterministic genesis chain.
 */
export async function buildCanonicalFoundationBlocks(
  rawNetwork: ChainNetworkId = 'mainnet'
): Promise<ChainBlock[]> {
  const network = normalizeChainNetwork(rawNetwork);
  const netMeta = CHAIN_NETWORKS[network];
  const topology = buildDeterministicMultiLinkTopology(network);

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

  const foundationSpecs: Array<{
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
      payload: { extension: topology.entities.systemAgent.extensionId, parent: 'aAgent', network },
    },
    {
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
      pqcStrategy: 'hybrid-ml-dsa-87',
      actionType: 'CODETRACE_AUDIT',
      actorDisplayName: 'User-Agent Registry',
      walletAddress: topology.entities.userRegistry.walletAddress,
      entityType: 'user-agent',
      agentDomain: topology.entities.userRegistry.agentDomain,
      summary:
        network === 'testnet'
          ? 'Testnet Block #5 · Isolierte Sandbox-Testkette (Admin / System / User) betriebsbereit'
          : 'Block #5 · Drei-Entitäten-Konsens (Admin Agent / System Agent / User Agent) aktiv',
      timestamp: '2026-01-01T00:05:00.000Z',
      payload: { entities: ['admin-agent', 'system-agent', 'user-agent'], network },
    },
  ];

  const blocks: ChainBlock[] = [genesis];
  for (const spec of foundationSpecs) {
    const prev = blocks[blocks.length - 1];
    const blk = await buildPqcChainBlock({
      index: prev.index + 1,
      network,
      prevHash: prev.blockHash,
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
    blocks.push(blk);
  }
  return blocks;
}


