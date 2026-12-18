import {
  ADMIN_AGENT_DOMAIN,
  toAiAgentDomain,
} from '../shared/pqcBlockchain.ts';
import type {
  AuthUser,
  CommunityVoteProfile,
  DynamicButtonSiteEdit,
  DynamicButtonSiteItem,
  GovernanceCatalogState,
} from '../src/types/scanner.ts';
import {
  appendDocumentationRevision,
  scanCodebaseInventory,
} from './docsStore.ts';
import { getEnv } from './env.ts';

interface VoterRecord {
  xp: number;
  votesCastCount: number;
  proposalsSubmittedCount: number;
}

interface PersistedGovernanceDb {
  items: DynamicButtonSiteItem[];
  voters: Record<string, VoterRecord>;
}

const GOVERNANCE_REDIS_KEY = 'codetrace:governance:v1';
const GOVERNANCE_TMP_PATH = '/tmp/codetrace_governance_v1.json';
const DEFAULT_QUORUM = 5;

let memoryGovernanceDb: PersistedGovernanceDb | null = null;
let governanceWriteQueue: Promise<void> = Promise.resolve();

function computeRankForXp(xp: number): {
  level: number;
  rankTitle: string;
  nextLevelXp: number;
} {
  if (xp >= 600) {
    return { level: 4, rankTitle: 'System-Architekt', nextLevelXp: 1000 };
  }
  if (xp >= 300) {
    return { level: 3, rankTitle: 'PQC-Kurator', nextLevelXp: 600 };
  }
  if (xp >= 120) {
    return { level: 2, rankTitle: 'Chain-Wächter', nextLevelXp: 300 };
  }
  return { level: 1, rankTitle: 'Code-Späher', nextLevelXp: 120 };
}

function buildVoterProfile(
  db: PersistedGovernanceDb,
  userKey?: string
): CommunityVoteProfile {
  const rec: VoterRecord = (userKey && db.voters[userKey]) || {
    xp: 0,
    votesCastCount: 0,
    proposalsSubmittedCount: 0,
  };
  const rank = computeRankForXp(rec.xp);
  return {
    voterXp: rec.xp,
    level: rank.level,
    rankTitle: rank.rankTitle,
    votesCastCount: rec.votesCastCount,
    proposalsSubmittedCount: rec.proposalsSubmittedCount,
    nextLevelXp: rank.nextLevelXp,
  };
}

