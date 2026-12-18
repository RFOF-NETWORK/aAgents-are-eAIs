import type {
  FolderFileItem,
  InspectedTargetFile,
  LanguageOption,
  ScanMatch,
  ScanTargetType,
  StoreAgentApp,
  TargetSearchHit,
} from '../src/types/scanner.ts';
import {
  buildLineDiff,
  classifyVerdict,
  extractBestMatchingWindow,
} from '../shared/similarity.ts';
import {
  detectCodeLanguage,
  extractSearchQueries,
  sanitizeGithubToken,
} from './scanner.ts';

const ALLOWED_GITHUB_HOSTS = new Set([
  'api.github.com',
  'raw.githubusercontent.com',
  'gist.githubusercontent.com',
]);

const SOURCE_FILE_EXT_RE =
  /\.(py|ts|tsx|js|jsx|mjs|cjs|java|cpp|cc|cxx|c|h|hpp|go|rs|sql|rb|php|cs|kt|swift|scala)$/i;

const IGNORED_PATH_RE =
  /(^|\/)(node_modules|\.git|dist|build|coverage|\.next|venv|__pycache__|vendor|target)\//i;

const LOCKFILE_RE = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|Cargo\.lock|poetry\.lock)$/i;

function buildGithubHeaders(token?: string, accept = 'application/vnd.github+json'): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': 'CodeTrace-Target-Resolver/1.0',
  };
  const effective = sanitizeGithubToken(token) || sanitizeGithubToken(process.env.GITHUB_TOKEN);
  if (effective) {
    headers['Authorization'] = `Bearer ${effective}`;
  }
  return headers;
}

async function fetchAllowlistedJson<T>(url: string, token?: string, timeoutMs = 4500): Promise<{ ok: boolean; status: number; data: T | null }> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.hostname.toLowerCase() !== 'api.github.com') {
      return { ok: false, status: 400, data: null };
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers: buildGithubHeaders(token),
    });
    clearTimeout(timer);
    if (!res.ok) {
      return { ok: false, status: res.status, data: null };
    }
    const data = (await res.json()) as T;
    return { ok: true, status: res.status, data };
  } catch {
    return { ok: false, status: 500, data: null };
  }
}

async function fetchAllowlistedRaw(url: string, token?: string, timeoutMs = 4500): Promise<string | null> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !ALLOWED_GITHUB_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers: Record<string, string> = {
      'User-Agent': 'CodeTrace-Target-Resolver/1.0',
    };
    const effective = sanitizeGithubToken(token) || sanitizeGithubToken(process.env.GITHUB_TOKEN);
    if (parsed.hostname.toLowerCase() === 'api.github.com' && effective) {
      headers['Authorization'] = `Bearer ${effective}`;
      headers['Accept'] = 'application/vnd.github.raw+json';
    }
    const res = await fetch(parsed.toString(), { signal: controller.signal, headers });
    clearTimeout(timer);
    if (!res.ok) return null;
    const text = await res.text();
    return text.slice(0, 80_000);
  } catch {
    return null;
  }
}

export function parseRepositoryTarget(raw: string): {
  owner: string;
  repo: string;
  fullName: string;
  ref?: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 180) return null;

  let candidate = trimmed;
  let ref: string | undefined;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.toLowerCase().replace(/^www\./, '') !== 'github.com') {
        return null;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length < 2) return null;
      const owner = parts[0];
      const repo = parts[1].replace(/\.git$/i, '');
      if (parts.length >= 4 && (parts[2] === 'tree' || parts[2] === 'blob')) {
        ref = parts[3];
      } else if (parts.length >= 5 && parts[2] === 'releases' && parts[3] === 'tag') {
        ref = parts[4];
      }
      candidate = `${owner}/${repo}`;
    } catch {
      return null;
    }
  } else {
    const atIdx = candidate.indexOf('@');
    if (atIdx > 0) {
      ref = candidate.slice(atIdx + 1).trim();
      candidate = candidate.slice(0, atIdx).trim();
    }
    candidate = candidate.replace(/\.git$/i, '');
  }

  const slashParts = candidate.split('/').filter(Boolean);
  if (slashParts.length !== 2) return null;
  const [owner, repo] = slashParts;
  if (!/^[A-Za-z0-9_.-]{1,60}$/.test(owner) || !/^[A-Za-z0-9_.-]{1,100}$/.test(repo)) {
    return null;
  }
  if (ref && !/^[A-Za-z0-9._/-]{1,80}$/.test(ref)) {
    ref = undefined;
  }

  return {
    owner,
    repo,
    fullName: `${owner}/${repo}`,
    ref,
  };
}

