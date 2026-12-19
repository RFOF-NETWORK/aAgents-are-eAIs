import { useState } from 'react';
import {
  Blocks,
  Check,
  Copy,
  Eye,
  EyeOff,
  HelpCircle,
  KeyRound,
  Link2,
  Lock,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wallet,
} from 'lucide-react';
import { PQC_STRATEGIES } from '../../shared/pqcBlockchain';
import { maskSecretValue } from '../../shared/secretVault';
import type {
  AccountVaultInfo,
  AuthUser,
  ChainLedgerStatus,
  PasswordHistoryEntryView,
  PqcStrategyId,
  SavedSettingSecret,
} from '../types/scanner';

interface SettingsViewProps {
  authUser: AuthUser | null;
  accountVault: AccountVaultInfo | null;
  chainStatus: ChainLedgerStatus | null;
  secrets: SavedSettingSecret[];
  highlightSecretId?: string | null;
  onAddSecret: (secret: SavedSettingSecret) => void;
  onDeleteSecret: (id: string) => void;
  onSnapshotGeneratedConfig: () => void;
  onLinkIdentity: (params: {
    mode: 'credentials' | 'wallet';
    username?: string;
    password?: string;
    otherAccountPassword?: string;
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
  }) => Promise<void>;
  onUpdatePassword: (params: {
    target?: 'self' | 'partner';
    targetUserKey?: string;
    newPassword: string;
    otherAccountPassword?: string;
  }) => Promise<void>;
  onSelectPqcStrategy: (strategy: PqcStrategyId) => Promise<void>;
  onAnchorSettingsToChain: () => Promise<void>;
  onStartTutorial: () => void;
  onOpenRecoverySetup: () => void;
  onRequireLogin: () => void;
}

function categoryLabel(cat: SavedSettingSecret['category']): string {
  switch (cat) {
    case 'secret':
      return 'Secret / Key';
    case 'cloud-config':
      return 'Cloud-Konfiguration';
    case 'oauth':
      return 'OAuth / Auth';
    case 'deploy':
      return 'aAgent Deploy';
  }
}

function sourceLabel(src: SavedSettingSecret['source']): string {
  switch (src) {
    case 'chat':
      return 'Aus Chat erkannt & verschleiert';
    case 'aagent':
      return 'Aus aAgent';
    case 'system':
      return 'System-Generiert (1×)';
    default:
      return 'Konfigurations-Baukasten';
  }
}

