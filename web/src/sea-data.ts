import type { SeaNodeData, SeaRegion } from '../contracts.ts';
import data from './board-seas.json' with { type: 'json' };

// Shared by browser and server; null means that the artwork needs review.
export const seaRegions: SeaRegion[] = data.regions;
export const seaNodeData: Record<string, SeaNodeData> = data.nodes;
export function seaDataForNode(id: string): SeaNodeData | null { return seaNodeData[id] ?? null; }
