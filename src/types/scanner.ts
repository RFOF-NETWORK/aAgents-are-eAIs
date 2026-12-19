export type LanguageOption =
  | 'auto'
  | 'python'
  | 'javascript'
  | 'typescript'
  | 'java'
  | 'cpp'
  | 'go'
  | 'rust'
  | 'sql';

export type ScanSourceMode = 'all' | 'github' | 'web';

export type ScanTargetType = 'code' | 'folder' | 'repository' | 'account' | 'tag';

export interface FolderFileItem {
  path: string;
  content: string;
}

export interface TargetSearchHit {
  id: string;
  type: 'repository' | 'account' | 'tag';
  label: string;
  subtitle: string;
  url: string;
  queryValue: string;
  language?: string;
  stars?: number;
  badge?: string;
}

export interface InspectedTargetFile {
  path: string;
  url?: string;
  language?: string;
  repository?: string;
}

export interface ScanRequest {
  code: string;
  language: LanguageOption;
  sourceMode: ScanSourceMode;
  targetType?: ScanTargetType;
  targetQuery?: string;
  folderFiles?: FolderFileItem[];
}

export type SimilarityVerdict =
  | 'Identisch'
  | 'Sehr ähnlich'
  | 'Teilweise ähnlich'
  | 'Geringe Ähnlichkeit';

export interface SimilarityBreakdown {
  exactLineRatio: number;
  tokenJaccard: number;
  kgramOverlap: number;
  overallScore: number;
  verdict: SimilarityVerdict;
}

export interface DiffLine {
  type: 'match' | 'added' | 'removed' | 'context';
  leftLineNumber: number | null;
  rightLineNumber: number | null;
  leftText: string;
  rightText: string;
}

export interface ScanMatch {
  id: string;
  source: 'github-api' | 'github-web' | 'web';
  title: string;
  url: string;
  repository?: string;
  filePath?: string;
  author?: string;
  stars?: number;
  language?: string;
  matchedSnippet: string;
  hasFullSource: boolean;
  similarity: SimilarityBreakdown;
  explanation: string;
  diffLines: DiffLine[];
}

export interface SourcesStatus {
  googleSearch: 'ok' | 'skipped' | 'error';
  githubCodeApi: 'ok' | 'token-missing' | 'invalid-token' | 'rate-limited' | 'error';
  githubPublicApi: 'ok' | 'skipped' | 'error';
  note?: string;
}

export interface ScanResponse {
  scanId: string;
  detectedLanguage: string;
  extractedQueries: string[];
  sourcesStatus: SourcesStatus;
  overallMaxSimilarity: number;
  summary: string;
  matches: ScanMatch[];
  agentSteps?: AgentStepEvent[];
  targetType?: ScanTargetType;
  targetLabel?: string;
  resolvedTargetSummary?: string;
  inspectedFiles?: InspectedTargetFile[];
  scannedAt: string;
  durationMs: number;
}

export interface AgentStepEvent {
  id: string;
  step: number;
  kind: 'thought' | 'tool_call' | 'tool_result' | 'final';
  toolName?: string;
  title: string;
  detail?: string;
  timestamp: string;
}

export type AgentSseEvent =
  | { type: 'step'; data: AgentStepEvent }
  | { type: 'match'; data: ScanMatch }
  | { type: 'complete'; data: ScanResponse }
  | { type: 'error'; data: { error: string } };

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'agent';
  text: string;
  timestamp: string;
}

export interface AgentToolsConfig {
  googleSearch: boolean;
  githubCodeSearch: boolean;
  githubRepoExplorer: boolean;
  rawSourceInspect: boolean;
}

export type AAppModuleKey =
  | 'scanner'
  | 'aagent'
  | 'settings'
  | 'center'
  | 'store'
  | 'launchpad'
  | 'history'
  | 'resources'
  | 'serverfull-api'
  | 'serverless-api'
  | 'auth-oauth';

export interface AAppSiteBinding {
  module: AAppModuleKey;
  label: string;
  route: string;
  requiresAuthForManual: boolean;
}

