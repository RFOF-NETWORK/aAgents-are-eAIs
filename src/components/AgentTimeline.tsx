import { useState } from 'react';
import { ChevronDown, ChevronRight, CheckCircle2, Search, Terminal, Wrench } from 'lucide-react';
import type { AgentStepEvent } from '../types/scanner';

interface AgentTimelineProps {
  steps: AgentStepEvent[];
  isRunning: boolean;
  defaultExpanded?: boolean;
}

function stepIcon(kind: AgentStepEvent['kind']) {
  if (kind === 'tool_call') return <Wrench className="w-3.5 h-3.5 text-blue-700 shrink-0" aria-hidden="true" />;
  if (kind === 'tool_result') return <Search className="w-3.5 h-3.5 text-slate-700 shrink-0" aria-hidden="true" />;
  if (kind === 'final') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />;
  return <Terminal className="w-3.5 h-3.5 text-slate-600 shrink-0" aria-hidden="true" />;
}

export function AgentTimeline({
  steps,
  isRunning,
  defaultExpanded = true,
}: AgentTimelineProps) {
  const [expanded, setExpanded] = useState(defaultExpanded);

  if (steps.length === 0 && !isRunning) return null;

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full px-5 py-3.5 flex items-center justify-between gap-4 text-left bg-slate-50/70 hover:bg-slate-100/70 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="text-xs font-semibold text-slate-900">
            {isRunning ? 'KI-Agent arbeitet...' : 'Agent-Arbeitsprotokoll'}
          </span>
          <span aria-hidden="true" className="text-slate-300">·</span>
          <span className="text-xs text-slate-500 tabular-nums">
            {steps.length} {steps.length === 1 ? 'Schritt' : 'Schritte'}
          </span>
        </div>
        {expanded ? (
          <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
        ) : (
          <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" aria-hidden="true" />
        )}
      </button>

      {expanded && (
        <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
          {steps.map((evt) => (
            <div key={evt.id} className="px-5 py-3 flex items-start gap-3">
              <div className="mt-0.5">{stepIcon(evt.kind)}</div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono text-slate-400 tabular-nums">
                    {String(evt.step).padStart(2, '0')}
                  </span>
                  <span className="font-medium text-slate-900">{evt.title}</span>
                  {evt.toolName && (
                    <>
                      <span aria-hidden="true" className="text-slate-300">·</span>
                      <span className="font-mono text-slate-500">{evt.toolName}</span>
                    </>
                  )}
                </div>
                {evt.detail && (
                  <p className="mt-0.5 text-xs text-slate-600 break-words font-mono">
                    {evt.detail}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
