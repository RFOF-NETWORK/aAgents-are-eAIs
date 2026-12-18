import { ArrowRight, KeyRound, Settings, ShieldCheck, X } from 'lucide-react';

export interface MiniTutorialState {
  open: boolean;
  step: 1 | 2 | 3;
  detectedKeyName?: string;
  targetSecretId?: string;
}

interface MiniTutorialPopupProps {
  state: MiniTutorialState;
  isAuthenticated: boolean;
  onNextStep: () => void;
  onGoToSettings: () => void;
  onGoToLogin: () => void;
  onDismiss: () => void;
}

export function MiniTutorialPopup({
  state,
  isAuthenticated,
  onNextStep,
  onGoToSettings,
  onGoToLogin,
  onDismiss,
}: MiniTutorialPopupProps) {
  if (!state.open) return null;

  return (
    <aside
      role="dialog"
      aria-label="Wegleitungs-Tutorial für Settings"
      className="fixed bottom-5 right-5 z-50 w-88 max-w-[calc(100vw-2rem)] bg-white border border-slate-300 shadow-xl rounded-xl p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-blue-50 border border-blue-200 flex items-center justify-center shrink-0">
            {state.step === 1 ? (
              <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
            ) : state.step === 2 ? (
              <Settings className="w-4 h-4 text-blue-700" aria-hidden="true" />
            ) : (
              <KeyRound className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            )}
          </div>
          <div>
            <div className="text-[11px] font-mono text-slate-500">
              Wegleitung · Schritt {state.step}/3
            </div>
            <h3 className="text-xs font-semibold text-slate-900">
              {state.step === 1
                ? state.detectedKeyName
                  ? `Secret „${state.detectedKeyName}“ verschleiert`
                  : 'Secrets & Konfigurationen im Blick'
                : state.step === 2
                ? 'Direkt zu deinen Settings'
                : 'Hier in Settings gespeichert'}
            </h3>
          </div>
        </div>

        {/* Prominent X right on the very first popup so users can skip immediately */}
        <button
          type="button"
          onClick={onDismiss}
          title="Tutorial schließen (wenn du es selbst findest)"
          aria-label="Tutorial schließen"
          className="p-1 text-slate-400 hover:text-slate-900 rounded-md hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      <p className="text-xs text-slate-600 leading-relaxed">
        {state.step === 1 &&
          (state.detectedKeyName
            ? `Erkannte Secrets werden im Chat automatisch verschleiert und direkt unter „Settings“ (nicht im Chat-Verlauf) gespeichert. Klicke „Weiter“, um dich dorthin leiten zu lassen – oder „X“, falls du den Weg schon kennst.`
            : `Alle generierten Baukasten-Daten und erkannten Chat-Secrets landen geordnet in „Settings“. Klicke „Weiter“ zur Führung oder „X“ zum Überspringen.`)}
        {state.step === 2 &&
          (isAuthenticated
            ? 'In der oberen Navigationsleiste öffnet „Settings“ deinen Tresor für Konfigurationen und verschleierte Secrets. Klicke unten, um direkt dorthin zu springen.'
            : 'Melde dich zuerst kurz oben über „Anmelden“ an, damit deine persönlichen Settings freigeschaltet und dauerhaft gesichert werden.')}
        {state.step === 3 &&
          'Hier siehst du deinen markierten Eintrag. Über „Anzeigen“ oder „Kopieren“ greifst du jederzeit sicher auf den Wert zu.'}
      </p>

      <div className="flex items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onDismiss}
          className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          Überspringen
        </button>

        {state.step === 1 && (
          <button
            type="button"
            onClick={onNextStep}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
          >
            <span>Weiter</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}

        {state.step === 2 && (
          <button
            type="button"
            onClick={isAuthenticated ? onGoToSettings : onGoToLogin}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
          >
            <span>{isAuthenticated ? 'Zu Settings führen' : 'Zum Login führen'}</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}

        {state.step === 3 && (
          <button
            type="button"
            onClick={onDismiss}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 cursor-pointer"
          >
            Verstanden
          </button>
        )}
      </div>
    </aside>
  );
}
