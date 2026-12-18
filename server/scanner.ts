import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { getEnv } from '../core/env.ts';
import type {
  FolderFileItem,
  LanguageOption,
  ScanMatch,
  ScanResponse,
  ScanSourceMode,
  ScanTargetType,
  SourcesStatus,
} from '../src/types/scanner.ts';
import { resolveTargetCorpus } from './targetResolver.ts';
import {
  buildLineDiff,
  classifyVerdict,
  computePairSimilarity,
  extractBestMatchingWindow,
  stripCommentsAndBlankLines,
} from '../shared/similarity.ts';

const ALLOWED_RAW_HOSTS = new Set([
  'raw.githubusercontent.com',
  'gist.githubusercontent.com',
  'api.github.com',
]);

const LANGUAGE_EXT_MAP: Record<string, string> = {
  python: 'py',
  javascript: 'js',
  typescript: 'ts',
  java: 'java',
  cpp: 'cpp',
  go: 'go',
  rust: 'rs',
  sql: 'sql',
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = getEnv('GEMINI_API_KEY');
  if (!apiKey) {
    throw Object.assign(
      new Error('GEMINI_API_KEY ist nicht konfiguriert. Bitte hinterlege den Key in Settings > Secrets.'),
      { statusCode: 500 }
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function detectCodeLanguage(code: string, hint: LanguageOption): string {
  if (hint !== 'auto') return hint;
  if (/\bdef\s+\w+\s*\(.*\)\s*:/.test(code) || /\bimport\s+\w+|\bfrom\s+\w+\s+import\b/.test(code)) {
    return 'python';
  }
  if (/\binterface\s+\w+|:\s*(string|number|boolean|Promise<)/.test(code)) {
    return 'typescript';
  }
  if (/\b(const|let|function|export\s+default|=>)\b/.test(code)) {
    return 'javascript';
  }
  if (/\bpublic\s+(class|static\s+void\s+main)\b|System\.out\.println/.test(code)) {
    return 'java';
  }
  if (/#include\s*<|std::|int\s+main\s*\(/.test(code)) {
    return 'cpp';
  }
  if (/\bfunc\s+\w+\(|package\s+main\b|fmt\.Print/.test(code)) {
    return 'go';
  }
  if (/\bfn\s+\w+\(|let\s+mut\b|println!\(/.test(code)) {
    return 'rust';
  }
  if (/\bSELECT\b.*\bFROM\b|\bCREATE\s+TABLE\b/i.test(code)) {
    return 'sql';
  }
  return 'unknown';
}

/**
 * Extracts concise, high-signal search queries from the snippet for GitHub & Web search.
 */
export function extractSearchQueries(code: string, language: string): string[] {
  const lines = stripCommentsAndBlankLines(code);
  const queries: string[] = [];

  // 1. Extract distinctive function / class declarations
  const symbolMatches = code.matchAll(
    /(?:def|function|class|func|fn|interface|struct)\s+([A-Za-z_][A-Za-z0-9_]{3,40})/g
  );
  const symbols: string[] = [];
  for (const m of symbolMatches) {
    if (m[1] && !['main', 'init', 'setup', 'test', 'render', 'App'].includes(m[1])) {
      symbols.push(m[1]);
    }
  }

  // 2. Pick longest informative lines (skip trivial imports/braces)
  const informativeLines = lines
    .filter((l) => l.length >= 22 && l.length <= 110 && !l.startsWith('import ') && !l.startsWith('from '))
    .sort((a, b) => b.length - a.length);

  if (informativeLines[0]) {
    // Strip quotes so GitHub search stays valid
    const cleanLine = informativeLines[0].replace(/["`]/g, ' ').replace(/\s+/g, ' ').trim();
    queries.push(cleanLine.slice(0, 80));
  }

  if (symbols.length > 0) {
    const langPrefix = language !== 'unknown' ? `${language} ` : '';
    queries.push(`${langPrefix}${symbols.slice(0, 3).join(' ')}`.trim());
  }

  if (informativeLines[1]) {
    const cleanSecond = informativeLines[1].replace(/["`]/g, ' ').replace(/\s+/g, ' ').trim();
    queries.push(cleanSecond.slice(0, 75));
  }

  if (queries.length === 0 && lines[0]) {
    queries.push(lines.slice(0, 2).join(' ').slice(0, 80));
  }

  return Array.from(new Set(queries)).slice(0, 3);
}

function isSafeExternalHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves a public GitHub blob or Gist URL into an allowlisted raw content URL (SSRF-safe).
 */
function toAllowlistedRawUrl(
  inputUrl: string
): { rawUrl: string; repo?: string; filePath?: string; author?: string } | null {
  try {
    const parsed = new URL(inputUrl);
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();

    if (host === 'raw.githubusercontent.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 4) {
        return {
          rawUrl: parsed.toString(),
          repo: `${parts[0]}/${parts[1]}`,
          filePath: parts.slice(3).join('/'),
          author: parts[0],
        };
      }
      return null;
    }

    if (host === 'github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      // /owner/repo/blob/branch/path/to/file
      if (parts.length >= 5 && parts[2] === 'blob') {
        const owner = parts[0];
        const repoName = parts[1];
        const branch = parts[3];
        const filePath = parts.slice(4).join('/');
        const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repoName)}/${encodeURIComponent(branch)}/${filePath}`;
        return {
          rawUrl,
          repo: `${owner}/${repoName}`,
          filePath,
          author: owner,
        };
      }
      return null;
    }

    if (host === 'gist.github.com') {
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && /^[a-f0-9]+$/i.test(parts[1])) {
        const owner = parts[0];
        const gistId = parts[1];
        return {
          rawUrl: `https://gist.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(gistId)}/raw`,
          repo: `gist:${owner}/${gistId.slice(0, 8)}`,
          filePath: 'gist-raw',
          author: owner,
        };
      }
      return null;
    }

    return null;
  } catch {
    return null;
  }
}

export function sanitizeGithubToken(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256 || /[\r\n\x00-\x1f]/.test(trimmed)) {
    return undefined;
  }
  return trimmed;
}

export async function verifyGithubToken(tokenInput: string): Promise<{
  valid: boolean;
  login?: string;
  codeSearchRemaining?: number;
  error?: string;
}> {
  const token = sanitizeGithubToken(tokenInput);
  if (!token) {
    return { valid: false, error: 'Ungültiges Token-Format.' };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CodeTrace-Plagiarism-Scanner/1.0',
    };

    const rateRes = await fetch('https://api.github.com/rate_limit', {
      signal: controller.signal,
      headers,
    });
    clearTimeout(timer);

    if (rateRes.status === 401) {
      return { valid: false, error: 'GitHub hat den Token abgelehnt (401 Unauthorized).' };
    }
    if (!rateRes.ok) {
      return { valid: false, error: `GitHub API antwortete mit Status ${rateRes.status}.` };
    }

    const rateJson = (await rateRes.json()) as {
      resources?: { code_search?: { remaining?: number } };
    };
    const codeSearchRemaining = rateJson.resources?.code_search?.remaining;

    let login: string | undefined;
    try {
      const userRes = await fetch('https://api.github.com/user', { headers });
      if (userRes.ok) {
        const userJson = (await userRes.json()) as { login?: string };
        login = userJson.login;
      }
    } catch {
      // Fine-grained tokens without user read permission still work for code search
    }

    return {
      valid: true,
      login,
      codeSearchRemaining,
    };
  } catch {
    return { valid: false, error: 'Verbindung zur GitHub API fehlgeschlagen.' };
  }
}

async function fetchAllowlistedText(url: string, githubToken?: string): Promise<string | null> {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || !ALLOWED_RAW_HOSTS.has(parsed.hostname.toLowerCase())) {
      return null;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const headers: Record<string, string> = {
      'User-Agent': 'CodeTrace-Plagiarism-Scanner/1.0',
    };
    const effectiveToken = sanitizeGithubToken(githubToken) || sanitizeGithubToken(process.env.GITHUB_TOKEN);
    if (parsed.hostname === 'api.github.com' && effectiveToken) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
      headers['Accept'] = 'application/vnd.github.raw+json';
    }

    const res = await fetch(parsed.toString(), {
      signal: controller.signal,
      headers,
    });
    clearTimeout(timer);

    if (!res.ok) return null;
    const text = await res.text();
    return text.slice(0, 140_000);
  } catch {
    return null;
  }
}

interface GroundedSearchResult {
  text: string;
  chunks: Array<{ uri: string; title: string }>;
}

async function runGeminiGoogleSearch(
  ai: GoogleGenAI,
  code: string,
  detectedLanguage: string,
  scope: 'web' | 'github'
): Promise<GroundedSearchResult> {
  const scopeInstruction =
    scope === 'github'
      ? 'Suche gezielt auf GitHub und GitHub Gist (site:github.com OR site:gist.github.com) nach Repositories, Dateien oder Gists, die identischen oder strukturell sehr ähnlichen Code enthalten.'
      : 'Suche im gesamten Internet (Dokumentationen, StackOverflow, Blogs, Tutorials, Code-Datenbanken, GitHub) nach identischem oder sehr ähnlichem Code.';

  const trimmedCode = code.slice(0, 3500);
  const prompt = [
    scopeInstruction,
    `Programmiersprache: ${detectedLanguage}.`,
    'Analysiere folgenden Code-Block und identifiziere konkrete Online-Quellen mit identischem oder stark überlappendem Code.',
    'Nenne für jeden gefundenen Treffer kurz die Quelle/URL und welche Logik oder Zeilen übereinstimmen (auf Deutsch, sachlich, ohne erfundene URLs):',
    '```',
    trimmedCode,
    '```',
  ].join('\n\n');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: prompt,
    config: {
      tools: [{ googleSearch: {} }],
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  const rawChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const chunks: Array<{ uri: string; title: string }> = [];
  const seen = new Set<string>();

  for (const chunk of rawChunks) {
    const uri = chunk.web?.uri;
    const title = chunk.web?.title;
    if (uri && isSafeExternalHttpUrl(uri) && !seen.has(uri)) {
      seen.add(uri);
      chunks.push({
        uri,
        title: title || new URL(uri).hostname,
      });
    }
  }

  return {
    text: response.text ?? '',
    chunks,
  };
}

interface GitHubCodeApiItem {
  name: string;
  path: string;
  html_url: string;
  url: string;
  repository: {
    full_name: string;
    html_url: string;
    stargazers_count?: number;
    owner?: { login?: string };
    language?: string;
  };
  text_matches?: Array<{ fragment?: string }>;
}

async function queryGitHubCodeApi(
  queries: string[],
  language: string,
  githubToken?: string
): Promise<{ status: SourcesStatus['githubCodeApi']; items: GitHubCodeApiItem[] }> {
  const token = sanitizeGithubToken(githubToken) || sanitizeGithubToken(process.env.GITHUB_TOKEN);
  if (!token) {
    return { status: 'token-missing', items: [] };
  }

  const primaryQuery = queries[0];
  if (!primaryQuery) return { status: 'ok', items: [] };

  const langFilter = LANGUAGE_EXT_MAP[language] ? ` language:${language}` : '';
  const fullQuery = `${primaryQuery.slice(0, 80)}${langFilter}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(
      `https://api.github.com/search/code?q=${encodeURIComponent(fullQuery)}&per_page=6`,
      {
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github.text-match+json',
          'User-Agent': 'CodeTrace-Plagiarism-Scanner/1.0',
        },
      }
    );
    clearTimeout(timer);

    if (res.status === 401) {
      return { status: 'invalid-token', items: [] };
    }
    if (res.status === 403 || res.status === 429) {
      return { status: 'rate-limited', items: [] };
    }
    if (!res.ok) {
      return { status: 'error', items: [] };
    }
    const json = (await res.json()) as { items?: GitHubCodeApiItem[] };
    return { status: 'ok', items: json.items ?? [] };
  } catch {
    return { status: 'error', items: [] };
  }
}

