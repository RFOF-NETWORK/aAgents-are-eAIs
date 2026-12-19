import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { AuthUser } from '../types/scanner';

interface RecoveryAccountModalProps {
  open: boolean;
  mandatory: boolean;
  authUser: AuthUser;
  onSetup: (params: {
    mode: 'create' | 'link';
    username: string;
    password: string;
  }) => Promise<void>;
  onLogout: () => void;
  onClose?: () => void;
}

export function RecoveryAccountModal({
  open,
  mandatory,
  authUser,
  onSetup,
  onLogout,
  onClose,
}: RecoveryAccountModalProps) {
  const reservedName = authUser.reservedRecoveryUsername;
  const isAddingThirdAccount = Boolean(
    authUser.isRfofNetwork &&
      reservedName &&
      authUser.recoveryAccountKey &&
      !(authUser.secondaryAccounts || []).some((s) => s.userKey === 'satoramys')
  );
  const [step, setStep] = useState<1 | 2>(1);
  const [mode, setMode] = useState<'create' | 'link'>('create');
  const [username, setUsername] = useState(reservedName || '');
  const [password, setPassword] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneName, setDoneName] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStep(1);
      setMode('create');
      setUsername(reservedName || '');
      setPassword('');
      setPasswordConfirm('');
      setError(null);
      setDoneName(null);
    }
  }, [open, reservedName]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedUser = (reservedName || username).trim();
    if (trimmedUser.length < 3) {
      setError('Bitte gib einen Nutzernamen mit mindestens 3 Zeichen ein.');
      return;
    }
    if (password.length < 8) {
      setError('Das Passwort muss mindestens 8 Zeichen lang sein.');
      return;
    }
    if (mode === 'create' && password !== passwordConfirm) {
      setError('Die beiden Passwörter stimmen nicht überein.');
      return;
    }

    setBusy(true);
    try {
      await onSetup({
        mode,
        username: trimmedUser,
        password,
      });
      setDoneName(`@${trimmedUser.replace(/^@+/, '')}`);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Zweit-Account konnte nicht eingerichtet werden.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/55 p-4 backdrop-blur-[1px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="recovery-modal-title"
    >
      <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs text-slate-500">
              Sicherheits-Einrichtung · Schritt {doneName ? 'Fertig' : `${step}/2`}
              {mandatory && !doneName ? ' · Pflicht vor erstem Start' : ''}
            </div>
            <h2 id="recovery-modal-title" className="text-base font-semibold text-slate-900">
              {doneName
                ? isAddingThirdAccount
                  ? 'Dritt-Account aktiv gespeichert'
                  : 'Zweit-Account aktiv verknüpft'
                : reservedName
                ? isAddingThirdAccount
                  ? `Dritt-Account @${reservedName} in @RFOF-NETWORK anlegen`
                  : `Fest reservierten Zweit-Account @${reservedName} anlegen`
                : 'Zweit-Account für Notfall-Anmeldung einrichten'}
            </h2>
          </div>

          {!mandatory && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Dialog schließen"
              className="p-1.5 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-200/70 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="p-6 space-y-5">
          {doneName ? (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 leading-relaxed">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {doneName} ist jetzt fest mit {authUser.displayName} verbunden.
                  </p>
                  <p>
                    Niemand sonst kann diesen Namen erstellen oder übernehmen. Falls du dein Passwort für{' '}
                    <span className="font-semibold">{authUser.displayName}</span> vergisst, klicke beim Login auf{' '}
                    <span className="font-semibold">„Passwort vergessen?“</span> — der Einmal-Code landet direkt in{' '}
                    <span className="font-semibold">{doneName}</span>.
                  </p>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => onClose?.()}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Weiter in meinen Arbeitsbereich
                </button>
              </div>
            </div>
          ) : step === 1 ? (
            <div className="space-y-4">
              <p className="text-sm text-slate-700 leading-relaxed">
                Bevor du <span className="font-semibold text-slate-900">{authUser.displayName}</span> vollständig nutzt, richtest du einen <span className="font-semibold text-slate-900">Zweit-Account mit einem eigenen Passwort</span> ein.
              </p>

              <div className="space-y-3 text-xs text-slate-600 leading-relaxed border-t border-b border-slate-200 py-4">
                <div className="flex items-start gap-2.5">
                  <KeyRound className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-slate-900">1. Eigenes zweites Passwort:</strong> Nutze für den Zweit-Account ein anderes Passwort als für dein Hauptkonto. Das System prüft das automatisch.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-slate-900">2. Einmal-Code bei „Passwort vergessen“:</strong> Der 8-stellige Einmal-Code (15 Min. gültig) wird verschlüsselt in deinem Zweit-Account zugestellt.
                  </span>
                </div>
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-blue-700 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    <strong className="text-slate-900">3. Automatischer Logout des Zweit-Accounts:</strong> Öffne den Zweit-Account in einem zweiten Browser-Tab, kopiere den Code und gib ihn im wartenden Tab ein. Der Zweit-Account wird dabei automatisch abgemeldet.
                  </span>
                </div>
              </div>

              {reservedName && (
                <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-900 leading-relaxed">
                  {isAddingThirdAccount ? (
                    <>
                      <strong className="font-mono font-semibold">@{reservedName}</strong> kann ausschließlich hier im Haupt-Account <strong className="font-semibold">{authUser.displayName}</strong> erstellt werden. Er wird automatisch in <strong>@RFOF-NETWORK</strong> und <strong>{authUser.recoveryDisplayName || '@Satoramy'}</strong> gespeichert.
                    </>
                  ) : (
                    <>
                      Für <strong className="font-semibold">{authUser.displayName}</strong> ist der Zweit-Account{' '}
                      <strong className="font-mono font-semibold">@{reservedName}</strong> fest reserviert. Niemand anderes kann diesen Namen registrieren — lege ihn jetzt mit deinem persönlichen Passwort an.
                    </>
                  )}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                {mandatory ? (
                  <button
                    type="button"
                    onClick={onLogout}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Abmelden</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => onClose?.()}
                    className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    Abbrechen
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{reservedName ? `@${reservedName} jetzt anlegen` : 'Zweit-Account einrichten'}</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {!reservedName && (
                <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('create');
                      setError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'create'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Neu erstellen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('link');
                      setError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      mode === 'link'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Bestehenden verknüpfen</span>
                  </button>
                </div>
              )}

              <div className="space-y-3">
                <div>
                  <label
                    htmlFor="recovery-setup-username"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    Nutzername des Zweit-Accounts
                  </label>
                  <input
                    id="recovery-setup-username"
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    readOnly={Boolean(reservedName)}
                    value={reservedName || username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="z. B. mein-backup-konto"
                    className={`w-full px-3 py-2 text-xs rounded-lg border text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600 ${
                      reservedName
                        ? 'bg-slate-100 border-slate-200 font-semibold'
                        : 'bg-slate-50 border-slate-200'
                    }`}
                  />
                  {reservedName && (
                    <p className="mt-1 text-[11px] text-slate-500">
                      Festcodiert und exklusiv für {authUser.displayName} reserviert.
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="recovery-setup-password"
                    className="block text-xs font-medium text-slate-700 mb-1"
                  >
                    {mode === 'create'
                      ? 'Eigenes Passwort (mind. 8 Zeichen, anders als Hauptkonto)'
                      : 'Passwort dieses bestehenden Zweit-Accounts'}
                  </label>
                  <input
                    id="recovery-setup-password"
                    type="password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    autoComplete="new-password"
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                {mode === 'create' && (
                  <div>
                    <label
                      htmlFor="recovery-setup-password-confirm"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Passwort wiederholen
                    </label>
                    <input
                      id="recovery-setup-password-confirm"
                      type="password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={passwordConfirm}
                      onChange={(e) => setPasswordConfirm(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="new-password"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                )}
              </div>

              {error && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStep(1);
                    setError(null);
                  }}
                  className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Zurück</span>
                </button>

                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {busy
                      ? 'Speichere...'
                      : mode === 'create'
                      ? 'Zweit-Account erstellen & verknüpfen'
                      : 'Zweit-Account verknüpfen'}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