function formatDateTimeDe(iso?: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('de-DE', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatDurationDe(fromIso: string, untilIso?: string): string {
  const start = Date.parse(fromIso);
  const end = untilIso ? Date.parse(untilIso) : Date.now();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return '—';
  const secs = Math.floor((end - start) / 1000);
  if (secs < 60) return `${Math.max(1, secs)} Sek.`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} Min.`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) {
    const remMins = mins % 60;
    return remMins > 0 ? `${hours} Std. ${remMins} Min.` : `${hours} Std.`;
  }
  const days = Math.floor(hours / 24);
  const remHours = hours % 24;
  return remHours > 0 ? `${days} Tg. ${remHours} Std.` : `${days} Tage`;
}

function passwordHistorySourceLabel(src: PasswordHistoryEntryView['source']): string {
  switch (src) {
    case 'register':
      return 'Erstellung';
    case 'recovery-setup':
      return 'Zweit-Account';
    case 'password-change':
      return 'Geändert (Settings)';
    case 'recovery-otp':
      return 'Einmal-Code';
    case 'link':
      return 'Verknüpft';
    case 'login-backfill':
      return 'Bestands-Passwort';
  }
}

export function SettingsView({
  authUser,
  accountVault,
  chainStatus,
  secrets,
  highlightSecretId,
  onAddSecret,
  onDeleteSecret,
  onSnapshotGeneratedConfig,
  onLinkIdentity,
  onUpdatePassword,
  onSelectPqcStrategy,
  onAnchorSettingsToChain,
  onStartTutorial,
  onOpenRecoverySetup,
  onRequireLogin,
}: SettingsViewProps) {
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newCategory, setNewCategory] = useState<SavedSettingSecret['category']>('secret');

  // Identity & Wallet Vault local controls
  const [revealPhrase, setRevealPhrase] = useState(false);
  const [revealOwnPassword, setRevealOwnPassword] = useState(false);
  const [revealPartnerPassword, setRevealPartnerPassword] = useState(false);
  const [revealAdditionalIds, setRevealAdditionalIds] = useState<Record<string, boolean>>({});
  const [revealedHistoryIds, setRevealedHistoryIds] = useState<Record<string, boolean>>({});
  const [showOwnHistory, setShowOwnHistory] = useState(false);
  const [showPartnerHistory, setShowPartnerHistory] = useState(false);
  const [showAdditionalHistory, setShowAdditionalHistory] = useState<Record<string, boolean>>({});
  const [ownHistoryFilter, setOwnHistoryFilter] = useState<'all' | 'ownmanuellcode' | 'einmalcode'>('all');
  const [partnerHistoryFilter, setPartnerHistoryFilter] = useState<'all' | 'ownmanuellcode' | 'einmalcode'>('all');
  const [additionalHistoryFilter, setAdditionalHistoryFilter] = useState<
    Record<string, 'all' | 'ownmanuellcode' | 'einmalcode'>
  >({});
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [pwTarget, setPwTarget] = useState<'self' | 'partner'>('self');
  const [pwTargetUserKey, setPwTargetUserKey] = useState<string | undefined>(undefined);
  const [pwOtherVerify, setPwOtherVerify] = useState('');
  const [pwNewValue, setPwNewValue] = useState('');
  const [credUsername, setCredUsername] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [walletAddrInput, setWalletAddrInput] = useState('');
  const [walletPhraseInput, setWalletPhraseInput] = useState('');
  const [vaultFeedback, setVaultFeedback] = useState<string | null>(null);
  const [vaultFeedbackError, setVaultFeedbackError] = useState(false);
  const [vaultBusy, setVaultBusy] = useState(false);

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopy = async (item: SavedSettingSecret) => {
    await navigator.clipboard.writeText(item.value);
    setCopiedId(item.id);
    setTimeout(() => setCopiedId(null), 1600);
  };

  const handleCopyText = async (field: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedField(field);
    setTimeout(() => setCopiedField(null), 1600);
  };

  const renderHistoryPanel = (opts: {
    entries: PasswordHistoryEntryView[];
    label: string;
    isOpen: boolean;
    onToggle: () => void;
    filter: 'all' | 'ownmanuellcode' | 'einmalcode';
    onChangeFilter: (next: 'all' | 'ownmanuellcode' | 'einmalcode') => void;
    accent: 'slate' | 'blue';
  }) => {
    const manualCount = opts.entries.filter((e) => e.codeKind !== 'einmalcode').length;
    const otpCount = opts.entries.filter((e) => e.codeKind === 'einmalcode').length;
    const filtered = opts.entries.filter((e) =>
      opts.filter === 'all'
        ? true
        : opts.filter === 'einmalcode'
        ? e.codeKind === 'einmalcode'
        : e.codeKind !== 'einmalcode'
    );
    const borderCls = opts.accent === 'blue' ? 'border-blue-200/80' : 'border-slate-200/80';
    const toggleCls = opts.accent === 'blue' ? 'text-blue-800' : 'text-blue-700';

    return (
      <div className={`pt-2 border-t ${borderCls} space-y-2`}>
        <button
          type="button"
          onClick={opts.onToggle}
          className={`text-[11px] font-medium ${toggleCls} hover:underline cursor-pointer`}
        >
          {opts.isOpen
            ? 'Passwort-Verlauf ausblenden'
            : `${opts.label} (${opts.entries.length} ${
                opts.entries.length === 1 ? 'Eintrag' : 'Einträge'
              }: ${manualCount} OwnManuellCode · ${otpCount} Einmalcode)`}
        </button>

        {opts.isOpen && (
          <div className="space-y-2">
            <div className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-md">
              {(
                [
                  { id: 'all', text: `Alle (${opts.entries.length})` },
                  { id: 'ownmanuellcode', text: `OwnManuellCode (${manualCount})` },
                  { id: 'einmalcode', text: `Einmalcode (${otpCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => opts.onChangeFilter(tab.id)}
                  className={`px-2 py-1 text-[11px] font-medium rounded whitespace-nowrap shrink-0 cursor-pointer ${
                    opts.filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.text}
                </button>
              ))}
            </div>

            {filtered.length === 0 ? (
              <div className="text-[11px] text-slate-500 py-1.5">
                Keine Einträge für diesen Filter vorhanden.
              </div>
            ) : (
              <div className="space-y-1.5">
                {filtered.map((entry) => {
                  const isRev = Boolean(revealedHistoryIds[entry.id]);
                  const isOtp = entry.codeKind === 'einmalcode';
                  return (
                    <div
                      key={entry.id}
                      className={`p-2.5 bg-white border rounded-md space-y-1 ${
                        isOtp ? 'border-amber-200' : borderCls
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`font-semibold ${
                              isOtp ? 'text-amber-800' : 'text-slate-900'
                            }`}
                          >
                            {isOtp ? 'Einmalcode' : 'OwnManuellCode'}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span
                            className={`font-medium ${
                              entry.status === 'active' ? 'text-emerald-700' : 'text-slate-600'
                            }`}
                          >
                            {entry.status === 'active' ? 'Aktiv' : 'Ehemals genutzt'}
                          </span>
                          <span className="text-slate-400" aria-hidden="true">·</span>
                          <span className="text-slate-500">
                            {isOtp ? 'Passwort vergessen (OTP)' : passwordHistorySourceLabel(entry.source)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedHistoryIds((prev) => ({
                                ...prev,
                                [entry.id]: !prev[entry.id],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 cursor-pointer"
                          >
                            {isRev ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            <span>{isRev ? 'Verbergen' : 'Anzeigen'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleCopyText(`h-${entry.id}`, entry.password)}
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                          >
                            {copiedField === `h-${entry.id}` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedField === `h-${entry.id}` ? 'Kopiert' : 'Kopieren'}</span>
                          </button>
                        </div>
                      </div>
                      <div className="font-mono text-xs font-semibold text-slate-900 break-all">
                        {isRev ? entry.password : '••••••••••••'}
                      </div>
                      <div className="text-[11px] text-slate-500 tabular-nums">
                        Ab {formatDateTimeDe(entry.usedFrom)}{' '}
                        {entry.usedUntil
                          ? `bis ${formatDateTimeDe(entry.usedUntil)}`
                          : 'bis heute (aktiv)'}{' '}
                        · Dauer: {formatDurationDe(entry.usedFrom, entry.usedUntil)}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    );
  };

  const handleAddManual = (e: React.FormEvent) => {
    e.preventDefault();
    if (!authUser) {
      onRequireLogin();
      return;
    }
    const cleanKey = newKey.trim().replace(/\s+/g, '_').toUpperCase().slice(0, 80);
    const cleanVal = newValue.trim().slice(0, 400);
    if (!cleanKey || !cleanVal) return;

    onAddSecret({
      id: `sec-${crypto.randomUUID().slice(0, 8)}`,
      key: cleanKey,
      value: cleanVal,
      maskedValue: maskSecretValue(cleanVal),
      source: 'generated',
      category: newCategory,
      detectedAt: new Date().toISOString(),
    });
    setNewKey('');
    setNewValue('');
  };

  if (!authUser) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-10 text-center max-w-xl mx-auto space-y-4">
        <Lock className="w-8 h-8 text-slate-400 mx-auto" aria-hidden="true" />
        <h1 className="text-xl font-semibold text-slate-900">
          Settings sind erst nach Anmeldung sichtbar
        </h1>
        <p className="text-sm text-slate-600 leading-relaxed">
          Nach dem Login erscheint automatisch dein privater Settings-Tresor für generierte System-Konfigurationen, Cloud-Keys und automatisch erkannte Chat-Secrets (ohne Chat-Nachrichten oder Code-Snippets).
        </p>
        <button
          type="button"
          onClick={onRequireLogin}
          className="px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer"
        >
          Jetzt anmelden
        </button>
      </div>
    );
  }

  const activePqcStrategy: PqcStrategyId =
    accountVault?.pqcStrategy || authUser.pqcStrategy || 'hybrid-ml-dsa-87';

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="text-xs font-mono text-emerald-700 mb-1">
            Eingeloggt als {authUser.displayName} · Isolierte Settings
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Settings — Zugangsdaten, Krypto-Wallet-Phrase, PQC &amp; Secrets
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Sieh Benutzername, Passwort-Status und deine verschlüsselte Krypto-Wallet-Phrase ein, verknüpfe beide Login-Methoden gleichwertig und wähle deine Post-Quantum-Coding-Strategie auf der CodeTrace-Blockchain.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onSnapshotGeneratedConfig}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Baukasten-Konfiguration sichern</span>
          </button>
          <button
            type="button"
            onClick={onStartTutorial}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-lg hover:bg-blue-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Wegleitungs-Tutorial</span>
          </button>
        </div>
      </div>

      {/* SECTION A: Account Credentials (Benutzername/Passwort) + Crypto Wallet & Phrase */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Username & Password Card */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <KeyRound className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>Benutzername &amp; Passwort</span>
            </div>
            <span className="text-[11px] font-medium text-emerald-700">
              {authUser.hasPassword ? 'Aktiv (PBKDF2-SHA256)' : 'Noch nicht gesetzt'}
            </span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-slate-500">
                <span>Eigenes Konto: {accountVault?.displayName || authUser.displayName}</span>
                {accountVault?.ownPassword && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setRevealOwnPassword((p) => !p)}
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      {revealOwnPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{revealOwnPassword ? 'Verbergen' : 'Anzeigen'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void handleCopyText('ownPw', accountVault.ownPassword || '')
                      }
                      className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                    >
                      {copiedField === 'ownPw' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedField === 'ownPw' ? 'Kopiert' : 'Kopieren'}</span>
                    </button>
                  </div>
                )}
              </div>
              <div className="font-mono font-semibold text-slate-900 break-all">
                {accountVault?.ownPassword
                  ? revealOwnPassword
                    ? accountVault.ownPassword
                    : '••••••••••••'
                  : authUser.hasPassword
                  ? authUser.isRecoveryAccount
                    ? '•••••••••••• (Wird im Haupt-Account verwaltet)'
                    : '•••••••••••• (Nach nächstem Passwort-Login sichtbar)'
                  : 'Nicht konfiguriert'}
              </div>

              {accountVault?.ownPasswordHistory &&
                accountVault.ownPasswordHistory.length > 0 &&
                renderHistoryPanel({
                  entries: accountVault.ownPasswordHistory,
                  label: 'Passwort-Verlauf anzeigen',
                  isOpen: showOwnHistory,
                  onToggle: () => setShowOwnHistory((v) => !v),
                  filter: ownHistoryFilter,
                  onChangeFilter: setOwnHistoryFilter,
                  accent: 'slate',
                })}
            </div>

            {accountVault?.partnerAccount && (
              <div className="p-3 bg-blue-50/60 border border-blue-200 rounded-lg space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-blue-900">
                  <span className="font-medium">
                    Verknüpfter {accountVault.partnerAccount.role === 'recovery' ? 'Zweit-Account' : 'Haupt-Account'}:{' '}
                    <strong>{accountVault.partnerAccount.displayName}</strong>
                  </span>
                  {accountVault.partnerAccount.password && (
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => setRevealPartnerPassword((p) => !p)}
                        className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 cursor-pointer"
                      >
                        {revealPartnerPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{revealPartnerPassword ? 'Verbergen' : 'Anzeigen'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText(
                            'partnerPw',
                            accountVault.partnerAccount?.password || ''
                          )
                        }
                        className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                      >
                        {copiedField === 'partnerPw' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedField === 'partnerPw' ? 'Kopiert' : 'Kopieren'}</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="font-mono font-semibold text-slate-900 break-all">
                  {accountVault.partnerAccount.password
                    ? revealPartnerPassword
                      ? accountVault.partnerAccount.password
                      : '••••••••••••'
                    : accountVault.partnerAccount.hasPassword
                    ? authUser.isRecoveryAccount
                      ? '•••••••••••• (Wird im Haupt-Account verwaltet)'
                      : '•••••••••••• (Nach Login im Partner-Account sichtbar)'
                    : 'Noch kein Passwort gesetzt'}
                </div>

                {accountVault.partnerAccount.passwordHistory &&
                  accountVault.partnerAccount.passwordHistory.length > 0 &&
                  renderHistoryPanel({
                    entries: accountVault.partnerAccount.passwordHistory,
                    label: `Passwort-Verlauf von ${accountVault.partnerAccount.displayName}`,
                    isOpen: showPartnerHistory,
                    onToggle: () => setShowPartnerHistory((v) => !v),
                    filter: partnerHistoryFilter,
                    onChangeFilter: setPartnerHistoryFilter,
                    accent: 'blue',
                  })}
              </div>
            )}

            {accountVault?.additionalAccounts &&
              accountVault.additionalAccounts.map((extra) => {
                const isRevealedExtra = Boolean(revealAdditionalIds[extra.userKey]);
                const roleLabel =
                  extra.role === 'third'
                    ? 'Dritt-Account'
                    : extra.role === 'recovery'
                    ? 'Zweit-Account'
                    : 'Haupt-Account';
                return (
                  <div
                    key={extra.userKey}
                    className="p-3 bg-indigo-50/50 border border-indigo-200 rounded-lg space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2 text-indigo-950">
                      <span className="font-medium">
                        Verknüpfter {roleLabel}: <strong>{extra.displayName}</strong>
                      </span>
                      {extra.password && (
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            onClick={() =>
                              setRevealAdditionalIds((p) => ({
                                ...p,
                                [extra.userKey]: !p[extra.userKey],
                              }))
                            }
                            className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 cursor-pointer"
                          >
                            {isRevealedExtra ? (
                              <EyeOff className="w-3.5 h-3.5" />
                            ) : (
                              <Eye className="w-3.5 h-3.5" />
                            )}
                            <span>{isRevealedExtra ? 'Verbergen' : 'Anzeigen'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyText(`extraPw-${extra.userKey}`, extra.password || '')
                            }
                            className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                          >
                            {copiedField === `extraPw-${extra.userKey}` ? (
                              <Check className="w-3 h-3" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>
                              {copiedField === `extraPw-${extra.userKey}` ? 'Kopiert' : 'Kopieren'}
                            </span>
                          </button>
                        </div>
                      )}
                    </div>
                    <div className="font-mono font-semibold text-slate-900 break-all">
                      {extra.password
                        ? isRevealedExtra
                          ? extra.password
                          : '••••••••••••'
                        : extra.hasPassword
                        ? authUser.isRecoveryAccount
                          ? '•••••••••••• (Wird im Haupt-Account verwaltet)'
                          : '•••••••••••• (Nach Login im Partner-Account sichtbar)'
                        : 'Noch kein Passwort gesetzt'}
                    </div>
                    {extra.passwordHistory &&
                      extra.passwordHistory.length > 0 &&
                      renderHistoryPanel({
                        entries: extra.passwordHistory,
                        label: `Passwort-Verlauf von ${extra.displayName}`,
                        isOpen: Boolean(showAdditionalHistory[extra.userKey]),
                        onToggle: () =>
                          setShowAdditionalHistory((p) => ({
                            ...p,
                            [extra.userKey]: !p[extra.userKey],
                          })),
                        filter: additionalHistoryFilter[extra.userKey] || 'all',
                        onChangeFilter: (next) =>
                          setAdditionalHistoryFilter((p) => ({ ...p, [extra.userKey]: next })),
                        accent: 'blue',
                      })}
                  </div>
                );
              })}
          </div>

          {authUser.isRecoveryAccount ? (
            <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-950 leading-relaxed space-y-1">
              <div className="font-semibold">
                Zweit-/Dritt-Account von @{authUser.recoveryForUsername || 'deinem Haupt-Account'}
              </div>
              <p>
                Dieser Account ist als Wiederherstellungs-Postfach erkannt und bereits fest mit{' '}
                <strong>@{authUser.recoveryForUsername || 'deinem Haupt-Account'}</strong> verknüpft. Alle Einstellungen, Passwörter und Verläufe werden ausschließlich im Haupt-Account verwaltet — hier musst du nichts weiter verknüpfen oder ändern.
              </p>
            </div>
          ) : authUser.hasPassword ? (
            (() => {
              const selectablePartner =
                pwTarget === 'partner' && pwTargetUserKey
                  ? [
                      ...(accountVault?.partnerAccount ? [accountVault.partnerAccount] : []),
                      ...(accountVault?.additionalAccounts || []),
                    ].find((a) => a.userKey === pwTargetUserKey) || accountVault?.partnerAccount
                  : accountVault?.partnerAccount;
              const selectedDisplayName =
                pwTarget === 'partner' && selectablePartner
                  ? selectablePartner.displayName
                  : authUser.displayName;
              return (
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-medium text-slate-800">
                  Passwort ändern (Gegenkonto-Bestätigung erforderlich)
                </div>
                {(accountVault?.partnerAccount ||
                  (accountVault?.additionalAccounts && accountVault.additionalAccounts.length > 0)) && (
                  <div className="inline-flex flex-wrap items-center gap-1 p-0.5 bg-slate-100 rounded-md">
                    <button
                      type="button"
                      onClick={() => {
                        setPwTarget('self');
                        setPwTargetUserKey(undefined);
                      }}
                      className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap shrink-0 ${
                        pwTarget === 'self'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {authUser.displayName}
                    </button>
                    {accountVault?.partnerAccount && (
                      <button
                        type="button"
                        onClick={() => {
                          setPwTarget('partner');
                          setPwTargetUserKey(accountVault.partnerAccount?.userKey);
                        }}
                        className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap shrink-0 ${
                          pwTarget === 'partner' &&
                          (!pwTargetUserKey ||
                            pwTargetUserKey === accountVault.partnerAccount.userKey)
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {accountVault.partnerAccount.displayName}
                      </button>
                    )}
                    {accountVault?.additionalAccounts?.map((extra) => (
                      <button
                        key={extra.userKey}
                        type="button"
                        onClick={() => {
                          setPwTarget('partner');
                          setPwTargetUserKey(extra.userKey);
                        }}
                        className={`px-2 py-1 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap shrink-0 ${
                          pwTarget === 'partner' && pwTargetUserKey === extra.userKey
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {extra.displayName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="password"
                  value={pwOtherVerify}
                  onChange={(e) => setPwOtherVerify(e.target.value)}
                  placeholder={
                    accountVault?.partnerAccount
                      ? `Passwort von ${
                          pwTarget === 'partner'
                            ? authUser.displayName
                            : accountVault.partnerAccount.displayName
                        } eingeben`
                      : 'Aktuelles Passwort eingeben'
                  }
                  autoComplete="current-password"
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
                <input
                  type="password"
                  value={pwNewValue}
                  onChange={(e) => setPwNewValue(e.target.value)}
                  placeholder={`Neues Passwort für ${selectedDisplayName} (mind. 8 Zeichen)`}
                  autoComplete="new-password"
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
              </div>

              <button
                type="button"
                disabled={vaultBusy || !pwOtherVerify || pwNewValue.length < 8}
                onClick={async () => {
                  setVaultBusy(true);
                  setVaultFeedback(null);
                  try {
                    await onUpdatePassword({
                      target: pwTarget,
                      targetUserKey: pwTarget === 'partner' ? selectablePartner?.userKey : undefined,
                      newPassword: pwNewValue,
                      otherAccountPassword: pwOtherVerify,
                    });
                    setPwOtherVerify('');
                    setPwNewValue('');
                    setVaultFeedbackError(false);
                    setVaultFeedback(
                      `Passwort von ${selectedDisplayName} wurde nach Bestätigung aktualisiert und verschlüsselt im Tresor gespeichert.`
                    );
                  } catch (err) {
                    setVaultFeedbackError(true);
                    setVaultFeedback(
                      err instanceof Error ? err.message : 'Passwort konnte nicht geändert werden.'
                    );
                  } finally {
                    setVaultBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Passwort sicher aktualisieren</span>
              </button>
            </div>
              );
            })()
          ) : (
            <div className="space-y-2 pt-1">
              <div className="text-xs font-medium text-slate-700">
                Benutzername &amp; Passwort zu deinem Wallet-Konto anlegen
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={credUsername}
                  onChange={(e) => setCredUsername(e.target.value)}
                  placeholder={authUser.username || 'Neuer Nutzername...'}
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
                <input
                  type="password"
                  value={credPassword}
                  onChange={(e) => setCredPassword(e.target.value)}
                  placeholder="Neues Passwort (mind. 8 Zeichen)"
                  className="px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                />
              </div>
              <button
                type="button"
                disabled={vaultBusy || !credUsername.trim() || credPassword.length < 8}
                onClick={async () => {
                  setVaultBusy(true);
                  setVaultFeedback(null);
                  try {
                    await onLinkIdentity({
                      mode: 'credentials',
                      username: credUsername.trim(),
                      password: credPassword,
                    });
                    setCredUsername('');
                    setCredPassword('');
                    setVaultFeedbackError(false);
                    setVaultFeedback('Benutzername & Passwort gespeichert und auf der Blockchain verknüpft.');
                  } catch (err) {
                    setVaultFeedbackError(true);
                    setVaultFeedback(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
                  } finally {
                    setVaultBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Benutzername &amp; Passwort anlegen</span>
              </button>
            </div>
          )}
        </section>

        {/* Crypto Wallet & Recovery Phrase Card */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Wallet className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>System-Krypto-Wallet &amp; Recovery-Phrase</span>
            </div>
            <span className="text-[11px] font-medium text-emerald-700">
              {authUser.isRfofNetwork || accountVault?.walletLocked
                ? 'Feste System-Wallet · Gesperrt'
                : authUser.hasWallet
                ? 'AES-256-GCM geschützt'
                : 'Optional verknüpfbar'}
            </span>
          </div>

          {authUser.hasWallet && (accountVault?.walletAddress || authUser.walletAddress) ? (
            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                <div className="flex items-center justify-between gap-2 text-slate-500">
                  <span>Wallet-Adresse</span>
                  <button
                    type="button"
                    onClick={() =>
                      void handleCopyText(
                        'walletAddr',
                        accountVault?.walletAddress || authUser.walletAddress || ''
                      )
                    }
                    className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                  >
                    {copiedField === 'walletAddr' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedField === 'walletAddr' ? 'Kopiert' : 'Kopieren'}</span>
                  </button>
                </div>
                <div className="font-mono font-semibold text-slate-900 break-all">
                  {accountVault?.walletAddress || authUser.walletAddress}
                </div>
              </div>

              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-slate-500">
                  <span>12-Wort Recovery-Phrase</span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setRevealPhrase((p) => !p)}
                      className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-900 cursor-pointer"
                    >
                      {revealPhrase ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{revealPhrase ? 'Verbergen' : 'Anzeigen'}</span>
                    </button>
                    {accountVault?.recoveryPhrase && (
                      <button
                        type="button"
                        onClick={() =>
                          void handleCopyText('phrase', accountVault.recoveryPhrase || '')
                        }
                        className="inline-flex items-center gap-1 text-blue-700 hover:underline cursor-pointer"
                      >
                        {copiedField === 'phrase' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedField === 'phrase' ? 'Kopiert' : 'Kopieren'}</span>
                      </button>
                    )}
                  </div>
                </div>
                <div className="font-mono text-slate-900 break-words leading-relaxed">
                  {accountVault?.recoveryPhrase
                    ? revealPhrase
                      ? accountVault.recoveryPhrase
                      : maskSecretValue(accountVault.recoveryPhrase)
                    : 'Wird vom Tresor geladen...'}
                </div>
              </div>
              {(authUser.isRfofNetwork || accountVault?.walletLocked) && (
                <div className="p-2.5 bg-blue-50 border border-blue-200 rounded-lg text-[11px] text-blue-950 leading-relaxed">
                  Dies ist die feste, ursprüngliche System-Wallet von <strong>@RFOF-NETWORK</strong>. Es kann keine neue Wallet generiert oder überschrieben werden.
                </div>
              )}
            </div>
          ) : authUser.isRfofNetwork || accountVault?.walletLocked ? (
            <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-950 leading-relaxed">
              Die ursprüngliche System-Wallet von <strong>@RFOF-NETWORK</strong> ist fest aus den Secrets hinterlegt. Eine Neugenerierung ist dauerhaft deaktiviert.
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 leading-relaxed">
                Du bist mit Benutzername &amp; Passwort angemeldet und hast noch keine Wallet verknüpft. Erstelle jetzt ohne vorhandene Adresse eine neue System-Wallet per Phrase oder verbinde deine bestehende Wallet.
              </p>
              <button
                type="button"
                disabled={vaultBusy}
                onClick={async () => {
                  setVaultBusy(true);
                  setVaultFeedback(null);
                  try {
                    await onLinkIdentity({ mode: 'wallet', generateSystemWallet: true });
                    setVaultFeedbackError(false);
                    setVaultFeedback('System-Wallet & 12-Wort-Phrase wurden generiert und gespeichert.');
                  } catch (err) {
                    setVaultFeedbackError(true);
                    setVaultFeedback(err instanceof Error ? err.message : 'Fehler beim Anlegen.');
                  } finally {
                    setVaultBusy(false);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>System-Wallet &amp; Phrase ohne Adresse anlegen</span>
              </button>

              <div className="pt-2 border-t border-slate-100 grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={walletAddrInput}
                  onChange={(e) => setWalletAddrInput(e.target.value)}
                  placeholder="Bestehende Wallet-Adresse (optional)"
                  className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
                />
                <input
                  type="password"
                  value={walletPhraseInput}
                  onChange={(e) => setWalletPhraseInput(e.target.value)}
                  placeholder="Vorhandene Recovery-Phrase..."
                  className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg"
                />
              </div>
              <button
                type="button"
                disabled={vaultBusy || !walletPhraseInput.trim()}
                onClick={async () => {
                  setVaultBusy(true);
                  setVaultFeedback(null);
                  try {
                    await onLinkIdentity({
                      mode: 'wallet',
                      walletAddress: walletAddrInput.trim() || undefined,
                      phrase: walletPhraseInput.trim(),
                      generateSystemWallet: false,
                    });
                    setWalletAddrInput('');
                    setWalletPhraseInput('');
                    setVaultFeedbackError(false);
                    setVaultFeedback('Bestehende Wallet & Phrase wurden mit deinem Konto verknüpft.');
                  } catch (err) {
                    setVaultFeedbackError(true);
                    setVaultFeedback(err instanceof Error ? err.message : 'Verknüpfung fehlgeschlagen.');
                  } finally {
                    setVaultBusy(false);
                  }
                }}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                Bestehende Wallet verknüpfen
              </button>
            </div>
          )}
        </section>
      </div>

      {vaultFeedback && (
        <div
          className={`p-3 rounded-lg text-xs font-medium border ${
            vaultFeedbackError
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          {vaultFeedback}
        </div>
      )}

      {/* SECTION A2: Zweit- & Dritt-Account / Notfall-Wiederherstellung */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
            <span>Zweit- &amp; Dritt-Account / Einmal-Code-Wiederherstellung</span>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
            {authUser.isRecoveryAccount
              ? `Dieses Konto (${authUser.displayName}) ist der Wiederherstellungs-Account für @${authUser.recoveryForUsername || 'dein Hauptkonto'}. Einmal-Codes erscheinen oben im Recovery-Postfach.`
              : authUser.isRfofNetwork &&
                authUser.recoveryDisplayName &&
                !(authUser.secondaryAccounts || []).some((s) => s.userKey === 'satoramys')
              ? `Aktiv verknüpft mit ${authUser.recoveryDisplayName}. Du kannst @Satoramys jetzt exklusiv hier in @RFOF-NETWORK als Dritt-Account erstellen — er wird automatisch in beiden Accounts gespeichert.`
              : authUser.isRfofNetwork &&
                authUser.secondaryAccounts &&
                authUser.secondaryAccounts.length >= 2
              ? `Aktiv verknüpft mit ${authUser.secondaryAccounts.map((s) => s.displayName).join(' & ')}. Einmal-Codes werden an beide Postfächer gesendet und zentral hier verwaltet.`
              : authUser.recoveryDisplayName
              ? `Aktiv verknüpft mit ${authUser.recoveryDisplayName}. Falls du dein Passwort vergisst, wird ein 8-stelliger Einmal-Code dorthin gesendet.`
              : authUser.reservedRecoveryUsername
              ? `Für ${authUser.displayName} ist @${authUser.reservedRecoveryUsername} fest reserviert und wartet auf Erstellung.`
              : 'Richte einen Zweit-Account mit einem eigenen Passwort ein, damit du dich im Notfall per Einmal-Code anmelden kannst.'}
          </p>
        </div>

        {!authUser.isRecoveryAccount && (
          <button
            type="button"
            onClick={onOpenRecoverySetup}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {authUser.isRfofNetwork &&
              authUser.recoveryDisplayName &&
              !(authUser.secondaryAccounts || []).some((s) => s.userKey === 'satoramys')
                ? '@Satoramys als Dritt-Account anlegen'
                : authUser.recoveryDisplayName
                ? 'Zweit-Account verwalten'
                : authUser.reservedRecoveryUsername
                ? `@${authUser.reservedRecoveryUsername} anlegen`
                : 'Zweit-Account einrichten'}
            </span>
          </button>
        )}
      </section>

      {/* SECTION B: Post-Quantum Coding Strategies & Blockchain Persistence */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div>
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Blocks className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>Post-Quantum Coding Strategies &amp; Blockchain-Persistenz</span>
            </div>
            <p className="mt-1 text-xs text-slate-600">
              Wähle das Quantenresistenz-Verfahren für deine Wallet-Signaturen, Store-Deployments und CodeTrace-Blöcke (Chain-Höhe: {chainStatus?.blockHeight ?? 1}).
            </p>
          </div>
          <button
            type="button"
            disabled={vaultBusy}
            onClick={async () => {
              setVaultBusy(true);
              try {
                await onAnchorSettingsToChain();
                setVaultFeedback('Aktuelle Settings & PQC-Check wurden als Block auf der CodeTrace-Blockchain verankert.');
              } finally {
                setVaultBusy(false);
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Auf CodeTrace-Blockchain verankern</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {(Object.keys(PQC_STRATEGIES) as PqcStrategyId[]).map((stratId) => {
            const meta = PQC_STRATEGIES[stratId];
            const isActive = activePqcStrategy === stratId;
            return (
              <button
                key={stratId}
                type="button"
                disabled={vaultBusy}
                onClick={async () => {
                  if (isActive) return;
                  setVaultBusy(true);
                  try {
                    await onSelectPqcStrategy(stratId);
                    setVaultFeedback(`Post-Quantum-Strategie auf „${meta.name}“ umgestellt und im Ledger verankert.`);
                  } finally {
                    setVaultBusy(false);
                  }
                }}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                  isActive
                    ? 'bg-blue-50/70 border-blue-400 ring-1 ring-blue-300'
                    : 'bg-slate-50/60 border-slate-200 hover:bg-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-900">
                  <span>{meta.name}</span>
                  {isActive && <Check className="w-4 h-4 text-blue-700 shrink-0" />}
                </div>
                <div className="mt-1 font-mono text-[10px] text-blue-700">
                  {meta.suite} · {meta.securityBits}-bit
                </div>
                <p className="mt-2 text-xs text-slate-600 leading-relaxed">{meta.summary}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Add Manual Config / Secret */}
      <form
        onSubmit={handleAddManual}
        className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-3 items-end"
      >
        <div className="md:col-span-3">
          <label htmlFor="setting-key" className="block text-xs font-medium text-slate-700">
            Schlüssel / Variable
          </label>
          <input
            id="setting-key"
            type="text"
            value={newKey}
            onChange={(e) => setNewKey(e.target.value)}
            placeholder="z.B. SESSION_SECRET"
            className="mt-1 w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="md:col-span-5">
          <label htmlFor="setting-value" className="block text-xs font-medium text-slate-700">
            Wert (wird automatisch verschleiert gespeichert)
          </label>
          <input
            id="setting-value"
            type="password"
            value={newValue}
            onChange={(e) => setNewValue(e.target.value)}
            placeholder="Geheimer Schlüssel oder Konfigurations-URL..."
            className="mt-1 w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>
        <div className="md:col-span-2">
          <label htmlFor="setting-cat" className="block text-xs font-medium text-slate-700">
            Kategorie
          </label>
          <select
            id="setting-cat"
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as SavedSettingSecret['category'])}
            className="mt-1 w-full px-2.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
          >
            <option value="secret">Secret / Key</option>
            <option value="cloud-config">Cloud-Konfig</option>
            <option value="oauth">OAuth / Auth</option>
            <option value="deploy">aAgent Deploy</option>
          </select>
        </div>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={!newKey.trim() || !newValue.trim()}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Speichern</span>
          </button>
        </div>
      </form>

      {/* Vault List */}
      <section
        id="settings-secrets-vault"
        className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
            <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <span>Gespeicherte Konfigurationen &amp; Secrets ({secrets.length})</span>
          </div>
          <span className="text-[11px] text-slate-500">
            Standardmäßig verschleiert · Synchronisiert über Full &amp; Less Cloud
          </span>
        </div>

        {secrets.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 space-y-2">
            <p>Noch keine Einträge gespeichert.</p>
            <p>
              Klicke auf „Baukasten-Konfiguration sichern“ oder sende im Chat einen API-Key/Secret – er wird dort verschleiert und landet automatisch hier.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200">
            {secrets.map((item) => {
              const isRevealed = Boolean(revealedIds[item.id]);
              const isHighlighted = highlightSecretId === item.id;
              return (
                <div
                  key={item.id}
                  id={`setting-entry-${item.id}`}
                  className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors ${
                    isHighlighted ? 'bg-blue-50/70 ring-2 ring-inset ring-blue-600' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-900">{item.key}</span>
                      <span className="text-[11px] text-slate-500 border border-slate-200 px-1.5 py-0.5 rounded">
                        {categoryLabel(item.category)}
                      </span>
                      <span className="text-[11px] text-emerald-700 font-medium">
                        {sourceLabel(item.source)}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-slate-700 break-all">
                      {isRevealed ? item.value : item.maskedValue}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleReveal(item.id)}
                      aria-label={isRevealed ? 'Wert verbergen' : 'Wert anzeigen'}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      {isRevealed ? (
                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{isRevealed ? 'Verbergen' : 'Anzeigen'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleCopy(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer"
                    >
                      {copiedId === item.id ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedId === item.id ? 'Kopiert' : 'Kopieren'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteSecret(item.id)}
                      aria-label="Eintrag löschen"
                      className="p-1.5 text-slate-400 hover:text-rose-700 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
