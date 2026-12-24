import { CHAIN_NETWORKS } from './pqcBlockchain.ts';
import type { ChainNetworkId } from '../src/types/scanner.ts';

export const PUBLISHED_SHARED_BACKEND_URL =
  'https://ais-pre-xp3szmlbb7z46ezg5244mi-85045787027.europe-west2.run.app';
export const GITHUB_PAGES_ORIGIN_URL =
  'https://rfof-network.github.io/aAgents-are-eAIs/';

export const AGENT_PLANNING_CADENCE = {
  liveSaveSeconds: 2,
  mainnetBlockSeconds: CHAIN_NETWORKS.mainnet.blockIntervalSeconds,
  testnetBlockSeconds: CHAIN_NETWORKS.testnet.blockIntervalSeconds,
  checkpointMinutes: 2,
  deepSnapshotHours: 6,
} as const;

export interface EpochNetworkAnchor {
  network: ChainNetworkId;
  anchorHeight: number;
  anchorTimestampIso: string;
  intervalSeconds: number;
}

/**
 * Shared canonical UTC anchor used identically by Serverfull, Serverless,
 * Browser-Mirror, and GitHub Pages so every frontend shares the same
 * deterministic time-slot & agent-planning clock over the internet.
 *
 * NOTE: Anchor timestamps match the exact verified live block #6 creation time,
 * and anchor heights match the real Dec 19 global snapshot heights (#7505 / #543).
 */
export const COHERENT_EPOCH_ANCHORS: Record<ChainNetworkId, EpochNetworkAnchor> = {
  mainnet: {
    network: 'mainnet',
    anchorHeight: 7505,
    anchorTimestampIso: '2026-12-24T19:32:49.666Z',
    intervalSeconds: CHAIN_NETWORKS.mainnet.blockIntervalSeconds,
  },
  testnet: {
    network: 'testnet',
    anchorHeight: 543,
    anchorTimestampIso: '2026-12-24T19:32:49.647Z',
    intervalSeconds: CHAIN_NETWORKS.testnet.blockIntervalSeconds,
  },
};

export type EpochCoherenceStatus =
  | 'coherent'
  | 'ahead-of-schedule'
  | 'lagging-behind';

export interface CoherentEpochPlan {
  network: ChainNetworkId;
  nowIso: string;
  anchorHeight: number;
  anchorTimestampIso: string;
  intervalSeconds: number;
  epochSlot: number;
  plannedHeight: number;
  verifiedHeight: number;
  snapshotHeight: number;
  liveHeight: number;
  driftBlocks: number;
  secondsUntilNextSlot: number;
  nextPlannedSlotAt: string;
  coherenceStatus: EpochCoherenceStatus;
  cadence: typeof AGENT_PLANNING_CADENCE;
}

export function computeCoherentEpochPlan(params: {
  network: ChainNetworkId;
  verifiedHeight: number;
  snapshotHeight: number;
  liveHeight: number;
  nowMs?: number;
}): CoherentEpochPlan {
  const anchor = COHERENT_EPOCH_ANCHORS[params.network];
  const nowMs = typeof params.nowMs === 'number' ? params.nowMs : Date.now();
  const anchorMs = Date.parse(anchor.anchorTimestampIso);
  const intervalMs = anchor.intervalSeconds * 1000;

  const elapsedMs = Math.max(0, nowMs - anchorMs);
  const epochSlot = Math.floor(elapsedMs / intervalMs);
  const plannedHeight = anchor.anchorHeight + epochSlot;

  const nextSlotMs = anchorMs + (epochSlot + 1) * intervalMs;
  const secondsUntilNextSlot = Math.max(
    0,
    Math.ceil((nextSlotMs - nowMs) / 1000)
  );

  const driftBlocks = params.verifiedHeight - plannedHeight;
  let coherenceStatus: EpochCoherenceStatus = 'coherent';
  if (driftBlocks < -10) {
    coherenceStatus = 'lagging-behind';
  } else if (driftBlocks > 10) {
    coherenceStatus = 'ahead-of-schedule';
  }

  return {
    network: params.network,
    nowIso: new Date(nowMs).toISOString(),
    anchorHeight: anchor.anchorHeight,
    anchorTimestampIso: anchor.anchorTimestampIso,
    intervalSeconds: anchor.intervalSeconds,
    epochSlot,
    plannedHeight,
    verifiedHeight: params.verifiedHeight,
    snapshotHeight: params.snapshotHeight,
    liveHeight: params.liveHeight,
    driftBlocks,
    secondsUntilNextSlot,
    nextPlannedSlotAt: new Date(nextSlotMs).toISOString(),
    coherenceStatus,
    cadence: AGENT_PLANNING_CADENCE,
  };
}
