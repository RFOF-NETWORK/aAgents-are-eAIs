export type FederatedRepoId =
  | 'aAgents-are-eAIs'
  | 'TON-Coin'
  | 'TGRAM'
  | 'SAI'
  | 'cell-cloud-storage';

export type FederatedRepoRole =
  | 'hub-fullstack'
  | 'ton-dapp-frontend'
  | 'tgram-miniapp-os'
  | 'sai-core'
  | 'cell-cloud-storage';

export type FederatedRepoVisibilityState =
  | 'online-public'
  | 'online-private'
  | 'requires-token-or-missing'
  | 'unreachable';

export interface FederatedRepoSpec {
  id: FederatedRepoId;
  owner: 'RFOF-NETWORK';
  repo: FederatedRepoId;
  fullName: `RFOF-NETWORK/${FederatedRepoId}`;
  cloneCli: string;
  githubUrl: string;
  defaultPagesUrl?: string;
  role: FederatedRepoRole;
  roleLabel: string;
  nonInvasiveAdapterMode: string;
  hubBridgeEndpoint: string;
  serverlessBridgeEndpoint: string;
  knownEntryFiles: string[];
  integrationNotes: string;
}

export interface FederatedRepoLiveStatus {
  spec: FederatedRepoSpec;
  state: FederatedRepoVisibilityState;
  checkedAt: string;
  isPrivate?: boolean;
  defaultBranch?: string;
  primaryLanguage?: string | null;
  description?: string | null;
  homepage?: string | null;
  hasPages?: boolean;
  pagesReachable?: boolean;
  pushedAt?: string | null;
  openIssuesCount?: number;
  stargazersCount?: number;
  topLevelEntries: string[];
  detectedApiEntries: string[];
  message: string;
}

export interface FederationBridgeOverview {
  hubRepo: 'RFOF-NETWORK/aAgents-are-eAIs';
  architecture: 'non-invasive-adapter-bridge';
  sourceReposModified: false;
  checkedAt: string;
  runtime: 'serverfull' | 'serverless' | 'offline';
  serverTokenActive: boolean;
  repos: FederatedRepoLiveStatus[];
  endpoints: {
    overview: string;
    serverlessOverview: string;
    detailTemplate: string;
    chainTopology: string;
    mirrorReconcile: string;
  };
}