export function parseAccountTarget(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 140) return null;

  let username = trimmed;
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.hostname.toLowerCase().replace(/^www\./, '') !== 'github.com') {
        return null;
      }
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length < 1) return null;
      username = parts[0];
    } catch {
      return null;
    }
  }

  username = username.replace(/^@+/, '').trim();
  if (!/^[A-Za-z0-9-]{1,39}$/.test(username)) {
    return null;
  }
  return username;
}

export function parseTagTarget(raw: string): {
  kind: 'repo-tag' | 'topic-tag';
  repo?: { owner: string; repo: string; fullName: string };
  tagName: string;
} | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 160) return null;

  // Case 1: GitHub release tag URL
  if (/^https?:\/\//i.test(trimmed)) {
    const parsedRepo = parseRepositoryTarget(trimmed);
    if (parsedRepo && parsedRepo.ref) {
      return {
        kind: 'repo-tag',
        repo: { owner: parsedRepo.owner, repo: parsedRepo.repo, fullName: parsedRepo.fullName },
        tagName: parsedRepo.ref,
      };
    }
    return null;
  }

  // Case 2: owner/repo@tag
  if (trimmed.includes('/') && trimmed.includes('@')) {
    const parsedRepo = parseRepositoryTarget(trimmed);
    if (parsedRepo && parsedRepo.ref) {
      return {
        kind: 'repo-tag',
        repo: { owner: parsedRepo.owner, repo: parsedRepo.repo, fullName: parsedRepo.fullName },
        tagName: parsedRepo.ref,
      };
    }
  }

  // Case 3: #tag or tag:name or plain tag string
  const cleaned = trimmed
    .replace(/^#/, '')
    .replace(/^tag:/i, '')
    .replace(/^topic:/i, '')
    .trim();

  if (!/^[A-Za-z0-9._-]{1,80}$/.test(cleaned)) {
    return null;
  }
  return {
    kind: 'topic-tag',
    tagName: cleaned,
  };
}

function scoreSourceFilePriority(filePath: string): number {
  let score = 0;
  if (SOURCE_FILE_EXT_RE.test(filePath)) score += 30;
  if (/^(src|lib|app|core|server|pkg)\//i.test(filePath)) score += 15;
  if (/\.(test|spec)\./i.test(filePath)) score -= 10;
  if (/readme|license|changelog|\.md$/i.test(filePath)) score -= 25;
  if (filePath.split('/').length <= 3) score += 5;
  return score;
}

interface GitHubRepoInfo {
  full_name: string;
  html_url: string;
  description: string | null;
  default_branch: string;
  stargazers_count: number;
  language: string | null;
  fork?: boolean;
  topics?: string[];
  parent?: {
    full_name: string;
    html_url: string;
    stargazers_count?: number;
    owner?: { login?: string };
  };
  source?: {
    full_name: string;
    html_url: string;
    stargazers_count?: number;
  };
}

interface GitHubTreeResponse {
  tree?: Array<{ path: string; type: string; size?: number }>;
}

async function fetchTopFilesFromRepo(
  owner: string,
  repo: string,
  branchOrTag: string,
  maxFiles: number,
  token?: string
): Promise<Array<{ path: string; url: string; rawText: string }>> {
  const treeRes = await fetchAllowlistedJson<GitHubTreeResponse>(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(branchOrTag)}?recursive=1`,
    token
  );
  if (!treeRes.ok || !treeRes.data?.tree) return [];

  const candidates = treeRes.data.tree
    .filter((node) => node.type === 'blob')
    .filter((node) => !IGNORED_PATH_RE.test(node.path) && !LOCKFILE_RE.test(node.path))
    .filter((node) => SOURCE_FILE_EXT_RE.test(node.path))
    .filter((node) => (node.size ?? 0) >= 60 && (node.size ?? 0) <= 65_000)
    .sort((a, b) => scoreSourceFilePriority(b.path) - scoreSourceFilePriority(a.path))
    .slice(0, maxFiles);

  const fetched = await Promise.all(
    candidates.map(async (node) => {
      const encodedPath = node.path
        .split('/')
        .map((seg) => encodeURIComponent(seg))
        .join('/');
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(branchOrTag)}/${encodedPath}`;
      const rawText = await fetchAllowlistedRaw(rawUrl, token);
      if (!rawText || rawText.trim().length < 20) return null;
      return {
        path: node.path,
        url: `https://github.com/${owner}/${repo}/blob/${branchOrTag}/${node.path}`,
        rawText: rawText.slice(0, 6000),
      };
    })
  );

  return fetched.filter((item): item is { path: string; url: string; rawText: string } => item !== null);
}

