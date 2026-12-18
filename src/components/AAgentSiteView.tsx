import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cloud,
  Code2,
  FilePlus2,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  Lock,
  MessageSquare,
  Play,
  RefreshCw,
  Rocket,
  Save,
  SendHorizontal,
  ShieldCheck,
  Terminal,
  UploadCloud,
} from 'lucide-react';
import { extractAndMaskSecrets } from '../../shared/secretVault';
import { BUILTIN_AGENTS } from '../lib/agentTemplates';
import type { RuntimeTarget } from '../lib/dualClient';
import type {
  AAppSiteManifest,
  AAgentWorkspaceState,
  AuthUser,
  CustomAgentProfile,
  SavedSettingSecret,
  SystemEvolutionCycle,
  SystemEvolutionPillar,
  SystemEvolutionState,
} from '../types/scanner';

type AAgentSubTab = 'editor' | 'git' | 'deploy' | 'manifest' | 'evolution';

interface AAgentSiteViewProps {
  authUser: AuthUser | null;
  activeRuntime: RuntimeTarget;
  workspace: AAgentWorkspaceState;
  onChangeWorkspace: (next: AAgentWorkspaceState) => void;
  aAppManifest: AAppSiteManifest;
  onRequireLogin: () => void;
  onVerifyConnection: (mode: 'serverfull' | 'serverless') => Promise<string>;
  onDeployAgentToStore: (agent: CustomAgentProfile) => Promise<void>;
  onSecretsDetected: (secrets: SavedSettingSecret[]) => void;
  onScanActiveFile: (code: string) => void;
  onOpenAAgentChat: () => void;
  onOpenAAgentChatWindow: () => void;
  evolutionState?: SystemEvolutionState | null;
  onRefreshEvolution?: () => Promise<void>;
  onTriggerEvolutionCycle?: (focus?: 'all' | SystemEvolutionPillar) => Promise<void>;
  onUpdateEvolutionSettings?: (params: {
    autoEnabled?: boolean;
    focusPreference?: 'all' | SystemEvolutionPillar;
  }) => Promise<void>;
  onPromoteCycleToButtonSite?: (cycle: SystemEvolutionCycle) => Promise<void>;
}