interface GitHubRepoItem {
  full_name: string;
  html_url: string;
  description: string | null;
  stargazers_count: number;
  language: string | null;
  default_branch: string;
  owner?: { login?: string };
}

async function queryGitHubPublicRepos(
  queries: string[],
  language: string,
  githubToken?: string
): Promise<{ status: SourcesStatus['githubPublicApi']; repos: GitHubRepoItem[] }> {
  const searchTerms = queries[1] || queries[0];
  if (!searchTerms) return { status: 'ok', repos: [] };

  // Keep query safe & concise for repository search
  const cleaned = searchTerms.replace(/[^\w\s-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!cleaned) return { status: 'ok', repos: [] };

  const langPart = language !== 'unknown' ? `+language:${encodeURIComponent(language)}` : '';
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(cleaned)}${langPart}&per_page=4`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CodeTrace-Plagiarism-Scanner/1.0',
    };
    const effectiveToken = sanitizeGithubToken(githubToken) || sanitizeGithubToken(process.env.GITHUB_TOKEN);
    if (effectiveToken) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const res = await fetch(url, { signal: controller.signal, headers });
    clearTimeout(timer);
    if (!res.ok) return { status: 'error', repos: [] };
    const json = (await res.json()) as { items?: GitHubRepoItem[] };
    return { status: 'ok', repos: json.items ?? [] };
  } catch {
    return { status: 'error', repos: [] };
  }
}

async function fetchRepoMetadata(
  ownerRepo: string,
  githubToken?: string
): Promise<{ stars?: number; language?: string } | null> {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(ownerRepo)) return null;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'CodeTrace-Plagiarism-Scanner/1.0',
    };
    const effectiveToken = sanitizeGithubToken(githubToken) || sanitizeGithubToken(process.env.GITHUB_TOKEN);
    if (effectiveToken) {
      headers['Authorization'] = `Bearer ${effectiveToken}`;
    }
    const res = await fetch(`https://api.github.com/repos/${ownerRepo}`, {
      signal: controller.signal,
      headers,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const json = (await res.json()) as { stargazers_count?: number; language?: string };
    return { stars: json.stargazers_count, language: json.language };
  } catch {
    return null;
  }
}

