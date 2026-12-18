import { useState } from 'react';
import { Check, Copy, Download, Terminal } from 'lucide-react';
import { PYTHON_REQUIREMENTS, PYTHON_SCANNER_SCRIPT } from '../lib/pythonScriptTemplate';

export function PythonExportView() {
  const [copiedScript, setCopiedScript] = useState(false);
  const [copiedReqs, setCopiedReqs] = useState(false);

  const handleCopyScript = async () => {
    await navigator.clipboard.writeText(PYTHON_SCANNER_SCRIPT);
    setCopiedScript(true);
    setTimeout(() => setCopiedScript(false), 1800);
  };

  const handleCopyReqs = async () => {
    await navigator.clipboard.writeText(PYTHON_REQUIREMENTS);
    setCopiedReqs(true);
    setTimeout(() => setCopiedReqs(false), 1800);
  };

  const handleDownload = () => {
    const blob = new Blob([PYTHON_SCANNER_SCRIPT], { type: 'text/x-python;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'plagiat_scanner.py';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-200 pb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Eigenständiges Python-CLI-Skript
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Wenn du den Code-Plagiat-Scanner lokal im Terminal, in CI/CD-Pipelines oder automatisiert über Dateien ausführen möchtest, kannst du dieses vollständige Python-Skript direkt herunterladen und starten.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleCopyScript}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
          >
            {copiedScript ? <Check className="w-4 h-4 text-emerald-600" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
            <span>{copiedScript ? 'Kopiert' : 'Code kopieren'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>plagiat_scanner.py laden</span>
          </button>
        </div>
      </div>

      {/* Step-by-step execution instructions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">01. Virtuelle Umgebung & Pakete</div>
          <h2 className="mt-1 text-base font-semibold text-slate-900">Abhängigkeiten installieren</h2>
          <pre className="mt-3 p-3 bg-slate-900 text-slate-100 rounded-lg text-xs overflow-x-auto">
{`python3 -m venv .venv
source .venv/bin/activate
pip install google-genai requests`}
          </pre>
          <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
            <span>requirements.txt</span>
            <button
              type="button"
              onClick={handleCopyReqs}
              className="text-blue-700 hover:underline font-medium"
            >
              {copiedReqs ? 'Kopiert' : 'requirements kopieren'}
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">02. Zugangsdaten setzen</div>
          <h2 className="mt-1 text-base font-semibold text-slate-900">API-Keys konfigurieren</h2>
          <pre className="mt-3 p-3 bg-slate-900 text-slate-100 rounded-lg text-xs overflow-x-auto">
{`export GEMINI_API_KEY="dein-key"
# Optional für /search/code:
export GITHUB_TOKEN="ghp_..."`}
          </pre>
          <p className="mt-3 text-xs text-slate-500 leading-relaxed">
            Ohne GITHUB_TOKEN nutzt das Skript automatisch den öffentlichen GitHub-Repository-Endpunkt sowie Google Search Grounding.
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">03. Scanner starten</div>
          <h2 className="mt-1 text-base font-semibold text-slate-900">Datei oder Stdin prüfen</h2>
          <pre className="mt-3 p-3 bg-slate-900 text-slate-100 rounded-lg text-xs overflow-x-auto">
{`# Datei direkt prüfen:
python plagiat_scanner.py beispiel.py

# Oder Code interaktiv einfügen:
python plagiat_scanner.py`}
          </pre>
          <p className="mt-3 text-xs text-slate-500 leading-relaxed flex items-center gap-1.5">
            <Terminal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Gibt Treffer sortiert nach Ähnlichkeit (%) im Terminal aus.</span>
          </p>
        </div>
      </div>

      {/* Full Script Source */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-slate-50">
          <span className="text-xs font-mono font-medium text-slate-700">plagiat_scanner.py</span>
          <span className="text-xs text-slate-500 tabular-nums">
            {PYTHON_SCANNER_SCRIPT.split('\n').length} Zeilen · Python 3.10+
          </span>
        </div>
        <pre className="p-5 bg-slate-950 text-slate-100 text-xs leading-relaxed overflow-x-auto max-h-[540px]">
          <code>{PYTHON_SCANNER_SCRIPT}</code>
        </pre>
      </div>
    </div>
  );
}