export async function searchTargetsLive(params: {
  type: 'repository' | 'account' | 'tag';
  q: string;
  githubToken?: string;
  storeCatalog?: StoreAgentApp[];
}): Promise<TargetSearchHit[]> {
  const q = params.q.trim().slice(0, 90);
  if (!q) return [];
  const hits: TargetSearchHit[] = [];
  const seen = new Set<string>();

  if (params.type === 'repository') {
    const cleaned = q.replace(/[^\w\s./-]/g, ' ').trim();
    const res = await fetchAllowlistedJson<{
      items?: Array<{
        id: number;
        full_name: string;
        html_url: string;
        description: string | null;
        stargazers_count: number;
        language: string | null;
        fork?: boolean;
      }>;
    }>(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(cleaned)}&sort=stars&per_page=8`,
      params.githubToken
    );

    for (const item of res.data?.items ?? []) {
      if (seen.has(item.full_name)) continue;
      seen.add(item.full_name);
      hits.push({
        id: `repo-${item.id}`,
        type: 'repository',
        label: item.full_name,
        subtitle: item.description || (item.fork ? 'Geforktes Repository' : 'Öffentliches GitHub-Repository'),
        url: item.html_url,
        queryValue: item.full_name,
        language: item.language || undefined,
        stars: item.stargazers_count,
        badge: item.fork ? 'Fork' : 'Repo',
      });
    }
    return hits;
  }

  if (params.type === 'account') {
    const cleanUser = q.replace(/^@+/, '').replace(/[^\w-]/g, '');
    const lowerQ = cleanUser.toLowerCase();

    // 1. Search CodeTrace Agent Store authors first
    for (const app of params.storeCatalog ?? []) {
      const authorClean = app.authorDisplayName.replace(/^@+/, '');
      if (
        authorClean.toLowerCase().includes(lowerQ) ||
        app.agent.name.toLowerCase().includes(lowerQ)
      ) {
        const key = `store-user-${app.authorKey}`;
        if (!seen.has(key)) {
          seen.add(key);
          hits.push({
            id: key,
            type: 'account',
            label: app.authorDisplayName,
            subtitle: `CodeTrace Agent Store · ${app.isRfofNetwork ? 'Offiziell (@RFOF-NETWORK)' : 'Community-Entwickler'} (${app.agent.name})`,
            url: `https://github.com/${encodeURIComponent(authorClean)}`,
            queryValue: `@${authorClean}`,
            badge: app.isRfofNetwork ? '@RFOF-NETWORK' : 'Store-Account',
          });
        }
      }
    }

    // 2. Search GitHub accounts / organizations
    if (cleanUser) {
      const res = await fetchAllowlistedJson<{
        items?: Array<{
          id: number;
          login: string;
          html_url: string;
          type: string;
        }>;
      }>(
        `https://api.github.com/search/users?q=${encodeURIComponent(cleanUser)}&per_page=7`,
        params.githubToken
      );

      for (const user of res.data?.items ?? []) {
        const key = `gh-user-${user.login.toLowerCase()}`;
        if (seen.has(key)) continue;
        seen.add(key);
        hits.push({
          id: `user-${user.id}`,
          type: 'account',
          label: `@${user.login}`,
          subtitle: `GitHub ${user.type === 'Organization' ? 'Organisation' : 'Benutzerkonto'} (${user.html_url})`,
          url: user.html_url,
          queryValue: `@${user.login}`,
          badge: user.type === 'Organization' ? 'Org' : 'GitHub-User',
        });
      }
    }
    return hits;
  }

  // params.type === 'tag'
  const repoParsed = parseRepositoryTarget(q.split('@')[0]);
  if (repoParsed && q.includes('/')) {
    const tagFilter = q.includes('@') ? q.split('@')[1]?.toLowerCase() || '' : '';
    const tagsRes = await fetchAllowlistedJson<Array<{ name: string; commit?: { sha?: string } }>>(
      `https://api.github.com/repos/${encodeURIComponent(repoParsed.owner)}/${encodeURIComponent(repoParsed.repo)}/tags?per_page=10`,
      params.githubToken
    );

    for (const tag of tagsRes.data ?? []) {
      if (tagFilter && !tag.name.toLowerCase().includes(tagFilter)) continue;
      const val = `${repoParsed.fullName}@${tag.name}`;
      if (seen.has(val)) continue;
      seen.add(val);
      hits.push({
        id: `tag-${val}`,
        type: 'tag',
        label: val,
        subtitle: `Git-Tag in ${repoParsed.fullName}${tag.commit?.sha ? ` · Commit ${tag.commit.sha.slice(0, 7)}` : ''}`,
        url: `https://github.com/${repoParsed.fullName}/releases/tag/${encodeURIComponent(tag.name)}`,
        queryValue: val,
        badge: 'Git-Tag',
      });
    }
  }

  const cleanTag = q
    .replace(/^#/, '')
    .replace(/^tag:/i, '')
    .replace(/^topic:/i, '')
    .replace(/[^\w.-]/g, '')
    .trim();

  if (cleanTag) {
    // Match Agent Store categories / tags
    const lowerTag = cleanTag.toLowerCase();
    for (const app of params.storeCatalog ?? []) {
      const cat = app.agent.category || 'plagiarism';
      if (cat.toLowerCase().includes(lowerTag) || app.agent.name.toLowerCase().includes(lowerTag)) {
        const key = `store-tag-${app.id}`;
        if (!seen.has(key)) {
          seen.add(key);
          hits.push({
            id: key,
            type: 'tag',
            label: `#${cat} · ${app.agent.name}`,
            subtitle: `Agent Store Tag von ${app.authorDisplayName}`,
            url: `https://github.com/topics/${encodeURIComponent(cat)}`,
            queryValue: `#${cleanTag}`,
            badge: 'Store-Tag',
          });
        }
      }
    }

    // Search GitHub Repositories tagged with topic OR matching keyword
    const topicRes = await fetchAllowlistedJson<{
      items?: Array<{
        id: number;
        full_name: string;
        html_url: string;
        description: string | null;
        stargazers_count: number;
        language: string | null;
        topics?: string[];
      }>;
    }>(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(`topic:${cleanTag}`)}&sort=stars&per_page=6`,
      params.githubToken
    );

    if ((topicRes.data?.items?.length ?? 0) > 0) {
      hits.push({
        id: `topic-root-${cleanTag}`,
        type: 'tag',
        label: `#${cleanTag}`,
        subtitle: `GitHub Topic / Tag-Cluster (${topicRes.data?.items?.length} Top-Repositories prüfen)`,
        url: `https://github.com/topics/${encodeURIComponent(cleanTag)}`,
        queryValue: `#${cleanTag}`,
        badge: 'Topic-Tag',
      });
    }

    for (const item of topicRes.data?.items ?? []) {
      const val = item.full_name;
      if (seen.has(`topic-repo-${val}`)) continue;
      seen.add(`topic-repo-${val}`);
      hits.push({
        id: `topic-repo-${item.id}`,
        type: 'tag',
        label: `${item.full_name} (#${cleanTag})`,
        subtitle: item.description || `Repository mit Topic/Tag #${cleanTag}`,
        url: item.html_url,
        queryValue: item.full_name,
        language: item.language || undefined,
        stars: item.stargazers_count,
        badge: 'Tagged-Repo',
      });
    }
  }

  return hits.slice(0, 10);
}