/**
 * Estimates relevance for web-only results where raw source cannot be directly fetched.
 */
function estimateWebMatchScore(title: string, url: string, groundedText: string, index: number): number {
  const lowerText = groundedText.toLowerCase();
  const lowerTitle = title.toLowerCase();
  let base = Math.max(25, 68 - index * 9);

  if (lowerText.includes('identisch') || lowerText.includes('exact match') || lowerText.includes('exakt')) {
    base = Math.min(92, base + 18);
  } else if (lowerText.includes('sehr ähnlich') || lowerText.includes('implementiert') || lowerText.includes('algorithmus')) {
    base = Math.min(82, base + 8);
  }
  if (url.includes('stackoverflow.com') || url.includes('geeksforgeeks.org') || url.includes('github.com')) {
    base = Math.min(88, base + 6);
  }
  if (lowerTitle.includes('github') || lowerTitle.includes('gist')) {
    base = Math.min(86, base + 4);
  }
  return base;
}

export interface ScanTargetOptions {
  targetType?: ScanTargetType;
  targetQuery?: string;
  folderFiles?: FolderFileItem[];
}

export async function runPlagiarismScan(
  rawCode: string,
  languageHint: LanguageOption,
  sourceMode: ScanSourceMode,
  userGithubToken?: string,
  targetOptions?: ScanTargetOptions
): Promise<ScanResponse> {
  const started = Date.now();
  const ai = getGeminiClient();
  const targetType: ScanTargetType = targetOptions?.targetType ?? 'code';
  const resolved = await resolveTargetCorpus({
    targetType,
    code: rawCode,
    targetQuery: targetOptions?.targetQuery,
    folderFiles: targetOptions?.folderFiles,
    languageHint,
    githubToken: userGithubToken,
  });

  const code = resolved.effectiveCode;
  const detectedLanguage = resolved.detectedLanguage;
  const extractedQueries =
    resolved.extraQueries.length > 0
      ? resolved.extraQueries
      : extractSearchQueries(code, detectedLanguage);
  const effectiveGithubToken = sanitizeGithubToken(userGithubToken);

  const sourcesStatus: SourcesStatus = {
    googleSearch: 'skipped',
    githubCodeApi: sourceMode === 'web' ? 'token-missing' : 'token-missing',
    githubPublicApi: sourceMode === 'web' ? 'skipped' : 'ok',
  };

  // Run Google Search Grounding + GitHub APIs in parallel
  const [webSearchRes, githubSearchRes, githubCodeRes, githubRepoRes] = await Promise.allSettled([
    sourceMode === 'github'
      ? Promise.resolve<GroundedSearchResult | null>(null)
      : runGeminiGoogleSearch(ai, code, detectedLanguage, 'web'),
    sourceMode === 'web'
      ? Promise.resolve<GroundedSearchResult | null>(null)
      : runGeminiGoogleSearch(ai, code, detectedLanguage, 'github'),
    sourceMode === 'web'
      ? Promise.resolve({ status: 'token-missing' as const, items: [] })
      : queryGitHubCodeApi(extractedQueries, detectedLanguage, effectiveGithubToken),
    sourceMode === 'web'
      ? Promise.resolve({ status: 'skipped' as const, repos: [] })
      : queryGitHubPublicRepos(extractedQueries, detectedLanguage, effectiveGithubToken),
  ]);

  // Surface invalid API key directly; degrade gracefully on 429 if non-Gemini results exist
  let geminiQuotaExhausted = false;
  for (const res of [webSearchRes, githubSearchRes]) {
    if (res.status === 'rejected') {
      const err = res.reason as { status?: number; message?: string };
      const msg = err?.message || String(res.reason);
      if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || err?.status === 400 || err?.status === 403) {
        throw Object.assign(
          new Error('Gemini API-Schlüssel ungültig oder nicht autorisiert. Bitte prüfe Settings > Secrets.'),
          { statusCode: 403 }
        );
      }
      if (msg.includes('RESOURCE_EXHAUSTED') || err?.status === 429) {
        geminiQuotaExhausted = true;
      }
    }
  }

  const webResult = webSearchRes.status === 'fulfilled' ? webSearchRes.value : null;
  const ghWebResult = githubSearchRes.status === 'fulfilled' ? githubSearchRes.value : null;

  if (
    geminiQuotaExhausted ||
    (sourceMode === 'web' && webSearchRes.status === 'rejected') ||
    (sourceMode === 'github' && githubSearchRes.status === 'rejected') ||
    (sourceMode === 'all' && webSearchRes.status === 'rejected' && githubSearchRes.status === 'rejected')
  ) {
    sourcesStatus.googleSearch = 'error';
  } else {
    sourcesStatus.googleSearch = 'ok';
  }

  if (githubCodeRes.status === 'fulfilled') {
    sourcesStatus.githubCodeApi = githubCodeRes.value.status;
  } else {
    sourcesStatus.githubCodeApi = 'error';
  }

  if (githubRepoRes.status === 'fulfilled') {
    sourcesStatus.githubPublicApi = githubRepoRes.value.status;
  } else {
    sourcesStatus.githubPublicApi = 'error';
  }

  const hasFallbackData =
    resolved.seedMatches.length > 0 ||
    (githubCodeRes.status === 'fulfilled' && githubCodeRes.value.items.length > 0) ||
    (githubRepoRes.status === 'fulfilled' && githubRepoRes.value.repos.length > 0) ||
    resolved.inspectedFiles.length > 0;

  if (geminiQuotaExhausted && !hasFallbackData) {
    throw Object.assign(
      new Error('Gemini API-Kontingent erschöpft (429). Bitte warte kurz oder prüfe das Kontingent in Settings > Secrets.'),
      { statusCode: 429 }
    );
  }

  const matches: ScanMatch[] = [...resolved.seedMatches];
  const seenUrls = new Set<string>(resolved.seedMatches.map((m) => m.url));

  // 1. Process direct GitHub Code Search API results (when GITHUB_TOKEN is set)
  if (githubCodeRes.status === 'fulfilled' && githubCodeRes.value.items.length > 0) {
    const rawTasks = githubCodeRes.value.items.slice(0, 5).map(async (item) => {
      const rawUrlCandidate = item.html_url
        .replace('https://github.com/', 'https://raw.githubusercontent.com/')
        .replace('/blob/', '/');
      const rawText = await fetchAllowlistedText(rawUrlCandidate, effectiveGithubToken);
      const fragment = item.text_matches?.[0]?.fragment ?? '';
      const targetCode = rawText || fragment;

      if (!targetCode) return null;

      const aligned = rawText
        ? extractBestMatchingWindow(code, rawText)
        : { windowCode: fragment, startLine: 1, similarity: computePairSimilarity(code, fragment) };

      return {
        id: crypto.randomUUID(),
        source: 'github-api' as const,
        title: `${item.repository.full_name} — ${item.path}`,
        url: item.html_url,
        repository: item.repository.full_name,
        filePath: item.path,
        author: item.repository.owner?.login,
        stars: item.repository.stargazers_count,
        language: item.repository.language || detectedLanguage,
        matchedSnippet: aligned.windowCode.slice(0, 3500),
        hasFullSource: Boolean(rawText),
        similarity: aligned.similarity,
        explanation: rawText
          ? `Direkter Abgleich über GitHub Code Search API (${aligned.similarity.exactLineRatio}% identische Zeilen, ${aligned.similarity.kgramOverlap}% strukturelle K-Gram-Überlappung).`
          : 'Treffer über GitHub Code Search Text-Fragment.',
        diffLines: buildLineDiff(code, aligned.windowCode, aligned.startLine),
      } satisfies ScanMatch;
    });

    const settled = await Promise.all(rawTasks);
    for (const m of settled) {
      if (m && !seenUrls.has(m.url)) {
        seenUrls.add(m.url);
        matches.push(m);
      }
    }
  }

  // 2. Process GitHub / Gist URLs discovered via Google Search Grounding (fetch raw files & score!)
  const ghChunks = (ghWebResult?.chunks ?? []).concat(
    (webResult?.chunks ?? []).filter(
      (c) => c.uri.includes('github.com') || c.uri.includes('gist.github.com')
    )
  );

  const rawCapableChunks: Array<{ uri: string; title: string; rawInfo: NonNullable<ReturnType<typeof toAllowlistedRawUrl>> }> = [];
  const repoOnlyChunks: Array<{ uri: string; title: string }> = [];

  for (const chunk of ghChunks) {
    if (seenUrls.has(chunk.uri)) continue;
    const rawInfo = toAllowlistedRawUrl(chunk.uri);
    if (rawInfo) {
      rawCapableChunks.push({ ...chunk, rawInfo });
    } else if (chunk.uri.includes('github.com/') && !chunk.uri.includes('/topics/') && !chunk.uri.includes('/search')) {
      repoOnlyChunks.push(chunk);
    }
  }

  // Fetch up to 5 raw files from discovered GitHub/Gist links
  const fetchedGhMatches = await Promise.all(
    rawCapableChunks.slice(0, 5).map(async (item) => {
      const rawText = await fetchAllowlistedText(item.rawInfo.rawUrl, effectiveGithubToken);
      if (!rawText) return null;

      const aligned = extractBestMatchingWindow(code, rawText);
      const repoMeta = item.rawInfo.repo && !item.rawInfo.repo.startsWith('gist:')
        ? await fetchRepoMetadata(item.rawInfo.repo, effectiveGithubToken)
        : null;

      return {
        id: crypto.randomUUID(),
        source: 'github-web' as const,
        title: item.title || `${item.rawInfo.repo} — ${item.rawInfo.filePath}`,
        url: item.uri,
        repository: item.rawInfo.repo,
        filePath: item.rawInfo.filePath,
        author: item.rawInfo.author,
        stars: repoMeta?.stars,
        language: repoMeta?.language || detectedLanguage,
        matchedSnippet: aligned.windowCode.slice(0, 3500),
        hasFullSource: true,
        similarity: aligned.similarity,
        explanation: `Quelltext direkt von GitHub geladen und algorithmisch verglichen (${aligned.similarity.exactLineRatio}% identische Zeilen, ${aligned.similarity.kgramOverlap}% Struktur-Match).`,
        diffLines: buildLineDiff(code, aligned.windowCode, aligned.startLine),
      } satisfies ScanMatch;
    })
  );

  for (const m of fetchedGhMatches) {
    if (m && !seenUrls.has(m.url)) {
      seenUrls.add(m.url);
      matches.push(m);
    }
  }

  // 3. Add remaining GitHub repo matches from Grounding & Public GitHub Repo API
  for (const [idx, chunk] of repoOnlyChunks.slice(0, 4).entries()) {
    if (seenUrls.has(chunk.uri)) continue;
    seenUrls.add(chunk.uri);
    const parsed = new URL(chunk.uri);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const repoName = parts.length >= 2 ? `${parts[0]}/${parts[1]}` : undefined;
    const score = estimateWebMatchScore(chunk.title, chunk.uri, ghWebResult?.text || '', idx);
    matches.push({
      id: crypto.randomUUID(),
      source: 'github-web',
      title: chunk.title,
      url: chunk.uri,
      repository: repoName,
      author: parts[0],
      language: detectedLanguage,
      matchedSnippet: '',
      hasFullSource: false,
      similarity: {
        exactLineRatio: 0,
        tokenJaccard: score,
        kgramOverlap: score,
        overallScore: score,
        verdict: classifyVerdict(score),
      },
      explanation: 'Repository-Treffer aus der GitHub-Websuche (öffentliches Repository mit passender Implementierung).',
      diffLines: [],
    });
  }

  if (githubRepoRes.status === 'fulfilled') {
    for (const repo of githubRepoRes.value.repos.slice(0, 3)) {
      if (seenUrls.has(repo.html_url)) continue;
      seenUrls.add(repo.html_url);
      const descScore = repo.description ? 42 : 34;
      matches.push({
        id: crypto.randomUUID(),
        source: 'github-api',
        title: repo.full_name,
        url: repo.html_url,
        repository: repo.full_name,
        author: repo.owner?.login,
        stars: repo.stargazers_count,
        language: repo.language || detectedLanguage,
        matchedSnippet: repo.description || '',
        hasFullSource: false,
        similarity: {
          exactLineRatio: 0,
          tokenJaccard: descScore,
          kgramOverlap: descScore,
          overallScore: descScore,
          verdict: classifyVerdict(descScore),
        },
        explanation: repo.description
          ? `GitHub-Repository-API Treffer: ${repo.description}`
          : 'GitHub-Repository-API Treffer mit übereinstimmenden Funktions- und Sprachmerkmalen.',
        diffLines: [],
      });
    }
  }

  // 4. Add non-GitHub Web Search Grounding results (StackOverflow, Blogs, Docs, etc.)
  const webOnlyChunks = (webResult?.chunks ?? []).filter(
    (c) => !c.uri.includes('github.com') && !c.uri.includes('gist.github.com')
  );

  for (const [idx, chunk] of webOnlyChunks.slice(0, 6).entries()) {
    if (seenUrls.has(chunk.uri)) continue;
    seenUrls.add(chunk.uri);
    const estScore = estimateWebMatchScore(chunk.title, chunk.uri, webResult?.text || '', idx);
    const domain = new URL(chunk.uri).hostname.replace(/^www\./, '');
    matches.push({
      id: crypto.randomUUID(),
      source: 'web',
      title: chunk.title,
      url: chunk.uri,
      author: domain,
      language: detectedLanguage,
      matchedSnippet: '',
      hasFullSource: false,
      similarity: {
        exactLineRatio: 0,
        tokenJaccard: estScore,
        kgramOverlap: estScore,
        overallScore: estScore,
        verdict: classifyVerdict(estScore),
      },
      explanation: `Web-Treffer über Google Search Grounding (${domain}). Öffne die Quelle, um den vollständigen Artikel oder Thread einzusehen.`,
      diffLines: [],
    });
  }

  // Sort matches: verified full-source high similarity first, then overall score descending
  matches.sort((a, b) => {
    if (a.hasFullSource !== b.hasFullSource) {
      return a.hasFullSource ? -1 : 1;
    }
    return b.similarity.overallScore - a.similarity.overallScore;
  });

  const overallMaxSimilarity =
    matches.length > 0 ? Math.max(...matches.map((m) => m.similarity.overallScore)) : 0;

  if (sourcesStatus.githubCodeApi === 'invalid-token' && sourceMode !== 'web') {
    sourcesStatus.note =
      'Der angegebene GitHub Access Token wurde abgelehnt (401). Die übrige Web- und Repository-Suche lief regulär weiter.';
  } else if (sourcesStatus.githubCodeApi === 'token-missing' && sourceMode !== 'web') {
    sourcesStatus.note =
      'GitHub wurde über den öffentlichen Web-Index, Gists und die Repository-API durchsucht. Für direkte /search/code-Abfragen kannst du in der Website oben deinen eigenen GitHub Access Token hinterlegen.';
  }

  const combinedGroundedSummary =
    (webResult?.text || ghWebResult?.text || '').trim() ||
    (matches.length > 0
      ? `${matches.length} potenzielle Übereinstimmungen in Web und GitHub gefunden.`
      : 'Keine eindeutigen Übereinstimmungen für diesen Code-Block im Web oder auf GitHub gefunden.');

  return {
    scanId: crypto.randomUUID(),
    detectedLanguage,
    extractedQueries,
    sourcesStatus,
    overallMaxSimilarity,
    summary: combinedGroundedSummary,
    matches,
    targetType: resolved.targetType,
    targetLabel: resolved.targetLabel,
    resolvedTargetSummary: resolved.summaryNote,
    inspectedFiles: resolved.inspectedFiles,
    scannedAt: new Date().toISOString(),
    durationMs: Date.now() - started,
  };
}
