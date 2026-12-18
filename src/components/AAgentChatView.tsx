import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  Maximize2,
  Menu,
  MessageSquarePlus,
  Minimize2,
  Pencil,
  SendHorizontal,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { SYSTEM_AGENT_DOMAIN, toAiAgentDomain } from '../../shared/pqcBlockchain';
import { extractAndMaskSecrets } from '../../shared/secretVault';
import {
  runAAgentGeneralChatRemote,
  type DualBackendConfig,
  type RuntimeTarget,
} from '../lib/dualClient';
import type {
  AAgentChatEntry,
  AAgentChatFocusMode,
  AAgentChatThread,
  AgentEntityType,
  AuthUser,
  DynamicButtonSiteItem,
  SavedSettingSecret,
} from '../types/scanner';

interface AAgentChatViewProps {
  variant: 'a4-fullscreen' | 'floating-window';
  authUser: AuthUser | null;
  threads: AAgentChatThread[];
  activeThreadId: string;
  onSelectThread: (threadId: string) => void;
  onCreateThread: (focusMode?: AAgentChatFocusMode, initialTitle?: string) => string;
  onUpdateThread: (threadId: string, updater: (prev: AAgentChatThread) => AAgentChatThread) => void;
  onDeleteThread: (threadId: string) => void;
  backendConfig: DualBackendConfig;
  workspaceSummary: string;
  onSecretsDetected: (secrets: SavedSettingSecret[]) => void;
  onRuntimeUpdate: (runtime: RuntimeTarget) => void;
  onExitFullscreen?: () => void;
  onSwitchToWindow?: () => void;
  onExpandFullscreen?: () => void;
  onCloseWindow?: () => void;
  onRequireLogin: () => void;
  onAnchorChatAudit?: (summary: string) => Promise<void>;
  liveButtonSites?: DynamicButtonSiteItem[];
  onOpenButtonSite?: (id: string) => void;
  onPublishFromChat?: (payload: {
    buttonLabel: string;
    insightTitle: string;
    insightBody: string;
    createdFromChatMessage: string;
  }) => Promise<'live-admin' | 'voting'>;
}

const CAPABILITY_MODES: Array<{
  id: AAgentChatFocusMode;
  label: string;
  hint: string;
  starterPrompt: string;
}> = [
  {
    id: 'general',
    label: 'Allgemein',
    hint: 'Freier AI-Agent-Chat für Konzepte, Analysen & CodeTrace',
    starterPrompt: 'Fasse zusammen, welche Möglichkeiten mir CodeTrace & aAgent aktuell bieten.',
  },
  {
    id: 'coding',
    label: 'Code schreiben',
    hint: 'Erzeuge saubere Module, APIs, Tests & Refactorings',
    starterPrompt: 'Schreibe ein sauberes TypeScript-Modul zur SHA-512 Signaturprüfung.',
  },
  {
    id: 'plagiarism',
    label: 'Plagiats-Check',
    hint: 'Prüfe Dateien, Ordner, Repositories, Accounts & Tags',
    starterPrompt: 'Wie untersuche ich am gründlichsten ein ganzes GitHub-Repository auf Plagiate?',
  },
  {
    id: 'git',
    label: 'Git & Deploy',
    hint: 'Push, Pull, Branch, Pull Request, Merge & Agent Store',
    starterPrompt: 'Erkläre meinen nächsten Push- und Merge-Schritt für das aAgent Repository.',
  },
  {
    id: 'blockchain',
    label: 'Blockchain & Wallet',
    hint: 'Wallet-Erweiterung, 24/7 Blöcke, Hashes & .ai.agent Domains',
    starterPrompt: 'Zeige die Bedeutung der Hashes auf der CodeTrace-Blockchain für meine Wallet.',
  },
  {
    id: 'cloud-vault',
    label: 'Cloud & Tresor',
    hint: 'Dual-Cloud, OAuth-Bearer, Secret-Maskierung & PQC-Strategien',
    starterPrompt: 'Wie schützt CodeTrace erkannte Secrets automatisch zwischen Chat und Settings?',
  },
];