export interface ResolvedTargetContext {
  targetType: ScanTargetType;
  targetLabel: string;
  effectiveCode: string;
  detectedLanguage: string;
  extraQueries: string[];
  summaryNote: string;
  inspectedFiles: InspectedTargetFile[];
  seedMatches: ScanMatch[];
}

export async function resolveTargetCorpus(params: {
  targetType: ScanTargetType;
  code: string;
  targetQuery?: string;
  folderFiles?: FolderFileItem[];
  languageHint: LanguageOption;
  githubToken?: string;
}): Promise<ResolvedTargetContext> {
  const { targetType, languageHint, githubToken } = params;

  if (targetType === 'code') {
    const detectedLanguage = detectCodeLanguage(params.code, languageHint);
    return {
      targetType: 'code',
      targetLabel: 'Code-Snippet / Datei',
      effectiveCode: params.code,
      detectedLanguage,
      extraQueries: extractSearchQueries(params.code, detectedLanguage),
      summaryNote: 'Einzelnes Code-Snippet / Datei geprüft.',
      inspectedFiles: [],
      seedMatches: [],
    };
  }

  if (targetType === 'folder') {
    const files = (params.folderFiles ?? [])
      .filter((f) => f.path && f.content && f.content.trim().length >= 10)
      .filter((f) => !IGNORED_PATH_RE.test(f.path) && !LOCKFILE_RE.test(f.path))
      .sort((a, b) => scoreSourceFilePriority(b.path) - scoreSourceFilePriority(a.path))
      .slice(0, 20);

    if (files.length === 0) {
      throw Object.assign(
        new Error('Der ausgewählte Ordner enthält keine verwertbaren Quelldateien (mindestens 10 Zeichen pro Datei).'),
        { statusCode: 400 }
      );
    }

    const digestParts: string[] = [];
    let totalLen = 0;
    const inspectedFiles: InspectedTargetFile[] = [];

    for (const f of files) {
      const lang = detectCodeLanguage(f.content, languageHint);
      inspectedFiles.push({ path: f.path, language: lang });
      const block = `// === FILE: ${f.path} ===\n${f.content.slice(0, 2500)}\n`;
      if (totalLen + block.length <= 13_500) {
        digestParts.push(block);
        totalLen += block.length;
      }
    }

    const effectiveCode = digestParts.join('\n') || files[0].content.slice(0, 12_000);
    const detectedLanguage = detectCodeLanguage(effectiveCode, languageHint);
    const extraQueries = Array.from(
      new Set([
        ...extractSearchQueries(effectiveCode, detectedLanguage),
        ...files
          .slice(0, 3)
          .map((f) => f.path.split('/').pop() || '')
          .filter((n) => n.length >= 4),
      ])
    ).slice(0, 4);

    // Cross-file internal duplicate check inside the folder
    const seedMatches: ScanMatch[] = [];
    for (let i = 0; i < Math.min(files.length, 8); i++) {
      for (let j = i + 1; j < Math.min(files.length, 8); j++) {
        const fileA = files[i];
        const fileB = files[j];
        if (fileA.content.length < 40 || fileB.content.length < 40) continue;
        const aligned = extractBestMatchingWindow(fileA.content.slice(0, 4500), fileB.content.slice(0, 6000));
        if (aligned.similarity.overallScore >= 45) {
          seedMatches.push({
            id: crypto.randomUUID(),
            source: 'web',
            title: `Ordner-Internes Duplikat: ${fileA.path} ↔ ${fileB.path}`,
            url: `local://folder/${encodeURIComponent(fileB.path)}`,
            repository: 'Lokaler Ordner',
            filePath: fileB.path,
            language: detectCodeLanguage(fileB.content, languageHint),
            matchedSnippet: aligned.windowCode.slice(0, 3500),
            hasFullSource: true,
            similarity: aligned.similarity,
            explanation: `Ordner-internes Code-Duplikat zwischen "${fileA.path}" und "${fileB.path}" (${aligned.similarity.exactLineRatio}% identische Zeilen, ${aligned.similarity.kgramOverlap}% 4-Gram-Struktur).`,
            diffLines: buildLineDiff(fileA.content.slice(0, 4500), aligned.windowCode, aligned.startLine),
          });
        }
      }
    }

    return {
      targetType: 'folder',
      targetLabel: `Ordner (${files.length} Quelldateien)`,
      effectiveCode,
      detectedLanguage,
      extraQueries,
      summaryNote: `${files.length} Dateien aus dem Ordner eingelesen${
        seedMatches.length > 0 ? ` (${seedMatches.length} ordner-interne Duplikate erkannt)` : ''
      }.`,
      inspectedFiles,
      seedMatches: seedMatches.slice(0, 4),
    };
  }

  if (targetType === 'repository') {
    const parsed = parseRepositoryTarget(params.targetQuery || '');
    if (!parsed) {
      throw Object.assign(
        new Error('Ungültiges Repository-Format. Erlaubt sind z.B. "owner/repo", "owner/repo@branch" oder eine GitHub-URL.'),
        { statusCode: 400 }
      );
    }

    const repoRes = await fetchAllowlistedJson<GitHubRepoInfo>(
      `https://api.github.com/repos/${encodeURIComponent(parsed.owner)}/${encodeURIComponent(parsed.repo)}`,
      githubToken
    );

    if (!repoRes.ok || !repoRes.data) {
      throw Object.assign(
        new Error(`GitHub-Repository "${parsed.fullName}" wurde nicht gefunden oder ist privat (Status ${repoRes.status}).`),
        { statusCode: repoRes.status === 404 ? 404 : 502 }
      );
    }

    const repo = repoRes.data;
    const ref = parsed.ref || repo.default_branch || 'main';
    const topFiles = await fetchTopFilesFromRepo(parsed.owner, parsed.repo, ref, 5, githubToken);

    const inspectedFiles: InspectedTargetFile[] = topFiles.map((f) => ({
      path: f.path,
      url: f.url,
      repository: repo.full_name,
      language: repo.language || undefined,
    }));

    const effectiveCode =
      topFiles.length > 0
        ? topFiles
            .map((f) => `// === REPO: ${repo.full_name}@${ref} | FILE: ${f.path} ===\n${f.rawText.slice(0, 2600)}`)
            .join('\n\n')
            .slice(0, 13_500)
        : `// Repository: ${repo.full_name}\n// ${repo.description || 'Keine Beschreibung'}\n${params.code}`;

    const detectedLanguage =
      languageHint !== 'auto'
        ? languageHint
        : (repo.language?.toLowerCase() || detectCodeLanguage(effectiveCode, languageHint));

    const seedMatches: ScanMatch[] = [];
    if (repo.fork && repo.parent) {
      seedMatches.push({
        id: crypto.randomUUID(),
        source: 'github-api',
        title: `Fork-Ursprung: ${repo.parent.full_name}`,
        url: repo.parent.html_url,
        repository: repo.parent.full_name,
        author: repo.parent.owner?.login,
        stars: repo.parent.stargazers_count,
        language: repo.language || detectedLanguage,
        matchedSnippet: `// Direkter GitHub-Fork von ${repo.parent.full_name}\n${repo.description || ''}`,
        hasFullSource: false,
        similarity: {
          exactLineRatio: 90,
          tokenJaccard: 88,
          kgramOverlap: 88,
          overallScore: 89,
          verdict: classifyVerdict(89),
        },
        explanation: `Dieses Repository (${repo.full_name}) ist ein direkter GitHub-Fork des Upstream-Repositories ${repo.parent.full_name}.`,
        diffLines: [],
      });
    }

    const extraQueries = Array.from(
      new Set([
        ...extractSearchQueries(effectiveCode, detectedLanguage),
        repo.full_name,
        parsed.repo,
      ].filter(Boolean))
    ).slice(0, 4);

    return {
      targetType: 'repository',
      targetLabel: `Repo: ${repo.full_name}@${ref}`,
      effectiveCode,
      detectedLanguage,
      extraQueries,
      summaryNote: `Repository ${repo.full_name} (${ref}) analysiert: ${topFiles.length} Quelldatei(en) geladen${
        repo.fork && repo.parent ? ` · Geforkt von ${repo.parent.full_name}` : ''
      }.`,
      inspectedFiles,
      seedMatches,
    };
  }

  if (targetType === 'account') {
    const username = parseAccountTarget(params.targetQuery || '');
    if (!username) {
      throw Object.assign(
        new Error('Ungültiger Account- oder Nutzername. Erlaubt sind z.B. "@username" oder eine GitHub-Profil-URL.'),
        { statusCode: 400 }
      );
    }

    const [profileRes, reposRes, gistsRes] = await Promise.all([
      fetchAllowlistedJson<{ login: string; html_url: string; name?: string; public_repos?: number; bio?: string }>(
        `https://api.github.com/users/${encodeURIComponent(username)}`,
        githubToken
      ),
      fetchAllowlistedJson<GitHubRepoInfo[]>(
        `https://api.github.com/users/${encodeURIComponent(username)}/repos?sort=updated&per_page=6`,
        githubToken
      ),
      fetchAllowlistedJson<
        Array<{
          id: string;
          html_url: string;
          description: string | null;
          files: Record<string, { filename: string; raw_url?: string; language?: string }>;
        }>
      >(
        `https://api.github.com/users/${encodeURIComponent(username)}/gists?per_page=4`,
        githubToken
      ),
    ]);

    if (!profileRes.ok || !profileRes.data) {
      throw Object.assign(
        new Error(`Account "@${username}" konnte auf GitHub nicht gefunden werden (Status ${profileRes.status}).`),
        { statusCode: profileRes.status === 404 ? 404 : 502 }
      );
    }

    const repos = reposRes.data ?? [];
    const gists = gistsRes.data ?? [];
    const inspectedFiles: InspectedTargetFile[] = [];
    const codeSections: string[] = [];
    const seedMatches: ScanMatch[] = [];

    // Fetch up to 1 top file from up to 3 top repositories of the account
    const repoSampleTasks = repos.slice(0, 3).map(async (r) => {
      const [owner, repoName] = r.full_name.split('/');
      if (!owner || !repoName) return;
      const files = await fetchTopFilesFromRepo(owner, repoName, r.default_branch || 'main', 2, githubToken);
      for (const f of files) {
        inspectedFiles.push({
          path: `${r.full_name}/${f.path}`,
          url: f.url,
          repository: r.full_name,
          language: r.language || undefined,
        });
        codeSections.push(`// === ACCOUNT @${username} | REPO: ${r.full_name} | FILE: ${f.path} ===\n${f.rawText.slice(0, 2200)}`);
      }
      if (r.fork) {
        const detail = await fetchAllowlistedJson<GitHubRepoInfo>(
          `https://api.github.com/repos/${encodeURIComponent(r.full_name)}`,
          githubToken
        );
        if (detail.data?.parent) {
          seedMatches.push({
            id: crypto.randomUUID(),
            source: 'github-api',
            title: `Account-Fork: ${r.full_name} ← ${detail.data.parent.full_name}`,
            url: detail.data.parent.html_url,
            repository: detail.data.parent.full_name,
            author: detail.data.parent.owner?.login,
            stars: detail.data.parent.stargazers_count,
            language: r.language || undefined,
            matchedSnippet: `// ${r.full_name} wurde von ${detail.data.parent.full_name} geforkt`,
            hasFullSource: false,
            similarity: {
              exactLineRatio: 85,
              tokenJaccard: 84,
              kgramOverlap: 84,
              overallScore: 85,
              verdict: classifyVerdict(85),
            },
            explanation: `Das öffentliche Repository "${r.full_name}" von @${username} ist ein Fork von ${detail.data.parent.full_name}.`,
            diffLines: [],
          });
        }
      }
    });

    await Promise.all(repoSampleTasks);

    // Fetch 1 raw gist if available
    for (const gist of gists.slice(0, 2)) {
      const firstFile = Object.values(gist.files || {})[0];
      if (firstFile?.raw_url) {
        const rawText = await fetchAllowlistedRaw(firstFile.raw_url, githubToken);
        if (rawText) {
          inspectedFiles.push({
            path: `gist:${firstFile.filename}`,
            url: gist.html_url,
            language: firstFile.language || undefined,
          });
          codeSections.push(`// === GIST: ${firstFile.filename} (${gist.html_url}) ===\n${rawText.slice(0, 1800)}`);
        }
      }
    }

    const effectiveCode =
      codeSections.join('\n\n').slice(0, 13_500) ||
      `// GitHub Account: @${profileRes.data.login}\n// Repos: ${repos.map((r) => r.full_name).join(', ')}`;

    const detectedLanguage = detectCodeLanguage(effectiveCode, languageHint);
    const extraQueries = Array.from(
      new Set([
        ...extractSearchQueries(effectiveCode, detectedLanguage),
        username,
        ...repos.slice(0, 2).map((r) => r.full_name),
      ])
    ).slice(0, 4);

    return {
      targetType: 'account',
      targetLabel: `Account: @${profileRes.data.login}`,
      effectiveCode,
      detectedLanguage,
      extraQueries,
      summaryNote: `Account @${profileRes.data.login}: ${repos.length} aktuelle Repos & ${gists.length} Gists geprüft, ${inspectedFiles.length} Quelldatei(en) extrahiert.`,
      inspectedFiles,
      seedMatches,
    };
  }

  // targetType === 'tag'
  const parsedTag = parseTagTarget(params.targetQuery || '');
  if (!parsedTag) {
    throw Object.assign(
      new Error('Ungültiger Tag-Name. Erlaubt sind z.B. "#react-hooks", "quicksort", oder "owner/repo@v1.0.0".'),
      { statusCode: 400 }
    );
  }

  if (parsedTag.kind === 'repo-tag' && parsedTag.repo) {
    const topFiles = await fetchTopFilesFromRepo(
      parsedTag.repo.owner,
      parsedTag.repo.repo,
      parsedTag.tagName,
      5,
      githubToken
    );
    if (topFiles.length === 0) {
      throw Object.assign(
        new Error(`Tag "${parsedTag.tagName}" in "${parsedTag.repo.fullName}" wurde nicht gefunden oder enthält keine Quelldateien.`),
        { statusCode: 404 }
      );
    }
    const inspectedFiles: InspectedTargetFile[] = topFiles.map((f) => ({
      path: f.path,
      url: f.url,
      repository: `${parsedTag.repo!.fullName}@${parsedTag.tagName}`,
    }));
    const effectiveCode = topFiles
      .map((f) => `// === TAG: ${parsedTag.repo!.fullName}@${parsedTag.tagName} | FILE: ${f.path} ===\n${f.rawText.slice(0, 2500)}`)
      .join('\n\n')
      .slice(0, 13_500);
    const detectedLanguage = detectCodeLanguage(effectiveCode, languageHint);
    return {
      targetType: 'tag',
      targetLabel: `Tag: ${parsedTag.repo.fullName}@${parsedTag.tagName}`,
      effectiveCode,
      detectedLanguage,
      extraQueries: Array.from(
        new Set([
          ...extractSearchQueries(effectiveCode, detectedLanguage),
          `${parsedTag.repo.fullName} ${parsedTag.tagName}`,
        ])
      ).slice(0, 4),
      summaryNote: `Release-/Git-Tag "${parsedTag.tagName}" in ${parsedTag.repo.fullName} mit ${topFiles.length} Datei(en) analysiert.`,
      inspectedFiles,
      seedMatches: [],
    };
  }

  // Topic / tag cluster search across GitHub
  const tagName = parsedTag.tagName;
  const searchRes = await fetchAllowlistedJson<{ items?: GitHubRepoInfo[] }>(
    `https://api.github.com/search/repositories?q=${encodeURIComponent(`topic:${tagName}`)}&sort=stars&per_page=4`,
    githubToken
  );

  let tagRepos = searchRes.data?.items ?? [];
  if (tagRepos.length === 0) {
    const fallbackRes = await fetchAllowlistedJson<{ items?: GitHubRepoInfo[] }>(
      `https://api.github.com/search/repositories?q=${encodeURIComponent(tagName)}&sort=stars&per_page=4`,
      githubToken
    );
    tagRepos = fallbackRes.data?.items ?? [];
  }

  const inspectedFiles: InspectedTargetFile[] = [];
  const codeSections: string[] = [];
  const seedMatches: ScanMatch[] = [];

  await Promise.all(
    tagRepos.slice(0, 3).map(async (r) => {
      const [owner, repoName] = r.full_name.split('/');
      if (!owner || !repoName) return;
      const files = await fetchTopFilesFromRepo(owner, repoName, r.default_branch || 'main', 2, githubToken);
      for (const f of files) {
        inspectedFiles.push({
          path: `${r.full_name}/${f.path}`,
          url: f.url,
          repository: r.full_name,
          language: r.language || undefined,
        });
        codeSections.push(`// === TAG #${tagName} | REPO: ${r.full_name} | FILE: ${f.path} ===\n${f.rawText.slice(0, 2200)}`);
      }
      seedMatches.push({
        id: crypto.randomUUID(),
        source: 'github-api',
        title: `Tag #${tagName}: ${r.full_name}`,
        url: r.html_url,
        repository: r.full_name,
        stars: r.stargazers_count,
        language: r.language || undefined,
        matchedSnippet: r.description || `Repository getaggt mit #${tagName}`,
        hasFullSource: false,
        similarity: {
          exactLineRatio: 0,
          tokenJaccard: 52,
          kgramOverlap: 52,
          overallScore: 52,
          verdict: classifyVerdict(52),
        },
        explanation: `Öffentliches Repository unter Tag "#${tagName}"${r.description ? `: ${r.description}` : '.'}`,
        diffLines: [],
      });
    })
  );

  const effectiveCode =
    codeSections.join('\n\n').slice(0, 13_500) ||
    `// Tag-Suche: #${tagName}\n${params.code || `// Suche Plagiate und Code unter Tag ${tagName}`}`;
  const detectedLanguage = detectCodeLanguage(effectiveCode, languageHint);

  return {
    targetType: 'tag',
    targetLabel: `Tag: #${tagName}`,
    effectiveCode,
    detectedLanguage,
    extraQueries: Array.from(
      new Set([...extractSearchQueries(effectiveCode, detectedLanguage), tagName])
    ).slice(0, 4),
    summaryNote: `Tag "#${tagName}": ${tagRepos.length} Top-Repositories & ${inspectedFiles.length} Quelldatei(en) geprüft.`,
    inspectedFiles,
    seedMatches,
  };
}
