import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  KeyRound,
  LogIn,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  fetchRecoveryInboxRemote,
  loginAccount,
  logoutAccount,
  type DualBackendConfig,
} from '../lib/dualClient';
import type { AuthUser, RecoveryInboxMessage } from '../types/scanner';

const TEMP_TOKEN_KEY = 'codetrace_temp_recovery_token';
const TEMP_USER_KEY = 'codetrace_temp_recovery_user';

interface TempRecoverySessionViewProps {
  primaryUsername: string;
  initialStatusMessage?: string | null;
  backendConfig: DualBackendConfig;
  onVerifyRecoveryCode: (params: {
    username: string;
    code: string;
    newPassword?: string;
  }) => Promise<void>;
  onCancel: () => void;
}

export function TempRecoverySessionView({
  primaryUsername,
  initialStatusMessage,
  backendConfig,
  onVerifyRecoveryCode,
  onCancel,
}: TempRecoverySessionViewProps) {
  const [targetUsername, setTargetUsername] = useState(primaryUsername);
  const [subUsername, setSubUsername] = useState('');
  const [subPassword, setSubPassword] = useState('');
  const [tempUser, setTempUser] = useState<AuthUser | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.sessionStorage.getItem(TEMP_USER_KEY);
      return raw ? (JSON.parse(raw) as AuthUser) : null;
    } catch {
      return null;
    }
  });
  const [tempToken, setTempToken] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    try {
      return window.sessionStorage.getItem(TEMP_TOKEN_KEY) || '';
    } catch {
      return '';
    }
  });

  const [loginBusy, setLoginBusy] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [messages, setMessages] = useState<RecoveryInboxMessage[]>([]);
  const [inboxLoading, setInboxLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [codeInput, setCodeInput] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  useEffect(() => {
    if (primaryUsername) {
      setTargetUsername(primaryUsername);
    }
  }, [primaryUsername]);

  const clearTempSession = () => {
    setTempUser(null);
    setTempToken('');
    setMessages([]);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(TEMP_TOKEN_KEY);
        window.sessionStorage.removeItem(TEMP_USER_KEY);
      } catch {
        // Ignore storage errors
      }
    }
  };

  const loadInbox = async (tokenOverride?: string) => {
    const activeToken = tokenOverride || tempToken;
    if (!activeToken) return;
    setInboxLoading(true);
    try {
      const res = await fetchRecoveryInboxRemote({
        ...backendConfig,
        authToken: activeToken,
      });
      if (res.autoLoggedOut) {
        clearTempSession();
        return;
      }
      setMessages(res.messages);
    } catch {
      // Keep previous list on transient hiccup
    } finally {
      setInboxLoading(false);
    }
  };

  useEffect(() => {
    if (!tempToken) return;
    void loadInbox(tempToken);
    const timer = window.setInterval(() => {
      void loadInbox(tempToken);
    }, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tempToken]);

  const handleTempLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginBusy(true);
    setLoginError(null);
    try {
      const res = await loginAccount(subUsername.trim(), subPassword, {
        ...backendConfig,
        authToken: '',
      });
      setTempUser(res.user);
      setTempToken(res.authToken);
      setSubPassword('');
      if (typeof window !== 'undefined') {
        try {
          window.sessionStorage.setItem(TEMP_TOKEN_KEY, res.authToken);
          window.sessionStorage.setItem(TEMP_USER_KEY, JSON.stringify(res.user));
        } catch {
          // Ignore storage errors
        }
      }
      await loadInbox(res.authToken);
    } catch (err) {
      setLoginError(
        err instanceof Error ? err.message : 'Anmeldung im Zweit-Account fehlgeschlagen.'
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const handleUseCode = async (item: RecoveryInboxMessage) => {
    setCodeInput(item.code.toUpperCase());
    setCopiedId(item.id);
    try {
      await navigator.clipboard.writeText(item.code);
    } catch {
      // Clipboard optional
    }
    window.setTimeout(() => setCopiedId(null), 1600);
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setVerifyBusy(true);
    setVerifyError(null);
    try {
      await onVerifyRecoveryCode({
        username: targetUsername.trim(),
        code: codeInput.trim(),
        newPassword: newPassword.trim() || undefined,
      });
      clearTempSession();
    } catch (err) {
      setVerifyError(
        err instanceof Error ? err.message : 'Einmal-Code ungültig oder abgelaufen.'
      );
    } finally {
      setVerifyBusy(false);
    }
  };

  const handleCancelClick = async () => {
    if (tempToken) {
      void logoutAccount({ ...backendConfig, authToken: tempToken }).catch(() => {});
    }
    clearTempSession();
    onCancel();
  };

  const activeMessages = messages.filter((m) => !m.used && m.code && m.code !== '••••-••••');

  return (
    <div className="max-w-4xl mx-auto py-4 space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-5 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-medium text-blue-700">
              <ShieldCheck className="w-4 h-4" aria-hidden="true" />
              <span>Temporäre Wiederherstellungs-Session (isolierter Tab)</span>
            </div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              Zweit-Account anmelden &amp; Einmal-Code einlösen
            </h1>
            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
              Diese Ansicht nutzt eine getrennte, temporäre Sitzung nur für die Wiederherstellung von{' '}
              <strong>@{targetUsername || 'deinem Haupt-Account'}</strong>. Deine dauerhafte Anmeldung in anderen Tabs bleibt unverändert.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCancelClick()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Zurück zum Login</span>
          </button>
        </div>

        <div className="p-6 space-y-6">
          {initialStatusMessage && (
            <div className="rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-xs text-blue-950 leading-relaxed">
              {initialStatusMessage}
            </div>
          )}

          {/* Step 1: Temporary Login into Secondary Recovery Account */}
          <section className="rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-slate-900">
                1. Temporär in deinen Zweit-Account einloggen
              </div>
              {tempUser && (
                <button
                  type="button"
                  onClick={() => {
                    void logoutAccount({ ...backendConfig, authToken: tempToken }).catch(() => {});
                    clearTempSession();
                  }}
                  className="text-xs font-medium text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Anderen Zweit-Account verwenden
                </button>
              )}
            </div>

            {!tempUser ? (
              <form onSubmit={handleTempLogin} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="temp-sub-username"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Zweit-Account Nutzername
                    </label>
                    <input
                      id="temp-sub-username"
                      type="text"
                      required
                      value={subUsername}
                      onChange={(e) => setSubUsername(e.target.value)}
                      placeholder="z. B. Satoramy oder Satoramys"
                      autoComplete="off"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="temp-sub-password"
                      className="block text-xs font-medium text-slate-700 mb-1"
                    >
                      Passwort des Zweit-Accounts
                    </label>
                    <input
                      id="temp-sub-password"
                      type="password"
                      required
                      value={subPassword}
                      onChange={(e) => setSubPassword(e.target.value)}
                      placeholder="••••••••"
                      autoComplete="off"
                      className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                    />
                  </div>
                </div>
                {loginError && (
                  <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                    {loginError}
                  </div>
                )}
                <button
                  type="submit"
                  disabled={loginBusy}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{loginBusy ? 'Melde temporär an...' : 'Temporär anmelden & Code abrufen'}</span>
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                  <span>
                    Temporär angemeldet als <strong>{tempUser.displayName}</strong> (wird nach Einlösung automatisch wieder abgemeldet)
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadInbox()}
                    disabled={inboxLoading}
                    className="inline-flex items-center gap-1 text-blue-700 font-medium hover:underline cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${inboxLoading ? 'animate-spin' : ''}`} />
                    <span>Aktualisieren</span>
                  </button>
                </div>

                {activeMessages.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Noch kein aktiver Einmal-Code in diesem Postfach sichtbar. Die Liste aktualisiert sich automatisch alle 4 Sekunden.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeMessages.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50/60 px-4 py-3"
                      >
                        <div className="space-y-0.5">
                          <div className="text-[11px] text-slate-600">
                            Einmal-Code für <strong>{item.fromDisplayName}</strong>
                          </div>
                          <div className="font-mono text-base font-bold tracking-widest text-slate-900">
                            {item.code}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleUseCode(item)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>
                            {copiedId === item.id
                              ? 'Kopiert & übernommen'
                              : 'Übernehmen & kopieren'}
                          </span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Step 2: Redeem OTP & Sign Into Primary Account */}
          <form onSubmit={handleVerifySubmit} className="rounded-xl border border-slate-200 p-5 space-y-4">
            <div className="text-sm font-semibold text-slate-900">
              2. Mit Einmal-Code in den Haupt-Account einloggen
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="temp-primary-username"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Haupt-Account
                </label>
                <input
                  id="temp-primary-username"
                  type="text"
                  required
                  value={targetUsername}
                  onChange={(e) => setTargetUsername(e.target.value)}
                  placeholder="z. B. RFOF-NETWORK"
                  className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
              <div>
                <label
                  htmlFor="temp-otp-code"
                  className="block text-xs font-medium text-slate-700 mb-1"
                >
                  Einmal-Code (8 Zeichen)
                </label>
                <input
                  id="temp-otp-code"
                  type="text"
                  required
                  value={codeInput}
                  onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                  placeholder="XXXX-XXXX"
                  className="w-full px-3 py-2 text-xs font-mono tracking-wider uppercase bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="temp-new-password"
                className="block text-xs font-medium text-slate-700 mb-1"
              >
                Optional: direkt neues Passwort für den Haupt-Account festlegen (mind. 8 Zeichen)
              </label>
              <input
                id="temp-new-password"
                type="password"
                minLength={8}
                maxLength={128}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Leer lassen, um es später in den Settings zu ändern"
                autoComplete="new-password"
                className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            {verifyError && (
              <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                {verifyError}
              </div>
            )}

            <button
              type="submit"
              disabled={verifyBusy || !targetUsername.trim() || codeInput.trim().length < 6}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {verifyBusy
                  ? 'Prüfe Einmal-Code...'
                  : 'Einmal-Code einlösen & dauerhaft anmelden'}
              </span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
