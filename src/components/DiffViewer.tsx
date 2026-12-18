import { ExternalLink, Check, Minus, Plus } from 'lucide-react';
import type { ScanMatch } from '../types/scanner';

interface DiffViewerProps {
  match: ScanMatch;
}

function getSafeHref(url: string): string | null {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function DiffViewer({ match }: DiffViewerProps) {
  const safeUrl = getSafeHref(match.url);

  return (
    <div className="border-t border-slate-200 bg-slate-50/70 p-5">
      <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-200">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-700">
              {match.hasFullSource ? 'Quelltext verifiziert (GitHub Raw)' : 'Web-Index-Treffer'}
            </span>
            {match.repository && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">{match.repository}</span>
              </>
            )}
            {match.filePath && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono truncate max-w-xs">{match.filePath}</span>
              </>
            )}
            {typeof match.stars === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{match.stars.toLocaleString('de-DE')} Sterne</span>
              </>
            )}
          </div>
          <h4 className="mt-1 text-base font-semibold text-slate-900 break-words">
            {match.title}
          </h4>
          <p className="mt-1 text-sm text-slate-600 leading-relaxed">
            {match.explanation}
          </p>
        </div>

        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0"
          >
            <span>Quelle öffnen</span>
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        )}
      </div>

      {/* Similarity Breakdown Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 py-4 border-b border-slate-200">
        <div>
          <div className="text-xs text-slate-500">Gesamt-Score</div>
          <div className="mt-0.5 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {match.similarity.overallScore}%
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Identische Zeilen</div>
          <div className="mt-0.5 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {match.hasFullSource ? `${match.similarity.exactLineRatio}%` : '—'}
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Struktur (4-Gram)</div>
          <div className="mt-0.5 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {match.similarity.kgramOverlap}%
          </div>
        </div>
        <div>
          <div className="text-xs text-slate-500">Token-Jaccard</div>
          <div className="mt-0.5 text-lg font-semibold text-slate-900 font-mono tabular-nums">
            {match.similarity.tokenJaccard}%
          </div>
        </div>
      </div>

      {/* Side-by-side diff if full source is available */}
      {match.diffLines.length > 0 ? (
        <div className="mt-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <span className="text-xs font-medium text-slate-700">
              Zeilenweiser Abgleich (Dein Snippet vs. Gefundene Quelle)
            </span>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                Identisch
              </span>
              <span className="inline-flex items-center gap-1">
                <Minus className="w-3.5 h-3.5 text-rose-700" aria-hidden="true" />
                Nur in Eingabe
              </span>
              <span className="inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5 text-amber-700" aria-hidden="true" />
                Nur in Quelle
              </span>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white overflow-hidden">
            <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 font-mono text-xs">
              {match.diffLines.map((line, idx) => {
                const rowStyle =
                  line.type === 'match'
                    ? 'bg-emerald-50/60 text-slate-900'
                    : line.type === 'removed'
                    ? 'bg-rose-50/70 text-rose-950'
                    : 'bg-amber-50/70 text-amber-950';

                return (
                  <div
                    key={idx}
                    className={`grid grid-cols-1 md:grid-cols-2 ${rowStyle}`}
                  >
                    <div className="flex items-start gap-2 px-3 py-1 md:border-r border-slate-100 overflow-x-auto">
                      <span className="w-7 shrink-0 text-right text-slate-400 select-none tabular-nums">
                        {line.leftLineNumber ?? ''}
                      </span>
                      <span className="whitespace-pre">{line.leftText || ' '}</span>
                    </div>
                    <div className="flex items-start gap-2 px-3 py-1 overflow-x-auto">
                      <span className="w-7 shrink-0 text-right text-slate-400 select-none tabular-nums">
                        {line.rightLineNumber ?? ''}
                      </span>
                      <span className="whitespace-pre">{line.rightText || ' '}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-4 text-xs text-slate-600">
          Für diesen Web-Treffer liegt keine direkte Raw-Datei vor. Öffne die Quelle oben, um den Code direkt auf der Zielseite einzusehen.
        </div>
      )}
    </div>
  );
}