export function AAgentSiteView({
  authUser,
  activeRuntime,
  workspace,
  onChangeWorkspace,
  aAppManifest,
  onRequireLogin,
  onVerifyConnection,
  onDeployAgentToStore,
  onSecretsDetected,
  onScanActiveFile,
  onOpenAAgentChat,
  onOpenAAgentChatWindow,
  evolutionState,
  onRefreshEvolution,
  onTriggerEvolutionCycle,
  onUpdateEvolutionSettings,
  onPromoteCycleToButtonSite,
}: AAgentSiteViewProps) {
  const [subTab, setSubTab] = useState<AAgentSubTab>('editor');
  const [selectedPath, setSelectedPath] = useState<string>(
    () => workspace.files[0]?.path || 'aagent.config.ts'
  );
  const [newFilePath, setNewFilePath] = useState('');
  const [newBranchName, setNewBranchName] = useState('');
  const [commitMessage, setCommitMessage] = useState('');
  const [mergeSourceBranch, setMergeSourceBranch] = useState<string>(
    () => workspace.branches.find((b) => b !== 'main') || 'feature/aagent-cloud'
  );
  const [promptInput, setPromptInput] = useState('');
  const [promptLog, setPromptLog] = useState<Array<{ id: string; text: string; reply: string }>>([]);
  const [statusFeedback, setStatusFeedback] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [evolutionFocusDraft, setEvolutionFocusDraft] = useState<'all' | SystemEvolutionPillar>('all');
  const [evolutionBusy, setEvolutionBusy] = useState(false);
  const [promotedCycleId, setPromotedCycleId] = useState<number | null>(null);

  const activeFile = useMemo(
    () => workspace.files.find((f) => f.path === selectedPath) ?? workspace.files[0],
    [workspace.files, selectedPath]
  );

  const requireAuthOrRun = (fn: () => void) => {
    if (!authUser) {
      setStatusFeedback('Bitte melde dich zuerst an, um Änderungen in aAgent zu speichern, zu pushen oder zu deployen.');
      onRequireLogin();
      return;
    }
    fn();
  };

  const handleUpdateFileContent = (content: string) => {
    if (!authUser || !activeFile) return;
    const now = new Date().toISOString();
    onChangeWorkspace({
      ...workspace,
      files: workspace.files.map((f) =>
        f.path === activeFile.path ? { ...f, content, updatedAt: now } : f
      ),
    });
  };

  const handleAddFile = () => {
    requireAuthOrRun(() => {
      const clean = newFilePath.trim().replace(/^\/+/, '');
      if (!clean || clean.length < 2) return;
      if (workspace.files.some((f) => f.path === clean)) {
        setSelectedPath(clean);
        setNewFilePath('');
        return;
      }
      const now = new Date().toISOString();
      const nextFile = {
        path: clean,
        content: `// ${clean} — erstellt in aAgent (${authUser?.displayName || '@RFOF-NETWORK'})\n`,
        updatedAt: now,
      };
      onChangeWorkspace({
        ...workspace,
        files: [...workspace.files, nextFile],
      });
      setSelectedPath(clean);
      setNewFilePath('');
      setStatusFeedback(`Datei "${clean}" in aAgent erstellt.`);
    });
  };

  const handleRunPrompt = () => {
    const trimmed = promptInput.trim();
    if (!trimmed) return;

    const { maskedText, detectedSecrets } = extractAndMaskSecrets(trimmed, 'aagent');
    if (detectedSecrets.length > 0) {
      onSecretsDetected(detectedSecrets);
    }

    const generatedSnippet = `\n// [aAgent Ausarbeitung @ ${new Date().toLocaleTimeString('de-DE')}]: ${maskedText.slice(0, 120)}\n`;
    if (authUser && activeFile) {
      handleUpdateFileContent(`${activeFile.content.trimEnd()}${generatedSnippet}`);
    }

    setPromptLog((prev) => [
      {
        id: crypto.randomUUID(),
        text: maskedText,
        reply:
          detectedSecrets.length > 0
            ? `${detectedSecrets.length} Secret(s) wurden automatisch erkannt, im Protokoll verschleiert und direkt in Settings gesichert.`
            : authUser
            ? `Code/Notiz in "${activeFile?.path || 'Workspace'}" übernommen (Branch: ${workspace.activeBranch}).`
            : 'Vorschau protokolliert. Melde dich an, um Änderungen direkt in deinen aAgent-Dateien zu speichern.',
      },
      ...prev.slice(0, 7),
    ]);
    setPromptInput('');
  };

  const handleCommit = () => {
    requireAuthOrRun(() => {
      const msg = commitMessage.trim() || `Update in ${activeFile?.path || 'aAgent'}`;
      const nextCommit = {
        id: crypto.randomUUID().slice(0, 8),
        branch: workspace.activeBranch,
        message: msg,
        author: authUser?.displayName || '@RFOF-NETWORK',
        filesCount: workspace.files.length,
        timestamp: new Date().toISOString(),
      };
      onChangeWorkspace({
        ...workspace,
        commits: [nextCommit, ...workspace.commits].slice(0, 40),
      });
      setCommitMessage('');
      setStatusFeedback(`Commit ${nextCommit.id} auf Branch "${workspace.activeBranch}" erstellt.`);
    });
  };

  const handleCreateBranch = () => {
    requireAuthOrRun(() => {
      const clean = newBranchName.trim().replace(/\s+/g, '-').replace(/[^A-Za-z0-9/_.-]/g, '');
      if (!clean) return;
      const branches = workspace.branches.includes(clean)
        ? workspace.branches
        : [...workspace.branches, clean];
      onChangeWorkspace({
        ...workspace,
        branches,
        activeBranch: clean,
      });
      setNewBranchName('');
      setMergeSourceBranch(clean);
      setStatusFeedback(`Branch "${clean}" aktiv.`);
    });
  };

  const handlePush = async () => {
    requireAuthOrRun(async () => {
      setIsBusy(true);
      setStatusFeedback(null);
      try {
        const msg = await onVerifyConnection('serverfull');
        const now = new Date().toISOString();
        onChangeWorkspace({
          ...workspace,
          lastPushedAt: now,
        });
        onSecretsDetected([
          {
            id: `sec-${crypto.randomUUID().slice(0, 8)}`,
            key: `AAGENT_PUSH_${workspace.activeBranch.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`,
            value: `${workspace.remoteRepo}@${workspace.activeBranch}`,
            maskedValue: `${workspace.remoteRepo}@${workspace.activeBranch}`,
            source: 'aagent',
            category: 'deploy',
            detectedAt: now,
          },
        ]);
        setStatusFeedback(
          `Push auf "${workspace.remoteRepo}" (${workspace.activeBranch}) erfolgreich · ${msg}`
        );
      } catch (err) {
        setStatusFeedback(err instanceof Error ? err.message : 'Push fehlgeschlagen.');
      } finally {
        setIsBusy(false);
      }
    });
  };

  const handlePull = async () => {
    requireAuthOrRun(async () => {
      setIsBusy(true);
      setStatusFeedback(null);
      try {
        const msg = await onVerifyConnection('serverless');
        onChangeWorkspace({
          ...workspace,
          lastPulledAt: new Date().toISOString(),
        });
        setStatusFeedback(
          `Pull von "${workspace.remoteRepo}" (${workspace.activeBranch}) synchronisiert · ${msg}`
        );
      } catch (err) {
        setStatusFeedback(err instanceof Error ? err.message : 'Pull fehlgeschlagen.');
      } finally {
        setIsBusy(false);
      }
    });
  };

  const handleMerge = () => {
    requireAuthOrRun(() => {
      if (!mergeSourceBranch || mergeSourceBranch === workspace.activeBranch) {
        setStatusFeedback('Bitte wähle einen anderen Quell-Branch zum Mergen in den aktiven Branch.');
        return;
      }
      const now = new Date().toISOString();
      const mergeCommit = {
        id: `m-${crypto.randomUUID().slice(0, 7)}`,
        branch: workspace.activeBranch,
        message: `Merge ${mergeSourceBranch} -> ${workspace.activeBranch}`,
        author: authUser?.displayName || '@RFOF-NETWORK',
        filesCount: workspace.files.length,
        timestamp: now,
      };
      const pr = {
        id: `pr-${crypto.randomUUID().slice(0, 6)}`,
        sourceBranch: mergeSourceBranch,
        targetBranch: workspace.activeBranch,
        title: `Merge ${mergeSourceBranch} in ${workspace.activeBranch}`,
        status: 'merged' as const,
        createdAt: now,
      };
      onChangeWorkspace({
        ...workspace,
        commits: [mergeCommit, ...workspace.commits].slice(0, 40),
        pullRequests: [pr, ...workspace.pullRequests].slice(0, 20),
      });
      setStatusFeedback(`Branch "${mergeSourceBranch}" sauber in "${workspace.activeBranch}" gemerged.`);
    });
  };

  const handleDeploy = async () => {
    requireAuthOrRun(async () => {
      setIsBusy(true);
      setStatusFeedback(null);
      try {
        const systemAAgent = BUILTIN_AGENTS.find((a) => a.id === 'system-aagent') || BUILTIN_AGENTS[0];
        const deployProfile: CustomAgentProfile = {
          ...systemAAgent,
          id: `aagent-${authUser?.userKey || 'system'}`,
          name: `aAgent (${authUser?.displayName || '@RFOF-NETWORK'})`,
          description: `Live-Deployment aus Branch ${workspace.activeBranch} (${workspace.files.length} Dateien, Repo ${workspace.remoteRepo}).`,
          authorUsername: authUser?.displayName || '@RFOF-NETWORK',
          createdAt: new Date().toISOString(),
        };
        await onDeployAgentToStore(deployProfile);
        const now = new Date().toISOString();
        onChangeWorkspace({
          ...workspace,
          lastDeployedAt: now,
        });
        onSecretsDetected([
          {
            id: `sec-${crypto.randomUUID().slice(0, 8)}`,
            key: 'AAGENT_LIVE_DEPLOYMENT',
            value: `${deployProfile.id}@${workspace.activeBranch}`,
            maskedValue: `${deployProfile.id}@${workspace.activeBranch}`,
            source: 'aagent',
            category: 'deploy',
            detectedAt: now,
          },
        ]);
        setStatusFeedback(
          `aAgent erfolgreich in Full Cloud, Less Cloud & Agent Store deployed.`
        );
      } catch (err) {
        setStatusFeedback(err instanceof Error ? err.message : 'Deployment fehlgeschlagen.');
      } finally {
        setIsBusy(false);
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Sub-Site Header */}
      <div className="border-b border-slate-200 pb-5 flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-blue-700 mb-1">
            <span>site://aAgent</span>
            <span aria-hidden="true">·</span>
            <span>Branch: {workspace.activeBranch}</span>
            <span aria-hidden="true">·</span>
            <span>Cloud: {activeRuntime}</span>
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            aAgent — System-Agent &amp; Sub-Site
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Eigene Site-in-Site für den System-Agenten <span className="font-semibold">aAgent</span>: Schreiben, Codieren, Committen, Pushen, Pullen, Mergen, Verbinden und Deployen.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenAAgentChat}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
            <span>DIN-A4 Chat öffnen</span>
          </button>
          <button
            type="button"
            onClick={onOpenAAgentChatWindow}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Extra Chat-Fenster</span>
          </button>
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            {(
              [
                { id: 'editor', label: 'Schreiben & Codieren', Icon: Code2 },
                { id: 'git', label: 'Push · Pull · Merge', Icon: GitBranch },
                { id: 'deploy', label: 'Deployen & Verbinden', Icon: Rocket },
                { id: 'manifest', label: 'aApp Site-Map', Icon: Cloud },
                { id: 'evolution', label: '24/7 Selbst-Upgrade', Icon: RefreshCw },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setSubTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  subTab === id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {!authUser && (
        <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs text-amber-900">
            <Lock className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
            <span>
              Vorschau der 1× systemseitig angelegten <span className="font-semibold">aAgent</span>-Site. Melde dich an, um zu schreiben, zu codieren, zu pushen, zu mergen, zu deployen und Secrets in Settings zu sichern.
            </span>
          </div>
          <button
            type="button"
            onClick={onRequireLogin}
            className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Jetzt anmelden
          </button>
        </div>
      )}

      {statusFeedback && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 text-xs font-medium text-slate-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
          <span>{statusFeedback}</span>
        </div>
      )}

      {/* TAB 1: Write & Code */}
      {subTab === 'editor' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* File Explorer */}
          <section className="lg:col-span-4 bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-800">
                Dateien ({workspace.files.length})
              </span>
              <span className="text-[11px] font-mono text-slate-500">{workspace.activeBranch}</span>
            </div>

            <div className="divide-y divide-slate-100">
              {workspace.files.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full px-4 py-2.5 text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                    activeFile?.path === file.path
                      ? 'bg-blue-50/70 text-blue-800 font-semibold'
                      : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="font-mono truncate">{file.path}</span>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums shrink-0">
                    {file.content.length} Z.
                  </span>
                </button>
              ))}
            </div>

            <div className="p-3 border-t border-slate-200 bg-slate-50/50 flex items-center gap-2">
              <input
                type="text"
                value={newFilePath}
                onChange={(e) => setNewFilePath(e.target.value)}
                disabled={!authUser}
                placeholder="src/neues_modul.ts"
                className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <button
                type="button"
                onClick={handleAddFile}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Neu</span>
              </button>
            </div>
          </section>

          {/* Code & Prompt Editor */}
          <section className="lg:col-span-8 space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs">
                  <Terminal className="w-4 h-4 text-slate-500" aria-hidden="true" />
                  <span className="font-mono font-semibold text-slate-900">
                    {activeFile?.path || 'Datei'}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      if (activeFile) onScanActiveFile(activeFile.content);
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-700 bg-white border border-slate-200 rounded-md hover:bg-blue-50 cursor-pointer"
                  >
                    <Play className="w-3 h-3" aria-hidden="true" />
                    <span>Im Scanner prüfen</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCommit}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-slate-900 rounded-md hover:bg-slate-800 cursor-pointer"
                  >
                    <Save className="w-3 h-3" aria-hidden="true" />
                    <span>Commit</span>
                  </button>
                </div>
              </div>

              <div className="bg-slate-950 p-4">
                <textarea
                  value={activeFile?.content || ''}
                  readOnly={!authUser}
                  onChange={(e) => handleUpdateFileContent(e.target.value)}
                  spellCheck={false}
                  aria-label="aAgent Code- und Text-Editor"
                  className="w-full h-[300px] bg-transparent text-slate-100 font-mono text-xs leading-relaxed resize-y focus:outline-none"
                />
              </div>
            </div>

            {/* aAgent Command / Chat with Automatic Secret Detection & Masking */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div>
                <h2 className="text-xs font-semibold text-slate-900">
                  Mit aAgent schreiben &amp; konfigurieren (automatische Secret-Erkennung)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Falls hier oder im Agent-Chat Secrets/Tokens vorkommen, werden sie im Verlauf verschleiert und direkt in Settings gesichert.
                </p>
              </div>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={promptInput}
                  onChange={(e) => setPromptInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleRunPrompt();
                    }
                  }}
                  placeholder="Schreibe Anweisung, Code-Notiz oder füge Konfigurations-Keys ein..."
                  className="flex-1 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
                <button
                  type="button"
                  onClick={handleRunPrompt}
                  disabled={!promptInput.trim()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <SendHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ausführen</span>
                </button>
              </div>

              {promptLog.length > 0 && (
                <div className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
                  {promptLog.map((item) => (
                    <div key={item.id} className="py-2 text-xs space-y-0.5">
                      <div className="font-mono text-slate-800">{item.text}</div>
                      <div className="text-[11px] text-emerald-700">{item.reply}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Git Workflow (Commit, Push, Pull, Merge) */}
      {subTab === 'git' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Git-Steuerung: Commit · Push · Pull · Merge
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Remote: <span className="font-mono">{workspace.remoteRepo}</span>
                </p>
              </div>
              <span className="text-xs font-mono text-blue-700 font-semibold">
                {workspace.activeBranch}
              </span>
            </div>

            {/* Branch Switcher & New Branch */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-700">Aktiver Branch</label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={workspace.activeBranch}
                  onChange={(e) =>
                    requireAuthOrRun(() =>
                      onChangeWorkspace({ ...workspace, activeBranch: e.target.value })
                    )
                  }
                  className="px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                >
                  {workspace.branches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={newBranchName}
                  onChange={(e) => setNewBranchName(e.target.value)}
                  disabled={!authUser}
                  placeholder="feature/neuer-branch"
                  className="flex-1 min-w-[140px] px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg text-slate-900 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={handleCreateBranch}
                  className="px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  Branch erstellen
                </button>
              </div>
            </div>

            {/* Commit Input */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="block text-xs font-medium text-slate-700">Commit erstellen</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={commitMessage}
                  onChange={(e) => setCommitMessage(e.target.value)}
                  disabled={!authUser}
                  placeholder="feat: aAgent Cloud-Modul aktualisiert"
                  className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg text-slate-900 disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={handleCommit}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitCommitHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Committen</span>
                </button>
              </div>
            </div>

            {/* Push & Pull */}
            <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => void handlePush()}
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
              >
                <UploadCloud className="w-4 h-4" aria-hidden="true" />
                <span>Pushen ({workspace.activeBranch})</span>
              </button>
              <button
                type="button"
                onClick={() => void handlePull()}
                disabled={isBusy}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
              >
                <GitPullRequest className="w-4 h-4" aria-hidden="true" />
                <span>Pullen (Sync)</span>
              </button>
            </div>

            {/* Merge */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <label className="block text-xs font-medium text-slate-700">
                Branch in „{workspace.activeBranch}“ mergen
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={mergeSourceBranch}
                  onChange={(e) => setMergeSourceBranch(e.target.value)}
                  className="flex-1 px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                >
                  {workspace.branches.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleMerge}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 rounded-lg hover:bg-emerald-800 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <GitMerge className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mergen</span>
                </button>
              </div>
            </div>
          </section>

          {/* Commit & Merge Log */}
          <section className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3">
              Commit- &amp; Merge-Historie ({workspace.commits.length})
            </h2>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {workspace.commits.map((c) => (
                <div key={c.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-900">{c.message}</div>
                    <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                      {c.id} · {c.branch} · {c.author}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 whitespace-nowrap tabular-nums">
                    {new Date(c.timestamp).toLocaleTimeString('de-DE', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 3: Deploy & Connect */}
      {subTab === 'deploy' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Rocket className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>aAgent im Store &amp; Dual-Cloud deployen</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Veröffentlicht deinen aktuellen <span className="font-semibold">aAgent</span>-Stand aus Branch <span className="font-mono">{workspace.activeBranch}</span> in den öffentlichen Agent Store und hinterlegt die Deployment-Referenz automatisch in <span className="font-semibold">Settings</span>.
            </p>
            {workspace.lastDeployedAt && (
              <div className="text-xs font-mono text-emerald-700">
                Zuletzt deployed: {new Date(workspace.lastDeployedAt).toLocaleString('de-DE')}
              </div>
            )}
            <button
              type="button"
              onClick={() => void handleDeploy()}
              disabled={isBusy}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-50 cursor-pointer"
            >
              <Rocket className="w-4 h-4" aria-hidden="true" />
              <span>{isBusy ? 'Deploye aAgent...' : 'aAgent jetzt deployen'}</span>
            </button>
          </section>

          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Cloud className="w-4 h-4 text-blue-700" aria-hidden="true" />
              <span>aAgent verbinden (Full &amp; Less Cloud)</span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Verbindet den System-Agenten direkt mit dem Full-Cloud-Backend (<span className="font-mono">/api/*</span>) und dem Serverless-Spiegel (<span className="font-mono">/serverless/api/*</span>).
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => void handlePush()}
                disabled={isBusy}
                className="px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Full Cloud verbinden
              </button>
              <button
                type="button"
                onClick={() => void handlePull()}
                disabled={isBusy}
                className="px-3.5 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                Serverless verbinden
              </button>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: Site-Manifest */}
      {subTab === 'manifest' && (
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              aAgent Site-in-Site Architektur ({aAppManifest.assignedModules.length} gekoppelte Module)
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              Jede aApp – und insbesondere der System-Agent <span className="font-semibold">aAgent</span> – umspannt die gesamte Website unter Full Cloud &amp; Less Cloud.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {aAppManifest.assignedModules.map((mod) => (
              <div key={mod.module} className="p-3 rounded-lg border border-slate-200 bg-slate-50/70">
                <div className="text-xs font-semibold text-slate-900">{mod.label}</div>
                <div className="mt-1 text-[11px] font-mono text-slate-500">
                  {mod.route} · {mod.requiresAuthForManual ? 'Login-geschützt' : 'Öffentlich'}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 5: 24/7 System-Selbst-Upgrade (Autonome Evolution) */}
      {subTab === 'evolution' && (() => {
        const isAdmin = Boolean(authUser && (authUser.isRfofNetwork || authUser.role === 'owner'));
        const pillarEntries: Array<{ id: SystemEvolutionPillar; label: string }> = [
          { id: 'scanner-forensics', label: 'Scanner & Forensik' },
          { id: 'aagent-intelligence', label: 'aAgent & Chat-Intelligenz' },
          { id: 'pqc-chain-wallet', label: 'PQC-Chain & Wallet' },
          { id: 'vault-auth-security', label: 'Auth-Schranke & Vault' },
          { id: 'docs-community-ux', label: 'Dokumentation & Voting' },
        ];

        const handleRunCycleNow = async () => {
          if (!onTriggerEvolutionCycle) return;
          setEvolutionBusy(true);
          setStatusFeedback(null);
          try {
            await onTriggerEvolutionCycle(evolutionFocusDraft);
            setStatusFeedback(
              'Selbst-Upgrade-Zyklus abgeschlossen: System verstärkt, Blockchain-Block verankert und wachsende Dokumentation fortgeschrieben.'
            );
          } catch (err) {
            setStatusFeedback(
              err instanceof Error ? err.message : 'Selbst-Upgrade konnte nicht ausgeführt werden.'
            );
          } finally {
            setEvolutionBusy(false);
          }
        };

        const handleToggleAuto = async () => {
          if (!onUpdateEvolutionSettings || !evolutionState) return;
          setEvolutionBusy(true);
          setStatusFeedback(null);
          try {
            await onUpdateEvolutionSettings({
              autoEnabled: !evolutionState.autoEnabled,
              focusPreference: evolutionFocusDraft,
            });
            setStatusFeedback(
              !evolutionState.autoEnabled
                ? '24/7 autonomes Selbst-Upgrade aktiviert.'
                : '24/7 autonomes Selbst-Upgrade durch Admin pausiert.'
            );
          } catch (err) {
            setStatusFeedback(
              err instanceof Error ? err.message : 'Admin-Einstellung fehlgeschlagen.'
            );
          } finally {
            setEvolutionBusy(false);
          }
        };

        const handleSaveGlobalFocus = async () => {
          if (!onUpdateEvolutionSettings) return;
          setEvolutionBusy(true);
          setStatusFeedback(null);
          try {
            await onUpdateEvolutionSettings({ focusPreference: evolutionFocusDraft });
            setStatusFeedback(`Globaler 24/7-Ausbauschwerpunkt aktualisiert.`);
          } catch (err) {
            setStatusFeedback(
              err instanceof Error ? err.message : 'Schwerpunkt konnte nicht gespeichert werden.'
            );
          } finally {
            setEvolutionBusy(false);
          }
        };

        const handlePromote = async (cycle: SystemEvolutionCycle) => {
          if (!onPromoteCycleToButtonSite) return;
          setEvolutionBusy(true);
          setStatusFeedback(null);
          try {
            await onPromoteCycleToButtonSite(cycle);
            setPromotedCycleId(cycle.cycleNumber);
            setStatusFeedback(
              isAdmin
                ? `Upgrade-Zyklus #${cycle.cycleNumber} wurde als Live Button-Site & Insight veröffentlicht.`
                : `Upgrade-Zyklus #${cycle.cycleNumber} wurde ins Community-Voting eingereicht.`
            );
          } catch (err) {
            setStatusFeedback(
              err instanceof Error ? err.message : 'Übernahme fehlgeschlagen.'
            );
          } finally {
            setEvolutionBusy(false);
          }
        };

        return (
          <div className="space-y-6">
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <ShieldCheck className="w-4 h-4 text-blue-700" aria-hidden="true" />
                    <span>
                      24/7 System-Selbst-Upgrade ·{' '}
                      {evolutionState?.autoEnabled ? 'Autonom aktiv' : 'Pausiert'} · Intervall{' '}
                      {evolutionState?.intervalSeconds ?? 45}s
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Bestandsschutz:{' '}
                      {evolutionState?.verified !== false ? '100% Verifiziert' : 'Prüfung aktiv'}
                    </span>
                  </div>
                  <h2 className="mt-1 text-lg font-semibold text-slate-900">
                    Autonome 24/7 System-Evolution (streng additiv, ohne Bestehendes zu brechen)
                  </h2>
                  <p className="mt-1 text-xs text-slate-600 max-w-3xl leading-relaxed">
                    Zusätzlich zum 18s-Blockchain-Mining überprüft der System-Agent alle Codebase-Module, schlägt gezielte Verstärkungen entlang der 5 Plattform-Säulen vor, verankert jeden Zyklus in der PQC-Chain und schreibt die wachsende Dokumentation sowie Methodik-Regeln automatisch fort.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {onRefreshEvolution && (
                    <button
                      type="button"
                      disabled={evolutionBusy}
                      onClick={() => void onRefreshEvolution()}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Synchronisieren</span>
                    </button>
                  )}

                  {onTriggerEvolutionCycle && (
                    <button
                      type="button"
                      disabled={evolutionBusy}
                      onClick={() => void handleRunCycleNow()}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {evolutionBusy ? 'Upgrade läuft...' : 'Upgrade-Zyklus jetzt anstoßen'}
                      </span>
                    </button>
                  )}
                </div>
              </div>

              {/* 5 Ausbau-Säulen Übersicht */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                {pillarEntries.map((pillar) => {
                  const lvl = evolutionState?.pillarLevels[pillar.id] ?? 1;
                  return (
                    <div
                      key={pillar.id}
                      className="p-3 rounded-lg border border-slate-200 bg-slate-50/70"
                    >
                      <div className="text-[11px] text-slate-500">{pillar.label}</div>
                      <div className="mt-1 text-base font-semibold text-slate-900 tabular-nums">
                        Ausbau-Stufe {lvl}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Focus & Admin Auto-24/7 Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <label htmlFor="evo-focus-select" className="font-medium text-slate-700">
                    Fokus-Säule:
                  </label>
                  <select
                    id="evo-focus-select"
                    value={evolutionFocusDraft}
                    onChange={(e) =>
                      setEvolutionFocusDraft(e.target.value as 'all' | SystemEvolutionPillar)
                    }
                    className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg text-slate-900"
                  >
                    <option value="all">Alle 5 Säulen rotierend</option>
                    {pillarEntries.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>

                  {isAdmin && onUpdateEvolutionSettings && (
                    <button
                      type="button"
                      disabled={evolutionBusy}
                      onClick={() => void handleSaveGlobalFocus()}
                      className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      Als 24/7-Fokus festlegen
                    </button>
                  )}
                </div>

                {isAdmin && evolutionState && onUpdateEvolutionSettings && (
                  <button
                    type="button"
                    disabled={evolutionBusy}
                    onClick={() => void handleToggleAuto()}
                    className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer ${
                      evolutionState.autoEnabled
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                        : 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200'
                    }`}
                  >
                    {evolutionState.autoEnabled
                      ? 'Admin: 24/7 Auto-Upgrade AN (Klick zum Pausieren)'
                      : 'Admin: 24/7 Auto-Upgrade PAUSIERT (Klick zum Aktivieren)'}
                  </button>
                )}
              </div>
            </section>

            {/* Unveränderliche Evolution-Zyklen */}
            <section className="space-y-3">
              <div className="flex items-center justify-between text-xs text-slate-600">
                <span className="font-semibold text-slate-900">
                  Evolutions-Historie ({evolutionState?.totalCycles ?? 1} Zyklen · Append-Only)
                </span>
                {evolutionState?.lastCycleAt && (
                  <span className="tabular-nums">
                    Letzter Zyklus:{' '}
                    {new Date(evolutionState.lastCycleAt).toLocaleString('de-DE')}
                  </span>
                )}
              </div>

              {(evolutionState?.cycles || []).map((cycle) => (
                <article
                  key={cycle.cycleNumber}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span className="font-semibold text-slate-800 tabular-nums">
                          Zyklus #{cycle.cycleNumber}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{cycle.pillarLabel}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {cycle.trigger === 'autonomous-24-7' ? '24/7 Autonom' : 'Manuell'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{cycle.usedGemini ? 'Gemini-Analyse' : 'System-Audit'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {new Date(cycle.timestamp).toLocaleString('de-DE')}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900">{cycle.title}</h3>
                    </div>

                    {onPromoteCycleToButtonSite && (
                      <button
                        type="button"
                        disabled={evolutionBusy}
                        onClick={() => void handlePromote(cycle)}
                        className="px-3 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        {promotedCycleId === cycle.cycleNumber
                          ? isAdmin
                            ? 'Als Button-Site aktiv'
                            : 'Im Voting eingereicht'
                          : isAdmin
                          ? 'Als Button-Site & Insight live setzen'
                          : 'Ins Community-Voting vorschlagen'}
                      </button>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                    {cycle.summary}
                  </p>

                  <div className="border-t border-slate-100 pt-3 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="font-semibold text-slate-800 mb-1">
                        Verstärkte Fähigkeiten:
                      </div>
                      <ul className="space-y-1 text-slate-600 list-disc list-inside">
                        {cycle.reinforcedCapabilities.map((cap, idx) => (
                          <li key={idx}>{cap}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="space-y-1 text-slate-500 font-mono text-[11px]">
                      <div>
                        Module: {cycle.nonDestructiveChecks.codebaseFilesCount} · Routen:{' '}
                        {cycle.nonDestructiveChecks.codebaseApiRoutesCount}
                      </div>
                      <div>
                        PQC-Block #{cycle.linkedChainBlockIndex} · Doku-Revision #
                        {cycle.linkedDocsRevision}
                      </div>
                      <div className="truncate">Hash: {cycle.entryHash}</div>
                    </div>
                  </div>
                </article>
              ))}
            </section>
          </div>
        );
      })()}
    </div>
  );
}