function buildSeedGovernanceDb(): PersistedGovernanceDb {
  const now = '2026-01-16T00:00:00.000Z';
  const starterProposal: DynamicButtonSiteItem = {
    id: 'prop-community-diff-heatmap',
    buttonLabel: 'Diff-Heatmap Insight',
    insightTitle: 'Strukturelle Diff-Heatmap für Repository-Scans',
    insightBody:
      'Vorschlag aus dem aAgent Chat: Zeigt bei Repository- und Ordner-Prüfungen zusätzlich an, in welchen Dateien Token-Shingles am stärksten übereinstimmen. Geht regulär durch das Community-Voting (5 Netto-Stimmen bis zur Live-Schaltung).',
    createdFromChatMessage:
      'Analysiere mögliche visuelle Erweiterungen für Ordner- & Repository-Scans ohne bestehende Tabellen zu verändern.',
    authorKey: 'community-seed',
    authorDisplayName: 'Community-Vorschlag',
    authorDomain: 'community.ai.agent',
    isAdminOrigin: false,
    status: 'voting',
    votesUp: 2,
    votesDown: 0,
    voterKeys: ['seed-voter-1', 'seed-voter-2'],
    quorumTarget: DEFAULT_QUORUM,
    xpAwarded: 60,
    editsHistory: [
      {
        editedAt: now,
        editedBy: 'community.ai.agent',
        note: 'Initial über aAgent Chat ins Community-Voting eingereicht',
        buttonLabel: 'Diff-Heatmap Insight',
        insightTitle: 'Strukturelle Diff-Heatmap für Repository-Scans',
        insightBody:
          'Vorschlag aus dem aAgent Chat: Zeigt bei Repository- und Ordner-Prüfungen zusätzlich an, in welchen Dateien Token-Shingles am stärksten übereinstimmen.',
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  return {
    items: [starterProposal],
    voters: {},
  };
}

async function readGovernanceDb(
  runtimeEnv?: Record<string, unknown>
): Promise<PersistedGovernanceDb> {
  const redisUrl = getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv);
  const redisToken = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv);

  if (redisUrl && redisToken) {
    try {
      const res = await fetch(`${redisUrl.replace(/\/$/, '')}/get/${GOVERNANCE_REDIS_KEY}`, {
        headers: { Authorization: `Bearer ${redisToken}` },
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string | null };
        if (json?.result) {
          const parsed = JSON.parse(json.result) as PersistedGovernanceDb;
          if (Array.isArray(parsed.items)) {
            memoryGovernanceDb = parsed;
            return parsed;
          }
        }
      }
    } catch {
      // Fallback
    }
  }

  if (memoryGovernanceDb) {
    return memoryGovernanceDb;
  }

  try {
    const fs = await import('node:fs/promises');
    const raw = await fs.readFile(GOVERNANCE_TMP_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PersistedGovernanceDb;
    if (Array.isArray(parsed.items)) {
      memoryGovernanceDb = parsed;
      return parsed;
    }
  } catch {
    // Seed below
  }

  const seeded = buildSeedGovernanceDb();
  await writeGovernanceDb(seeded, runtimeEnv);
  return seeded;
}

async function writeGovernanceDb(
  db: PersistedGovernanceDb,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  memoryGovernanceDb = db;
  try {
    const fs = await import('node:fs/promises');
    await fs.writeFile(GOVERNANCE_TMP_PATH, JSON.stringify(db), 'utf8');
  } catch {
    // Serverless without writable tmp
  }

  const redisUrl = getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv);
  const redisToken = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv);
  if (redisUrl && redisToken) {
    try {
      await fetch(`${redisUrl.replace(/\/$/, '')}/set/${GOVERNANCE_REDIS_KEY}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(JSON.stringify(db)),
      });
    } catch {
      // Keep memory
    }
  }
}

function toCatalogState(
  db: PersistedGovernanceDb,
  userKey?: string
): GovernanceCatalogState {
  const liveButtonSites = db.items.filter(
    (item) => item.status === 'live-admin' || item.status === 'approved'
  );
  const votingProposals = db.items.filter((item) => item.status === 'voting');
  return {
    items: db.items,
    liveButtonSites,
    votingProposals,
    voterStats: buildVoterProfile(db, userKey),
  };
}

export async function getGovernanceCatalog(
  userKey?: string,
  runtimeEnv?: Record<string, unknown>
): Promise<GovernanceCatalogState> {
  const db = await readGovernanceDb(runtimeEnv);
  return toCatalogState(db, userKey);
}

export function isAdminAccount(user: AuthUser | null): boolean {
  return Boolean(user && (user.isRfofNetwork || user.role === 'owner'));
}

export async function createButtonSiteOrProposal(
  params: {
    user: AuthUser;
    buttonLabel: string;
    insightTitle: string;
    insightBody: string;
    createdFromChatMessage?: string;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  item: DynamicButtonSiteItem;
  catalog: GovernanceCatalogState;
}> {
  const admin = isAdminAccount(params.user);
  const now = new Date().toISOString();
  const cleanLabel = params.buttonLabel.trim().slice(0, 48);
  const cleanTitle = params.insightTitle.trim().slice(0, 120);
  const cleanBody = params.insightBody.trim().slice(0, 4000);
  if (!cleanLabel || !cleanTitle || !cleanBody) {
    throw Object.assign(new Error('Button-Name, Insight-Titel und Inhalt sind erforderlich.'), {
      statusCode: 400,
    });
  }

  const authorDomain =
    params.user.agentDomain ||
    toAiAgentDomain(
      params.user.username || params.user.displayName,
      params.user.walletAddress,
      admin ? 'admin-agent' : 'user-agent'
    );

  const newItem: DynamicButtonSiteItem = {
    id: `bs-${crypto.randomUUID().slice(0, 10)}`,
    buttonLabel: cleanLabel,
    insightTitle: cleanTitle,
    insightBody: cleanBody,
    ...(params.createdFromChatMessage?.trim()
      ? { createdFromChatMessage: params.createdFromChatMessage.trim().slice(0, 1500) }
      : {}),
    authorKey: params.user.userKey,
    authorDisplayName: params.user.displayName,
    authorDomain,
    isAdminOrigin: admin,
    status: admin ? 'live-admin' : 'voting',
    votesUp: admin ? 1 : 1,
    votesDown: 0,
    voterKeys: [params.user.userKey],
    quorumTarget: DEFAULT_QUORUM,
    xpAwarded: admin ? 100 : 60,
    editsHistory: [
      {
        editedAt: now,
        editedBy: authorDomain,
        note: admin
          ? 'Direkt durch Admin als Live Button-Site & Insight veröffentlicht'
          : 'Über Chat / Center für das Community-Voting eingereicht',
        buttonLabel: cleanLabel,
        insightTitle: cleanTitle,
        insightBody: cleanBody,
      },
    ],
    createdAt: now,
    updatedAt: now,
  };

  let resultCatalog: GovernanceCatalogState | null = null;
  const task = governanceWriteQueue.then(async () => {
    const db = await readGovernanceDb(runtimeEnv);
    const prevRec = db.voters[params.user.userKey] || {
      xp: 0,
      votesCastCount: 0,
      proposalsSubmittedCount: 0,
    };
    db.voters[params.user.userKey] = {
      xp: prevRec.xp + (admin ? 100 : 60),
      votesCastCount: prevRec.votesCastCount,
      proposalsSubmittedCount: prevRec.proposalsSubmittedCount + 1,
    };
    db.items = [newItem, ...db.items].slice(0, 120);
    await writeGovernanceDb(db, runtimeEnv);
    resultCatalog = toCatalogState(db, params.user.userKey);
  });

  governanceWriteQueue = task.catch(() => {});
  await task;

  if (admin) {
    try {
      const inventory = await scanCodebaseInventory();
      await appendDocumentationRevision(
        {
          title: `Neue Admin Button-Site: ${cleanLabel}`,
          summary: `${cleanTitle} — ${cleanBody.slice(0, 320)}${cleanBody.length > 320 ? '…' : ''}`,
          methodologyNote:
            'Direkt aus aAgent Chat / UI durch den Admin als additive Button-Site angehängt; alle vorherigen Buttons & Seiten bleiben unverändert.',
          authorAgent: ADMIN_AGENT_DOMAIN,
          changedFiles: ['src/components/AAgentChatView.tsx', 'src/App.tsx'],
          inventory,
        },
        runtimeEnv
      );
    } catch {
      // Docs append is best-effort
    }
  }

  return {
    item: newItem,
    catalog: resultCatalog || (await getGovernanceCatalog(params.user.userKey, runtimeEnv)),
  };
}

export async function updateAdminButtonSite(
  params: {
    user: AuthUser;
    itemId: string;
    buttonLabel: string;
    insightTitle: string;
    insightBody: string;
    editNote?: string;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  item: DynamicButtonSiteItem;
  catalog: GovernanceCatalogState;
}> {
  if (!isAdminAccount(params.user)) {
    throw Object.assign(
      new Error('Nur der Admin darf veröffentlichte Button-Sites direkt im Interface bearbeiten.'),
      { statusCode: 403 }
    );
  }

  const cleanLabel = params.buttonLabel.trim().slice(0, 48);
  const cleanTitle = params.insightTitle.trim().slice(0, 120);
  const cleanBody = params.insightBody.trim().slice(0, 4000);
  if (!cleanLabel || !cleanTitle || !cleanBody) {
    throw Object.assign(new Error('Button-Name, Titel und Inhalt dürfen nicht leer sein.'), {
      statusCode: 400,
    });
  }

  let updatedItem: DynamicButtonSiteItem | null = null;
  let resultCatalog: GovernanceCatalogState | null = null;

  const task = governanceWriteQueue.then(async () => {
    const db = await readGovernanceDb(runtimeEnv);
    const idx = db.items.findIndex((i) => i.id === params.itemId);
    if (idx === -1) {
      throw Object.assign(new Error('Button-Site wurde nicht gefunden.'), { statusCode: 404 });
    }
    const existing = db.items[idx];
    const now = new Date().toISOString();
    const editEntry: DynamicButtonSiteEdit = {
      editedAt: now,
      editedBy: params.user.agentDomain || ADMIN_AGENT_DOMAIN,
      note: (params.editNote || 'Im Nachhinein über Admin-Interface erweitert').trim().slice(0, 160),
      buttonLabel: cleanLabel,
      insightTitle: cleanTitle,
      insightBody: cleanBody,
    };
    const nextItem: DynamicButtonSiteItem = {
      ...existing,
      buttonLabel: cleanLabel,
      insightTitle: cleanTitle,
      insightBody: cleanBody,
      editsHistory: [...existing.editsHistory, editEntry].slice(-25),
      updatedAt: now,
    };
    db.items[idx] = nextItem;
    await writeGovernanceDb(db, runtimeEnv);
    updatedItem = nextItem;
    resultCatalog = toCatalogState(db, params.user.userKey);
  });

  governanceWriteQueue = task.catch(() => {});
  await task;

  if (!updatedItem) {
    throw Object.assign(new Error('Button-Site konnte nicht aktualisiert werden.'), {
      statusCode: 500,
    });
  }

  return {
    item: updatedItem,
    catalog: resultCatalog || (await getGovernanceCatalog(params.user.userKey, runtimeEnv)),
  };
}

export async function voteOnProposal(
  params: {
    user: AuthUser;
    itemId: string;
    direction: 'up' | 'down';
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  item: DynamicButtonSiteItem;
  justApproved: boolean;
  catalog: GovernanceCatalogState;
}> {
  let updatedItem: DynamicButtonSiteItem | null = null;
  let justApproved = false;
  let resultCatalog: GovernanceCatalogState | null = null;

  const task = governanceWriteQueue.then(async () => {
    const db = await readGovernanceDb(runtimeEnv);
    const idx = db.items.findIndex((i) => i.id === params.itemId);
    if (idx === -1) {
      throw Object.assign(new Error('Voting-Vorschlag wurde nicht gefunden.'), { statusCode: 404 });
    }
    const existing = db.items[idx];
    if (existing.status !== 'voting') {
      throw Object.assign(
        new Error('Für diesen Eintrag läuft aktuell keine offene Abstimmung mehr.'),
        { statusCode: 400 }
      );
    }
    if (existing.voterKeys.includes(params.user.userKey)) {
      throw Object.assign(new Error('Du hast für diesen Vorschlag bereits abgestimmt.'), {
        statusCode: 409,
      });
    }

    const nextUp = existing.votesUp + (params.direction === 'up' ? 1 : 0);
    const nextDown = existing.votesDown + (params.direction === 'down' ? 1 : 0);
    const netScore = nextUp - nextDown;
    const quorumReached = netScore >= existing.quorumTarget;
    const now = new Date().toISOString();

    const nextStatus = quorumReached ? 'approved' : 'voting';
    justApproved = quorumReached;

    const nextItem: DynamicButtonSiteItem = {
      ...existing,
      votesUp: nextUp,
      votesDown: nextDown,
      voterKeys: [...existing.voterKeys, params.user.userKey],
      status: nextStatus,
      xpAwarded: existing.xpAwarded + (quorumReached ? 150 : 25),
      updatedAt: now,
      editsHistory: quorumReached
        ? [
            ...existing.editsHistory,
            {
              editedAt: now,
              editedBy: 'community.voting.quorum',
              note: `Quorum (${existing.quorumTarget} Netto-Stimmen) erreicht — live freigeschaltet`,
              buttonLabel: existing.buttonLabel,
              insightTitle: existing.insightTitle,
              insightBody: existing.insightBody,
            },
          ]
        : existing.editsHistory,
    };

    db.items[idx] = nextItem;

    const voterRec = db.voters[params.user.userKey] || {
      xp: 0,
      votesCastCount: 0,
      proposalsSubmittedCount: 0,
    };
    db.voters[params.user.userKey] = {
      xp: voterRec.xp + 25 + (quorumReached ? 50 : 0),
      votesCastCount: voterRec.votesCastCount + 1,
      proposalsSubmittedCount: voterRec.proposalsSubmittedCount,
    };

    if (quorumReached && existing.authorKey !== params.user.userKey && db.voters[existing.authorKey]) {
      db.voters[existing.authorKey].xp += 150;
    }

    await writeGovernanceDb(db, runtimeEnv);
    updatedItem = nextItem;
    resultCatalog = toCatalogState(db, params.user.userKey);
  });

  governanceWriteQueue = task.catch(() => {});
  await task;

  if (!updatedItem) {
    throw Object.assign(new Error('Abstimmung fehlgeschlagen.'), { statusCode: 500 });
  }

  if (justApproved) {
    try {
      const inventory = await scanCodebaseInventory();
      await appendDocumentationRevision(
        {
          title: `Community-Quorum erreicht: ${(updatedItem as DynamicButtonSiteItem).buttonLabel}`,
          summary: `${(updatedItem as DynamicButtonSiteItem).insightTitle} — Durch Community-Voting mit ${(updatedItem as DynamicButtonSiteItem).votesUp} Pro-Stimmen freigeschaltet.`,
          methodologyNote:
            'Dokumentation erweitert nach erfolgreichem Durchlauf des Community-Votings (Quorum erreicht).',
          authorAgent: (updatedItem as DynamicButtonSiteItem).authorDomain,
          changedFiles: ['core/governanceStore.ts', 'src/components/AgentCenterView.tsx'],
          inventory,
        },
        runtimeEnv
      );
    } catch {
      // Best-effort
    }
  }

  return {
    item: updatedItem,
    justApproved,
    catalog: resultCatalog || (await getGovernanceCatalog(params.user.userKey, runtimeEnv)),
  };
}

export async function decideProposalAsAdmin(
  params: {
    user: AuthUser;
    itemId: string;
    decision: 'approved' | 'rejected';
  },
  runtimeEnv?: Record<string, unknown>
): Promise<{
  item: DynamicButtonSiteItem;
  catalog: GovernanceCatalogState;
}> {
  if (!isAdminAccount(params.user)) {
    throw Object.assign(new Error('Nur der Admin darf Vorschläge direkt entscheiden.'), {
      statusCode: 403,
    });
  }

  let decidedItem: DynamicButtonSiteItem | null = null;
  let resultCatalog: GovernanceCatalogState | null = null;

  const task = governanceWriteQueue.then(async () => {
    const db = await readGovernanceDb(runtimeEnv);
    const idx = db.items.findIndex((i) => i.id === params.itemId);
    if (idx === -1) {
      throw Object.assign(new Error('Vorschlag wurde nicht gefunden.'), { statusCode: 404 });
    }
    const existing = db.items[idx];
    const now = new Date().toISOString();
    const nextItem: DynamicButtonSiteItem = {
      ...existing,
      status: params.decision,
      updatedAt: now,
      editsHistory: [
        ...existing.editsHistory,
        {
          editedAt: now,
          editedBy: params.user.agentDomain || ADMIN_AGENT_DOMAIN,
          note:
            params.decision === 'approved'
              ? 'Vom Admin im Fast-Track freigeschaltet'
              : 'Vom Admin im Review abgelehnt',
          buttonLabel: existing.buttonLabel,
          insightTitle: existing.insightTitle,
          insightBody: existing.insightBody,
        },
      ],
    };
    db.items[idx] = nextItem;
    await writeGovernanceDb(db, runtimeEnv);
    decidedItem = nextItem;
    resultCatalog = toCatalogState(db, params.user.userKey);
  });

  governanceWriteQueue = task.catch(() => {});
  await task;

  if (!decidedItem) {
    throw Object.assign(new Error('Entscheidung fehlgeschlagen.'), { statusCode: 500 });
  }

  return {
    item: decidedItem,
    catalog: resultCatalog || (await getGovernanceCatalog(params.user.userKey, runtimeEnv)),
  };
}
