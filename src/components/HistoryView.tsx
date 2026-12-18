import { Trash2, ArrowUpRight } from 'lucide-react';
import type { ScanResponse } from '../types/scanner';

export interface HistoryEntry {
  id: string;
  codePreview: string;
  fullCode: string;
  result: ScanResponse;
}

interface HistoryViewProps {
  entries: HistoryEntry[];
  authDisplayName?: string;
  onLoadEntry: (entry: HistoryEntry) => void;
  onDeleteEntry: (id: string) => void;
  onClearAll: () => void;
  onGoToScanner: () => void;
  onGoToCenter?: () => void;
}

export function HistoryView({
  entries,
  authDisplayName,
  onLoadEntry,
  onDeleteEntry,
  onClearAll,
  onGoToScanner,
  onGoToCenter,
}: HistoryViewProps) {
  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {authDisplayName
              ? `Privater Prüfverlauf (${authDisplayName})`
              : 'Sitzungsverlauf (Nicht angemeldet)'}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {authDisplayName
              ? `Deine Plagiatsprüfungen sind unter ${authDisplayName} isoliert und werden bei Logout sauber aus diesem Browser entfernt.`
              : 'Ohne Login bleibt der Verlauf nur im Arbeitsspeicher dieser Sitzung. Melde dich im Agent Center an, um ihn dauerhaft und privat unter deinem Nutzernamen zu sichern.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!authDisplayName && onGoToCenter && (
            <button
              type="button"
              onClick={onGoToCenter}
              className="px-3.5 py-2 text-xs font-semibold text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Im Agent Center anmelden
            </button>
          )}

          {entries.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-rose-700 bg-white border border-slate-200 rounded-lg hover:bg-rose-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Verlauf leeren</span>
            </button>
          )}
        </div>
      </div>

      {entries.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
          <h2 className="text-base font-semibold text-slate-900">Noch keine Prüfungen gespeichert</h2>
          <p className="mt-2 text-sm text-slate-600 max-w-md mx-auto">
            Sobald du ein Code-Snippet im Scanner prüfst, erscheint das Ergebnis automatisch hier zum späteren Vergleich.
          </p>
          <button
            type="button"
            onClick={onGoToScanner}
            className="mt-5 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors cursor-pointer"
          >
            Zum Code-Scanner
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-500">
                  <th className="py-3 px-4">Zeitpunkt</th>
                  <th className="py-3 px-4">Sprache</th>
                  <th className="py-3 px-4">Code-Vorschau</th>
                  <th className="py-3 px-4 text-right">Treffer</th>
                  <th className="py-3 px-4 text-right">Max. Ähnlichkeit</th>
                  <th className="py-3 px-4 text-right">Aktionen</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {entries.map((entry) => {
                  const dateLabel = new Date(entry.result.scannedAt).toLocaleString('de-DE', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  });
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                        {dateLabel}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700 capitalize whitespace-nowrap">
                        <div>{entry.result.detectedLanguage}</div>
                        {entry.result.targetLabel && entry.result.targetType && entry.result.targetType !== 'code' && (
                          <div className="text-[11px] font-normal text-slate-500 truncate max-w-[140px]">
                            {entry.result.targetLabel}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 max-w-md truncate">
                        {entry.codePreview}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs text-slate-700 tabular-nums">
                        {entry.result.matches.length}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-xs font-semibold text-slate-900 tabular-nums">
                        {entry.result.overallMaxSimilarity}%
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onLoadEntry(entry)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 hover:text-blue-800 hover:underline"
                          >
                            <span>Öffnen</span>
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteEntry(entry.id)}
                            aria-label="Eintrag löschen"
                            className="p-1.5 text-slate-400 hover:text-rose-700 transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