export interface AAppSiteManifest {
  appId: string;
  appName: string;
  ownerDisplayName: string;
  siteScope: 'full-site';
  primaryFocusModule: AAppModuleKey;
  cloudGuarantee: 'serverfull+serverless';
  authMode: 'custom-oauth-bearer';
  manualGenerationPolicy: 'authenticated-only';
  assignedModules: AAppSiteBinding[];
}

export interface CustomAgentProfile {
  id: string;
  name: string;
  description: string;
  systemPrompt: string;
  defaultSourceMode: ScanSourceMode;
  thinkingDepth: 'LOW' | 'MEDIUM' | 'HIGH';
  maxTurns: number;
  tools: AgentToolsConfig;
  isBuiltin?: boolean;
  authorUsername?: string;
  visibility?: 'private' | 'store';
  category?: 'plagiarism' | 'cloud-auth' | 'license' | 'security';
  aAppManifest?: AAppSiteManifest;
  deployedAt?: string;
  createdAt: string;
}

export interface EnvironmentReadiness {
  ok: boolean;
  runtime: 'serverfull' | 'serverless';
  sessionStore: string;
  geminiConfigured: boolean;
  redisConfigured: boolean;
  serverGithubTokenConfigured: boolean;
  authStoreMode?: string;
}

export type PqcStrategyId =
  | 'hybrid-ml-dsa-87'
  | 'slh-dsa-sha512'
  | 'lattice-kyber-seal';

export type AgentEntityType = 'admin-agent' | 'system-agent' | 'user-agent';

export type ChainActionType =
  | 'GENESIS'
  | 'WALLET_CREATED'
  | 'IDENTITY_LINKED'
  | 'STORE_DEPLOY'
  | 'CODETRACE_AUDIT'
  | 'SETTINGS_ANCHOR'
  | 'SYSTEM_HEARTBEAT'
  | 'WALLET_EXT_SYNC'
  | 'CHAT_AUDIT';

export type ChainNetworkId = 'mainnet' | 'testnet';

export interface ChainHashMeaning {
  blockHashMeaning: string;
  merkleMeaning: string;
  payloadMeaning: string;
  pqcMeaning: string;
}

export interface ChainBlock {
  index: number;
  network?: ChainNetworkId;
  prevHash: string;
  blockHash: string;
  merkleRoot: string;
  pqcSignature: string;
  pqcStrategy: PqcStrategyId;
  actionType: ChainActionType;
  actorDisplayName: string;
  walletAddress?: string;
  entityType?: AgentEntityType;
  agentDomain?: string;
  hashMeaning?: ChainHashMeaning;
  payloadHash: string;
  summary: string;
  timestamp: string;
}

export interface WalletAgentExtension {
  extensionId: string;
  parentSystemAgent: 'aAgent';
  parentSystemDomain: string;
  entityType: AgentEntityType;
  agentDomain: string;
  walletAddress: string;
  pqcStrategy: PqcStrategyId;
  capabilities: string[];
}

export interface ChainAnalyticsSummary {
  totalBlocks: number;
  foundationCount: number;
  liveBlocksSinceFoundation: number;
  byEntity: Record<AgentEntityType, number>;
  byAction: Record<string, number>;
  byStrategy: Record<PqcStrategyId, number>;
  uniqueWalletsCount: number;
  uniqueDomainsCount: number;
  meanHashEntropyBits: number;
  merkleIntegrityPercent: number;
  autonomousBlocksCount: number;
  lastAutonomousAt?: string;
}

export interface ChainNetworkStatusOverview {
  network: ChainNetworkId;
  chainId: string;
  label: string;
  blockHeight: number;
  verified: boolean;
  autonomousBlocksCount: number;
  intervalSeconds: number;
}

export interface ChainLedgerStatus {
  network: ChainNetworkId;
  chainId: string;
  blockHeight: number;
  verified: boolean;
  brokenAtIndex?: number;
  blocks: ChainBlock[];
  foundationBlocks?: ChainBlock[];
  analytics?: ChainAnalyticsSummary;
  autonomousSystemWallet?: string;
  autonomousDomain?: string;
  peerNetworkSummary?: Record<ChainNetworkId, ChainNetworkStatusOverview>;
}

