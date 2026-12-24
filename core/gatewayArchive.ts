import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  mergeGatewayHistories,
  normalizeGatewayEntry,
  SEEDED_GATEWAY_ARCHIVE,
  type ArchivedGatewayRecord,
} from '../shared/sessionGatewayArchive.ts';

export interface GatewaySegmentMeta {
  segmentKey: string; // e.g. "2026-12"
  fileName: string; // e.g. "gateways_2026-12.jsonl"
  count: number;
  oldestAt: string;
  newestAt: string;
}

export interface GatewayArchiveIndex {
  version: 1;
  unlimited: true;
  totalCount: number;
  segmentsCount: number;
  oldestEntry: { sessionId: string; createdAt: string } | null;
  newestEntry: { sessionId: string; createdAt: string } | null;
  updatedAt: string;
  segments: GatewaySegmentMeta[];
}

export interface GatewayArchivePage {
  items: ArchivedGatewayRecord[];
  totalCount: number;
  offset: number;
  limit: number;
  hasMore: boolean;
  unlimited: true;
  segmentsCount: number;
  segments: GatewaySegmentMeta[];
}

const SEGMENTS_DIR = path.resolve(process.cwd(), '.codetrace-data', 'gateway_segments');
const INDEX_FILE = path.resolve(SEGMENTS_DIR, 'index.json');
const HOT_CACHE_LIMIT = 150;

let initialized = false;
let archiveMutex: Promise<unknown> = Promise.resolve();
let indexCache: GatewayArchiveIndex | null = null;
let hotCacheNewestFirst: ArchivedGatewayRecord[] = [];
const knownSessionIds = new Set<string>();

