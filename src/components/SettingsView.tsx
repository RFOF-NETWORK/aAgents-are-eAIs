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
    walletAddress?: string;
    phrase?: string;
    generateSystemWallet?: boolean;
  }) => Promise<void>;
  onSelectPqcStrategy: (strategy: PqcStrategyId) => Promise<void>;
  onAnchorSettingsToChain: () => Promise<void>;
  onStartTutorial: () => void;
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
  onSelectPqcStrategy,
  onAnchorSettingsToChain,
  onStartTutorial,
  onRequireLogin,
}: SettingsViewProps) {
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [newKey, setNewKey] = useState('');
  const [newValue, setNewValue] = useState('');
  const [newCategory, setNewCategory] = useState<SavedSettingSecret['category']>('secret');

  // Identity & Wallet Vault local controls
  const [revealPhrase, setRevealPhrase] = useState(false);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [credUsername, setCredUsername] = useState('');
  const [credPassword, setCredPassword] = useState('');
  const [walletAddrInput, setWalletAddrInput] = useState('');
  const [walletPhraseInput, setWalletPhraseInput] = useState('');
  const [vaultFeedback, setVaultFeedback] = useState<string | null>(null);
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">Aktueller Benutzername</div>
              <div className="mt-1 font-mono font-semibold text-slate-900">
                {accountVault?.displayName || authUser.displayName}
              </div>
            </div>
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg">
              <div className="text-slate-500">Passwort-Tresor</div>
              <div className="mt-1 font-mono font-semibold text-slate-900">
                {authUser.hasPassword ? '•••••••••••• (Gesetzt)' : 'Nicht konfiguriert'}
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-xs font-medium text-slate-700">
              {authUser.hasPassword
                ? 'Benutzername oder Passwort aktualisieren'
                : 'Benutzername & Passwort zu deinem Wallet-Konto anlegen'}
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
                  setVaultFeedback('Benutzername & Passwort gespeichert und auf der Blockchain verknüpft.');
                } catch (err) {
                  setVaultFeedback(err instanceof Error ? err.message : 'Speichern fehlgeschlagen.');
                } finally {
                  setVaultBusy(false);
                }
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{authUser.hasPassword ? 'Zugangsdaten aktualisieren' : 'Benutzername & Passwort anlegen'}</span>
            </button>
          </div>
        </section>

        {/* Crypto Wallet & Recovery Phrase Card */}
        <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="pb-3 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Wallet className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>System-Krypto-Wallet &amp; Recovery-Phrase</span>
            </div>
            <span className="text-[11px] font-medium text-emerald-700">
              {authUser.hasWallet ? 'AES-256-GCM geschützt' : 'Optional verknüpfbar'}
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
                    setVaultFeedback('System-Wallet & 12-Wort-Phrase wurden generiert und gespeichert.');
                  } catch (err) {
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
                    setVaultFeedback('Bestehende Wallet & Phrase wurden mit deinem Konto verknüpft.');
                  } catch (err) {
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
        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-medium text-emerald-800">
          {vaultFeedback}
        </div>
      )}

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