export function AAgentChatView({
  variant,
  authUser,
  threads,
  activeThreadId,
  onSelectThread,
  onCreateThread,
  onUpdateThread,
  onDeleteThread,
  backendConfig,
  workspaceSummary,
  onSecretsDetected,
  onRuntimeUpdate,
  onExitFullscreen,
  onSwitchToWindow,
  onExpandFullscreen,
  onCloseWindow,
  onRequireLogin,
  onAnchorChatAudit,
  liveButtonSites,
  onOpenButtonSite,
  onPublishFromChat,
}: AAgentChatViewProps) {
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [maskedNotice, setMaskedNotice] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [draftFocusMode, setDraftFocusMode] = useState<AAgentChatFocusMode>('general');
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [anchoring, setAnchoring] = useState(false);
  const [publishingMsgId, setPublishingMsgId] = useState<string | null>(null);
  const [publishLabel, setPublishLabel] = useState('');
  const [publishTitle, setPublishTitle] = useState('');
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishFeedback, setPublishFeedback] = useState<string | null>(null);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);

  const activeThread = useMemo(
    () => (activeThreadId ? threads.find((t) => t.id === activeThreadId) : undefined) ?? threads[0],
    [threads, activeThreadId]
  );

  const entityType: AgentEntityType = authUser
    ? authUser.isRfofNetwork || authUser.role === 'owner'
      ? 'admin-agent'
      : 'user-agent'
    : 'system-agent';
  const entityLabel =
    entityType === 'admin-agent'
      ? 'Admin Agent'
      : entityType === 'user-agent'
      ? 'User Agent'
      : 'Gast-Modus';
  const actorDomain = authUser
    ? authUser.agentDomain ||
      toAiAgentDomain(authUser.username || authUser.displayName, authUser.walletAddress, entityType)
    : 'gast.ai.agent';

  const currentFocusMode: AAgentChatFocusMode = activeThread?.focusMode || draftFocusMode;

  useEffect(() => {
    if (activeThread?.focusMode) {
      setDraftFocusMode(activeThread.focusMode);
    }
  }, [activeThread?.id, activeThread?.focusMode]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeThread?.messages.length, isSending]);

  useEffect(() => {
    if (!dropdownOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [dropdownOpen]);

  const sendMessage = async (rawText: string, overrideFocus?: AAgentChatFocusMode) => {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    const { maskedText, detectedSecrets } = extractAndMaskSecrets(trimmed, 'chat');
    if (detectedSecrets.length > 0) {
      onSecretsDetected(detectedSecrets);
      setMaskedNotice(
        `${detectedSecrets.length} Secret(s) erkannt, automatisch verschleiert und direkt in deinen Settings gesichert.`
      );
    } else {
      setMaskedNotice(null);
    }

    const focusToUse = overrideFocus || currentFocusMode;
    const now = new Date().toISOString();
    const autoTitle =
      maskedText.replace(/\s+/g, ' ').slice(0, 46) + (maskedText.length > 46 ? '…' : '');

    let targetId = activeThread?.id || '';
    if (!targetId) {
      targetId = onCreateThread(focusToUse, autoTitle);
    }

    const userEntry: AAgentChatEntry = {
      id: crypto.randomUUID(),
      role: 'user',
      text: maskedText,
      focusMode: focusToUse,
      entityType,
      entityDomain: actorDomain,
      timestamp: now,
    };

    const existingHistory = activeThread ? activeThread.messages.slice(-10) : [];

    onUpdateThread(targetId, (prev) => ({
      ...prev,
      focusMode: focusToUse,
      title:
        prev.messages.length === 0 && prev.title === 'Neuer aAgent Chat' ? autoTitle : prev.title,
      updatedAt: now,
      messages: [...prev.messages, userEntry],
    }));
    setInput('');
    setIsSending(true);
    setError(null);

    try {
      const historyPayload = existingHistory.map((m) => ({
        role: m.role,
        text: m.text,
      }));
      const res = await runAAgentGeneralChatRemote(
        {
          message: maskedText,
          focusMode: focusToUse,
          history: historyPayload,
          workspaceSummary,
        },
        backendConfig
      );
      onRuntimeUpdate(res.runtime);

      const agentEntry: AAgentChatEntry = {
        id: crypto.randomUUID(),
        role: 'aagent',
        text: res.answer,
        focusMode: focusToUse,
        entityType: 'system-agent',
        entityDomain: SYSTEM_AGENT_DOMAIN,
        timestamp: new Date().toISOString(),
      };
      onUpdateThread(targetId, (prev) => ({
        ...prev,
        updatedAt: agentEntry.timestamp,
        messages: [...prev.messages, agentEntry],
      }));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat-Anfrage fehlgeschlagen.');
    } finally {
      setIsSending(false);
    }
  };

  const handleCopyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Clipboard blocked
    }
  };

  const isAdmin = Boolean(authUser && (authUser.isRfofNetwork || authUser.role === 'owner'));

  const startPublishForMessage = (msg: AAgentChatEntry) => {
    if (!authUser) {
      onRequireLogin();
      return;
    }
    const cleanLine = msg.text.replace(/\s+/g, ' ').trim();
    setPublishingMsgId(msg.id);
    setPublishLabel(cleanLine.slice(0, 26) + (cleanLine.length > 26 ? '…' : ''));
    setPublishTitle(cleanLine.slice(0, 72) + (cleanLine.length > 72 ? '…' : ''));
    setPublishFeedback(null);
  };

  const submitPublish = async (msg: AAgentChatEntry) => {
    if (!onPublishFromChat || publishBusy) return;
    setPublishBusy(true);
    setError(null);
    setPublishFeedback(null);
    try {
      const outcome = await onPublishFromChat({
        buttonLabel: publishLabel.trim() || 'Neuer Insight',
        insightTitle: publishTitle.trim() || 'Ergebnis aus aAgent Chat',
        insightBody: msg.text,
        createdFromChatMessage: activeThread?.title || msg.text.slice(0, 200),
      });
      setPublishingMsgId(null);
      setPublishFeedback(
        outcome === 'live-admin'
          ? `Button-Site „${publishLabel.trim()}“ direkt live & in die Dokumentation übernommen.`
          : `Vorschlag „${publishLabel.trim()}“ ins Community-Voting unter Agent Center → Fremde / Community eingereicht.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Veröffentlichung fehlgeschlagen.');
    } finally {
      setPublishBusy(false);
    }
  };

  const activeModeMeta =
    CAPABILITY_MODES.find((m) => m.id === currentFocusMode) ?? CAPABILITY_MODES[0];

  const threadDropdown = (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        onClick={() => setDropdownOpen((o) => !o)}
        aria-expanded={dropdownOpen}
        aria-label="Chats-Menü öffnen"
        title="Erstellte Chats öffnen"
        className={`inline-flex items-center gap-2 px-2.5 py-1.5 text-xs font-medium border rounded-lg transition-colors cursor-pointer ${
          dropdownOpen
            ? 'bg-slate-900 border-slate-900 text-white'
            : 'bg-white border-slate-200 text-slate-800 hover:bg-slate-50'
        }`}
      >
        <Menu className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Chats</span>
        <span
          className={`text-[11px] tabular-nums ${
            dropdownOpen ? 'text-slate-300' : 'text-slate-500'
          }`}
        >
          ({threads.length})
        </span>
      </button>

      {dropdownOpen && (
        <div className="absolute left-0 mt-1.5 w-80 max-w-[calc(100vw-2rem)] bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-100 bg-slate-50 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900">
              Erstellte Chats ({threads.length})
            </span>
            <button
              type="button"
              onClick={() => {
                onCreateThread(currentFocusMode);
                setDropdownOpen(false);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
            >
              <MessageSquarePlus className="w-3 h-3" aria-hidden="true" />
              <span>Neuer Chat</span>
            </button>
          </div>
          {threads.length === 0 ? (
            <div className="p-4">
              <div className="border border-dashed border-slate-200 rounded-lg px-4 py-8 text-center bg-slate-50/50">
                <p className="text-xs font-medium text-slate-700">Noch keine Chats erstellt</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Hier erscheinen alle deine erstellten Chats.
                </p>
              </div>
            </div>
          ) : (
            <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {threads.map((th) => {
                const selected = th.id === activeThread?.id;
                return (
                  <div
                    key={th.id}
                    className={`px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs transition-colors ${
                      selected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectThread(th.id);
                        setDropdownOpen(false);
                      }}
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="font-medium text-slate-900 truncate">{th.title}</div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        {th.messages.length} Nachr. ·{' '}
                        {new Date(th.updatedAt).toLocaleDateString('de-DE')}
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteThread(th.id)}
                      aria-label={`Chat ${th.title} löschen`}
                      className="p-1 text-slate-400 hover:text-rose-700 cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );

  // Floating Extra Window Presentation
  if (variant === 'floating-window') {
    return (
      <aside
        aria-label="aAgent Extra-Chatfenster"
        className="fixed bottom-4 right-4 z-50 w-[min(460px,calc(100vw-2rem))] h-[min(640px,calc(100vh-5rem))] bg-white border border-slate-300 rounded-xl shadow-xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 truncate">
              aAgent Chat · Extra-Fenster
            </div>
            <div className="text-[11px] text-slate-500 font-mono truncate">
              {actorDomain} ↔ {SYSTEM_AGENT_DOMAIN}
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {onExpandFullscreen && (
              <button
                type="button"
                onClick={onExpandFullscreen}
                title="In DIN-A4 Vollbild-Ansicht öffnen"
                aria-label="In DIN-A4 Vollbild-Ansicht öffnen"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
            {onCloseWindow && (
              <button
                type="button"
                onClick={onCloseWindow}
                title="Chat-Fenster schließen"
                aria-label="Chat-Fenster schließen"
                className="p-1.5 text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 rounded-lg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        <div className="px-4 py-2 border-b border-slate-200 bg-white flex items-center justify-between gap-2">
          {threadDropdown}
          <button
            type="button"
            onClick={() => onCreateThread(currentFocusMode)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Neu</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 bg-slate-50/40">
          {(!activeThread || activeThread.messages.length === 0) && (
            <div className="text-xs text-slate-600 space-y-2 py-2">
              <p className="font-medium text-slate-800">
                Schnell-Chat mit System-Hauptagent <span className="font-mono">aAgent</span>:
              </p>
              <div className="space-y-1.5">
                {CAPABILITY_MODES.slice(0, 4).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setDraftFocusMode(m.id);
                      if (activeThread) {
                        onUpdateThread(activeThread.id, (p) => ({ ...p, focusMode: m.id }));
                      }
                      void sendMessage(m.starterPrompt, m.id);
                    }}
                    className="w-full text-left px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg hover:border-slate-300 cursor-pointer"
                  >
                    <div className="font-medium text-slate-900">{m.label}</div>
                    <div className="text-[11px] text-slate-500">{m.hint}</div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeThread?.messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-slate-900 text-white ml-6'
                  : 'bg-white border border-slate-200 text-slate-800 mr-4'
              }`}
            >
              <div
                className={`text-[10px] font-mono mb-1 flex items-center justify-between gap-2 ${
                  msg.role === 'user' ? 'text-slate-300' : 'text-slate-500'
                }`}
              >
                <span>{msg.role === 'user' ? actorDomain : SYSTEM_AGENT_DOMAIN}</span>
                {msg.role === 'aagent' && onPublishFromChat && (
                  <button
                    type="button"
                    onClick={() => startPublishForMessage(msg)}
                    className="font-sans text-[10px] font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    {isAdmin ? 'Als Button-Site' : 'Ins Voting'}
                  </button>
                )}
              </div>
              {msg.text}
              {publishingMsgId === msg.id && (
                <div className="mt-2 pt-2 border-t border-slate-200 space-y-2">
                  <input
                    type="text"
                    value={publishLabel}
                    onChange={(e) => setPublishLabel(e.target.value)}
                    placeholder="Button-Name"
                    className="w-full px-2 py-1 text-[11px] bg-slate-50 border border-slate-200 rounded"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPublishingMsgId(null)}
                      className="px-2 py-1 text-[10px] border border-slate-200 rounded text-slate-600 cursor-pointer"
                    >
                      Abbrechen
                    </button>
                    <button
                      type="button"
                      disabled={publishBusy}
                      onClick={() => void submitPublish(msg)}
                      className="px-2.5 py-1 text-[10px] font-semibold bg-blue-700 text-white rounded cursor-pointer"
                    >
                      {isAdmin ? 'Live schalten' : 'Abstimmen lassen'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {publishFeedback && (
            <div className="px-3 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-[11px] text-emerald-800">
              {publishFeedback}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {maskedNotice && (
          <div className="px-4 py-1.5 bg-emerald-50 border-t border-emerald-200 text-[11px] text-emerald-800">
            {maskedNotice}
          </div>
        )}
        {error && (
          <div className="px-4 py-1.5 bg-rose-50 border-t border-rose-200 text-[11px] text-rose-700">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="p-3 border-t border-slate-200 bg-white flex items-end gap-2"
        >
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void sendMessage(input);
              }
            }}
            rows={2}
            placeholder="Nachricht an aAgent schreiben…"
            className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
          />
          <button
            type="submit"
            disabled={isSending || !input.trim()}
            className="px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer shrink-0"
          >
            <SendHorizontal className="w-4 h-4" aria-hidden="true" />
          </button>
        </form>
      </aside>
    );
  }

  // Fullscreen DIN-A4 Distraction-Free Chat Presentation
  return (
    <div className="min-h-screen bg-slate-100 text-slate-900 flex flex-col">
      {/* Minimal calm top utility bar — 3-bars chat menu directly on the left side */}
      <header className="sticky top-0 z-20 bg-slate-100/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-[1100px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            {threadDropdown}

            {onExitFullscreen && (
              <button
                type="button"
                onClick={onExitFullscreen}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>CodeTrace</span>
              </button>
            )}
            <div className="min-w-0 hidden sm:block">
              <span className="text-sm font-semibold text-slate-900">aAgent Chat</span>
              <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
              <span className="text-xs font-mono text-slate-600 truncate">
                {actorDomain}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onCreateThread(currentFocusMode)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <MessageSquarePlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Neuer Chat</span>
            </button>

            {onSwitchToWindow && (
              <button
                type="button"
                onClick={onSwitchToWindow}
                title="Als schwebendes Extra-Fenster über CodeTrace fortsetzen"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden md:inline">Extra-Fenster</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Centered DIN-A4 Paper Sheet Canvas (794px A4 width) */}
      <main className="flex-1 px-4 sm:px-6 py-6 sm:py-8 flex justify-center">
        <div className="w-full max-w-[794px] bg-white border border-slate-200 rounded-xl shadow-sm flex flex-col min-h-[calc(100vh-8.5rem)]">
          {/* DIN-A4 Document Header */}
          <div className="px-6 sm:px-10 py-5 border-b border-slate-200 flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1 min-w-0 flex-1">
              {editingTitle && activeThread ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (titleDraft.trim()) {
                      onUpdateThread(activeThread.id, (p) => ({
                        ...p,
                        title: titleDraft.trim().slice(0, 90),
                      }));
                    }
                    setEditingTitle(false);
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={titleDraft}
                    onChange={(e) => setTitleDraft(e.target.value)}
                    autoFocus
                    className="px-2.5 py-1 text-base font-semibold bg-slate-50 border border-slate-300 rounded-lg text-slate-900 w-full max-w-md"
                  />
                  <button
                    type="submit"
                    className="px-2.5 py-1 text-xs font-semibold text-white bg-slate-900 rounded-md cursor-pointer"
                  >
                    OK
                  </button>
                </form>
              ) : (
                <div className="flex items-center gap-2">
                  <h1 className="text-lg font-semibold text-slate-900 truncate">
                    {activeThread?.title || 'aAgent Fokus-Chat'}
                  </h1>
                  {activeThread && (
                    <button
                      type="button"
                      onClick={() => {
                        setTitleDraft(activeThread.title);
                        setEditingTitle(true);
                      }}
                      aria-label="Chat-Titel umbenennen"
                      className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span>{entityLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono text-slate-700">{actorDomain}</span>
                <span aria-hidden="true">·</span>
                <span>Ziel-Agent: {SYSTEM_AGENT_DOMAIN}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {activeThread?.messages.length || 0} Nachrichten
                </span>
                {authUser ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-700">Im Account gespeichert</span>
                  </>
                ) : (
                  <>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={onRequireLogin}
                      className="text-blue-700 hover:underline cursor-pointer"
                    >
                      Für Profil-Speicherung anmelden
                    </button>
                  </>
                )}
              </div>
            </div>

            {authUser && onAnchorChatAudit && activeThread && activeThread.messages.length > 0 && (
              <button
                type="button"
                disabled={anchoring}
                onClick={async () => {
                  setAnchoring(true);
                  try {
                    await onAnchorChatAudit(
                      `Chat „${activeThread.title}“ (${activeThread.messages.length} Nachr., ${actorDomain})`
                    );
                  } finally {
                    setAnchoring(false);
                  }
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {anchoring ? 'Verankere…' : 'Verlauf auf Chain prüfen'}
              </button>
            )}
          </div>

          {/* Focused DIN-A4 Message Body */}
          <div className="flex-1 px-6 sm:px-10 py-6 space-y-6 overflow-y-auto">
            {(!activeThread || activeThread.messages.length === 0) && (
              <div className="py-4 space-y-6">
                <div className="space-y-2 max-w-[62ch]">
                  <h2 className="text-xl font-semibold text-slate-900">
                    Fokussierter aAgent Workspace-Chat
                  </h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    Dieses DIN-A4-Blatt konzentriert sich ausschließlich auf das Schreiben, Code-Entwerfen und direkte Befragen von System-Hauptagent{' '}
                    <span className="font-mono text-slate-800">{SYSTEM_AGENT_DOMAIN}</span>. Jeder angelegte Chat bleibt dauerhaft in deinem Dropdown „Erstellte Chats“ erhalten.
                  </p>
                </div>

                <div className="space-y-2.5">
                  <div className="text-xs font-medium text-slate-500">
                    Was du mit aAgent hier direkt tun kannst:
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {CAPABILITY_MODES.map((cap) => (
                      <button
                        key={cap.id}
                        type="button"
                        onClick={() => {
                          setDraftFocusMode(cap.id);
                          if (activeThread) {
                            onUpdateThread(activeThread.id, (p) => ({ ...p, focusMode: cap.id }));
                          }
                          void sendMessage(cap.starterPrompt, cap.id);
                        }}
                        className="text-left p-4 bg-slate-50/70 border border-slate-200 rounded-xl hover:bg-white hover:border-slate-300 transition-colors cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-slate-900">{cap.label}</div>
                        <div className="mt-1 text-xs text-slate-600 leading-relaxed">
                          {cap.hint}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {liveButtonSites && liveButtonSites.length > 0 && onOpenButtonSite && (
              <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-100">
                <span className="text-[11px] font-medium text-slate-500">
                  Erstellte Button-Sites ({liveButtonSites.length}):
                </span>
                {liveButtonSites.map((bs) => (
                  <button
                    key={bs.id}
                    type="button"
                    onClick={() => onOpenButtonSite(bs.id)}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-50 border border-slate-200 rounded-lg text-slate-800 hover:bg-blue-50 hover:border-blue-300 hover:text-blue-800 transition-colors cursor-pointer"
                  >
                    {bs.buttonLabel}
                  </button>
                ))}
              </div>
            )}

            {publishFeedback && (
              <div className="px-4 py-2.5 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
                {publishFeedback}
              </div>
            )}

            {activeThread?.messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <article
                  key={msg.id}
                  className={`space-y-1.5 ${isUser ? 'pl-8 sm:pl-14' : 'pr-4 sm:pr-10'}`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                    <div className="flex items-center gap-2 font-mono">
                      <span className="font-semibold text-slate-700">
                        {isUser ? actorDomain : `aAgent · ${SYSTEM_AGENT_DOMAIN}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(msg.timestamp).toLocaleTimeString('de-DE', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {!isUser && onPublishFromChat && (
                        <button
                          type="button"
                          onClick={() => startPublishForMessage(msg)}
                          className="text-[11px] font-medium text-blue-700 hover:underline cursor-pointer"
                        >
                          {!authUser
                            ? 'Anmelden zum Vorschlagen'
                            : isAdmin
                            ? 'Als Button-Site & Insight'
                            : 'Ins Community-Voting'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void handleCopyText(msg.id, msg.text)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {copiedId === msg.id ? (
                          <Check className="w-3 h-3 text-emerald-700" aria-hidden="true" />
                        ) : (
                          <Copy className="w-3 h-3" aria-hidden="true" />
                        )}
                        <span>{copiedId === msg.id ? 'Kopiert' : 'Kopieren'}</span>
                      </button>
                    </div>
                  </div>

                  <div
                    className={`rounded-xl px-5 py-4 text-[15px] leading-[1.65] whitespace-pre-wrap ${
                      isUser
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-50 border border-slate-200 text-slate-800'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {!isUser && publishingMsgId === msg.id && (
                    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                      <div className="text-xs font-semibold text-slate-900">
                        {isAdmin
                          ? 'Direkt als neue Admin Button-Site & Insight hinzufügen (jederzeit weiter bearbeitbar)'
                          : 'Als Community-Vorschlag ins gamifizierte Voting senden (5 Netto-Stimmen zur Freischaltung)'}
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={publishLabel}
                          onChange={(e) => setPublishLabel(e.target.value)}
                          placeholder="Button-Beschriftung (kurz)"
                          maxLength={48}
                          className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                        />
                        <input
                          type="text"
                          value={publishTitle}
                          onChange={(e) => setPublishTitle(e.target.value)}
                          placeholder="Insight-Titel"
                          maxLength={120}
                          className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                        />
                      </div>
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setPublishingMsgId(null)}
                          className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
                        >
                          Abbrechen
                        </button>
                        <button
                          type="button"
                          disabled={publishBusy}
                          onClick={() => void submitPublish(msg)}
                          className="px-3.5 py-1.5 text-xs font-semibold bg-blue-700 text-white rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                        >
                          {publishBusy
                            ? 'Speichert…'
                            : isAdmin
                            ? 'Sofort als Button-Site veröffentlichen'
                            : 'Ins Community-Voting einreichen'}
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}

            {isSending && (
              <div className="text-xs text-slate-500 font-mono">
                aAgent ({SYSTEM_AGENT_DOMAIN}) formuliert Antwort…
              </div>
            )}

            <div ref={bottomRef} />
          </div>

          {/* Bottom Composer & Capability Switcher inside DIN-A4 Sheet */}
          <div className="px-6 sm:px-10 py-5 border-t border-slate-200 bg-slate-50/70 rounded-b-xl space-y-3">
            {maskedNotice && (
              <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
                <span>{maskedNotice}</span>
              </div>
            )}

            {error && (
              <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {error}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
                {CAPABILITY_MODES.map((m) => {
                  const active = currentFocusMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setDraftFocusMode(m.id);
                        if (activeThread) {
                          onUpdateThread(activeThread.id, (p) => ({ ...p, focusMode: m.id }));
                        }
                      }}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
              <span className="text-[11px] text-slate-500 hidden sm:inline">
                {activeModeMeta.hint}
              </span>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(input);
              }}
              className="flex items-end gap-3"
            >
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(input);
                  }
                }}
                rows={3}
                placeholder={`Nachricht im Modus „${activeModeMeta.label}“ an aAgent schreiben… (Enter sendet, Shift+Enter Zeilenumbruch)`}
                aria-label="Nachricht an aAgent"
                className="flex-1 px-4 py-3 text-sm bg-white border border-slate-300 rounded-xl text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
              />
              <button
                type="submit"
                disabled={isSending || !input.trim()}
                className="inline-flex items-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-blue-700 rounded-xl hover:bg-blue-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{isSending ? 'Sendet…' : 'Senden'}</span>
                <SendHorizontal className="w-4 h-4" aria-hidden="true" />
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}
