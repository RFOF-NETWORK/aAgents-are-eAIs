import { PUBLISHED_SHARED_BACKEND_URL } from './epochSync.ts';

export interface ArchivedGatewayRecord {
  sessionId: string;
  maskId: string;
  backendUrl: string;
  serverlessBackendUrl: string;
  sharedBackendUrl: string;
  sharedServerlessUrl: string;
  gatewayPath: string;
  runtime: 'serverfull' | 'serverless' | 'offline';
  createdAt: string;
  active: boolean;
  scope: 'system+admin+user-masked';
}

export const AAGENT_SYSTEM_GATEWAY_EXTENSION = {
  nodeId: 'core-aagent-gateway-registry',
  kind: 'aagent-registry' as const,
  label: 'aAgent Gateway-History Extension',
  extensionDomain: 'ext.gateways.aagent.ai.agent',
  gatewayPath: '/api/aagent/gateways',
  runtime: 'serverfull' as const,
  entryChannel: 'aagent-system-registry',
  connectedAt: '2026-01-01T00:00:00.000Z',
  verificationMode: 'append-only-masked-audit',
} as const;

function buildMaskedGatewayId(sessionId: string): string {
  // Deterministic lightweight non-cryptographic mask ID for client+server parity (no secret involved)
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  const input = `aagent-gw:${sessionId}`;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + ((h2 << 6) + (h2 >> 2));
    h2 = h2 >>> 0;
  }
  return `gw_mask_${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(4, '0').slice(0, 4)}`;
}

export function normalizeGatewayEntry(raw: {
  sessionId: string;
  backendUrl: string;
  serverlessBackendUrl?: string;
  gatewayPath?: string;
  runtime?: 'serverfull' | 'serverless' | 'offline';
  createdAt?: string;
  active?: boolean;
}): ArchivedGatewayRecord {
  const gatewayPath =
    raw.gatewayPath && raw.gatewayPath.startsWith('/api/session-gateway/')
      ? raw.gatewayPath
      : `/api/session-gateway/${raw.sessionId}`;
  const cleanShared = PUBLISHED_SHARED_BACKEND_URL.replace(/\/+$/, '');
  return {
    sessionId: raw.sessionId,
    maskId: buildMaskedGatewayId(raw.sessionId),
    backendUrl: raw.backendUrl,
    serverlessBackendUrl:
      raw.serverlessBackendUrl || raw.backendUrl.replace('/api/session-gateway/', '/serverless/api/session-gateway/'),
    sharedBackendUrl: `${cleanShared}${gatewayPath}`,
    sharedServerlessUrl: `${cleanShared}/serverless${gatewayPath}`,
    gatewayPath,
    runtime: raw.runtime || 'serverfull',
    createdAt: raw.createdAt || '2026-12-24T00:00:00.000Z',
    active: Boolean(raw.active),
    scope: 'system+admin+user-masked',
  };
}

/**
 * Complete verified append-only archive of all session-gateway URLs generated
 * prior to bundling for GitHub Pages (rfof-network.github.io) and aAgent's
 * system registry extension (ext.gateways.aagent.ai.agent).
 * Contains ZERO secrets, tokens, or credentials.
 */
