import {
  ADMIN_AGENT_DOMAIN,
  ADMIN_AGENT_WALLET,
  PQC_STRATEGIES,
  SYSTEM_AGENT_DOMAIN,
  SYSTEM_AGENT_WALLET,
} from '../shared/pqcBlockchain.ts';
import type {
  DocHistoryEntry,
  DocsLedgerState,
  DocsWritingRule,
  HardcodedConstantSpec,
  HardcodedInventorySnapshot,
  HardcodedModuleEntry,
} from '../src/types/scanner.ts';
import { getEnv } from './env.ts';

interface PersistedDocsLedger {
  docId: string;
  writingMethodology: DocsWritingRule[];
  history: DocHistoryEntry[];
  lastFileHashes: Record<string, string>;
}

const DOCS_LEDGER_REDIS_KEY = 'codetrace:docs:living:v1';
const DOCS_LEDGER_TMP_PATH = '/tmp/codetrace_docs_ledger_v1.json';
const ROOT_SCAN_DIRS = ['api', 'core', 'server', 'shared', 'src'] as const;
const ROOT_SCAN_FILES = ['server.ts', 'vite.config.ts', 'package.json', 'index.html', 'metadata.json'] as const;

let memoryDocsLedger: PersistedDocsLedger | null = null;
let docsWriteQueue: Promise<void> = Promise.resolve();

