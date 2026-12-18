import { useEffect, useMemo, useState } from 'react';
import {
  Blocks,
  BookOpen,
  Code2,
  Cpu,
  FileCode2,
  History,
  Lock,
  MessageSquare,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Terminal,
} from 'lucide-react';
import { expandDocsLedgerRemote, fetchDocsLedger, type DualBackendConfig, type RuntimeTarget } from '../lib/dualClient';
import type { DocsLedgerState, HardcodedModuleEntry } from '../types/scanner';
import { MethodologyView } from './MethodologyView';
import { PythonExportView } from './PythonExportView';

export type DocsMainPageId =
  | 'chat'
  | 'codebase'
  | 'living-history'
  | 'python-methodology';

export type DocsPythonSubTab = 'python' | 'methodology';

interface DocumentationHubViewProps {
  initialMainPage?: DocsMainPageId;
  pythonSubTab: DocsPythonSubTab;
  onChangePythonSubTab: (sub: DocsPythonSubTab) => void;
  backendConfig: DualBackendConfig;
  onRuntimeUpdate: (runtime: RuntimeTarget) => void;
  onOpenAAgentChat: () => void;
  onOpenAAgentChatWindow: () => void;
  onAnchorDocsAudit?: (summary: string) => Promise<void>;
}

export function DocumentationHubView({
  initialMainPage = 'chat',
  pythonSubTab,
  onChangePythonSubTab,
  backendConfig,
  onRuntimeUpdate,
  onOpenAAgentChat,
  onOpenAAgentChatWindow,
  onAnchorDocsAudit,
}: DocumentationHubViewProps) {
  const [mainPage, setMainPage] = useState<DocsMainPageId>(initialMainPage);
  const [chatSubPage, setChatSubPage] = useState<'overview' | 'menu' | 'modes' | 'security'>('overview');
  const [codeSubPage, setCodeSubPage] = useState<'constants' | 'frontend' | 'backend' | 'pqc-vault'>('constants');
  const [historySubPage, setHistorySubPage] = useState<'timeline' | 'methodology' | 'expand'>('timeline');

  const [docsLedger, setDocsLedger] = useState<DocsLedgerState | null>(null);
  const [loading, setLoading] = useState(true);
  const [expanding, setExpanding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [focusTopic, setFocusTopic] = useState('');
  const [expandNotice, setExpandNotice] = useState<string | null>(null);
  const [moduleSearch, setModuleSearch] = useState('');

  useEffect(() => {
    setMainPage(initialMainPage);
  }, [initialMainPage]);

  const loadLedger = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchDocsLedger(backendConfig);
      setDocsLedger(res.docs);
      onRuntimeUpdate(res.runtime);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Dokumentation konnte nicht geladen werden.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLedger();
  }, []);

  const handleExpandDocs = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (expanding) return;
    setExpanding(true);
    setError(null);
    setExpandNotice(null);
    try {
      const res = await expandDocsLedgerRemote(focusTopic, backendConfig);
      setDocsLedger(res.docs);
      onRuntimeUpdate(res.runtime);
      const latest = res.docs.history[res.docs.history.length - 1];
      if (onAnchorDocsAudit && latest) {
        try {
          await onAnchorDocsAudit(
            `Doku Revision #${latest.revision}: ${latest.title} (${res.docs.inventory.codebaseFingerprint.slice(0, 12)})`
          );
        } catch {
          // Chain audit is optional for guests
        }
      }
      setExpandNotice(
        `Revision #${latest?.revision ?? res.docs.revisionsCount - 1} unveränderlich angehängt (${
          res.usedGemini ? 'KI-Codeanalyse' : 'Deterministischer Code-Scanner'
        }). Alle früheren Einträge blieben identisch.`
      );
      setFocusTopic('');
      setHistorySubPage('timeline');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erweiterung fehlgeschlagen.');
    } finally {
      setExpanding(false);
    }
  };

  const filteredModules = useMemo(() => {
    if (!docsLedger) return [];
    const q = moduleSearch.trim().toLowerCase();
    const bySub = (mod: HardcodedModuleEntry) => {
      if (codeSubPage === 'frontend') return mod.category === 'frontend';
      if (codeSubPage === 'backend')
        return mod.category === 'backend' || mod.category === 'serverless-edge';
      if (codeSubPage === 'pqc-vault')
        return mod.category === 'blockchain-pqc' || mod.category === 'security-vault';
      return true;
    };
    return docsLedger.inventory.modules.filter((mod) => {
      if (!bySub(mod)) return false;
      if (!q) return true;
      return (
        mod.path.toLowerCase().includes(q) ||
        mod.purpose.toLowerCase().includes(q) ||
        mod.exportsDetected.some((ex) => ex.toLowerCase().includes(q)) ||
        mod.routesOrHooks.some((rt) => rt.toLowerCase().includes(q)) ||
        mod.fileHash.toLowerCase().includes(q)
      );
    });
  }, [docsLedger, codeSubPage, moduleSearch]);

  return (
    <div className="space-y-6">
      {/* Top Documentation Header & Live Integrity Readout */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-3xl space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
            <span>CodeTrace · Wachsende Architektur- &amp; System-Dokumentation</span>
            {docsLedger && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className={
                    docsLedger.verified ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'
                  }
                >
                  {docsLedger.verified ? 'Hash-Kette verifiziert' : 'Integritätsprüfung offen'}
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Dokumentation
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Zentrale Wissensbasis mit mehreren verschachtelten Seiten: vollständige Erklärung des AI Agent Chats, Live-Inventur aller festkodierten Module, unveränderliche Append-Only Doku-Historie sowie Python-Skript &amp; Methodik.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 shrink-0">
          {docsLedger && (
            <div className="flex items-center gap-4 border border-slate-200 rounded-lg px-3.5 py-2 bg-slate-50/70 tabular-nums">
              <div>
                <div className="text-[11px] text-slate-500">Revisionen</div>
                <div className="font-semibold text-slate-900">{docsLedger.revisionsCount}</div>
              </div>
              <div className="h-6 w-px bg-slate-200" />
              <div>
                <div className="text-[11px] text-slate-500">Module</div>
                <div className="font-semibold text-slate-900">
                  {docsLedger.inventory.totalFiles}
                </div>
              </div>
              <div className="h-6 w-px bg-slate-200" />
              <div>
                <div className="text-[11px] text-slate-500">Codezeilen</div>
                <div className="font-semibold text-slate-900">
                  {docsLedger.inventory.totalLines.toLocaleString('de-DE')}
                </div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => void loadLedger()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Codebasis neu scannen</span>
          </button>
        </div>
      </div>

      {/* Level-1 Documentation Pages Selector */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {[
          { id: 'chat' as const, label: 'AI Agent Chat', icon: MessageSquare },
          { id: 'codebase' as const, label: 'Festkodierte Code-Inventur', icon: Code2 },
          { id: 'living-history' as const, label: 'Wachsende KI-Historie', icon: History },
          { id: 'python-methodology' as const, label: 'Python & Methodik', icon: Terminal },
        ].map((item) => {
          const Icon = item.icon;
          const active = mainPage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setMainPage(item.id)}
              className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                active
                  ? 'bg-slate-900 border-slate-900 text-white'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {error && (
        <div className="px-4 py-3 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* PAGE 1: AI AGENT CHAT DOCUMENTATION */}
      {mainPage === 'chat' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {[
                { id: 'overview' as const, label: 'Ansichten & Aufbau' },
                { id: 'menu' as const, label: 'Drei-Striche-Menü & Verlauf' },
                { id: 'modes' as const, label: '6 Modi & Fähigkeiten' },
                { id: 'security' as const, label: 'Sicherheit & Blockchain' },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setChatSubPage(sub.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    chatSubPage === sub.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenAAgentChat}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
              >
                DIN-A4 Chat öffnen
              </button>
              <button
                type="button"
                onClick={onOpenAAgentChatWindow}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Als Extra-Fenster starten
              </button>
            </div>
          </div>

          {chatSubPage === 'overview' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
                <div className="text-xs font-medium text-slate-500">01 · Ganzbildschirm-Fokus</div>
                <h2 className="text-lg font-semibold text-slate-900">
                  DIN-A4 Vollfokus-Ansicht (794 px)
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Der AI Agent Chat öffnet ein zentriertes DIN-A4-Blatt ohne Navigationstrubel der Hauptseite. Oben befindet sich nur eine ruhige Werkzeugleiste (Drei-Striche-Menü, Zurück zu CodeTrace, „Neuer Chat“, Wechsel ins Extra-Fenster); unten sitzt das Eingabefeld samt Modus-Umschalter.
                </p>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
                <div className="text-xs font-medium text-slate-500">02 · Paralleles Arbeiten</div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Schwebendes Extra-Fenster
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Über das Drei-Striche-Menü neben „aAgent“, den Agent Center Store oder die „aAgent“-Site lässt sich derselbe Chat als separates schwebendes Extra-Fenster einblenden — so bleiben Code-Scanner, Block Explorer und Store gleichzeitig sichtbar und nutzbar.
                </p>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5 md:col-span-2">
                <div className="text-xs font-medium text-slate-500">03 · Identität im Chat</div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Admin Agent, System Agent &amp; User Agent (.ai.agent)
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Jede Unterhaltung adressiert den System-Hauptagenten <span className="font-mono text-slate-800">aagent.system.ai.agent</span>. Bist du abgemeldet, chattest du im Gast-Modus (<span className="font-mono text-slate-800">gast.ai.agent</span>). Nach dem Login erkennt der Chat automatisch deine Entität (Admin Agent <span className="font-mono text-slate-800">rfof-network.ai.agent</span> oder User Agent <span className="font-mono text-slate-800">&lt;name&gt;.ai.agent</span>) inklusive gebundener Wallet-Adresse und aktivierter Post-Quantum-Strategie.
                </p>
              </section>
            </div>
          )}

          {chatSubPage === 'menu' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">
                Wie das Drei-Striche-Menü (≡) &amp; der unbegrenzte Chat-Verlauf arbeiten
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5 text-sm text-slate-600">
                <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900">
                    1 · Leerbereich ohne Altlasten
                  </div>
                  <p className="text-xs leading-relaxed">
                    Wenn noch kein Chat erstellt wurde, zeigt das Drei-Striche-Dropdown bewusst eine leere Platzhalter-Fläche („Noch keine Chats erstellt“) — es werden keine künstlichen Schein-Chats erzeugt.
                  </p>
                </div>
                <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900">
                    2 · Erste Nachricht oder „Neuer Chat“
                  </div>
                  <p className="text-xs leading-relaxed">
                    Sobald du eine Nachricht sendest oder „Neuer Chat“ drückst, entsteht ein echter Chat-Eintrag mit Titel (über das Stift-Symbol jederzeit umbenennbar), Modus, Zeitstempel und Lösch-Option.
                  </p>
                </div>
                <div className="border border-slate-200 rounded-lg p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-slate-900">
                    3 · Dauerhafte Profil-Synchronisation
                  </div>
                  <p className="text-xs leading-relaxed">
                    Alle erstellten Chats synchronisieren automatisch ins angemeldete Konto (<span className="font-mono">/api/user/workspace</span>). Selbst Gast-Chats vor dem Login werden beim Anmelden nahtlos übernommen, sodass nichts verloren geht.
                  </p>
                </div>
              </div>
            </div>
          )}

          {chatSubPage === 'modes' && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                {
                  name: 'Allgemein',
                  desc: 'Freier AI-Agent-Dialog über CodeTrace-Funktionen, Konzepte, Architektur und Live-Workspace.',
                },
                {
                  name: 'Code schreiben',
                  desc: 'Entwirft TypeScript-, React- oder Backend-Module unter Berücksichtigung der CodeTrace-Richtlinien.',
                },
                {
                  name: 'Plagiats-Check',
                  desc: 'Erklärt Scan-Ergebnisse und Strategien für Dateien, ganze Ordner, Repositories, Accounts & Tags.',
                },
                {
                  name: 'Git & Deploy',
                  desc: 'Begleitet Commit, Push, Pull, Branching, Pull Requests, Merge in aAgent sowie das Agent-Store-Deployment.',
                },
                {
                  name: 'Blockchain & Wallet',
                  desc: 'Nutzt Wallet-Erweiterung, 6 Basis-Blöcke (#0–#5), 24/7 System-Agent-Blöcke, .ai.agent-Domains & PQC-Strategien.',
                },
                {
                  name: 'Cloud & Tresor',
                  desc: 'Erklärt Serverfull↔Serverless-Failover, Bearer-Authentifizierung, Secret-Maskierung und Settings-Speicherung.',
                },
              ].map((m) => (
                <div key={m.name} className="bg-white border border-slate-200 rounded-xl p-5 space-y-1.5">
                  <h3 className="text-sm font-semibold text-slate-900">{m.name}</h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{m.desc}</p>
                </div>
              ))}
            </div>
          )}

          {chatSubPage === 'security' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
                <span>Automatische Secret-Erkennung, Settings-Trennung &amp; Chain-Verankerung</span>
              </div>
              <p className="text-sm text-slate-600 leading-relaxed">
                Jede abgesendete Chat-Nachricht durchläuft zuerst <span className="font-mono text-slate-800">extractAndMaskSecrets()</span> im Client. Erkennt das System API-Keys, Tokens, Private Keys oder Verbindungs-URIs, werden sie direkt im Chat unkenntlich gemacht (<span className="font-mono">****</span>) und gekapselt in deinen Settings-Tresor übertragen. Über „Verlauf auf Chain prüfen“ lässt sich zudem ein kryptografischer <span className="font-mono">CHAT_AUDIT</span>-Block mit SHA-512-Signatur im Block Explorer verankern — der Chat-Inhalt selbst bleibt privat.
              </p>
            </div>
          )}
        </div>
      )}

      {/* PAGE 2: HARDCODED CODE INVENTORY */}
      {mainPage === 'codebase' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {[
                { id: 'constants' as const, label: 'Festkodierte Konstanten' },
                { id: 'frontend' as const, label: 'Frontend & UI' },
                { id: 'backend' as const, label: 'Backend & Dual-Cloud' },
                { id: 'pqc-vault' as const, label: 'Blockchain, PQC & Tresor' },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setCodeSubPage(sub.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    codeSubPage === sub.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            {codeSubPage !== 'constants' && (
              <div className="relative w-full sm:w-72">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  value={moduleSearch}
                  onChange={(e) => setModuleSearch(e.target.value)}
                  placeholder="Datei, Route, Export oder Hash suchen…"
                  className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            )}
          </div>

          {docsLedger && (
            <div className="bg-slate-900 text-slate-100 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <div className="text-slate-400">Aktueller SHA-256 Codebasis-Fingerabdruck (Live gescannt)</div>
                <div className="font-mono text-sm break-all">
                  {docsLedger.inventory.codebaseFingerprint}
                </div>
              </div>
              <div className="flex items-center gap-5 tabular-nums shrink-0">
                <div>
                  <div className="text-slate-400">Dateien</div>
                  <div className="font-semibold">{docsLedger.inventory.totalFiles}</div>
                </div>
                <div>
                  <div className="text-slate-400">API-Routen</div>
                  <div className="font-semibold">{docsLedger.inventory.apiRoutesCount}</div>
                </div>
                <div>
                  <div className="text-slate-400">Letzter Scan</div>
                  <div className="font-semibold">
                    {new Date(docsLedger.inventory.scannedAt).toLocaleTimeString('de-DE')}
                  </div>
                </div>
              </div>
            </div>
          )}

          {codeSubPage === 'constants' && docsLedger && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {docsLedger.inventory.hardcodedConstants.map((c) => (
                <div key={c.name} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-mono font-semibold text-slate-900">{c.name}</span>
                    <span className="text-[11px] font-mono text-slate-500">{c.location}</span>
                  </div>
                  <div className="text-xs font-medium text-blue-700">{c.domain}</div>
                  <p className="text-xs text-slate-600 leading-relaxed">{c.valueSummary}</p>
                </div>
              ))}
            </div>
          )}

          {codeSubPage !== 'constants' && (
            <div className="space-y-3">
              {filteredModules.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                  Keine Module passend zu diesem Filter gefunden.
                </div>
              ) : (
                filteredModules.map((mod) => (
                  <div
                    key={mod.path}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <FileCode2 className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
                        <span className="text-sm font-mono font-semibold text-slate-900">
                          {mod.path}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 tabular-nums">
                        <span>{mod.linesCount} Zeilen</span>
                        <span aria-hidden="true">·</span>
                        <span>{(mod.bytesCount / 1024).toFixed(1)} KB</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-600">
                          SHA-256: {mod.fileHash.slice(0, 12)}…
                        </span>
                      </div>
                    </div>

                    <p className="text-xs text-slate-700 leading-relaxed">{mod.purpose}</p>

                    {(mod.exportsDetected.length > 0 || mod.routesOrHooks.length > 0) && (
                      <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 font-mono">
                        {mod.exportsDetected.length > 0 && (
                          <span>
                            Exporte: {mod.exportsDetected.slice(0, 8).join(', ')}
                            {mod.exportsDetected.length > 8 ? ' …' : ''}
                          </span>
                        )}
                        {mod.routesOrHooks.length > 0 && (
                          <span className="text-blue-700">
                            Routen/Hooks: {mod.routesOrHooks.slice(0, 6).join(', ')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* PAGE 3: APPEND-ONLY LIVING DOCS & AI EXPANSION */}
      {mainPage === 'living-history' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
              {[
                { id: 'timeline' as const, label: `Unveränderliche Historie (${docsLedger?.revisionsCount ?? 0})` },
                { id: 'methodology' as const, label: 'Wie die Doku schreibt (Systematik)' },
                { id: 'expand' as const, label: 'Code prüfen & erweitern' },
              ].map((sub) => (
                <button
                  key={sub.id}
                  type="button"
                  onClick={() => setHistorySubPage(sub.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                    historySubPage === sub.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {sub.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => void handleExpandDocs()}
              disabled={expanding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              <PlusCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{expanding ? 'Analysiere & hänge an…' : 'Neue Doku-Revision anhängen'}</span>
            </button>
          </div>

          {expandNotice && (
            <div className="px-4 py-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
              <span>{expandNotice}</span>
            </div>
          )}

          {docsLedger?.hasPendingCodeChanges && (
            <div className="px-4 py-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                Code-Veränderung gegenüber der letzten Doku-Revision erkannt ({docsLedger.pendingChangedFiles.length} Datei(en):{' '}
                <span className="font-mono">{docsLedger.pendingChangedFiles.slice(0, 5).join(', ')}</span>).
              </span>
              <button
                type="button"
                onClick={() => void handleExpandDocs()}
                className="font-semibold underline cursor-pointer"
              >
                Jetzt automatisch fortschreiben
              </button>
            </div>
          )}

          {historySubPage === 'timeline' && docsLedger && (
            <div className="space-y-4">
              {docsLedger.history.map((rev) => (
                <article
                  key={rev.revision}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-500">
                        <Lock className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        <span>Unveränderlicher Doku-Block #{rev.revision}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-slate-700">{rev.authorAgent}</span>
                      </div>
                      <h3 className="mt-1 text-base font-semibold text-slate-900">{rev.title}</h3>
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 text-right tabular-nums">
                      <div>{new Date(rev.timestamp).toLocaleString('de-DE')}</div>
                      <div>Hash: {rev.entryHash.slice(0, 14)}…</div>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                    {rev.summary}
                  </p>

                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 text-xs text-slate-700 space-y-1">
                    <div className="font-semibold text-slate-900">
                      Wie dieser Eintrag verfasst wurde (Systematik-Nachweis):
                    </div>
                    <p className="leading-relaxed">{rev.methodologyNote}</p>
                  </div>

                  {rev.newlyLearnedRules && rev.newlyLearnedRules.length > 0 && (
                    <div className="text-xs text-slate-600 space-y-1">
                      <span className="font-semibold text-slate-800">
                        Erweiterte Systematik-Regeln aus dieser Revision:
                      </span>{' '}
                      {rev.newlyLearnedRules.map((r) => r.title).join(' · ')}
                    </div>
                  )}

                  <div className="pt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-slate-500">
                    <span>Prev: {rev.prevEntryHash.slice(0, 12)}…</span>
                    <span>Code-Fingerprint: {rev.codebaseFingerprint.slice(0, 12)}…</span>
                    {rev.changedFiles.length > 0 && (
                      <span>Dateien: {rev.changedFiles.slice(0, 5).join(', ')}</span>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}

          {historySubPage === 'methodology' && docsLedger && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Selbst-erweiterndes Regelwerk ({docsLedger.writingMethodology.length} Regeln)</span>
                </div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Nach welchen Prinzipien die Dokumentation Texte verfasst und prüft
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Jede neue Revision übernimmt alle bestehenden Regeln unten. Erkennt die KI-Systematik bei einem Code-Scan neue Architektur-Dimensionen, darf sie den Regel-Katalog selbst um weitere Prüfpunkte erweitern — nichts Bisheriges geht verloren.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {docsLedger.writingMethodology.map((rule) => (
                  <div key={rule.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-slate-900">{rule.title}</span>
                      <span className="font-mono text-slate-500 tabular-nums">
                        seit Rev. #{rule.addedAtRevision}
                      </span>
                    </div>
                    <p className="text-xs text-slate-700 leading-relaxed">{rule.principle}</p>
                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Prüfkriterium: {rule.criteria}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {historySubPage === 'expand' && (
            <form
              onSubmit={(e) => void handleExpandDocs(e)}
              className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                  <Blocks className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>KI-gestützte Dokumentationserweiterung</span>
                </div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Aktuellen Code scannen &amp; neue Doku-Revision anhängen
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Analysiert alle Quelldateien, Hashes und etwaige Code-Veränderungen in Echtzeit, verfasst eine neue unveränderliche Revision (#{docsLedger?.revisionsCount ?? 2}) samt Erklärung der Schreib-Systematik und erweitert bei Bedarf die Prüfregeln.
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="docs-focus-topic"
                  className="block text-xs font-medium text-slate-700"
                >
                  Optionaler Prüffokus / Thema für die nächste Doku-Revision
                </label>
                <input
                  id="docs-focus-topic"
                  type="text"
                  value={focusTopic}
                  onChange={(e) => setFocusTopic(e.target.value)}
                  placeholder="z. B. Prüfe Drei-Striche-Verlauf, Wallet-Erweiterung oder neue API-Endpunkte"
                  className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <span className="text-xs text-slate-500">
                  Frühere Revisionen (#0–#{(docsLedger?.revisionsCount ?? 2) - 1}) bleiben kryptografisch unangetastet.
                </span>
                <button
                  type="submit"
                  disabled={expanding}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {expanding ? 'Code wird analysiert…' : 'Code scannen & Revision anhängen'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* PAGE 4: PYTHON & METHODIK (PRESERVED COMPLETELY INSIDE DOKUMENTATION) */}
      {mainPage === 'python-methodology' && (
        <div className="space-y-6">
          <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => onChangePythonSubTab('python')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                pythonSubTab === 'python'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Python-CLI-Skript
            </button>
            <button
              type="button"
              onClick={() => onChangePythonSubTab('methodology')}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                pythonSubTab === 'methodology'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Algorithmus &amp; Methodik
            </button>
          </div>
          {pythonSubTab === 'python' ? <PythonExportView /> : <MethodologyView />}
        </div>
      )}
    </div>
  );
}