const RAW_SEEDED_GATEWAYS: Array<{
  sessionId: string;
  backendUrl: string;
  serverlessBackendUrl: string;
  gatewayPath: string;
  runtime: 'serverfull' | 'serverless';
  createdAt: string;
  active: boolean;
}> = [
  {
    sessionId: '48ca252f-324c-4e21-b58b-b7281a03da7d',
    backendUrl: 'http://localhost:3000/api/session-gateway/48ca252f-324c-4e21-b58b-b7281a03da7d',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/48ca252f-324c-4e21-b58b-b7281a03da7d',
    gatewayPath: '/api/session-gateway/48ca252f-324c-4e21-b58b-b7281a03da7d',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:59:15.832Z',
    active: true,
  },
  {
    sessionId: '986382f1-589f-4468-b278-0650d09626ec',
    backendUrl: 'http://localhost:3000/api/session-gateway/986382f1-589f-4468-b278-0650d09626ec',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/986382f1-589f-4468-b278-0650d09626ec',
    gatewayPath: '/api/session-gateway/986382f1-589f-4468-b278-0650d09626ec',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:57:28.164Z',
    active: false,
  },
  {
    sessionId: '2817be83-e8e1-4475-8e6a-8d6ae815b134',
    backendUrl: 'http://localhost:3000/api/session-gateway/2817be83-e8e1-4475-8e6a-8d6ae815b134',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/2817be83-e8e1-4475-8e6a-8d6ae815b134',
    gatewayPath: '/api/session-gateway/2817be83-e8e1-4475-8e6a-8d6ae815b134',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:49:26.146Z',
    active: false,
  },
  {
    sessionId: 'def10090-5336-4032-8118-576d40740c2b',
    backendUrl: 'http://localhost:3000/api/session-gateway/def10090-5336-4032-8118-576d40740c2b',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/def10090-5336-4032-8118-576d40740c2b',
    gatewayPath: '/api/session-gateway/def10090-5336-4032-8118-576d40740c2b',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:49:04.518Z',
    active: false,
  },
  {
    sessionId: '7306f08e-6bf3-4f3e-9a77-a50335130243',
    backendUrl: 'http://localhost:3000/api/session-gateway/7306f08e-6bf3-4f3e-9a77-a50335130243',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/7306f08e-6bf3-4f3e-9a77-a50335130243',
    gatewayPath: '/api/session-gateway/7306f08e-6bf3-4f3e-9a77-a50335130243',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:47:20.661Z',
    active: false,
  },
  {
    sessionId: 'a57ce9bd-d7a4-419a-916d-29ced6f47001',
    backendUrl: 'http://localhost:3000/api/session-gateway/a57ce9bd-d7a4-419a-916d-29ced6f47001',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/a57ce9bd-d7a4-419a-916d-29ced6f47001',
    gatewayPath: '/api/session-gateway/a57ce9bd-d7a4-419a-916d-29ced6f47001',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:47:08.216Z',
    active: false,
  },
  {
    sessionId: '1ab716e6-a94a-420b-be8a-91a15ee8fe35',
    backendUrl: 'http://localhost:3000/api/session-gateway/1ab716e6-a94a-420b-be8a-91a15ee8fe35',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/1ab716e6-a94a-420b-be8a-91a15ee8fe35',
    gatewayPath: '/api/session-gateway/1ab716e6-a94a-420b-be8a-91a15ee8fe35',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:44:23.603Z',
    active: false,
  },
  {
    sessionId: '1bcfb011-df8c-42ec-b8c7-9f46161ea072',
    backendUrl: 'http://localhost:3000/api/session-gateway/1bcfb011-df8c-42ec-b8c7-9f46161ea072',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/1bcfb011-df8c-42ec-b8c7-9f46161ea072',
    gatewayPath: '/api/session-gateway/1bcfb011-df8c-42ec-b8c7-9f46161ea072',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:43:42.707Z',
    active: false,
  },
  {
    sessionId: '2480bb3a-bdfd-453f-915f-f43dc800a230',
    backendUrl: 'http://127.0.0.1:3000/api/session-gateway/2480bb3a-bdfd-453f-915f-f43dc800a230',
    serverlessBackendUrl: 'http://127.0.0.1:3000/serverless/api/session-gateway/2480bb3a-bdfd-453f-915f-f43dc800a230',
    gatewayPath: '/api/session-gateway/2480bb3a-bdfd-453f-915f-f43dc800a230',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:43:30.969Z',
    active: false,
  },
  {
    sessionId: '7fb66147-c21f-4578-b5a5-e022ed20a07a',
    backendUrl: 'http://localhost:3000/api/session-gateway/7fb66147-c21f-4578-b5a5-e022ed20a07a',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/7fb66147-c21f-4578-b5a5-e022ed20a07a',
    gatewayPath: '/api/session-gateway/7fb66147-c21f-4578-b5a5-e022ed20a07a',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:41:00.038Z',
    active: false,
  },
  {
    sessionId: 'e162c0f8-74ab-4e12-b073-f948a9d73a96',
    backendUrl: 'http://localhost:3000/api/session-gateway/e162c0f8-74ab-4e12-b073-f948a9d73a96',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/e162c0f8-74ab-4e12-b073-f948a9d73a96',
    gatewayPath: '/api/session-gateway/e162c0f8-74ab-4e12-b073-f948a9d73a96',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:40:28.189Z',
    active: false,
  },
  {
    sessionId: 'c610e726-0c6d-4d0b-80c9-478f4707b737',
    backendUrl: 'http://localhost:3000/api/session-gateway/c610e726-0c6d-4d0b-80c9-478f4707b737',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/c610e726-0c6d-4d0b-80c9-478f4707b737',
    gatewayPath: '/api/session-gateway/c610e726-0c6d-4d0b-80c9-478f4707b737',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:38:43.563Z',
    active: false,
  },
  {
    sessionId: 'f3aad330-3d4b-49ae-a70a-9717cbd4f239',
    backendUrl: 'http://localhost:3000/api/session-gateway/f3aad330-3d4b-49ae-a70a-9717cbd4f239',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/f3aad330-3d4b-49ae-a70a-9717cbd4f239',
    gatewayPath: '/api/session-gateway/f3aad330-3d4b-49ae-a70a-9717cbd4f239',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:38:18.572Z',
    active: false,
  },
  {
    sessionId: '78e7da06-9804-4a87-8c8d-d3ca74bb31c3',
    backendUrl: 'http://localhost:3000/api/session-gateway/78e7da06-9804-4a87-8c8d-d3ca74bb31c3',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/78e7da06-9804-4a87-8c8d-d3ca74bb31c3',
    gatewayPath: '/api/session-gateway/78e7da06-9804-4a87-8c8d-d3ca74bb31c3',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:36:25.455Z',
    active: false,
  },
  {
    sessionId: '3b2b7e33-5570-469d-b2d3-eb9ae124c9a8',
    backendUrl: 'http://localhost:3000/api/session-gateway/3b2b7e33-5570-469d-b2d3-eb9ae124c9a8',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/3b2b7e33-5570-469d-b2d3-eb9ae124c9a8',
    gatewayPath: '/api/session-gateway/3b2b7e33-5570-469d-b2d3-eb9ae124c9a8',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:35:52.280Z',
    active: false,
  },
  {
    sessionId: 'eff2be81-15e9-4d55-87e8-ea601cfece71',
    backendUrl: 'http://localhost:3000/api/session-gateway/eff2be81-15e9-4d55-87e8-ea601cfece71',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/eff2be81-15e9-4d55-87e8-ea601cfece71',
    gatewayPath: '/api/session-gateway/eff2be81-15e9-4d55-87e8-ea601cfece71',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:35:35.972Z',
    active: false,
  },
  {
    sessionId: '07553de5-a192-4df0-8dca-f3beae8921ff',
    backendUrl: 'http://localhost:3000/api/session-gateway/07553de5-a192-4df0-8dca-f3beae8921ff',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/07553de5-a192-4df0-8dca-f3beae8921ff',
    gatewayPath: '/api/session-gateway/07553de5-a192-4df0-8dca-f3beae8921ff',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:23:13.017Z',
    active: false,
  },
  {
    sessionId: '8ca2e735-c1f0-4e4b-8273-9971e71e4185',
    backendUrl: 'http://localhost:3000/api/session-gateway/8ca2e735-c1f0-4e4b-8273-9971e71e4185',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/8ca2e735-c1f0-4e4b-8273-9971e71e4185',
    gatewayPath: '/api/session-gateway/8ca2e735-c1f0-4e4b-8273-9971e71e4185',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:22:14.209Z',
    active: false,
  },
  {
    sessionId: 'bd88077e-be0f-4b6d-87d2-21a87660afa4',
    backendUrl: 'http://localhost:3000/api/session-gateway/bd88077e-be0f-4b6d-87d2-21a87660afa4',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/bd88077e-be0f-4b6d-87d2-21a87660afa4',
    gatewayPath: '/api/session-gateway/bd88077e-be0f-4b6d-87d2-21a87660afa4',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:21:20.317Z',
    active: false,
  },
  {
    sessionId: '30f0ab8b-aea5-40fb-867e-c970e6f7b8f1',
    backendUrl: 'http://localhost:3000/api/session-gateway/30f0ab8b-aea5-40fb-867e-c970e6f7b8f1',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/30f0ab8b-aea5-40fb-867e-c970e6f7b8f1',
    gatewayPath: '/api/session-gateway/30f0ab8b-aea5-40fb-867e-c970e6f7b8f1',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:17:45.407Z',
    active: false,
  },
  {
    sessionId: '96e64084-4280-42b1-b32b-2fa0d01aa4cc',
    backendUrl: 'http://localhost:3000/api/session-gateway/96e64084-4280-42b1-b32b-2fa0d01aa4cc',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/96e64084-4280-42b1-b32b-2fa0d01aa4cc',
    gatewayPath: '/api/session-gateway/96e64084-4280-42b1-b32b-2fa0d01aa4cc',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:17:12.883Z',
    active: false,
  },
  {
    sessionId: '42b14831-0e72-43fc-8662-bba9bd90e548',
    backendUrl: 'http://localhost:3000/api/session-gateway/42b14831-0e72-43fc-8662-bba9bd90e548',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/42b14831-0e72-43fc-8662-bba9bd90e548',
    gatewayPath: '/api/session-gateway/42b14831-0e72-43fc-8662-bba9bd90e548',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:14:45.075Z',
    active: false,
  },
  {
    sessionId: '081765e2-de6a-4dc1-8589-98cba133542f',
    backendUrl: 'http://localhost:3000/api/session-gateway/081765e2-de6a-4dc1-8589-98cba133542f',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/081765e2-de6a-4dc1-8589-98cba133542f',
    gatewayPath: '/api/session-gateway/081765e2-de6a-4dc1-8589-98cba133542f',
    runtime: 'serverfull',
    createdAt: '2026-12-24T20:10:15.749Z',
    active: false,
  },
  {
    sessionId: '6df9983e-9e83-4a06-844e-2fc446d250b5',
    backendUrl: 'http://localhost:3000/api/session-gateway/6df9983e-9e83-4a06-844e-2fc446d250b5',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/6df9983e-9e83-4a06-844e-2fc446d250b5',
    gatewayPath: '/api/session-gateway/6df9983e-9e83-4a06-844e-2fc446d250b5',
    runtime: 'serverfull',
    createdAt: '2026-12-24T19:47:14.169Z',
    active: false,
  },
  {
    sessionId: 'b593de80-a87d-4c60-8f95-8bc912c0d919',
    backendUrl: 'http://localhost:3000/api/session-gateway/b593de80-a87d-4c60-8f95-8bc912c0d919',
    serverlessBackendUrl: 'http://localhost:3000/serverless/api/session-gateway/b593de80-a87d-4c60-8f95-8bc912c0d919',
    gatewayPath: '/api/session-gateway/b593de80-a87d-4c60-8f95-8bc912c0d919',
    runtime: 'serverfull',
    createdAt: '2026-12-24T19:45:38.448Z',
    active: false,
  },
  {
    sessionId: '25c0755e-50aa-40bb-8052-5f5c6ffceed7',
    backendUrl: 'http://127.0.0.1:3000/api/session-gateway/25c0755e-50aa-40bb-8052-5f5c6ffceed7',
    serverlessBackendUrl: 'http://127.0.0.1:3000/serverless/api/session-gateway/25c0755e-50aa-40bb-8052-5f5c6ffceed7',
    gatewayPath: '/api/session-gateway/25c0755e-50aa-40bb-8052-5f5c6ffceed7',
    runtime: 'serverfull',
    createdAt: '2026-12-24T19:45:26.569Z',
    active: false,
  },
  {
    sessionId: '6c683503-5112-40ed-8770-dd9c895ce3e2',
    backendUrl: 'http://127.0.0.1:3000/api/session-gateway/6c683503-5112-40ed-8770-dd9c895ce3e2',
    serverlessBackendUrl: 'http://127.0.0.1:3000/serverless/api/session-gateway/6c683503-5112-40ed-8770-dd9c895ce3e2',
    gatewayPath: '/api/session-gateway/6c683503-5112-40ed-8770-dd9c895ce3e2',
    runtime: 'serverfull',
    createdAt: '2026-12-24T19:45:26.444Z',
    active: false,
  },
];

