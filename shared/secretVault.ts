import type { AAgentWorkspaceState, SavedSettingSecret } from '../src/types/scanner.ts';

export function maskSecretValue(raw: string): string {
  const clean = raw.trim();
  if (clean.length <= 6) {
    return '••••••';
  }
  if (clean.length <= 12) {
    return `${clean.slice(0, 2)}••••${clean.slice(-2)}`;
  }
  return `${clean.slice(0, 4)}••••••••${clean.slice(-4)}`;
}

const KEY_VALUE_RE =
  /\b([A-Z][A-Z0-9_]{2,48})\s*=\s*(?:"([^"\r\n]{4,300})"|'([^'\r\n]{4,300})'|([^\s"';,\r\n]{4,300}))/g;

const STANDALONE_TOKEN_RULES: Array<{
  key: string;
  regex: RegExp;
  category: SavedSettingSecret['category'];
}> = [
  { key: 'GITHUB_PAT', regex: /\b(ghp_[A-Za-z0-9_]{14,120})\b/g, category: 'secret' },
  { key: 'GITHUB_FINE_PAT', regex: /\b(github_pat_[A-Za-z0-9_]{16,180})\b/g, category: 'secret' },
  { key: 'UPSTASH_KV_TOKEN', regex: /\b(ct_kv_[A-Za-z0-9_-]{12,180})\b/g, category: 'cloud-config' },
  { key: 'API_KEY_AI', regex: /\b(AIza[A-Za-z0-9_-]{16,120})\b/g, category: 'secret' },
  { key: 'OPENAI_OR_SK_KEY', regex: /\b(sk-[A-Za-z0-9_-]{16,160})\b/g, category: 'secret' },
  { key: 'OAUTH_BEARER_TOKEN', regex: /\bBearer\s+([A-Za-z0-9._-]{20,260})/g, category: 'oauth' },
];

function classifyEnvKey(key: string): {
  isSensitiveOrConfig: boolean;
  category: SavedSettingSecret['category'];
} {
  const upper = key.toUpperCase();
  if (
    upper.includes('SECRET') ||
    upper.includes('TOKEN') ||
    upper.includes('KEY') ||
    upper.includes('PASS') ||
    upper.includes('AUTH') ||
    upper.includes('PRIVATE')
  ) {
    return { isSensitiveOrConfig: true, category: 'secret' };
  }
  if (
    upper.includes('UPSTASH') ||
    upper.includes('SERVERLESS') ||
    upper.includes('ALLOWED_ORIGIN') ||
    upper.includes('REDIS') ||
    upper.includes('API_URL') ||
    upper.includes('CLOUD')
  ) {
    return { isSensitiveOrConfig: true, category: 'cloud-config' };
  }
  return { isSensitiveOrConfig: false, category: 'cloud-config' };
}

/**
 * Recognizes secrets & cloud configuration values inside chat/prompt text,
 * obfuscates (masks) them inside the displayed message, and extracts structured
 * entries for direct storage in Settings.
 */
export function extractAndMaskSecrets(
  inputText: string,
  source: SavedSettingSecret['source'] = 'chat'
): {
  maskedText: string;
  detectedSecrets: SavedSettingSecret[];
} {
  const now = new Date().toISOString();
  const detected: SavedSettingSecret[] = [];
  const seenKeyValues = new Set<string>();

  let maskedText = inputText.replace(
    KEY_VALUE_RE,
    (fullMatch, key: string, q1?: string, q2?: string, q3?: string) => {
      const value = (q1 ?? q2 ?? q3 ?? '').trim();
      const classification = classifyEnvKey(key);
      if (!value || !classification.isSensitiveOrConfig) {
        return fullMatch;
      }
      const masked = maskSecretValue(value);
      const dedupeKey = `${key}:${value}`;
      if (!seenKeyValues.has(dedupeKey)) {
        seenKeyValues.add(dedupeKey);
        detected.push({
          id: `sec-${crypto.randomUUID().slice(0, 8)}`,
          key,
          value,
          maskedValue: masked,
          source,
          category: classification.category,
          detectedAt: now,
        });
      }
      return `${key}="${masked}"`;
    }
  );

  for (const rule of STANDALONE_TOKEN_RULES) {
    rule.regex.lastIndex = 0;
    maskedText = maskedText.replace(rule.regex, (fullMatch, tokenValue: string) => {
      const masked = maskSecretValue(tokenValue);
      const dedupeKey = `${rule.key}:${tokenValue}`;
      if (!seenKeyValues.has(dedupeKey)) {
        seenKeyValues.add(dedupeKey);
        detected.push({
          id: `sec-${crypto.randomUUID().slice(0, 8)}`,
          key: rule.key,
          value: tokenValue,
          maskedValue: masked,
          source,
          category: rule.category,
          detectedAt: now,
        });
      }
      return fullMatch.startsWith('Bearer ') ? `Bearer ${masked}` : masked;
    });
  }

  return {
    maskedText,
    detectedSecrets: detected,
  };
}

export function createStarterAAgentWorkspace(ownerDisplayName = '@RFOF-NETWORK'): AAgentWorkspaceState {
  const now = new Date().toISOString();
  return {
    activeBranch: 'main',
    branches: ['main', 'feature/aagent-cloud'],
    remoteRepo: 'RFOF-NETWORK/CodeTrace-aAgent',
    files: [
      {
        path: 'aagent.config.ts',
        content: `// aAgent System-Konfiguration (${ownerDisplayName})
// © 2026 @RFOF-NETEORK — Dual-Cloud (Serverfull + Serverless)
export const AAGENT_SITE_CONFIG = {
  agentName: 'aAgent',
  siteScope: 'full-site',
  serverfullRoute: '/api/*',
  serverlessRoute: '/serverless/api/*',
  authMode: 'custom-oauth-bearer',
  secretsStorage: 'settings-only',
};
`,
        updatedAt: now,
      },
      {
        path: 'src/aagent_runner.ts',
        content: `export async function runSystemAAgent(task: string): Promise<{ status: string; task: string }> {
  // Ausführbar in Full Cloud & Less Cloud
  return {
    status: 'ready',
    task,
  };
}
`,
        updatedAt: now,
      },
      {
        path: 'README.md',
        content: `# aAgent — Eigene Site in CodeTrace

Dieser Bereich gehört direkt dem System-Agenten **aAgent**.
Hier kannst du nach dem Login schreiben, codieren, committen, pushen, pullen, mergen, verbinden und deployen.
Erkannte Secrets aus dem Chat werden automatisch verschleiert und direkt in **Settings** gesichert.
`,
        updatedAt: now,
      },
    ],
    commits: [
      {
        id: 'init-aagent-01',
        branch: 'main',
        message: 'Initiale aAgent Site-in-Site Struktur (1× System-Vorlage)',
        author: ownerDisplayName,
        filesCount: 3,
        timestamp: now,
      },
    ],
    pullRequests: [],
  };
}