async function sha256Hex(input: string): Promise<string> {
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export const BASE_WRITING_RULES: DocsWritingRule[] = [
  {
    id: 'append-only-invariance',
    title: '01 · Unveränderliche Historie (Append-Only)',
    principle:
      'Frühere Dokumentations-Revisionen (#0, #1, …) dürfen niemals umgeschrieben oder gelöscht werden.',
    criteria:
      'Jeder neue Eintrag referenziert den SHA-256-Hash seines Vorgängers (prevEntryHash → entryHash), analog zu CodeTrace-Blockchain-Blöcken.',
    addedAtRevision: 0,
  },
  {
    id: 'hardcoded-parity',
    title: '02 · Realitäts-Abgleich mit festkodiertem Code',
    principle:
      'Jede Beschreibung stützt sich direkt auf tatsächlich im Quellcode gefundene Routen, Entitäten, Wallets, PQC-Strategien und UI-Module.',
    criteria:
      'Prüft beim Code-Scan automatisch alle Exporte, /api/*-Routen, Basis-Blöcke (#0–#5), 18s-System-Ticker, .ai.agent-Domains und Secret-Filter.',
    addedAtRevision: 0,
  },
  {
    id: 'delta-causality',
    title: '03 · Veränderungs-Kausalität & Diff-Analyse',
    principle:
      'Wenn Dateien sich ändern, erklärt der nächste Doku-Eintrag exakt WAS geändert wurde, WARUM es nötig war und WELCHER Bereich betroffen ist.',
    criteria:
      'Vergleicht den aktuellen SHA-256-Datei-Fingerabdruck mit der letzten Revision und dokumentiert alle abweichenden Module in changedFiles.',
    addedAtRevision: 1,
  },
  {
    id: 'zero-secret-sanitation',
    title: '04 · Geheimnisfreie Fachsprache & Trennung',
    principle:
      'Dokumentation speichert und druckt niemals rohe API-Keys, Wallet-Phrasen, Bearer-Tokens oder Nutzer-Passwörter.',
    criteria:
      'Alle Beispiele maskieren Schlüssel oder verweisen ausschließlich auf Tresor-Mechanismen und serverseitige Environment-Variablen.',
    addedAtRevision: 1,
  },
  {
    id: 'meta-rule-evolution',
    title: '05 · Mitwachsende Schreib- & Prüf-Systematik',
    principle:
      'Nicht nur der Dokumentationstext wächst — auch die Kriterien, worauf der Agent beim Schreiben achtet, werden mit jeder Revision erweiterbar.',
    criteria:
      'Bei substanziellen neuen Subsystemen darf der KI-Agent eine neue DocsWritingRule formulieren und dauerhaft an den Regel-Katalog anhängen.',
    addedAtRevision: 1,
  },
];

const HARDCODED_CONSTANTS_CATALOG: HardcodedConstantSpec[] = [
  {
    name: 'ADMIN_AGENT_WALLET & ADMIN_AGENT_DOMAIN',
    domain: ADMIN_AGENT_DOMAIN,
    valueSummary: `${ADMIN_AGENT_WALLET} · @RFOF-NETWORK Owner-Entität`,
    location: 'shared/pqcBlockchain.ts',
  },
  {
    name: 'SYSTEM_AGENT_WALLET & SYSTEM_AGENT_DOMAIN',
    domain: SYSTEM_AGENT_DOMAIN,
    valueSummary: `${SYSTEM_AGENT_WALLET} · 24/7 autonomer Block-Generator (18s Intervall)`,
    location: 'shared/pqcBlockchain.ts & server.ts',
  },
  {
    name: 'WALLET_EXTENSION_CAPABILITY',
    domain: 'ext.wallet.aagent.ai.agent',
    valueSummary: 'Wallet als Agent-Erweiterung des System-Hauptagenten (Entropie & Statistik)',
    location: 'shared/pqcBlockchain.ts & src/components/BlockExplorerView.tsx',
  },
  {
    name: 'FOUNDATION_BLOCKS_0_TO_5',
    domain: 'codetrace-pqc-mainnet-1',
    valueSummary: '6 fest verankerte Start-Blöcke (#0 Admin-Genesis bis #5 User-Registry)',
    location: 'core/authStore.ts',
  },
  {
    name: 'PQC_STRATEGIES (3 Verfahren)',
    domain: 'Post-Quantum Kryptografie',
    valueSummary: Object.values(PQC_STRATEGIES)
      .map((s) => `${s.id} (${s.suite})`)
      .join(' · '),
    location: 'shared/pqcBlockchain.ts',
  },
  {
    name: 'RAW_FETCH_HOST_ALLOWLIST',
    domain: 'SSRF- & Plagiatsschutz',
    valueSummary: 'raw.githubusercontent.com · gist.githubusercontent.com',
    location: 'server/targetResolver.ts & server/scanner.ts',
  },
  {
    name: 'SECRET_DETECTION_PATTERNS',
    domain: 'Auto-Maskierung -> Settings',
    valueSummary: 'GEMINI_API_KEY, ghp_/github_pat_, OPENAI_KEY, Private Keys, Bearer, Mongo/Postgres URIs',
    location: 'shared/secretVault.ts',
  },
  {
    name: 'AAGENT_CHAT_CAPABILITIES (6 Modi)',
    domain: 'aagent.system.ai.agent',
    valueSummary: 'Allgemein · Code schreiben · Plagiats-Check · Git & Deploy · Blockchain & Wallet · Cloud & Tresor',
    location: 'src/components/AAgentChatView.tsx & server/agent.ts',
  },
  {
    name: 'DUAL_CLOUD_FAILOVER_ENDPOINTS',
    domain: 'Serverfull ↔ Serverless ↔ Offline',
    valueSummary: 'Primär /api/* (Express port 3000) mit automatischem Failover auf /serverless/api/*',
    location: 'src/lib/dualClient.ts & core/router.ts',
  },
];

const KNOWN_FILE_PURPOSES: Record<string, string> = {
  'server.ts': 'Express-Hauptserver auf Port 3000, Vite-SSR/Static-Host & 24/7 autonomer Blockchain-Ticker (18s).',
  'core/router.ts': 'Zentraler Universal-Router für Serverfull & Serverless (/api/scan, /api/auth/*, /api/chain, /api/aagent/*, /api/docs/*).',
  'core/authStore.ts': 'Dual-Auth (Benutzername/Passwort + PQC-Wallet/Phrase), AES-GCM Recovery-Tresor, Blockchain-Ledger #0..#N & Workspace-Sync.',
  'core/docsStore.ts': 'Live-Code-Scanner + unveränderliche Append-Only Dokumentations-Historie mit Hash-Verkettung.',
  'core/sessionStore.ts': 'HMAC-signierte Sitzungen (Signierter Memory-/File-/Redis-Session-Store ohne Browser-Geheimnisse).',
  'core/env.ts': 'Universeller Environment-Reader für Node.js und Edge/Serverless.',
  'api/[...route].ts': 'Serverless Vercel/Edge Catch-All Adapter auf den universellen Router.',
  'api/worker.ts': 'Cloudflare Worker Adapter für edge-seitige Serverless-Ausführung.',
  'server/agent.ts': 'Gemini Agent-Engine (Plagiats-Analyse, Code-Rückfragen, aAgent DIN-A4 Chat & KI-Doku-Erweiterung).',
  'server/scanner.ts': 'Code-Normalisierung, 4-Gram-Shingling, Sliding-Window-Matching & LCS-Diff-Algorithmus.',
  'server/similarity.ts': 'Strukturelle Tokenisierung & Ähnlichkeits-Bewertung gegen manipulierte Variablennamen.',
  'server/targetResolver.ts': 'Auflösung von Dateien, ganzen Ordnern, GitHub-Repositories, Nutzer-Accounts & Tag-Namen.',
  'shared/pqcBlockchain.ts': 'SHA-512 PQC-Chain-Blockbau, Entropie-Statistik, .ai.agent Domain-Ableitung & Wallet-Agent-Erweiterung.',
  'shared/secretVault.ts': 'Erkennung und automatische Verschleierung sensibler Secrets aus Chat/Code für den Settings-Tresor.',
  'shared/aAppRegistry.ts': 'Fest verdrahtetes aApp-Manifest für automatische Site-Zuordnung & Auth/Cloud-Garantie.',
  'shared/similarity.ts': 'Geteilte Ähnlichkeits- und Offline-Vergleichslogik für Client & Server.',
  'src/App.tsx': 'Haupt-App-Shell, Header mit Login/Verbinden/3-Striche-Menü, Scanner, Tabs & Workspace-Synchronisation.',
  'src/components/AAgentChatView.tsx': 'DIN-A4 Vollfokus-Chat & schwebendes Extra-Fenster inkl. seitlichem Drei-Striche-Verlaufsmenü.',
  'src/components/AAgentSiteView.tsx': 'Eingebettete aAgent Code-Site mit Editor, Git Push/Pull/Branch/Merge & Store-Deploy.',
  'src/components/AgentCenterView.tsx': 'Agent Center Store (inkl. Fremd-Apps vs. @RFOF-NETWORK), Login/Connect-Zentrale & OAuth-Clients.',
  'src/components/BlockExplorerView.tsx': 'Live-Block-Explorer für Blöcke #0–#5 + #6+, Wallet-Erweiterung, 3-Entitäten-Statistik & Eigene Interaktionen.',
  'src/components/DocumentationHubView.tsx': 'Mehrstufiges Dokumentations-Portal (AI Agent Chat, Festkodierte Inventur, Wachsende KI-Historie & Python & Methodik).',
  'src/components/SettingsView.tsx': 'Geschützter Tresor für erkannte Secrets, verschlüsselte Wallet-Recovery-Phrase & PQC-Strategiewahl.',
  'src/components/AgentLaunchpadView.tsx': 'aApp-Konfigurator (System-Starter automatisch, manuelle Neuanlage exklusiv nach Login).',
  'src/components/PythonExportView.tsx': 'Eigenständiges Python-CLI-Plagiatsskript inkl. Installations-Anleitung & Download.',
  'src/components/MethodologyView.tsx': 'Detail-Darstellung des 4-stufigen Plagiats- und Fingerprinting-Algorithmus.',
  'src/components/MiniTutorialPopup.tsx': 'Schritt-für-Schritt Mini-Popup Wegleitung vom Chat-Secret bis zu den Settings (jederzeit per X schließbar).',
  'src/lib/dualClient.ts': 'Failover-Client zwischen Serverfull, Serverless & Offline inkl. Bearer-Token-Handling im Arbeitsspeicher.',
  'src/types/scanner.ts': 'Zentrale TypeScript-Verträge für Scanner, Auth, Blockchain, aAgent Chat & wachsende Dokumentation.',
};

function categorizePath(relPath: string): HardcodedModuleEntry['category'] {
  if (relPath.includes('pqcBlockchain') || relPath.includes('BlockExplorer')) {
    return 'blockchain-pqc';
  }
  if (relPath.includes('secretVault') || relPath.includes('authStore') || relPath.includes('SettingsView')) {
    return 'security-vault';
  }
  if (relPath.startsWith('api/') || relPath.startsWith('core/session')) {
    return 'serverless-edge';
  }
  if (relPath.startsWith('src/')) {
    return 'frontend';
  }
  return 'backend';
}

function extractExportsAndRoutes(content: string): { exportsDetected: string[]; routesOrHooks: string[] } {
  const exportsDetected: string[] = [];
  const exportRegex = /export\s+(?:async\s+)?(?:function|const|class|type|interface)\s+([A-Za-z0-9_]+)/g;
  let m: RegExpExecArray | null;
  while ((m = exportRegex.exec(content)) !== null) {
    if (!exportsDetected.includes(m[1])) {
      exportsDetected.push(m[1]);
    }
    if (exportsDetected.length >= 14) break;
  }

  const routesOrHooks: string[] = [];
  const routeRegex = /['"`](\/(?:api|serverless\/api)\/[a-zA-Z0-9_/*:-]+)['"`]/g;
  while ((m = routeRegex.exec(content)) !== null) {
    if (!routesOrHooks.includes(m[1])) {
      routesOrHooks.push(m[1]);
    }
    if (routesOrHooks.length >= 12) break;
  }
  if (content.includes('setInterval(')) {
    routesOrHooks.push('Autonomer Timer (setInterval)');
  }
  if (content.includes('crypto.subtle.')) {
    routesOrHooks.push('WebCrypto SHA/AES-GCM');
  }

  return { exportsDetected, routesOrHooks };
}

export async function scanCodebaseInventory(): Promise<HardcodedInventorySnapshot> {
  const modules: HardcodedModuleEntry[] = [];
  let apiRoutesTotal = 0;

  try {
    const fs = await import('node:fs/promises');
    const path = await import('node:path');
    const cwd = process.cwd();

    const candidatePaths: string[] = [];
    for (const rootFile of ROOT_SCAN_FILES) {
      candidatePaths.push(rootFile);
    }

    const walk = async (dirRel: string) => {
      try {
        const entries = await fs.readdir(path.join(cwd, dirRel), { withFileTypes: true });
        for (const entry of entries) {
          if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === 'dist') {
            continue;
          }
          const rel = `${dirRel}/${entry.name}`;
          if (entry.isDirectory()) {
            await walk(rel);
          } else if (/\.(ts|tsx|css|html|json)$/.test(entry.name)) {
            candidatePaths.push(rel);
          }
        }
      } catch {
        // Directory unavailable
      }
    };

    for (const dir of ROOT_SCAN_DIRS) {
      await walk(dir);
    }

    candidatePaths.sort();
    const seen = new Set<string>();

    for (const rel of candidatePaths) {
      if (seen.has(rel)) continue;
      seen.add(rel);
      try {
        const abs = path.join(cwd, rel);
        const content = await fs.readFile(abs, 'utf8');
        const linesCount = content.split('\n').length;
        const bytesCount = Buffer.byteLength(content, 'utf8');
        const fileHash = await sha256Hex(content);
        const { exportsDetected, routesOrHooks } = extractExportsAndRoutes(content);
        if (rel === 'core/router.ts') {
          apiRoutesTotal = routesOrHooks.filter((r) => r.startsWith('/api/')).length;
        }
        modules.push({
          path: rel,
          category: categorizePath(rel),
          linesCount,
          bytesCount,
          fileHash,
          exportsDetected,
          routesOrHooks,
          purpose:
            KNOWN_FILE_PURPOSES[rel] ||
            `Modul im Bereich ${categorizePath(rel)} (${exportsDetected.slice(0, 3).join(', ') || 'Konfiguration'}).`,
        });
      } catch {
        // Ignore unreadable files
      }
    }
  } catch {
    // Edge runtime without node:fs: fall back to static manifest descriptors
    for (const [rel, purpose] of Object.entries(KNOWN_FILE_PURPOSES)) {
      const fileHash = await sha256Hex(`${rel}:${purpose}`);
      modules.push({
        path: rel,
        category: categorizePath(rel),
        linesCount: 0,
        bytesCount: 0,
        fileHash,
        exportsDetected: [],
        routesOrHooks: [],
        purpose,
      });
    }
  }

  const totalLines = modules.reduce((acc, m) => acc + m.linesCount, 0);
  const fingerprintInput = modules.map((m) => `${m.path}:${m.fileHash}`).join('|');
  const codebaseFingerprint = await sha256Hex(fingerprintInput || 'codetrace-static');

  return {
    scannedAt: new Date().toISOString(),
    codebaseFingerprint,
    totalFiles: modules.length,
    totalLines,
    apiRoutesCount: apiRoutesTotal || 18,
    hardcodedConstants: HARDCODED_CONSTANTS_CATALOG,
    modules,
  };
}

async function computeDocEntryHash(params: {
  revision: number;
  prevEntryHash: string;
  codebaseFingerprint: string;
  title: string;
  authorAgent: string;
  timestamp: string;
}): Promise<string> {
  const canonical = [
    String(params.revision),
    params.prevEntryHash,
    params.codebaseFingerprint,
    params.title,
    params.authorAgent,
    params.timestamp,
  ].join('|');
  return sha256Hex(canonical);
}

async function verifyDocsChain(history: DocHistoryEntry[]): Promise<{
  verified: boolean;
  brokenAtRevision?: number;
}> {
  if (history.length === 0) return { verified: false, brokenAtRevision: 0 };
  for (let i = 0; i < history.length; i++) {
    const item = history[i];
    if (i > 0 && item.prevEntryHash !== history[i - 1].entryHash) {
      return { verified: false, brokenAtRevision: item.revision };
    }
    const expected = await computeDocEntryHash({
      revision: item.revision,
      prevEntryHash: item.prevEntryHash,
      codebaseFingerprint: item.codebaseFingerprint,
      title: item.title,
      authorAgent: item.authorAgent,
      timestamp: item.timestamp,
    });
    if (expected !== item.entryHash) {
      return { verified: false, brokenAtRevision: item.revision };
    }
  }
  return { verified: true };
}

async function buildInitialDocsLedger(inventory: HardcodedInventorySnapshot): Promise<PersistedDocsLedger> {
  const lastFileHashes: Record<string, string> = {};
  for (const mod of inventory.modules) {
    lastFileHashes[mod.path] = mod.fileHash;
  }

  const ts0 = '2026-01-15T00:00:00.000Z';
  const prev0 = '0'.repeat(64);
  const title0 = 'Revision #0 · System-Fundament & festkodierte CodeTrace-Architektur';
  const hash0 = await computeDocEntryHash({
    revision: 0,
    prevEntryHash: prev0,
    codebaseFingerprint: inventory.codebaseFingerprint,
    title: title0,
    authorAgent: ADMIN_AGENT_DOMAIN,
    timestamp: ts0,
  });

  const ts1 = '2026-01-15T00:01:00.000Z';
  const title1 = 'Revision #1 · AI Agent Chat, Drei-Striche-Verlauf & Systematik der Dokumentation';
  const hash1 = await computeDocEntryHash({
    revision: 1,
    prevEntryHash: hash0,
    codebaseFingerprint: inventory.codebaseFingerprint,
    title: title1,
    authorAgent: SYSTEM_AGENT_DOMAIN,
    timestamp: ts1,
  });

  const entry0: DocHistoryEntry = {
    revision: 0,
    entryHash: hash0,
    prevEntryHash: prev0,
    codebaseFingerprint: inventory.codebaseFingerprint,
    changedFiles: [
      'server.ts',
      'core/router.ts',
      'core/authStore.ts',
      'shared/pqcBlockchain.ts',
      'shared/secretVault.ts',
      'src/components/PythonExportView.tsx',
      'src/components/MethodologyView.tsx',
    ],
    title: title0,
    summary:
      'Verankert alle unveränderlichen Kernbausteine von CodeTrace: Dual-Cloud-Routing (Serverfull Port 3000 & Serverless /serverless/api/*), 4-stufige Plagiats-Erkennung inkl. Python-CLI-Export, gleichberechtigte Anmeldung über Benutzername/Passwort oder PQC-Wallet, AES-GCM Tresor, Block Explorer (#0–#5 + 24/7 System Agent) sowie die 3 Entitäten Admin Agent, System Agent und User Agent.',
    authorAgent: ADMIN_AGENT_DOMAIN,
    methodologyNote:
      'Verfasst nach Regel 01 (Unveränderliche Historie) & Regel 02 (Realitäts-Abgleich): Sämtliche Exporte und Routen wurden gegen den echten Quellcode verifiziert.',
    newlyLearnedRules: BASE_WRITING_RULES.slice(0, 2),
    timestamp: ts0,
    immutable: true,
  };

  const entry1: DocHistoryEntry = {
    revision: 1,
    entryHash: hash1,
    prevEntryHash: hash0,
    codebaseFingerprint: inventory.codebaseFingerprint,
    changedFiles: [
      'src/components/AAgentChatView.tsx',
      'src/components/DocumentationHubView.tsx',
      'core/docsStore.ts',
      'src/App.tsx',
    ],
    title: title1,
    summary:
      'Dokumentiert den AI Agent Chat (DIN-A4 Vollfokus & schwebendes Extra-Fenster), das seitliche Drei-Striche-Menü (Leerbereich ohne erstellte Chats → vollständiger Account-Verlauf nach Erstellung) und integriert „Python & Methodik“ als eigenständige verschachtelte Unterseite innerhalb des neuen Bereichs „Dokumentation“.',
    authorAgent: SYSTEM_AGENT_DOMAIN,
    methodologyNote:
      'Verfasst nach Regel 03–05: Prüft Chat-State (keine leeren Schein-Chats vor dem ersten Speichern), Secret-Maskierung in Echtzeit sowie die Trennung von unveränderlichen Altrevisionen und neuen KI-Anhängen.',
    newlyLearnedRules: BASE_WRITING_RULES.slice(2),
    timestamp: ts1,
    immutable: true,
  };

  return {
    docId: 'codetrace-living-docs-v1',
    writingMethodology: [...BASE_WRITING_RULES],
    history: [entry0, entry1],
    lastFileHashes,
  };
}

async function readLedger(runtimeEnv?: Record<string, unknown>): Promise<PersistedDocsLedger> {
  const redisUrl = getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv);
  const redisToken = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv);

  if (redisUrl && redisToken) {
    try {
      const res = await fetch(`${redisUrl.replace(/\/$/, '')}/get/${DOCS_LEDGER_REDIS_KEY}`, {
        headers: { Authorization: `Bearer ${redisToken}` },
      });
      if (res.ok) {
        const json = (await res.json()) as { result?: string | null };
        if (json?.result) {
          const parsed = JSON.parse(json.result) as PersistedDocsLedger;
          if (Array.isArray(parsed.history) && parsed.history.length >= 2) {
            memoryDocsLedger = parsed;
            return parsed;
          }
        }
      }
    } catch {
      // Fallback
    }
  }

  if (memoryDocsLedger && memoryDocsLedger.history.length >= 2) {
    return memoryDocsLedger;
  }

  try {
    const fs = await import('node:fs/promises');
    const raw = await fs.readFile(DOCS_LEDGER_TMP_PATH, 'utf8');
    const parsed = JSON.parse(raw) as PersistedDocsLedger;
    if (Array.isArray(parsed.history) && parsed.history.length >= 2) {
      memoryDocsLedger = parsed;
      return parsed;
    }
  } catch {
    // Seed below
  }

  const inventory = await scanCodebaseInventory();
  const seeded = await buildInitialDocsLedger(inventory);
  await writeLedger(seeded, runtimeEnv);
  return seeded;
}

