import {
  FEDERATED_REPO_REGISTRY,
  type FederatedRepoLiveStatus,
  type FederatedRepoSpec,
  type FederationBridgeOverview,
} from '../shared/repoFederation.ts';
import { getEnv } from './env.ts';

interface CachedStatus {
  status: FederatedRepoLiveStatus;
  expiresAt: number;
}

const CACHE_TTL_MS = 60_000;
const repoCache = new Map<string, CachedStatus>();

function resolveGitHubToken(
  callerToken?: string,
  runtimeEnv?: Record<string, unknown>
): string | undefined {
  const fromCaller = callerToken?.trim();
  if (fromCaller) return fromCaller;
  const fromEnv = getEnv('GITHUB_TOKEN', runtimeEnv)?.trim();
  return fromEnv || undefined;
}

function makeHeaders(token?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'User-Agent': 'CodeTrace-RFOF-Federation-Bridge',
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = 5500
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function checkPagesReachable(pagesUrl?: string): Promise<boolean | undefined> {
  if (!pagesUrl) return undefined;
  try {
    const res = await fetchWithTimeout(pagesUrl, { method: 'HEAD' }, 4000);
    if (res.status === 405) {
      const getRes = await fetchWithTimeout(pagesUrl, { method: 'GET' }, 4000);
      return getRes.ok;
    }
    return res.ok;
  } catch {
    return false;
  }
}

export async function inspectFederatedRepo(
  spec: FederatedRepoSpec,
  options?: {
    callerGithubToken?: string;
    runtimeEnv?: Record<string, unknown>;
    forceRefresh?: boolean;
  }
): Promise<FederatedRepoLiveStatus> {
  const token = resolveGitHubToken(options?.callerGithubToken, options?.runtimeEnv);
  const cacheKey = `${spec.id}:${token ? 'auth' : 'anon'}`;
  const now = Date.now();
  const cached = repoCache.get(cacheKey);
  if (!options?.forceRefresh && cached && cached.expiresAt > now) {
    return cached.status;
  }

  const checkedAt = new Date().toISOString();
  const headers = makeHeaders(token);

  try {
    const metaRes = await fetchWithTimeout(
      `https://api.github.com/repos/${encodeURIComponent(spec.owner)}/${encodeURIComponent(spec.repo)}`,
      { method: 'GET', headers }
    );

    if (metaRes.status === 404 || metaRes.status === 403 || metaRes.status === 401) {
      const status: FederatedRepoLiveStatus = {
        spec,
        state: 'requires-token-or-missing',
        checkedAt,
        hasPages: Boolean(spec.defaultPagesUrl),
        homepage: spec.defaultPagesUrl || null,
        topLevelEntries: spec.knownEntryFiles,
        detectedApiEntries: spec.knownEntryFiles.filter((f) => f.startsWith('api/')),
        message: token
          ? `GitHub API meldete HTTP ${metaRes.status} — Prüfe Berechtigung für ${spec.fullName} oder Repo-Sichtbarkeit.`
          : `GitHub API meldete HTTP ${metaRes.status} (privat oder noch nicht veröffentlicht). Mit GITHUB_TOKEN / X-GitHub-Token lesbar — Original-Repo bleibt unverändert.`,
      };
      repoCache.set(cacheKey, { status, expiresAt: now + CACHE_TTL_MS });
      return status;
    }

    if (!metaRes.ok) {
      const status: FederatedRepoLiveStatus = {
        spec,
        state: 'unreachable',
        checkedAt,
        topLevelEntries: spec.knownEntryFiles,
        detectedApiEntries: spec.knownEntryFiles.filter((f) => f.startsWith('api/')),
        message: `GitHub API antwortete unerwartet mit HTTP ${metaRes.status}.`,
      };
      return status;
    }

    const meta = (await metaRes.json()) as {
      private?: boolean;
      default_branch?: string;
      language?: string | null;
      description?: string | null;
      homepage?: string | null;
      has_pages?: boolean;
      pushed_at?: string | null;
      open_issues_count?: number;
      stargazers_count?: number;
    };

    const [rootRes, apiRes, pagesReachable] = await Promise.all([
      fetchWithTimeout(
        `https://api.github.com/repos/${encodeURIComponent(spec.owner)}/${encodeURIComponent(spec.repo)}/contents`,
        { method: 'GET', headers }
      ).catch(() => null),
      fetchWithTimeout(
        `https://api.github.com/repos/${encodeURIComponent(spec.owner)}/${encodeURIComponent(spec.repo)}/contents/api`,
        { method: 'GET', headers }
      ).catch(() => null),
      checkPagesReachable(meta.homepage || spec.defaultPagesUrl),
    ]);

    let topLevelEntries: string[] = [];
    if (rootRes && rootRes.ok) {
      const list = (await rootRes.json()) as Array<{ name?: string; type?: string }>;
      if (Array.isArray(list)) {
        topLevelEntries = list
          .filter((item) => typeof item?.name === 'string')
          .map((item) => `${item.name}${item.type === 'dir' ? '/' : ''}`)
          .slice(0, 40);
      }
    }

    let detectedApiEntries: string[] = [];
    if (apiRes && apiRes.ok) {
      const list = (await apiRes.json()) as Array<{ name?: string }>;
      if (Array.isArray(list)) {
        detectedApiEntries = list
          .filter((item) => typeof item?.name === 'string')
          .map((item) => `api/${item.name}`)
          .slice(0, 30);
      }
    }

    const isPrivate = Boolean(meta.private);
    const status: FederatedRepoLiveStatus = {
      spec,
      state: isPrivate ? 'online-private' : 'online-public',
      checkedAt,
      isPrivate,
      defaultBranch: meta.default_branch || 'main',
      primaryLanguage: meta.language ?? null,
      description: meta.description ?? null,
      homepage: meta.homepage || spec.defaultPagesUrl || null,
      hasPages: Boolean(meta.has_pages || spec.defaultPagesUrl),
      pagesReachable,
      pushedAt: meta.pushed_at ?? null,
      openIssuesCount: meta.open_issues_count ?? 0,
      stargazersCount: meta.stargazers_count ?? 0,
      topLevelEntries: topLevelEntries.length > 0 ? topLevelEntries : spec.knownEntryFiles,
      detectedApiEntries,
      message: isPrivate
        ? `Verbunden (privat via Token) · Branch ${meta.default_branch || 'main'} · ${topLevelEntries.length} Root-Einträge gelesen (Repo unverändert).`
        : `Verbunden (öffentlich) · Branch ${meta.default_branch || 'main'} · ${detectedApiEntries.length} API-Module erkannt (Repo unverändert).`,
    };
    repoCache.set(cacheKey, { status, expiresAt: now + CACHE_TTL_MS });
    return status;
  } catch (err) {
    return {
      spec,
      state: 'unreachable',
      checkedAt,
      topLevelEntries: spec.knownEntryFiles,
      detectedApiEntries: spec.knownEntryFiles.filter((f) => f.startsWith('api/')),
      message: `Netzwerkfehler beim Prüfen von ${spec.fullName}: ${
        err instanceof Error ? err.message : 'unbekannt'
      }`,
    };
  }
}

export async function fetchFederationOverview(options: {
  runtime: 'serverfull' | 'serverless';
  callerGithubToken?: string;
  runtimeEnv?: Record<string, unknown>;
  forceRefresh?: boolean;
}): Promise<FederationBridgeOverview> {
  const token = resolveGitHubToken(options.callerGithubToken, options.runtimeEnv);
  const repos = await Promise.all(
    FEDERATED_REPO_REGISTRY.map((spec) =>
      inspectFederatedRepo(spec, {
        callerGithubToken: options.callerGithubToken,
        runtimeEnv: options.runtimeEnv,
        forceRefresh: options.forceRefresh,
      })
    )
  );

  return {
    hubRepo: 'RFOF-NETWORK/aAgents-are-eAIs',
    architecture: 'non-invasive-adapter-bridge',
    sourceReposModified: false,
    checkedAt: new Date().toISOString(),
    runtime: options.runtime,
    serverTokenActive: Boolean(token),
    endpoints: {
      overview: '/api/federation/repos',
      serverlessOverview: '/serverless/api/federation/repos',
      detailTemplate: '/api/federation/repos/:repoId',
      chainTopology: '/api/chain/topology',
      mirrorReconcile: '/api/sync/reconcile',
    },
    repos,
  };
}
