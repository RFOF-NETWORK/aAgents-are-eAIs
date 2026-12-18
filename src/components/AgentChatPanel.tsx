import { useState } from 'react';
import { SendHorizontal, ShieldCheck } from 'lucide-react';
import { extractAndMaskSecrets } from '../../shared/secretVault';
import {
  runDualAgentChat,
  type DualBackendConfig,
  type RuntimeTarget,
} from '../lib/dualClient';
import type { AgentChatMessage, SavedSettingSecret, ScanMatch } from '../types/scanner';

interface AgentChatPanelProps {
  code: string;
  scanSummary: string;
  matches: ScanMatch[];
  backendConfig: DualBackendConfig;
  onRuntimeUpdate: (info: {
    runtime: RuntimeTarget;
    sessionId?: string;
    sessionToken?: string;
  }) => void;
  onNewMatches: (extraMatches: ScanMatch[]) => void;
  onSecretsDetected?: (secrets: SavedSettingSecret[]) => void;
}

const QUICK_QUESTIONS = [
  'Wurden hier nur Variablen oder Strukturen umgeschrieben?',
  'Suche gezielt nach weiteren GitHub-Implementierungen',
  'Erkläre die genauen Unterschiede zum besten Treffer',
];

export function AgentChatPanel({
  code,
  scanSummary,
  matches,
  backendConfig,
  onRuntimeUpdate,
  onNewMatches,
  onSecretsDetected,
}: AgentChatPanelProps) {
  const [messages, setMessages] = useState<AgentChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [maskedNotice, setMaskedNotice] = useState<string | null>(null);

  const sendQuestion = async (questionText: string) => {
    const trimmed = questionText.trim();
    if (!trimmed || isSending) return;

    const { maskedText, detectedSecrets } = extractAndMaskSecrets(trimmed, 'chat');
    if (detectedSecrets.length > 0) {
      onSecretsDetected?.(detectedSecrets);
      setMaskedNotice(
        `${detectedSecrets.length} Secret(s) im Chat erkannt, automatisch verschleiert und direkt in Settings gesichert.`
      );
    } else {
      setMaskedNotice(null);
    }

    const userMsg: AgentChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      text: maskedText,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsSending(true);
    setError(null);

    try {
      const data = await runDualAgentChat({
        code,
        scanSummary,
        matches,
        question: maskedText,
        history: messages,
        config: backendConfig,
        onRuntimeUpdate,
      });

      if (data.extraMatches.length > 0) {
        onNewMatches(data.extraMatches);
      }

      const agentMsg: AgentChatMessage = {
        id: crypto.randomUUID(),
        role: 'agent',
        text: data.answer,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, agentMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fehler bei der Rückfrage.');
    } finally {
      setIsSending(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Rückfrage an den Plagiats-Agenten
          </h3>
          <p className="text-xs text-slate-500">
            Nutzt dieselbe API-Session nahtlos über Serverfull und Serverless per Auto-Failover.
          </p>
        </div>
      </div>

      {messages.length === 0 && (
        <div className="flex flex-wrap gap-2">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => void sendQuestion(q)}
              disabled={isSending || backendConfig.preference === 'offline'}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      {messages.length > 0 && (
        <div className="space-y-3 max-h-80 overflow-y-auto pr-1">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`rounded-lg px-4 py-3 text-xs leading-relaxed whitespace-pre-line ${
                msg.role === 'user'
                  ? 'bg-slate-100 text-slate-900 ml-6'
                  : 'bg-blue-50/60 border border-blue-100 text-slate-800 mr-6'
              }`}
            >
              <div className="font-semibold text-[11px] text-slate-500 mb-1">
                {msg.role === 'user' ? 'Du' : 'CodeTrace Agent'}
              </div>
              {msg.text}
            </div>
          ))}
        </div>
      )}

      {maskedNotice && (
        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-2.5">
          <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" aria-hidden="true" />
          <span>{maskedNotice}</span>
        </div>
      )}

      {error && (
        <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2.5">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendQuestion(input);
        }}
        className="flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          disabled={backendConfig.preference === 'offline'}
          placeholder={
            backendConfig.preference === 'offline'
              ? 'Rückfragen an den KI-Agenten benötigen ein Online-Backend...'
              : 'Frage den Agenten zu den Ergebnissen oder beauftrage eine tiefere Prüfung...'
          }
          aria-label="Rückfrage an den KI-Agenten"
          className="flex-1 px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isSending || !input.trim() || backendConfig.preference === 'offline'}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span>{isSending ? 'Denkt...' : 'Fragen'}</span>
          <SendHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </form>
    </div>
  );
}