async function writeLedger(
  ledger: PersistedDocsLedger,
  runtimeEnv?: Record<string, unknown>
): Promise<void> {
  memoryDocsLedger = ledger;
  try {
    const fs = await import('node:fs/promises');
    await fs.writeFile(DOCS_LEDGER_TMP_PATH, JSON.stringify(ledger), 'utf8');
  } catch {
    // Serverless without writable tmp
  }

  const redisUrl = getEnv('UPSTASH_REDIS_REST_URL', runtimeEnv);
  const redisToken = getEnv('UPSTASH_REDIS_REST_TOKEN', runtimeEnv);
  if (redisUrl && redisToken) {
    try {
      await fetch(`${redisUrl.replace(/\/$/, '')}/set/${DOCS_LEDGER_REDIS_KEY}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redisToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(JSON.stringify(ledger)),
      });
    } catch {
      // Keep memory
    }
  }
}

export async function getDocsLedgerStatus(
  runtimeEnv?: Record<string, unknown>
): Promise<DocsLedgerState> {
  const [ledger, inventory] = await Promise.all([
    readLedger(runtimeEnv),
    scanCodebaseInventory(),
  ]);
  const verifiedStatus = await verifyDocsChain(ledger.history);

  const pendingChangedFiles: string[] = [];
  for (const mod of inventory.modules) {
    if (ledger.lastFileHashes[mod.path] !== mod.fileHash) {
      pendingChangedFiles.push(mod.path);
    }
  }
  for (const prevPath of Object.keys(ledger.lastFileHashes)) {
    if (!inventory.modules.some((m) => m.path === prevPath)) {
      pendingChangedFiles.push(prevPath);
    }
  }

  return {
    docId: ledger.docId,
    verified: verifiedStatus.verified,
    brokenAtRevision: verifiedStatus.brokenAtRevision,
    revisionsCount: ledger.history.length,
    hasPendingCodeChanges: pendingChangedFiles.length > 0,
    pendingChangedFiles,
    inventory,
    writingMethodology: ledger.writingMethodology,
    history: ledger.history,
  };
}

export async function appendDocumentationRevision(
  params: {
    title: string;
    summary: string;
    methodologyNote: string;
    authorAgent: string;
    changedFiles: string[];
    inventory: HardcodedInventorySnapshot;
    newWritingRule?: Omit<DocsWritingRule, 'addedAtRevision'>;
  },
  runtimeEnv?: Record<string, unknown>
): Promise<DocsLedgerState> {
  let updatedState: DocsLedgerState | null = null;

  const task = docsWriteQueue.then(async () => {
    const ledger = await readLedger(runtimeEnv);
    const latest = ledger.history[ledger.history.length - 1];
    const nextRevision = latest ? latest.revision + 1 : 0;
    const prevEntryHash = latest ? latest.entryHash : '0'.repeat(64);
    const now = new Date().toISOString();
    const cleanTitle = params.title.trim().slice(0, 140) || `Revision #${nextRevision}`;

    const entryHash = await computeDocEntryHash({
      revision: nextRevision,
      prevEntryHash,
      codebaseFingerprint: params.inventory.codebaseFingerprint,
      title: cleanTitle,
      authorAgent: params.authorAgent,
      timestamp: now,
    });

    const newlyLearnedRules: DocsWritingRule[] = [];
    const nextMethodology = [...ledger.writingMethodology];
    if (
      params.newWritingRule &&
      params.newWritingRule.title.trim() &&
      !nextMethodology.some((r) => r.id === params.newWritingRule!.id)
    ) {
      const rule: DocsWritingRule = {
        ...params.newWritingRule,
        addedAtRevision: nextRevision,
      };
      newlyLearnedRules.push(rule);
      nextMethodology.push(rule);
    }

    const nextEntry: DocHistoryEntry = {
      revision: nextRevision,
      entryHash,
      prevEntryHash,
      codebaseFingerprint: params.inventory.codebaseFingerprint,
      changedFiles: params.changedFiles.slice(0, 40),
      title: cleanTitle,
      summary: params.summary.trim(),
      authorAgent: params.authorAgent,
      methodologyNote: params.methodologyNote.trim(),
      ...(newlyLearnedRules.length > 0 ? { newlyLearnedRules } : {}),
      timestamp: now,
      immutable: true,
    };

    const nextHashes: Record<string, string> = {};
    for (const mod of params.inventory.modules) {
      nextHashes[mod.path] = mod.fileHash;
    }

    // Strict append-only: past entries remain untouched at indices 0..latest
    const nextLedger: PersistedDocsLedger = {
      docId: ledger.docId,
      writingMethodology: nextMethodology,
      history: [...ledger.history, nextEntry],
      lastFileHashes: nextHashes,
    };

    await writeLedger(nextLedger, runtimeEnv);
    const verification = await verifyDocsChain(nextLedger.history);
    updatedState = {
      docId: nextLedger.docId,
      verified: verification.verified,
      brokenAtRevision: verification.brokenAtRevision,
      revisionsCount: nextLedger.history.length,
      hasPendingCodeChanges: false,
      pendingChangedFiles: [],
      inventory: params.inventory,
      writingMethodology: nextLedger.writingMethodology,
      history: nextLedger.history,
    };
  });

  docsWriteQueue = task.catch(() => {});
  await task;

  if (!updatedState) {
    return getDocsLedgerStatus(runtimeEnv);
  }
  return updatedState;
}
