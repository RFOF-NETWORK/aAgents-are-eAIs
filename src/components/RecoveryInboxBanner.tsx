import { useState } from 'react';
import { Check, Copy, KeyRound, RefreshCw, ShieldCheck, Trash2 } from 'lucide-react';
import type { AuthUser, RecoveryInboxMessage } from '../types/scanner';

interface RecoveryInboxBannerProps {
  authUser: AuthUser;
  partnerDisplayName?: string;
  messages: RecoveryInboxMessage[];
  loading: boolean;
  onRefresh: () => void;
  onDismissMessage: (messageId: string) => void;
  onUpdatePassword: (params: {
    target?: 'self' | 'partner';
    newPassword: string;
    otherAccountPassword?: string;
  }) => Promise<void>;
}

function formatRemaining(expiresAt: string): string {
  const diffMs = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Abgelaufen';
  const mins = Math.floor(diffMs / 60_000);
  const secs = Math.floor((diffMs % 60_000) / 1000);
  return `${mins}:${String(secs).padStart(2, '0')} Min.`;
}

export function RecoveryInboxBanner({
  authUser,
  partnerDisplayName,
  messages,
  loading,
  onRefresh,
  onDismissMessage,
  onUpdatePassword,
}: RecoveryInboxBannerProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmOtherPassword, setConfirmOtherPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMessage, setPwMessage] = useState<string | null>(null);
  const [pwError, setPwError] = useState<string | null>(null);

  const activeMessages = messages.filter(
    (m) => !m.used && Date.parse(m.expiresAt) > Date.now()
  );
  const showInbox = Boolean(authUser.isRecoveryAccount || messages.length > 0);
  const showPasswordPrompt = Boolean(authUser.needsPasswordReset);

  if (!showInbox && !showPasswordPrompt) return null;

  const handleCopy = async (id: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwMessage(null);
    if (newPassword.length < 8) {
      setPwError('Das neue Passwort muss mindestens 8 Zeichen lang sein.');
      return;
    }
    if (partnerDisplayName && !confirmOtherPassword) {
      setPwError(`Bitte gib das Passwort von ${partnerDisplayName} zur Bestätigung ein.`);
      return;
    }
    setPwBusy(true);
    try {
      await onUpdatePassword({
        target: 'self',
        newPassword,
        otherAccountPassword: confirmOtherPassword || undefined,
      });
      setNewPassword('');
      setConfirmOtherPassword('');
      setPwMessage('Neues Passwort gespeichert.');
    } catch (err) {
      setPwError(err instanceof Error ? err.message : 'Passwort konnte nicht geändert werden.');
    } finally {
      setPwBusy(false);
    }
  };

  return (
    <div className="mb-5 space-y-3">
      {showPasswordPrompt && (
        <form
          onSubmit={(e) => void handlePasswordSubmit(e)}
          className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
        >
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <KeyRound className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-semibold">
                Du bist per Einmal-Code angemeldet — bitte jetzt ein neues Passwort vergeben
              </div>
              <p className="text-amber-900/90 mt-0.5">
                Dein Zweit-Account wurde automatisch abgemeldet. Lege hier direkt ein neues Passwort für {authUser.displayName} fest{partnerDisplayName ? ` (Bestätigung mit Passwort von ${partnerDisplayName})` : ''}.
              </p>
              {pwError && <p className="text-rose-700 font-medium mt-1">{pwError}</p>}
              {pwMessage && <p className="text-emerald-800 font-medium mt-1">{pwMessage}</p>}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {partnerDisplayName && (
              <input
                type="password"
                required
                value={confirmOtherPassword}
                onChange={(e) => setConfirmOtherPassword(e.target.value)}
                placeholder={`Passwort von ${partnerDisplayName}`}
                autoComplete="current-password"
                className="px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600 w-52"
              />
            )}
            <input
              type="password"
              required
              minLength={8}
              maxLength={128}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Neues Passwort (mind. 8 Zeichen)"
              autoComplete="new-password"
              className="px-3 py-2 text-xs bg-white border border-amber-300 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-600 w-52"
            />
            <button
              type="submit"
              disabled={pwBusy}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {pwBusy ? 'Speichere...' : 'Passwort speichern'}
            </button>
          </div>
        </form>
      )}

      {showInbox && (
        <section
          aria-label="Recovery-Postfach für Einmal-Codes"
          className="rounded-xl border border-blue-200 bg-white overflow-hidden"
        >
          <div className="px-5 py-3 border-b border-blue-100 bg-blue-50/70 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
              <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>
                Recovery-Postfach ({authUser.displayName})
                {authUser.recoveryForUsername ? ` · Backup für @${authUser.recoveryForUsername}` : ''}
              </span>
            </div>

            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Aktualisieren</span>
            </button>
          </div>

          <div className="p-5 space-y-3">
            {activeMessages.length === 0 && messages.length === 0 ? (
              <p className="text-xs text-slate-600">
                Aktuell liegt kein Einmal-Code vor. Sobald auf deinem Hauptkonto{' '}
                <strong>„Passwort vergessen?“</strong> gedrückt wird, erscheint der 8-stellige Code hier zum Ablesen oder Kopieren.
              </p>
            ) : (
              <div className="space-y-2.5">
                {messages.map((msg) => {
                  const expired = !msg.used && Date.parse(msg.expiresAt) <= Date.now();
                  return (
                    <div
                      key={msg.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                          <span className="font-semibold text-slate-900">
                            Einmal-Code für {msg.fromDisplayName}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {msg.used
                              ? 'Bereits verwendet'
                              : expired
                              ? 'Abgelaufen'
                              : `Gültig: ${formatRemaining(msg.expiresAt)}`}
                          </span>
                        </div>
                        <div
                          className={`text-lg font-mono font-bold tracking-widest tabular-nums ${
                            msg.used || expired ? 'text-slate-400' : 'text-blue-800'
                          }`}
                        >
                          {msg.code}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!msg.used && !expired && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(msg.id, msg.code)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            {copiedId === msg.id ? (
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            <span>{copiedId === msg.id ? 'Kopiert' : 'Code kopieren'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDismissMessage(msg.id)}
                          aria-label="Nachricht entfernen"
                          className="p-1.5 text-slate-500 hover:text-rose-700 rounded-md hover:bg-slate-200/70 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              Hinweis: Du kannst diesen Code kopieren und im wartenden Login-Tab deines Hauptkontos einfügen. Sobald er dort bestätigt wird, loggt sich dieser Zweit-Account automatisch aus.
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