export const FEDERATED_REPO_REGISTRY: readonly FederatedRepoSpec[] = [
  {
    id: 'aAgents-are-eAIs',
    owner: 'RFOF-NETWORK',
    repo: 'aAgents-are-eAIs',
    fullName: 'RFOF-NETWORK/aAgents-are-eAIs',
    cloneCli: 'gh repo clone RFOF-NETWORK/aAgents-are-eAIs',
    githubUrl: 'https://github.com/RFOF-NETWORK/aAgents-are-eAIs',
    defaultPagesUrl: 'https://rfof-network.github.io/aAgents-are-eAIs/',
    role: 'hub-fullstack',
    roleLabel: 'Full-Stack Hub & Backend Bridge',
    nonInvasiveAdapterMode: 'Orchestrator (/api/* + /serverless/api/* + PQC-Ledger)',
    hubBridgeEndpoint: '/api/federation/repos/aAgents-are-eAIs',
    serverlessBridgeEndpoint: '/serverless/api/federation/repos/aAgents-are-eAIs',
    knownEntryFiles: ['server.ts', 'core/router.ts', 'core/federationBridge.ts', 'src/App.tsx'],
    integrationNotes:
      'Zentrale Brücke für Auth, PQC-Blockchain (#0..#5 + Live-Chain), Living Docs, Store & alle externen RFOF-NETWORK-Adapter.',
  },
  {
    id: 'TON-Coin',
    owner: 'RFOF-NETWORK',
    repo: 'TON-Coin',
    fullName: 'RFOF-NETWORK/TON-Coin',
    cloneCli: 'gh repo clone RFOF-NETWORK/TON-Coin',
    githubUrl: 'https://github.com/RFOF-NETWORK/TON-Coin',
    defaultPagesUrl: 'https://rfof-network.github.io/TON-Coin/',
    role: 'ton-dapp-frontend',
    roleLabel: 'TON dApp & Jetton-Kontrakte',
    nonInvasiveAdapterMode: 'Read-Only GitHub/Pages-Adapter (kein Eingriff in Repo-Code)',
    hubBridgeEndpoint: '/api/federation/repos/TON-Coin',
    serverlessBridgeEndpoint: '/serverless/api/federation/repos/TON-Coin',
    knownEntryFiles: ['api/profile.py', 'contracts/', 'wrappers-ts/', 'integrations/'],
    integrationNotes:
      'Bindet die TON-Coin dApp (non-custodial Jetton-Foundation & GitHub Pages Frontend) unverändert an das Hub-Backend und die TGRAM Launchpad-Verknüpfung.',
  },
  {
    id: 'TGRAM',
    owner: 'RFOF-NETWORK',
    repo: 'TGRAM',
    fullName: 'RFOF-NETWORK/TGRAM',
    cloneCli: 'gh repo clone RFOF-NETWORK/TGRAM',
    githubUrl: 'https://github.com/RFOF-NETWORK/TGRAM',
    defaultPagesUrl: 'https://rfof-network.github.io/TGRAM/',
    role: 'tgram-miniapp-os',
    roleLabel: 'TGRAM Mini-App, CLI & 16-Socket RFOF-Box',
    nonInvasiveAdapterMode: 'Read-Only Adapter für tgram-cli.sh & api/* (ohne Repo-Änderung)',
    hubBridgeEndpoint: '/api/federation/repos/TGRAM',
    serverlessBridgeEndpoint: '/serverless/api/federation/repos/TGRAM',
    knownEntryFiles: [
      'tgram-cli.sh',
      'tgram_master_os.py',
      'api/rfof.js',
      'api/_cells.js',
      'api/_tonproof.js',
      'CyberNode-status.json',
    ],
    integrationNotes:
      'Verbindet die TGRAM Mini-App, die 16 RFOF-Kabel-Box-Steckdosen (api/_rfof.js) sowie _cells.js / _tonproof.js / _github.js mit dem CodeTrace Hub.',
  },
  {
    id: 'SAI',
    owner: 'RFOF-NETWORK',
    repo: 'SAI',
    fullName: 'RFOF-NETWORK/SAI',
    cloneCli: 'gh repo clone RFOF-NETWORK/SAI',
    githubUrl: 'https://github.com/RFOF-NETWORK/SAI',
    role: 'sai-core',
    roleLabel: 'SAI Core Engine & CLI',
    nonInvasiveAdapterMode: 'Token-fähiger Read-Only Adapter (unterstützt privat & öffentlich)',
    hubBridgeEndpoint: '/api/federation/repos/SAI',
    serverlessBridgeEndpoint: '/serverless/api/federation/repos/SAI',
    knownEntryFiles: ['README.md', 'src/', 'api/'],
    integrationNotes:
      'Bindet RFOF-NETWORK/SAI ohne Änderung seiner CLI oder Quellcodes per Server-GITHUB_TOKEN oder X-GitHub-Token an das Full-Stack Hub-Backend.',
  },
  {
    id: 'cell-cloud-storage',
    owner: 'RFOF-NETWORK',
    repo: 'cell-cloud-storage',
    fullName: 'RFOF-NETWORK/cell-cloud-storage',
    cloneCli: 'gh repo clone RFOF-NETWORK/cell-cloud-storage',
    githubUrl: 'https://github.com/RFOF-NETWORK/cell-cloud-storage',
    role: 'cell-cloud-storage',
    roleLabel: 'Cell Cloud Storage (verknüpft mit TGRAM _cells.js)',
    nonInvasiveAdapterMode: 'Token-fähiger Storage-Adapter (ohne Repo-Änderung)',
    hubBridgeEndpoint: '/api/federation/repos/cell-cloud-storage',
    serverlessBridgeEndpoint: '/serverless/api/federation/repos/cell-cloud-storage',
    knownEntryFiles: ['README.md', 'api/', 'src/'],
    integrationNotes:
      'Stellt die föderierte Speicher-Brücke für Cell Cloud Storage bereit — konzeptionell gekoppelt mit TGRAM/api/_cells.js und dem CodeTrace Settings-Vault.',
  },
] as const;

export function getFederatedRepoById(rawId: string): FederatedRepoSpec | undefined {
  const clean = rawId.trim().toLowerCase();
  return FEDERATED_REPO_REGISTRY.find((entry) => entry.id.toLowerCase() === clean);
}

export function buildStaticFederationOverview(
  runtime: 'serverfull' | 'serverless' | 'offline' = 'offline'
): FederationBridgeOverview {
  const checkedAt = new Date().toISOString();
  return {
    hubRepo: 'RFOF-NETWORK/aAgents-are-eAIs',
    architecture: 'non-invasive-adapter-bridge',
    sourceReposModified: false,
    checkedAt,
    runtime,
    serverTokenActive: false,
    endpoints: {
      overview: '/api/federation/repos',
      serverlessOverview: '/serverless/api/federation/repos',
      detailTemplate: '/api/federation/repos/:repoId',
      chainTopology: '/api/chain/topology',
      mirrorReconcile: '/api/sync/reconcile',
    },
    repos: FEDERATED_REPO_REGISTRY.map((spec) => ({
      spec,
      state:
        spec.id === 'aAgents-are-eAIs' || spec.id === 'TON-Coin' || spec.id === 'TGRAM'
          ? 'online-public'
          : 'requires-token-or-missing',
      checkedAt,
      defaultBranch: 'main',
      hasPages: Boolean(spec.defaultPagesUrl),
      homepage: spec.defaultPagesUrl || null,
      topLevelEntries: spec.knownEntryFiles,
      detectedApiEntries: spec.knownEntryFiles.filter((f) => f.startsWith('api/')),
      message:
        spec.id === 'aAgents-are-eAIs' || spec.id === 'TON-Coin' || spec.id === 'TGRAM'
          ? 'Im lokalen Snapshot registriert — Live-Abfrage aktiv, sobald das Cloud-Backend erreichbar ist.'
          : 'Privat oder noch nicht öffentlich sichtbar — Live-Prüfung über Server-GITHUB_TOKEN oder X-GitHub-Token.',
    })),
  };
}
