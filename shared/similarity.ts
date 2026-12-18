import type { DiffLine, SimilarityBreakdown, SimilarityVerdict } from '../src/types/scanner.ts';

const KEYWORDS = new Set([
  'def', 'class', 'return', 'import', 'from', 'if', 'else', 'elif', 'for', 'while',
  'in', 'not', 'and', 'or', 'try', 'except', 'with', 'as', 'pass', 'break',
  'function', 'const', 'let', 'var', 'export', 'async', 'await', 'new', 'this',
  'public', 'private', 'static', 'void', 'int', 'string', 'bool', 'boolean',
  'true', 'false', 'null', 'none', 'undefined', 'switch', 'case', 'default',
  'func', 'package', 'struct', 'impl', 'fn', 'pub', 'use', 'match', 'select',
]);

export function normalizeLine(line: string): string {
  return line.replace(/\s+/g, ' ').trim();
}

export function stripCommentsAndBlankLines(code: string): string[] {
  const lines = code.split(/\r?\n/);
  const result: string[] = [];
  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (
      trimmed.startsWith('//') ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith('/*')
    ) {
      continue;
    }
    result.push(normalizeLine(trimmed));
  }
  return result;
}

export function tokenizeCode(code: string): string[] {
  const matches = code.match(
    /[A-Za-z_][A-Za-z0-9_]*|\d+|==|!=|<=|>=|=>|->|[{}()[\].,:;+\-*/%<>!=&|^~]/g
  );
  return matches ? matches : [];
}

export function normalizeTokensForStructure(tokens: string[]): string[] {
  const idMap = new Map<string, string>();
  let nextId = 0;

  return tokens.map((tok) => {
    const lower = tok.toLowerCase();
    if (KEYWORDS.has(lower)) return lower;
    if (/^\d+$/.test(tok)) return '$NUM';
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(tok)) {
      if (!idMap.has(tok)) {
        idMap.set(tok, `$V${nextId++}`);
      }
      return idMap.get(tok)!;
    }
    return tok;
  });
}

function buildKgrams(tokens: string[], k = 4): Set<string> {
  const grams = new Set<string>();
  if (tokens.length < k) {
    if (tokens.length > 0) grams.add(tokens.join(' '));
    return grams;
  }
  for (let i = 0; i <= tokens.length - k; i++) {
    grams.add(tokens.slice(i, i + k).join(' '));
  }
  return grams;
}