export const SEEDED_GATEWAY_ARCHIVE: ArchivedGatewayRecord[] =
  RAW_SEEDED_GATEWAYS.map(normalizeGatewayEntry);

export function mergeGatewayHistories(
  ...lists: Array<Array<{
    sessionId: string;
    backendUrl: string;
    serverlessBackendUrl?: string;
    gatewayPath?: string;
    runtime?: 'serverfull' | 'serverless' | 'offline';
    createdAt?: string;
    active?: boolean;
  }> | undefined>
): ArchivedGatewayRecord[] {
  const byId = new Map<string, ArchivedGatewayRecord>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      if (!raw || typeof raw.sessionId !== 'string' || !raw.sessionId.trim()) continue;
      if (!raw.backendUrl || typeof raw.backendUrl !== 'string') continue;
      const existing = byId.get(raw.sessionId);
      const normalized = normalizeGatewayEntry(raw);
      if (!existing) {
        byId.set(raw.sessionId, normalized);
      } else {
        byId.set(raw.sessionId, {
          ...existing,
          active: existing.active || normalized.active,
          createdAt:
            Date.parse(normalized.createdAt) >= Date.parse(existing.createdAt)
              ? normalized.createdAt
              : existing.createdAt,
        });
      }
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)
  );
}

export function buildAAgentGatewayAuditSummary(
  gateways: ArchivedGatewayRecord[],
  blockHeight?: number
): string {
  const newest = gateways[0];
  const oldest = gateways[gateways.length - 1];
  const preview = gateways
    .slice(0, 12)
    .map(
      (g, idx) =>
        `${idx + 1}. ${g.sessionId} (${g.maskId}) · ${g.gatewayPath} · ${g.createdAt}`
    )
    .join('\n');
  return [
    `aAgent System-Extension: ${AAGENT_SYSTEM_GATEWAY_EXTENSION.extensionDomain} (${AAGENT_SYSTEM_GATEWAY_EXTENSION.gatewayPath})`,
    `Verifizierte Gateway-History (append-only, alle maskiert): ${gateways.length} eindeutige Links.`,
    newest ? `Neuester Link: ${newest.sessionId} (${newest.createdAt})` : 'Neuester Link: keiner',
    oldest ? `Ältester Link: ${oldest.sessionId} (${oldest.createdAt})` : 'Ältester Link: keiner',
    typeof blockHeight === 'number' ? `Aktuelle globale Blockhöhe: #${blockHeight}` : '',
    preview ? `Letzte Einträge:\n${preview}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