export interface RecoveryInboxMessage {
  id: string;
  fromUserKey: string;
  fromDisplayName: string;
  code: string;
  createdAt: string;
  expiresAt: string;
  used: boolean;
  usedAt?: string;
}

export interface AuthUser {
  userKey: string;
  username: string;
  displayName: string;
  role: 'owner' | 'member';
  isRfofNetwork: boolean;
  hasPassword?: boolean;
  hasWallet?: boolean;
  walletAddress?: string;
  pqcStrategy?: PqcStrategyId;
  authMethod?: 'password' | 'wallet' | 'dual';
  agentDomain?: string;
  createdAt: string;
  recoveryAccountKey?: string;
  recoveryUsername?: string;
  recoveryDisplayName?: string;
  recoverySetupCompleted?: boolean;
  reservedRecoveryUsername?: string;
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

export type PasswordCodeKind = 'ownmanuellcode' | 'einmalcode';

export interface PasswordHistoryEntryView {
  id: string;
  password: string;
  codeKind: PasswordCodeKind;
  usedFrom: string;
  usedUntil?: string;
  status: 'active' | 'retired';
  source:
    | 'register'
    | 'login-backfill'
    | 'recovery-setup'
    | 'password-change'
    | 'recovery-otp'
    | 'link';
}

export interface LinkedSubAccountVaultEntry {
  userKey: string;
  username: string;
  displayName: string;
  role: 'primary' | 'recovery' | 'third';
  hasPassword: boolean;
  password?: string;
  passwordHistory?: PasswordHistoryEntryView[];
}

export interface AccountVaultInfo {
  userKey: string;
  username: string;
  displayName: string;
  hasPassword: boolean;
  ownPassword?: string;
  ownPasswordHistory?: PasswordHistoryEntryView[];
  hasWallet: boolean;
  walletAddress?: string;
  walletLocked?: boolean;
  recoveryPhrase?: string;
  pqcStrategy: PqcStrategyId;
  authMethod: 'password' | 'wallet' | 'dual';
  agentDomain?: string;
  recoveryUsername?: string;
  recoveryDisplayName?: string;
  reservedRecoveryUsername?: string;
  isRecoveryAccount?: boolean;
  recoveryForUsername?: string;
  requiresOtherAccountPassword?: boolean;
  partnerAccount?: LinkedSubAccountVaultEntry;
  additionalAccounts?: LinkedSubAccountVaultEntry[];
}

export interface OAuthAppClient {
  id: string;
  name: string;
  clientId: string;
  redirectUri: string;
  scopes: string[];
  createdAt: string;
  lastTokenIssuedAt?: string;
}

export interface StoreAgentApp {
  id: string;
  agent: CustomAgentProfile;
  aAppManifest?: AAppSiteManifest;
  authorKey: string;
  authorDisplayName: string;
  isRfofNetwork: boolean;
  cloudGuarantee: 'serverfull+serverless';
  authReady: boolean;
  deployedAt: string;
}

export interface StoredHistorySummary {
  id: string;
  codePreview: string;
  fullCode: string;
  result: ScanResponse;
}

export interface SavedSettingSecret {
  id: string;
  key: string;
  value: string;
  maskedValue: string;
  source: 'chat' | 'generated' | 'system' | 'aagent';
  category: 'secret' | 'cloud-config' | 'oauth' | 'deploy';
  detectedAt: string;
}

export interface AAgentFile {
  path: string;
  content: string;
  updatedAt: string;
}

export interface AAgentCommit {
  id: string;
  branch: string;
  message: string;
  author: string;
  filesCount: number;
  timestamp: string;
}

export interface AAgentPullRequest {
  id: string;
  sourceBranch: string;
  targetBranch: string;
  title: string;
  status: 'open' | 'merged';
  createdAt: string;
}

export interface AAgentWorkspaceState {
  activeBranch: string;
  branches: string[];
  remoteRepo: string;
  files: AAgentFile[];
  commits: AAgentCommit[];
  pullRequests: AAgentPullRequest[];
  lastPushedAt?: string;
  lastPulledAt?: string;
  lastDeployedAt?: string;
}

export type AAgentChatFocusMode =
  | 'general'
  | 'coding'
  | 'plagiarism'
  | 'git'
  | 'blockchain'
  | 'cloud-vault';

export interface AAgentChatEntry {
  id: string;
  role: 'user' | 'aagent';
  text: string;
  focusMode?: AAgentChatFocusMode;
  entityType?: AgentEntityType;
  entityDomain?: string;
  timestamp: string;
}

export interface AAgentChatThread {
  id: string;
  title: string;
  focusMode: AAgentChatFocusMode;
  ownerDisplayName: string;
  ownerDomain: string;
  createdAt: string;
  updatedAt: string;
  messages: AAgentChatEntry[];
}

export interface UserWorkspaceData {
  customAgents: CustomAgentProfile[];
  history: StoredHistorySummary[];
  oauthClients: OAuthAppClient[];
  settingsSecrets?: SavedSettingSecret[];
  aAgentWorkspace?: AAgentWorkspaceState;
  chatThreads?: AAgentChatThread[];
  preferences: {
    backendPreference?: 'auto' | 'serverfull' | 'serverless' | 'offline';
    serverlessUrl?: string;
    tutorialDismissed?: boolean;
    pqcStrategy?: PqcStrategyId;
  };
  updatedAt: string;
}

export interface DocsWritingRule {
  id: string;
  title: string;
  principle: string;
  criteria: string;
  addedAtRevision: number;
}

export interface HardcodedModuleEntry {
  path: string;
  category: 'frontend' | 'backend' | 'blockchain-pqc' | 'security-vault' | 'serverless-edge';
  linesCount: number;
  bytesCount: number;
  fileHash: string;
  exportsDetected: string[];
  routesOrHooks: string[];
  purpose: string;
}

export interface HardcodedConstantSpec {
  name: string;
  domain: string;
  valueSummary: string;
  location: string;
}

export interface HardcodedInventorySnapshot {
  scannedAt: string;
  codebaseFingerprint: string;
  totalFiles: number;
  totalLines: number;
  apiRoutesCount: number;
  hardcodedConstants: HardcodedConstantSpec[];
  modules: HardcodedModuleEntry[];
}

export interface DocHistoryEntry {
  revision: number;
  entryHash: string;
  prevEntryHash: string;
  codebaseFingerprint: string;
  changedFiles: string[];
  title: string;
  summary: string;
  authorAgent: string;
  methodologyNote: string;
  newlyLearnedRules?: DocsWritingRule[];
  timestamp: string;
  immutable: true;
}

export interface DocsLedgerState {
  docId: string;
  verified: boolean;
  brokenAtRevision?: number;
  revisionsCount: number;
  hasPendingCodeChanges: boolean;
  pendingChangedFiles: string[];
  inventory: HardcodedInventorySnapshot;
  writingMethodology: DocsWritingRule[];
  history: DocHistoryEntry[];
}

export type DynamicButtonSiteStatus = 'live-admin' | 'voting' | 'approved' | 'rejected';

export interface DynamicButtonSiteEdit {
  editedAt: string;
  editedBy: string;
  note: string;
  buttonLabel: string;
  insightTitle: string;
  insightBody: string;
}

export interface DynamicButtonSiteItem {
  id: string;
  buttonLabel: string;
  insightTitle: string;
  insightBody: string;
  createdFromChatMessage?: string;
  authorKey: string;
  authorDisplayName: string;
  authorDomain: string;
  isAdminOrigin: boolean;
  status: DynamicButtonSiteStatus;
  votesUp: number;
  votesDown: number;
  voterKeys: string[];
  quorumTarget: number;
  xpAwarded: number;
  editsHistory: DynamicButtonSiteEdit[];
  createdAt: string;
  updatedAt: string;
}

export interface CommunityVoteProfile {
  voterXp: number;
  level: number;
  rankTitle: string;
  votesCastCount: number;
  proposalsSubmittedCount: number;
  nextLevelXp: number;
}

export interface GovernanceCatalogState {
  items: DynamicButtonSiteItem[];
  liveButtonSites: DynamicButtonSiteItem[];
  votingProposals: DynamicButtonSiteItem[];
  voterStats: CommunityVoteProfile;
}

export type SystemEvolutionPillar =
  | 'scanner-forensics'
  | 'aagent-intelligence'
  | 'pqc-chain-wallet'
  | 'vault-auth-security'
  | 'docs-community-ux';

export interface SystemEvolutionCycle {
  cycleNumber: number;
  entryHash: string;
  prevEntryHash: string;
  trigger: 'autonomous-24-7' | 'manual-upgrade';
  pillar: SystemEvolutionPillar;
  pillarLabel: string;
  title: string;
  summary: string;
  reinforcedCapabilities: string[];
  nonDestructiveChecks: {
    codebaseFilesCount: number;
    codebaseApiRoutesCount: number;
    docsChainVerified: boolean;
    blockchainVerified: boolean;
    allExistingPreserved: true;
  };
  linkedChainBlockIndex: number;
  linkedDocsRevision: number;
  usedGemini: boolean;
  authorDomain: string;
  timestamp: string;
  immutable: true;
}

export interface SystemEvolutionState {
  autoEnabled: boolean;
  intervalSeconds: number;
  focusPreference: 'all' | SystemEvolutionPillar;
  lastCycleAt: string;
  nextCycleDueAt: string;
  totalCycles: number;
  verified: boolean;
  brokenAtCycle?: number;
  pillarLevels: Record<SystemEvolutionPillar, number>;
  cycles: SystemEvolutionCycle[];
}

export interface EcosystemPublicStats {
  generatedAt: string;
  chain: {
    network: ChainNetworkId;
    chainId: string;
    blockHeight: number;
    verified: boolean;
    autonomousBlocksCount: number;
    uniqueWalletsCount: number;
    uniqueDomainsCount: number;
    meanHashEntropyBits: number;
    merkleIntegrityPercent: number;
    networks?: Record<ChainNetworkId, ChainNetworkStatusOverview>;
    byEntity: Record<AgentEntityType, number>;
    byAction: Record<string, number>;
    byStrategy: Record<PqcStrategyId, number>;
    timeline: Array<{
      index: number;
      timestamp: string;
      actionType: ChainActionType;
      entityType: AgentEntityType;
      pqcStrategy: PqcStrategyId;
      autonomous: boolean;
    }>;
  };
  evolution: {
    autoEnabled: boolean;
    intervalSeconds: number;
    totalCycles: number;
    verified: boolean;
    pillarLevels: Record<SystemEvolutionPillar, number>;
    pillarLabels: Record<SystemEvolutionPillar, string>;
    recentCycles: Array<{
      cycleNumber: number;
      pillar: SystemEvolutionPillar;
      pillarLabel: string;
      trigger: 'autonomous-24-7' | 'manual-upgrade';
      title: string;
      timestamp: string;
      linkedChainBlockIndex: number;
      linkedDocsRevision: number;
      reinforcedCount: number;
    }>;
  };
  docs: {
    verified: boolean;
    revisionsCount: number;
    totalFiles: number;
    totalLines: number;
    apiRoutesCount: number;
    rulesCount: number;
    categoryBreakdown: Array<{
      category: HardcodedModuleEntry['category'];
      label: string;
      filesCount: number;
      linesCount: number;
      sharePercent: number;
    }>;
    revisionSeries: Array<{
      revision: number;
      timestamp: string;
      changedFilesCount: number;
      title: string;
    }>;
  };
  insights: {
    liveCount: number;
    votingCount: number;
    rejectedCount: number;
    totalVotesUp: number;
    totalVotesDown: number;
    storeAgentsCount: number;
    rfofStoreAgentsCount: number;
    communityStoreAgentsCount: number;
    topInsights: Array<{
      id: string;
      buttonLabel: string;
      insightTitle: string;
      status: DynamicButtonSiteStatus;
      votesUp: number;
      votesDown: number;
      quorumTarget: number;
      editsCount: number;
      isAdminOrigin: boolean;
    }>;
  };
}