function jaccardSet(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 && b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection++;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function classifyVerdict(score: number): SimilarityVerdict {
  if (score >= 85) return 'Identisch';
  if (score >= 60) return 'Sehr ähnlich';
  if (score >= 30) return 'Teilweise ähnlich';
  return 'Geringe Ähnlichkeit';
}

export function computePairSimilarity(queryCode: string, candidateCode: string): SimilarityBreakdown {
  const qLines = stripCommentsAndBlankLines(queryCode);
  const cLines = stripCommentsAndBlankLines(candidateCode);

  const qLineSet = new Set(qLines.filter((l) => l.length >= 4));
  const cLineSet = new Set(cLines.filter((l) => l.length >= 4));

  let exactLineMatches = 0;
  for (const line of qLineSet) {
    if (cLineSet.has(line)) exactLineMatches++;
  }
  const exactLineRatio =
    qLineSet.size > 0 ? Math.round((exactLineMatches / qLineSet.size) * 100) : 0;

  const qTokens = tokenizeCode(queryCode);
  const cTokens = tokenizeCode(candidateCode);

  const qTokenSet = new Set(qTokens.map((t) => t.toLowerCase()));
  const cTokenSet = new Set(cTokens.map((t) => t.toLowerCase()));
  const tokenJaccard = Math.round(jaccardSet(qTokenSet, cTokenSet) * 100);

  const qStruct = normalizeTokensForStructure(qTokens);
  const cStruct = normalizeTokensForStructure(cTokens);
  const qGrams = buildKgrams(qStruct, 4);
  const cGrams = buildKgrams(cStruct, 4);
  const kgramOverlap = Math.round(jaccardSet(qGrams, cGrams) * 100);

  const weighted = Math.round(
    exactLineRatio * 0.4 + kgramOverlap * 0.35 + tokenJaccard * 0.25
  );
  const overallScore = Math.max(0, Math.min(100, weighted));

  return {
    exactLineRatio,
    tokenJaccard,
    kgramOverlap,
    overallScore,
    verdict: classifyVerdict(overallScore),
  };
}

export function extractBestMatchingWindow(
  queryCode: string,
  fullFileCode: string
): { windowCode: string; startLine: number; similarity: SimilarityBreakdown } {
  const fileLines = fullFileCode.split(/\r?\n/);
  const queryLines = queryCode.split(/\r?\n/);
  const qNormLines = new Set(
    stripCommentsAndBlankLines(queryCode).filter((l) => l.length >= 4)
  );

  const windowSize = Math.min(fileLines.length, Math.max(queryLines.length + 6, 20));
  if (fileLines.length <= windowSize + 4) {
    return {
      windowCode: fileLines.slice(0, 80).join('\n'),
      startLine: 1,
      similarity: computePairSimilarity(queryCode, fullFileCode),
    };
  }

  let bestStart = 0;
  let bestScore = -1;
  const step = Math.max(1, Math.floor(windowSize / 4));

  for (let i = 0; i <= fileLines.length - windowSize; i += step) {
    const slice = fileLines.slice(i, i + windowSize);
    let hits = 0;
    for (const line of slice) {
      const norm = normalizeLine(line);
      if (qNormLines.has(norm)) hits++;
    }
    if (hits > bestScore) {
      bestScore = hits;
      bestStart = i;
    }
  }

  const refineFrom = Math.max(0, bestStart - step);
  const refineTo = Math.min(fileLines.length - windowSize, bestStart + step);
  let refinedBest = bestStart;
  let refinedSim = computePairSimilarity(
    queryCode,
    fileLines.slice(bestStart, bestStart + windowSize).join('\n')
  );

  for (let i = refineFrom; i <= refineTo; i++) {
    const candidate = fileLines.slice(i, i + windowSize).join('\n');
    const sim = computePairSimilarity(queryCode, candidate);
    if (sim.overallScore > refinedSim.overallScore) {
      refinedSim = sim;
      refinedBest = i;
    }
  }

  return {
    windowCode: fileLines.slice(refinedBest, refinedBest + windowSize).join('\n'),
    startLine: refinedBest + 1,
    similarity: refinedSim,
  };
}

export function buildLineDiff(
  leftCode: string,
  rightCode: string,
  rightStartLine = 1
): DiffLine[] {
  const leftLines = leftCode.split(/\r?\n/).slice(0, 120);
  const rightLines = rightCode.split(/\r?\n/).slice(0, 120);

  const m = leftLines.length;
  const n = rightLines.length;

  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    const ln = normalizeLine(leftLines[i]);
    for (let j = n - 1; j >= 0; j--) {
      const rn = normalizeLine(rightLines[j]);
      if (ln && ln === rn) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const diff: DiffLine[] = [];
  let i = 0;
  let j = 0;

  while (i < m && j < n) {
    const ln = normalizeLine(leftLines[i]);
    const rn = normalizeLine(rightLines[j]);
    if (ln && ln === rn) {
      diff.push({
        type: 'match',
        leftLineNumber: i + 1,
        rightLineNumber: rightStartLine + j,
        leftText: leftLines[i],
        rightText: rightLines[j],
      });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      diff.push({
        type: 'removed',
        leftLineNumber: i + 1,
        rightLineNumber: null,
        leftText: leftLines[i],
        rightText: '',
      });
      i++;
    } else {
      diff.push({
        type: 'added',
        leftLineNumber: null,
        rightLineNumber: rightStartLine + j,
        leftText: '',
        rightText: rightLines[j],
      });
      j++;
    }
  }

  while (i < m) {
    diff.push({
      type: 'removed',
      leftLineNumber: i + 1,
      rightLineNumber: null,
      leftText: leftLines[i],
      rightText: '',
    });
    i++;
  }

  while (j < n) {
    diff.push({
      type: 'added',
      leftLineNumber: null,
      rightLineNumber: rightStartLine + j,
      leftText: '',
      rightText: rightLines[j],
    });
    j++;
  }

  return diff;
}
