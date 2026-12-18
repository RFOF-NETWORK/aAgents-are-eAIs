import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  History,
  MessageSquare,
  Pencil,
  Save,
  ShieldCheck,
  Vote,
  X,
} from 'lucide-react';
import type { DynamicButtonSiteItem } from '../types/scanner';

interface DynamicButtonSitePanelProps {
  item: DynamicButtonSiteItem;
  isAdmin: boolean;
  onSaveAdminEdit: (
    itemId: string,
    payload: {
      buttonLabel: string;
      insightTitle: string;
      insightBody: string;
      editNote?: string;
    }
  ) => Promise<void>;
  onClose: () => void;
  onOpenChat: () => void;
}

export function DynamicButtonSitePanel({
  item,
  isAdmin,
  onSaveAdminEdit,
  onClose,
  onOpenChat,
}: DynamicButtonSitePanelProps) {
  const [editing, setEditing] = useState(false);
  const [buttonLabel, setButtonLabel] = useState(item.buttonLabel);
  const [insightTitle, setInsightTitle] = useState(item.insightTitle);
  const [insightBody, setInsightBody] = useState(item.insightBody);
  const [editNote, setEditNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setButtonLabel(item.buttonLabel);
    setInsightTitle(item.insightTitle);
    setInsightBody(item.insightBody);
    setEditNote('');
    setEditing(false);
    setError(null);
    setSavedNotice(null);
  }, [item.id, item.buttonLabel, item.insightTitle, item.insightBody]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    setSavedNotice(null);
    try {
      await onSaveAdminEdit(item.id, {
        buttonLabel,
        insightTitle,
        insightBody,
        editNote: editNote.trim() || undefined,
      });
      setEditing(false);
      setEditNote('');
      setSavedNotice('Änderung gespeichert — Button-Site & Historie wurden fortgeschrieben.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="space-y-1.5 min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
              {item.isAdminOrigin ? (
                <span className="inline-flex items-center gap-1 font-semibold text-blue-700">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Admin Button-Site &amp; Insight</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Durch Community-Voting freigeschaltet</span>
                </span>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-700">{item.authorDomain}</span>
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">{item.editsHistory.length} Version(en)</span>
            </div>

            <h1 className="text-xl font-semibold text-slate-900">{item.insightTitle}</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdmin && (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 cursor-pointer"
              >
                {editing ? <X className="w-3.5 h-3.5" /> : <Pencil className="w-3.5 h-3.5" />}
                <span>{editing ? 'Bearbeitung schließen' : 'Im Interface bearbeiten'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenChat}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Im aAgent Chat fortsetzen</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Zurück</span>
            </button>
          </div>
        </div>

        {savedNotice && (
          <div className="px-3.5 py-2 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-800">
            {savedNotice}
          </div>
        )}
        {error && (
          <div className="px-3.5 py-2 bg-rose-50 border border-rose-200 rounded-lg text-xs text-rose-700">
            {error}
          </div>
        )}

        {editing && isAdmin ? (
          <form onSubmit={(e) => void handleSave(e)} className="space-y-4 bg-slate-50 border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-semibold text-slate-900">
              Admin-Bearbeitung (nur für Admin sichtbar — bisherige Funktionen bleiben unangetastet)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Button-Beschriftung
                </label>
                <input
                  type="text"
                  required
                  maxLength={48}
                  value={buttonLabel}
                  onChange={(e) => setButtonLabel(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Insight-Titel
                </label>
                <input
                  type="text"
                  required
                  maxLength={120}
                  value={insightTitle}
                  onChange={(e) => setInsightTitle(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Insight-Inhalt &amp; Beschreibung
              </label>
              <textarea
                required
                rows={6}
                value={insightBody}
                onChange={(e) => setInsightBody(e.target.value)}
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Änderungs-Notiz für Historie (optional)
              </label>
              <input
                type="text"
                maxLength={160}
                value={editNote}
                onChange={(e) => setEditNote(e.target.value)}
                placeholder="z. B. Neue Chat-Erkenntnisse ergänzt"
                className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Abbrechen
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{saving ? 'Speichert…' : 'Änderungen sichern'}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap bg-slate-50/70 border border-slate-200 rounded-xl p-5">
              {item.insightBody}
            </div>

            {item.createdFromChatMessage && (
              <div className="border border-slate-200 rounded-xl p-4 bg-white space-y-1">
                <div className="text-[11px] font-medium text-slate-500">
                  Ursprung aus dem AI Agent Chat:
                </div>
                <p className="text-xs text-slate-700 whitespace-pre-wrap">
                  {item.createdFromChatMessage}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 tabular-nums">
              <span className="inline-flex items-center gap-1">
                <Vote className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>
                  Stimmen: {item.votesUp} Pro / {item.votesDown} Contra
                </span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                {isAdmin
                  ? 'Admin-Modus: Über „Im Interface bearbeiten“ jederzeit anpassbar'
                  : 'Nicht-Admin-Ansicht: Neue eigene Vorschläge durchlaufen das Community-Voting'}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Append-only Revision Trail */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
          <History className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
          <span>Bearbeitungs- &amp; Freischaltungs-Historie ({item.editsHistory.length})</span>
        </div>
        <div className="divide-y divide-slate-100">
          {item.editsHistory.map((ev, idx) => (
            <div key={`${ev.editedAt}-${idx}`} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-medium text-slate-900">{ev.note}</span>
                <span className="mx-2 text-slate-300" aria-hidden="true">·</span>
                <span className="font-mono text-slate-600">{ev.editedBy}</span>
              </div>
              <span className="text-[11px] text-slate-500 tabular-nums">
                {new Date(ev.editedAt).toLocaleString('de-DE')}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