function withArchiveLock<T>(task: () => Promise<T>): Promise<T> {
  const next = archiveMutex.then(task, task);
  archiveMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function getSegmentKey(isoTimestamp: string): string {
  const d = new Date(isoTimestamp);
  if (Number.isNaN(d.getTime())) return '2026-12';
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function getSegmentFileName(segmentKey: string): string {
  const safe = segmentKey.replace(/[^0-9-]/g, '');
  return `gateways_${safe || '2026-12'}.jsonl`;
}

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true, mode: 0o700 });
  const tmp = `${filePath}.${crypto.randomUUID().slice(0, 8)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmp, filePath);
}

async function readSegmentFile(fileName: string): Promise<ArchivedGatewayRecord[]> {
  try {
    const raw = await fs.readFile(path.resolve(SEGMENTS_DIR, fileName), 'utf8');
    const out: ArchivedGatewayRecord[] = [];
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        const parsed = JSON.parse(trimmed) as ArchivedGatewayRecord;
        if (parsed?.sessionId && parsed?.backendUrl) {
          out.push(parsed);
        }
      } catch {
        // Skip malformed partial line
      }
    }
    return out;
  } catch {
    return [];
  }
}

async function rebuildIndexFromDisk(): Promise<GatewayArchiveIndex> {
  await fs.mkdir(SEGMENTS_DIR, { recursive: true, mode: 0o700 });
  const files = (await fs.readdir(SEGMENTS_DIR))
    .filter((name) => name.startsWith('gateways_') && name.endsWith('.jsonl'))
    .sort();

  knownSessionIds.clear();
  const segments: GatewaySegmentMeta[] = [];
  let totalCount = 0;
  let oldest: { sessionId: string; createdAt: string } | null = null;
  let newest: { sessionId: string; createdAt: string } | null = null;
  const collectedTail: ArchivedGatewayRecord[] = [];

  for (const fileName of files) {
    const segKey = fileName.replace(/^gateways_/, '').replace(/\.jsonl$/, '');
    const entries = await readSegmentFile(fileName);
    if (entries.length === 0) continue;

    let segOldest = entries[0].createdAt;
    let segNewest = entries[0].createdAt;
    for (const entry of entries) {
      if (!knownSessionIds.has(entry.sessionId)) {
        knownSessionIds.add(entry.sessionId);
        totalCount += 1;
      }
      if (Date.parse(entry.createdAt) < Date.parse(segOldest)) segOldest = entry.createdAt;
      if (Date.parse(entry.createdAt) > Date.parse(segNewest)) segNewest = entry.createdAt;
      if (!oldest || Date.parse(entry.createdAt) < Date.parse(oldest.createdAt)) {
        oldest = { sessionId: entry.sessionId, createdAt: entry.createdAt };
      }
      if (!newest || Date.parse(entry.createdAt) > Date.parse(newest.createdAt)) {
        newest = { sessionId: entry.sessionId, createdAt: entry.createdAt };
      }
    }
    segments.push({
      segmentKey: segKey,
      fileName,
      count: entries.length,
      oldestAt: segOldest,
      newestAt: segNewest,
    });
    // Keep only newest segment entries in hot RAM cache
    collectedTail.push(...entries.slice(-HOT_CACHE_LIMIT));
  }

  hotCacheNewestFirst = mergeGatewayHistories(collectedTail).slice(0, HOT_CACHE_LIMIT);
  const idx: GatewayArchiveIndex = {
    version: 1,
    unlimited: true,
    totalCount,
    segmentsCount: segments.length,
    oldestEntry: oldest,
    newestEntry: newest,
    updatedAt: new Date().toISOString(),
    segments: segments.sort((a, b) => b.segmentKey.localeCompare(a.segmentKey)),
  };
  indexCache = idx;
  await atomicWriteJson(INDEX_FILE, idx).catch(() => {});
  return idx;
}

async function ensureInitialized(): Promise<void> {
  if (initialized && indexCache) return;
  await withArchiveLock(async () => {
    if (initialized && indexCache) return;
    await fs.mkdir(SEGMENTS_DIR, { recursive: true, mode: 0o700 });

    // Load any existing legacy backend_url_history.json entries once so zero past links are missed
    let legacyEntries: ArchivedGatewayRecord[] = [];
    try {
      const legacyPath = path.resolve(process.cwd(), '.codetrace-data', 'backend_url_history.json');
      const rawLegacy = await fs.readFile(legacyPath, 'utf8');
      const parsed = JSON.parse(rawLegacy) as unknown;
      if (Array.isArray(parsed)) {
        legacyEntries = mergeGatewayHistories(parsed as ArchivedGatewayRecord[]);
      }
    } catch {
      // No legacy file present
    }

    await rebuildIndexFromDisk();

    // Ensure every seeded + legacy link exists permanently in segmented JSONL storage
    const toSeed = mergeGatewayHistories(SEEDED_GATEWAY_ARCHIVE, legacyEntries);
    const missing = toSeed.filter((entry) => !knownSessionIds.has(entry.sessionId));
    if (missing.length > 0) {
      await appendEntriesUnlocked(missing);
    }
    initialized = true;
  });
}

async function appendEntriesUnlocked(entries: ArchivedGatewayRecord[]): Promise<number> {
  if (entries.length === 0) return 0;
  await fs.mkdir(SEGMENTS_DIR, { recursive: true, mode: 0o700 });

  const bySegment = new Map<string, ArchivedGatewayRecord[]>();
  let appended = 0;

  // Sort oldest-first so JSONL files stay naturally chronological
  const ordered = [...entries].sort(
    (a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)
  );

  for (const entry of ordered) {
    if (knownSessionIds.has(entry.sessionId)) continue;
    const normalized = normalizeGatewayEntry(entry);
    const segKey = getSegmentKey(normalized.createdAt);
    const list = bySegment.get(segKey) || [];
    list.push(normalized);
    bySegment.set(segKey, list);
    knownSessionIds.add(normalized.sessionId);
    appended += 1;
  }

  if (appended === 0) return 0;

  const idx = indexCache || {
    version: 1 as const,
    unlimited: true as const,
    totalCount: 0,
    segmentsCount: 0,
    oldestEntry: null,
    newestEntry: null,
    updatedAt: new Date().toISOString(),
    segments: [],
  };

  for (const [segKey, list] of bySegment.entries()) {
    const fileName = getSegmentFileName(segKey);
    const fullPath = path.resolve(SEGMENTS_DIR, fileName);
    const payload = list.map((item) => JSON.stringify(item)).join('\n') + '\n';
    await fs.appendFile(fullPath, payload, { encoding: 'utf8', mode: 0o600 });

    const existingSeg = idx.segments.find((s) => s.segmentKey === segKey);
    const segOldest = list[0].createdAt;
    const segNewest = list[list.length - 1].createdAt;
    if (existingSeg) {
      existingSeg.count += list.length;
      if (Date.parse(segOldest) < Date.parse(existingSeg.oldestAt)) {
        existingSeg.oldestAt = segOldest;
      }
      if (Date.parse(segNewest) > Date.parse(existingSeg.newestAt)) {
        existingSeg.newestAt = segNewest;
      }
    } else {
      idx.segments.push({
        segmentKey: segKey,
        fileName,
        count: list.length,
        oldestAt: segOldest,
        newestAt: segNewest,
      });
    }

    for (const item of list) {
      if (!idx.oldestEntry || Date.parse(item.createdAt) < Date.parse(idx.oldestEntry.createdAt)) {
        idx.oldestEntry = { sessionId: item.sessionId, createdAt: item.createdAt };
      }
      if (!idx.newestEntry || Date.parse(item.createdAt) > Date.parse(idx.newestEntry.createdAt)) {
        idx.newestEntry = { sessionId: item.sessionId, createdAt: item.createdAt };
      }
    }
  }

  idx.totalCount = knownSessionIds.size;
  idx.segments.sort((a, b) => b.segmentKey.localeCompare(a.segmentKey));
  idx.segmentsCount = idx.segments.length;
  idx.updatedAt = new Date().toISOString();
  indexCache = idx;

  hotCacheNewestFirst = mergeGatewayHistories(entries, hotCacheNewestFirst).slice(
    0,
    HOT_CACHE_LIMIT
  );
  await atomicWriteJson(INDEX_FILE, idx).catch(() => {});
  return appended;
}

export async function appendGatewayToUnlimitedArchive(raw: {
  sessionId: string;
  backendUrl: string;
  serverlessBackendUrl?: string;
  gatewayPath?: string;
  runtime?: 'serverfull' | 'serverless' | 'offline';
  createdAt?: string;
  active?: boolean;
}): Promise<GatewayArchiveIndex> {
  await ensureInitialized();
  return withArchiveLock(async () => {
    const normalized = normalizeGatewayEntry(raw);
    if (!knownSessionIds.has(normalized.sessionId)) {
      await appendEntriesUnlocked([normalized]);
    } else if (normalized.active) {
      // Keep active pointer fresh in hot RAM cache without duplicating JSONL row
      hotCacheNewestFirst = [
        normalized,
        ...hotCacheNewestFirst
          .filter((x) => x.sessionId !== normalized.sessionId)
          .map((x) => ({ ...x, active: false })),
      ].slice(0, HOT_CACHE_LIMIT);
    }
    return indexCache!;
  });
}

export async function getGatewayArchiveIndex(): Promise<GatewayArchiveIndex> {
  await ensureInitialized();
  return indexCache!;
}

export async function getHotGatewayWindow(limit = 50): Promise<ArchivedGatewayRecord[]> {
  await ensureInitialized();
  const safeLimit = Math.max(1, Math.min(HOT_CACHE_LIMIT, Math.floor(limit)));
  return hotCacheNewestFirst.slice(0, safeLimit);
}

/**
 * Paginated read across unlimited monthly JSONL segments without loading
 * the entire archive into server RAM.
 */
export async function readGatewayArchivePage(params: {
  offset?: number;
  limit?: number;
  segmentKey?: string;
}): Promise<GatewayArchivePage> {
  await ensureInitialized();
  const idx = indexCache!;
  const safeOffset = Math.max(0, Math.floor(params.offset ?? 0));
  const safeLimit = Math.max(1, Math.min(200, Math.floor(params.limit ?? 50)));

  // Fast path: requesting newest entries inside the hot RAM window
  if (
    !params.segmentKey &&
    safeOffset + safeLimit <= hotCacheNewestFirst.length &&
    hotCacheNewestFirst.length > 0
  ) {
    return {
      items: hotCacheNewestFirst.slice(safeOffset, safeOffset + safeLimit),
      totalCount: idx.totalCount,
      offset: safeOffset,
      limit: safeLimit,
      hasMore: safeOffset + safeLimit < idx.totalCount,
      unlimited: true,
      segmentsCount: idx.segmentsCount,
      segments: idx.segments,
    };
  }

  const targetSegments = params.segmentKey
    ? idx.segments.filter((s) => s.segmentKey === params.segmentKey)
    : idx.segments;

  let skipped = 0;
  const pageItems: ArchivedGatewayRecord[] = [];
  const totalInScope = params.segmentKey
    ? targetSegments.reduce((sum, s) => sum + s.count, 0)
    : idx.totalCount;

  for (const seg of targetSegments) {
    if (skipped + seg.count <= safeOffset) {
      skipped += seg.count;
      continue;
    }
    const entries = await readSegmentFile(seg.fileName);
    const newestFirst = entries.sort(
      (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
    );
    for (const item of newestFirst) {
      if (skipped < safeOffset) {
        skipped += 1;
        continue;
      }
      pageItems.push(item);
      if (pageItems.length >= safeLimit) break;
    }
    if (pageItems.length >= safeLimit) break;
  }

  return {
    items: pageItems,
    totalCount: totalInScope,
    offset: safeOffset,
    limit: safeLimit,
    hasMore: safeOffset + pageItems.length < totalInScope,
    unlimited: true,
    segmentsCount: idx.segmentsCount,
    segments: idx.segments,
  };
}
