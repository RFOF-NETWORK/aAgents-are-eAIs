import type {
  AAppModuleKey,
  AAppSiteBinding,
  AAppSiteManifest,
  CustomAgentProfile,
} from '../src/types/scanner.ts';

/**
 * Fest im Code programmierte Zuordnung aller Site-Bereiche zu jeder aApp.
 * Jede aApp kapselt die gesamte CodeTrace-Site (Frontend + Serverfull + Serverless + Auth/OAuth).
 */
export const CANONICAL_SITE_MODULES: ReadonlyArray<AAppSiteBinding> = [
  {
    module: 'scanner',
    label: 'Plagiats-Scanner & Raw-Diff',
    route: '/',
    requiresAuthForManual: false,
  },
  {
    module: 'aagent',
    label: 'aAgent System-Site (Schreiben, Code, Git, Deploy)',
    route: '/aagent',
    requiresAuthForManual: true,
  },
  {
    module: 'settings',
    label: 'Settings & Secret-Tresor (ohne Chat-Logs)',
    route: '/settings',
    requiresAuthForManual: true,
  },
  {
    module: 'center',
    label: 'Agent Center (Login, Connect, Tresor)',
    route: '/center',
    requiresAuthForManual: true,
  },
  {
    module: 'store',
    label: 'Agent Store (Community & @RFOF-NETWORK)',
    route: '/center#store',
    requiresAuthForManual: true,
  },
  {
    module: 'launchpad',
    label: 'Launchpad & Konfigurations-Baukasten',
    route: '/launchpad',
    requiresAuthForManual: true,
  },
  {
    module: 'history',
    label: 'Isolierter Prüfverlauf',
    route: '/history',
    requiresAuthForManual: true,
  },
  {
    module: 'resources',
    label: 'Python-CLI-Export & Methodik',
    route: '/resources',
    requiresAuthForManual: false,
  },
  {
    module: 'serverfull-api',
    label: 'Full Cloud API (/api/*)',
    route: '/api/*',
    requiresAuthForManual: true,
  },
  {
    module: 'serverless-api',
    label: 'Less Cloud API (/serverless/api/*)',
    route: '/serverless/api/*',
    requiresAuthForManual: true,
  },
  {
    module: 'auth-oauth',
    label: 'Custom Auth & OAuth Bearer Engine',
    route: '/api/oauth/token',
    requiresAuthForManual: true,
  },
] as const;

export function resolveSiteFeatureToAAppModule(featureHint: string): AAppModuleKey {
  const lower = featureHint.toLowerCase();
  if (lower.includes('aagent') || lower.includes('push') || lower.includes('pull') || lower.includes('merge')) {
    return 'aagent';
  }
  if (lower.includes('setting') || lower.includes('einstellung') || lower.includes('tresor')) {
    return 'settings';
  }
  if (lower.includes('oauth') || lower.includes('auth') || lower.includes('login')) {
    return 'auth-oauth';
  }
  if (lower.includes('serverless') || lower.includes('worker') || lower.includes('less')) {
    return 'serverless-api';
  }
  if (lower.includes('serverfull') || lower.includes('/api/scan')) {
    return 'serverfull-api';
  }
  if (lower.includes('store') || lower.includes('deploy')) {
    return 'store';
  }
  if (lower.includes('center') || lower.includes('vault')) {
    return 'center';
  }
  if (
    lower.includes('launchpad') ||
    lower.includes('baukasten') ||
    lower.includes('secret') ||
    lower.includes('upstash')
  ) {
    return 'launchpad';
  }
  if (lower.includes('history') || lower.includes('verlauf')) {
    return 'history';
  }
  if (lower.includes('python') || lower.includes('methodik') || lower.includes('cli')) {
    return 'resources';
  }
  return 'scanner';
}

export function buildAAppSiteManifest(
  agent: Pick<CustomAgentProfile, 'id' | 'name' | 'category' | 'authorUsername' | 'tools'>,
  fallbackOwner = '@RFOF-NETWORK'
): AAppSiteManifest {
  const primaryCategory = agent.category || 'plagiarism';
  const primaryFocusModule: AAppModuleKey =
    primaryCategory === 'cloud-auth'
      ? 'auth-oauth'
      : primaryCategory === 'license'
      ? 'scanner'
      : primaryCategory === 'security'
      ? 'serverfull-api'
      : 'scanner';

  return {
    appId: `aapp-${agent.id.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`,
    appName: agent.name,
    ownerDisplayName: agent.authorUsername || fallbackOwner,
    siteScope: 'full-site',
    primaryFocusModule,
    cloudGuarantee: 'serverfull+serverless',
    authMode: 'custom-oauth-bearer',
    manualGenerationPolicy: 'authenticated-only',
    assignedModules: CANONICAL_SITE_MODULES.map((m) => ({ ...m })),
  };
}
